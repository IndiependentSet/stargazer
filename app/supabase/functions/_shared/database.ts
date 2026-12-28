import { isUuid, type BillingEvent, type Entitlement, type Environment } from './billing.ts';
import { call, ServiceError, setting, type Deps } from './deps.ts';

/** Supabase as the functions see it: a few calls to its REST and Auth APIs with the service key. */
export interface Database {
  /** Writes down that the event arrived; true when it has already been processed. */
  receiveEvent: (event: BillingEvent) => Promise<boolean>;
  finishEvent: (id: string) => Promise<void>;
  /** Events received between the two moments (ms) and never processed, oldest first. */
  openEvents: (from: number, to: number, limit: number) => Promise<{ id: string; users: string[] }[]>;
  /** Players who hold something bought and were not checked since `since` (ms), longest unchecked first; `more` when
      there may be others after them. */
  holdersToCheck: (limit: number, since: number) => Promise<{ users: string[]; more: boolean }>;
  profileExists: (user: string) => Promise<boolean>;
  /** Whether the login itself exists, profile or not. */
  accountExists: (user: string) => Promise<boolean>;
  /** Replaces the player's entitlements in one environment with a state asked for at `fetchedAt` (ms); the database keeps
      what it has if that is newer, which is fine too. False when there is no such player. */
  applyEntitlements: (user: string, environment: Environment, entitlements: Entitlement[], fetchedAt: number) => Promise<boolean>;
  /** Whether the player may sync now; counts the call. */
  claimSync: (user: string) => Promise<'allowed' | 'refused' | 'no_profile'>;
  /** The player a session token belongs to, null when it isn't valid. */
  userOfToken: (token: string) => Promise<string | null>;
}

/** What the billing functions raise for a player without a profile. */
const NO_DATA_FOUND = 'P0002';
const noProfile = (error: unknown) => error instanceof ServiceError && error.code === NO_DATA_FOUND;

export function database(deps: Deps): Database | null {
  const url = setting(deps, 'SUPABASE_URL').replace(/\/$/, '');
  const key = setting(deps, 'SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

  async function rest(what: string, method: string, path: string, body?: unknown, prefer?: string): Promise<unknown> {
    const answer = await call(deps, `${url}/rest/v1/${path}`, {
      method,
      headers: prefer ? { ...headers, Prefer: prefer } : headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await answer.text();
    if (answer.ok) return text ? JSON.parse(text) : null;
    let code: string | null = null;
    try {
      const error = JSON.parse(text) as { code?: unknown } | null;
      if (typeof error?.code === 'string') code = error.code;
    } catch { /* a gateway's own error page: the status says enough */ }
    throw new ServiceError(`${what}: the database answered ${answer.status}${code ? ` (${code})` : ''}`, code);
  }

  return {
    async receiveEvent(event) {
      await rest('billing_events', 'POST', 'billing_events?on_conflict=id',
        { id: event.id, type: event.type, user_id: event.users[0] ?? null, user_ids: event.users, environment: event.environment },
        'resolution=ignore-duplicates,return=minimal');
      const rows = await rest('billing_events', 'GET', `billing_events?select=processed_at&id=eq.${encodeURIComponent(event.id)}`);
      const row = Array.isArray(rows) ? rows[0] as { processed_at?: unknown } | undefined : undefined;
      if (!row) throw new ServiceError('billing_events: the event was not stored');
      return typeof row.processed_at === 'string';
    },
    async finishEvent(id) {
      await rest('billing_events', 'PATCH', `billing_events?id=eq.${encodeURIComponent(id)}`,
        { processed_at: new Date(deps.now()).toISOString() }, 'return=minimal');
    },
    async openEvents(from, to, limit) {
      const iso = (ms: number) => encodeURIComponent(new Date(ms).toISOString());
      const rows = await rest('billing_events', 'GET', 'billing_events?select=id,user_ids&processed_at=is.null'
        + `&received_at=gte.${iso(from)}&received_at=lt.${iso(to)}&order=received_at&limit=${limit}`);
      if (!Array.isArray(rows)) throw new ServiceError('billing_events: not a list');
      return (rows as { id: string; user_ids: string[] }[]).map(row => ({ id: row.id, users: row.user_ids }));
    },
    async holdersToCheck(limit, since) {
      const users = await rest('billing_reconcile_batch', 'POST', 'rpc/billing_reconcile_batch', { p_limit: limit });
      if (!Array.isArray(users) || !users.every(isUuid)) throw new ServiceError('billing_reconcile_batch: not a list of players');
      if (users.length === 0) return { users, more: false };
      const rows = await rest('entitlement_syncs', 'GET', 'entitlement_syncs?select=user_id&environment=eq.PRODUCTION'
        + `&fetched_at=gte.${encodeURIComponent(new Date(since).toISOString())}&user_id=in.(${users.join(',')})`);
      if (!Array.isArray(rows)) throw new ServiceError('entitlement_syncs: not a list');
      const checked = new Set((rows as { user_id: string }[]).map(row => row.user_id));
      // longest unchecked first: once one was checked lately, so was everyone after them
      return { users: users.filter(user => !checked.has(user)), more: users.length === limit && checked.size === 0 };
    },
    async profileExists(user) {
      const rows = await rest('profiles', 'GET', `profiles?select=id&id=eq.${encodeURIComponent(user)}`);
      if (!Array.isArray(rows)) throw new ServiceError('profiles: not a list');
      return rows.length > 0;
    },
    async accountExists(user) {
      const answer = await call(deps, `${url}/auth/v1/admin/users/${encodeURIComponent(user)}`, { headers });
      if (answer.status === 404) return false;
      if (!answer.ok) throw new ServiceError(`auth answered ${answer.status}`);
      return true;
    },
    async applyEntitlements(user, environment, entitlements, fetchedAt) {
      try {
        await rest('apply_entitlements', 'POST', 'rpc/apply_entitlements',
          { p_user: user, p_environment: environment, p_entitlements: entitlements, p_fetched_at: new Date(fetchedAt).toISOString() });
        return true;
      } catch (error) {
        if (noProfile(error)) return false;
        throw error;
      }
    },
    async claimSync(user) {
      try {
        const allowed = await rest('billing_sync_allowed', 'POST', 'rpc/billing_sync_allowed', { p_user: user });
        if (typeof allowed !== 'boolean') throw new ServiceError('billing_sync_allowed: not a yes or no');
        return allowed ? 'allowed' : 'refused';
      } catch (error) {
        if (noProfile(error)) return 'no_profile';
        throw error;
      }
    },
    async userOfToken(token) {
      const answer = await call(deps, `${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
      if ([401, 403, 404].includes(answer.status)) return null;
      if (!answer.ok) throw new ServiceError(`auth answered ${answer.status}`);
      const user = await answer.json() as { id?: unknown } | null;
      return isUuid(user?.id) ? user.id : null;
    },
  };
}
