import type { Deps } from './deps.ts';

/** RevenueCat and Supabase, faked at the HTTP level for the handlers' tests: what they answer, and what was stored. */
export const PLAYER = '11111111-1111-4111-8111-111111111111';
export const OTHER = '22222222-2222-4222-8222-222222222222';
export const ANON = '$RCAnonymousID:0123456789abcdef';
export const NOW = Date.UTC(2026, 11, 24);
export const SUPABASE = 'https://db.test';

/** The hex HMAC RevenueCat would put after `v1=`. */
export async function sign(body: string, time: number | string, secret = 'signing-secret'): Promise<string> {
  const utf8 = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(`${time}.${body}`)));
  return Array.from(mac, byte => byte.toString(16).padStart(2, '0')).join('');
}

const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

export function subscriber(entitlements: object = {}, subscriptions: object = {}, non_subscriptions: object = {}) {
  return { subscriber: { entitlements, subscriptions, non_subscriptions } };
}
export const paidPlus = (expires = '2027-01-10T00:00:00Z', sandbox = false) => subscriber(
  { plus: { expires_date: expires, grace_period_expires_date: null, product_identifier: 'monthly', purchase_date: '2026-12-10T00:00:00Z' } },
  { monthly: { is_sandbox: sandbox, expires_date: expires, purchase_date: '2026-12-10T00:00:00Z' } });

export function fakeBackend(env: Record<string, string | undefined> = {}) {
  const settings: Record<string, string | undefined> = {
    SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'service-key', REVENUECAT_SECRET_KEY: 'rc-key',
    REVENUECAT_WEBHOOK_AUTHORIZATION: 'Bearer hook', REVENUECAT_WEBHOOK_SIGNING_SECRET: 'signing-secret',
    BILLING_RECONCILE_SECRET: 'reconcile-secret',
    BILLING_ALLOWED_ORIGINS: 'https://play.test, http://localhost:5180', ...env,
  };
  const world = {
    /** players with a profile, and logins; a login may not have its profile yet */
    users: new Set([PLAYER, OTHER]),
    accounts: new Set([PLAYER, OTHER]),
    /** session token → player */
    tokens: new Map([['session', PLAYER]]),
    customers: new Map<string, unknown>(),
    events: new Map<string, { user_ids: string[]; received_at: string; processed_at: string | null }>(),
    entitlements: new Map<string, unknown>(),
    /** when the stored entitlements were asked for */
    fetchedAt: new Map<string, string>(),
    now: NOW,
    syncsLeft: 10,
    /** what billing_reconcile_batch answers, `p_limit` at a time, longest unsynced first */
    holders: [] as string[],
    /** `METHOD url-part` → the response, or a throw, that call gets instead */
    broken: new Map<string, () => Response>(),
    calls: [] as { method: string; url: string; headers: Headers }[],
    logs: [] as string[],
  };

  const fetch: Deps['fetch'] = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    world.calls.push({ method, url, headers });
    for (const [match, answer] of world.broken) if (`${method} ${url}`.includes(match)) return answer();

    if (url.startsWith('https://api.revenuecat.com/')) {
      if (headers.get('Authorization') !== 'Bearer rc-key') return reply(401, { code: 7225 });
      return reply(200, world.customers.get(decodeURIComponent(url.split('/').at(-1)!)) ?? subscriber());
    }
    const path = url.slice(SUPABASE.length);
    if (path === '/auth/v1/user') {
      const user = world.tokens.get(headers.get('Authorization')!.replace('Bearer ', ''));
      return user ? reply(200, { id: user }) : reply(403, { error_code: 'bad_jwt' });
    }
    if (headers.get('Authorization') !== 'Bearer service-key') return reply(401);

    if (path.startsWith('/auth/v1/admin/users/')) return reply(world.accounts.has(path.split('/').at(-1)!) ? 200 : 404, {});
    const query = new URL(url).searchParams;
    if (path.startsWith('/rest/v1/profiles?')) {
      const id = query.get('id')!.replace('eq.', '');
      return reply(200, world.users.has(id) ? [{ id }] : []);
    }

    const body = init.body ? JSON.parse(init.body as string) : null;
    if (path.startsWith('/rest/v1/billing_events')) {
      if (method === 'POST') {
        if (!world.events.has(body.id)) world.events.set(body.id, { user_ids: body.user_ids, received_at: new Date(world.now).toISOString(), processed_at: null });
        return reply(201);
      }
      if (query.get('processed_at') === 'is.null') {
        const [from, to] = query.getAll('received_at').map(v => v.replace(/^(gte|lt)\./, '')) as [string, string];
        return reply(200, [...world.events].filter(([, e]) => !e.processed_at && e.received_at >= from && e.received_at < to)
          .slice(0, Number(query.get('limit'))).map(([id, e]) => ({ id, user_ids: e.user_ids })));
      }
      const id = query.get('id')!.replace('eq.', '');
      const row = world.events.get(id);
      if (method === 'GET') return reply(200, row ? [{ processed_at: row.processed_at }] : []);
      if (row) row.processed_at = body.processed_at;
      return reply(204);
    }
    if (path === '/rest/v1/rpc/billing_reconcile_batch') {
      const at = (user: string) => world.fetchedAt.get(`${user} PRODUCTION`) ?? '';
      return reply(200, [...world.holders].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)).slice(0, body.p_limit));
    }
    if (path.startsWith('/rest/v1/entitlement_syncs?')) {
      const since = query.get('fetched_at')!.replace('gte.', '');
      const among = query.get('user_id')!.slice(4, -1).split(',');
      return reply(200, among.filter(u => (world.fetchedAt.get(`${u} PRODUCTION`) ?? '') >= since).map(user_id => ({ user_id })));
    }
    if (path === '/rest/v1/rpc/billing_sync_allowed' && !world.users.has(body.p_user)) return reply(500, { code: 'P0002', message: 'unknown player' });
    if (path === '/rest/v1/rpc/billing_sync_allowed') return reply(200, world.syncsLeft-- > 0);
    if (path === '/rest/v1/rpc/apply_entitlements') {
      if (!world.users.has(body.p_user)) return reply(500, { code: 'P0002', message: 'unknown player' });
      const row = `${body.p_user} ${body.p_environment}`;
      if ((world.fetchedAt.get(row) ?? '') > body.p_fetched_at) return reply(200, false);
      world.fetchedAt.set(row, body.p_fetched_at);
      world.entitlements.set(row, body.p_entitlements);
      return reply(200, true);
    }
    return reply(404);
  };

  const deps: Deps = {
    fetch, env: name => settings[name], now: () => world.now,
    log: (level, message, fields) => void world.logs.push(JSON.stringify({ level, message, ...fields })),
  };
  const callsTo = (part: string) => world.calls.filter(c => `${c.method} ${c.url}`.includes(part)).length;
  return Object.assign(world, { deps, callsTo });
}
