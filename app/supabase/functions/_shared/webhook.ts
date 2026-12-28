import { parseEvent, sameSecret, verifySignature } from './billing.ts';
import { database } from './database.ts';
import { json, reason, setting, type Deps } from './deps.ts';
import { refreshUser } from './refresh.ts';

/** Where RevenueCat puts the signature. Not confirmed on its documentation: REVENUECAT_SIGNATURE_HEADER overrides it. */
export const SIGNATURE_HEADER = 'X-RevenueCat-Webhook-Signature';

/** A RevenueCat webhook. The event is only a bell: what gets stored is the state read afterwards, so repeated, late
    or out-of-order events end the same. Anything but a 2xx makes RevenueCat try again (5 times, then never). */
export async function handleWebhook(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' }, { Allow: 'POST' });

  const authorization = setting(deps, 'REVENUECAT_WEBHOOK_AUTHORIZATION');
  const signingSecret = setting(deps, 'REVENUECAT_WEBHOOK_SIGNING_SECRET');
  const key = setting(deps, 'REVENUECAT_SECRET_KEY');
  const db = database(deps);
  if (!authorization || !signingSecret || !key || !db) {
    deps.log('error', 'webhook refused: a secret is not set (see supabase/functions/README.md)');
    return json(500, { error: 'not_configured' });
  }

  if (!await sameSecret(request.headers.get('Authorization'), authorization)) {
    deps.log('warn', 'webhook refused: wrong or missing Authorization');
    return json(401, { error: 'unauthorized' });
  }
  const body = new Uint8Array(await request.arrayBuffer());
  const signature = request.headers.get(setting(deps, 'REVENUECAT_SIGNATURE_HEADER') || SIGNATURE_HEADER);
  if (!await verifySignature(signature, body, signingSecret, deps.now())) {
    deps.log('warn', signature === null ? 'webhook refused: no signature header' : 'webhook refused: bad or old signature');
    return json(401, { error: 'unauthorized' });
  }

  const event = parseEvent(new TextDecoder().decode(body));
  if (!event) {
    deps.log('error', 'webhook refused: signed, but not an event');
    return json(400, { error: 'bad_event' });
  }
  const about = { event: event.id, type: event.type };
  if (event.type === 'TEST') {
    deps.log('info', 'test event received', about);
    return json(200, { ok: true });
  }

  try {
    if (await db.receiveEvent(event)) return json(200, { ok: true });
    if (event.users.length === 0) deps.log('warn', 'event names no player', about);
    const results = await Promise.allSettled(event.users.map(user => refreshUser(deps, db, key, user)));
    let failed = 0;
    results.forEach((result, i) => {
      const user = event.users[i] ?? null;
      if (result.status === 'rejected') {
        failed++;
        deps.log('error', `refresh failed: ${reason(result.reason)}`, { ...about, user });
      } else if (result.value === 'no_profile') {
        failed++;
        deps.log('warn', 'the player has no profile yet, event kept open', { ...about, user });
      } else if (result.value === 'deleted') deps.log('warn', 'the player is gone, nothing stored', { ...about, user });
    });
    if (failed > 0) return json(503, { error: 'try_again' });
    await db.finishEvent(event.id);
    return json(200, { ok: true });
  } catch (error) {
    deps.log('error', `event not processed: ${reason(error)}`, about);
    return json(503, { error: 'try_again' });
  }
}
