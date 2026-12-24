import { sameSecret } from './billing.ts';
import { database } from './database.ts';
import { isRateLimit, json, reason, setting, type Deps } from './deps.ts';
import { refreshUser } from './refresh.ts';

/** What one call takes on. The workflow calls again while there is `more`. */
export const EVENTS_PER_CALL = 25;
export const HOLDERS_PER_CALL = 50;
/** Players at once; each is two requests to RevenueCat. */
const CONCURRENCY = 4;
/** No player is started after this long: Supabase cuts a request off at 150 s, and one player may take 40. */
const TIME_LIMIT_MS = 90_000;
/** Older open events are left alone: whoever paid is found again by their own sync. */
const EVENT_MAX_AGE_MS = 30 * 86_400_000;
/** Whoever was checked this recently waits for tomorrow; it is also how repeated calls come to an end. */
const CHECKED_LATELY_MS = 20 * 3_600_000;
/** Younger ones may still be in the webhook's hands. */
const EVENT_MIN_AGE_MS = 5 * 60_000;

/** The safety net under the webhook, once a day: refreshes the players of events never processed, then those who hold
    something bought, longest unchecked first. A lost refund notice is found here. Answers counts, never who. */
export async function handleReconcile(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { Allow: 'POST' });
  const secret = setting(deps, 'BILLING_RECONCILE_SECRET');
  const key = setting(deps, 'REVENUECAT_SECRET_KEY');
  const db = database(deps);
  if (!secret || !key || !db) {
    deps.log('error', 'reconcile refused: a secret is not set (see supabase/functions/README.md)');
    return json(500, { error: 'not_configured' });
  }
  if (!await sameSecret(request.headers.get('Authorization'), `Bearer ${secret}`)) {
    deps.log('warn', 'reconcile refused: wrong or missing Authorization');
    return json(401, { error: 'unauthorized' });
  }

  const start = deps.now();
  try {
    // read before anyone is refreshed: an event that arrives meanwhile is not in the list, so it can't be closed unseen
    const events = await db.openEvents(start - EVENT_MAX_AGE_MS, start - EVENT_MIN_AGE_MS, EVENTS_PER_CALL);
    const holders = await db.holdersToCheck(HOLDERS_PER_CALL, start - CHECKED_LATELY_MS);
    const queue = [...new Set([...events.flatMap(e => e.users), ...holders.users])];

    const settled = new Set<string>();
    const counts = { players: queue.length, refreshed: 0, deleted: 0, no_profile: 0, failed: 0, skipped: 0, events_closed: 0 };
    let limited = false;
    let next = 0;
    const work = async () => {
      while (next < queue.length && !limited && deps.now() - start < TIME_LIMIT_MS) {
        const user = queue[next++]!;
        try {
          const result = await refreshUser(deps, db, key, user);
          if (result === 'no_profile') counts.no_profile++;
          else {
            settled.add(user);
            counts[result === 'applied' ? 'refreshed' : 'deleted']++;
          }
        } catch (error) {
          if (isRateLimit(error)) {
            limited = true;
            counts.skipped++;
            continue;
          }
          counts.failed++;
          deps.log('error', `refresh failed: ${reason(error)}`, { user });
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, work));
    const unstarted = queue.length - next;
    counts.skipped += unstarted;

    for (const event of events) {
      if (!event.users.every(user => settled.has(user))) continue;
      await db.finishEvent(event.id);
      counts.events_closed++;
    }

    if (limited) deps.log('warn', 'RevenueCat asked to slow down: stopped early');
    const more = !limited && (unstarted > 0 || events.length === EVENTS_PER_CALL || holders.more);
    deps.log('info', 'reconcile done', counts);
    return json(counts.failed > 0 ? 502 : 200, { ok: counts.failed === 0, ...counts, rate_limited: limited, more });
  } catch (error) {
    deps.log('error', `reconcile failed: ${reason(error)}`);
    return json(503, { error: 'try_again' });
  }
}
