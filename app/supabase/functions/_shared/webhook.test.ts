// @vitest-environment node
import { ANON, fakeBackend, NOW, OTHER, paidPlus, PLAYER, sign, subscriber } from './fakeBackend.ts';
import { handleWebhook, SIGNATURE_HEADER } from './webhook.ts';

const EXPIRES = '2027-01-10T00:00:00.000Z';
const PLUS = [{ key: 'plus', expires_at: EXPIRES }];
const event = (extra: object = {}) => ({ api_version: '1.0', event: { id: 'e1', type: 'INITIAL_PURCHASE', environment: 'PRODUCTION',
  app_user_id: PLAYER, original_app_user_id: ANON, aliases: [ANON, PLAYER], email: 'player@mail.test', ...extra } });

async function hook(body: unknown, headers: Record<string, string | null> = {}, method = 'POST') {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const t = NOW / 1000;
  const all: Record<string, string | null> = {
    Authorization: 'Bearer hook',
    [SIGNATURE_HEADER]: `t=${t},v1=${await sign(text, t)}`, ...headers,
  };
  return new Request('https://fn.test/revenuecat-webhook', { method, ...(method === 'POST' ? { body: text } : {}),
    headers: Object.fromEntries(Object.entries(all).filter((h): h is [string, string] => h[1] !== null)) });
}

it('stores the state read from RevenueCat, both environments, and closes the event', async () => {
  const b = fakeBackend();
  b.customers.set(PLAYER, paidPlus());
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(200);
  expect(b.entitlements).toEqual(new Map<string, unknown>([[`${PLAYER} PRODUCTION`, PLUS], [`${PLAYER} SANDBOX`, []]]));
  expect(b.events.get('e1')).toEqual({ user_ids: [PLAYER], received_at: new Date(NOW).toISOString(), processed_at: new Date(NOW).toISOString() });
});

it('asks RevenueCat once per environment', async () => {
  const b = fakeBackend();
  await handleWebhook(await hook(event()), b.deps);
  expect(b.calls.filter(c => c.url.includes('revenuecat')).map(c => c.headers.get('X-Is-Sandbox')).sort()).toEqual(['false', 'true']);
});

describe('refuses, touching nothing,', () => {
  it.each([
    ['a missing Authorization', { Authorization: null }],
    ['a wrong Authorization', { Authorization: 'Bearer hool' }],
    ['a missing signature', { [SIGNATURE_HEADER]: null }],
    ['a wrong signature', { [SIGNATURE_HEADER]: `t=${NOW / 1000},v1=${'0'.repeat(64)}` }],
  ])('%s: 401', async (_, headers) => {
    const b = fakeBackend();
    expect((await handleWebhook(await hook(event(), headers), b.deps)).status).toBe(401);
    expect(b.calls).toEqual([]);
  });

  it.each(['REVENUECAT_WEBHOOK_AUTHORIZATION', 'REVENUECAT_WEBHOOK_SIGNING_SECRET', 'REVENUECAT_SECRET_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'])(
    'everything while %s is not set: 500 and a log', async name => {
      for (const value of [undefined, ' ']) {
        const b = fakeBackend({ [name]: value });
        expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(500);
        expect(b.calls).toEqual([]);
        expect(b.logs).toHaveLength(1);
      }
    });

  it('a GET: 405, and a signed body that is no event: 400', async () => {
    const b = fakeBackend();
    expect((await handleWebhook(await hook('', {}, 'GET'), b.deps)).status).toBe(405);
    expect((await handleWebhook(await hook('hello'), b.deps)).status).toBe(400);
    expect(b.calls).toEqual([]);
  });
});

it('reads the signature from another header when told to', async () => {
  const b = fakeBackend({ REVENUECAT_SIGNATURE_HEADER: 'X-Other' });
  const signature = (await hook(event())).headers.get(SIGNATURE_HEADER)!;
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(401);
  expect((await handleWebhook(await hook(event(), { 'X-Other': signature, [SIGNATURE_HEADER]: null }), b.deps)).status).toBe(200);
});

it('answers a TEST event without looking anyone up', async () => {
  const b = fakeBackend();
  expect((await handleWebhook(await hook(event({ type: 'TEST' })), b.deps)).status).toBe(200);
  expect(b.calls).toEqual([]);
});

it('skips an event already processed', async () => {
  const b = fakeBackend();
  b.customers.set(PLAYER, paidPlus());
  await handleWebhook(await hook(event()), b.deps);
  const asked = b.callsTo('revenuecat');
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(200);
  expect(b.callsTo('revenuecat')).toBe(asked);
});

it('ends the same whatever order events come in', async () => {
  const events = [event(), event({ id: 'e2', type: 'EXPIRATION' }), event({ id: 'e3', type: 'RENEWAL' })];
  const results = [];
  for (const order of [events, [...events].reverse()]) {
    const b = fakeBackend();
    b.customers.set(PLAYER, paidPlus());
    for (const e of order) await handleWebhook(await hook(e), b.deps);
    results.push(b.entitlements);
  }
  expect(results[0]).toEqual(results[1]);
  expect(results[0]!.get(`${PLAYER} PRODUCTION`)).toEqual(PLUS);
});

it('a slow refresh does not undo a newer one, and still counts as done', async () => {
  const b = fakeBackend();
  b.customers.set(PLAYER, paidPlus());
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slow = handleWebhook(await hook(event()), { ...b.deps, fetch: async (url, init) => {
    const answer = await b.deps.fetch(url, init);
    if (url.includes('revenuecat')) await gate;
    return answer;
  } });
  await vi.waitFor(() => expect(b.callsTo('revenuecat')).toBe(2));
  b.now += 1000;
  b.customers.set(PLAYER, subscriber());
  expect((await handleWebhook(await hook(event({ id: 'e2', type: 'CANCELLATION' })), b.deps)).status).toBe(200);
  release();
  expect((await slow).status).toBe(200);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual([]);
  expect(b.fetchedAt.get(`${PLAYER} PRODUCTION`)).toBe(new Date(NOW + 1000).toISOString());
  expect(b.events.get('e1')?.processed_at).not.toBeNull();
});

it('a refund takes the entitlement away; a cancellation leaves it until it expires', async () => {
  const b = fakeBackend();
  b.customers.set(PLAYER, paidPlus());
  await handleWebhook(await hook(event()), b.deps);
  await handleWebhook(await hook(event({ id: 'e2', type: 'CANCELLATION' })), b.deps);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual(PLUS);
  b.customers.set(PLAYER, subscriber());
  await handleWebhook(await hook(event({ id: 'e3', type: 'CANCELLATION' })), b.deps);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual([]);
});

it('refreshes both sides of a transfer', async () => {
  const b = fakeBackend();
  b.customers.set(OTHER, paidPlus());
  const transfer = { event: { id: 'e1', type: 'TRANSFER', transferred_from: [PLAYER, ANON], transferred_to: [OTHER] } };
  expect((await handleWebhook(await hook(transfer), b.deps)).status).toBe(200);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual([]);
  expect(b.entitlements.get(`${OTHER} PRODUCTION`)).toEqual(PLUS);
});

it('closes an event that names no player of ours', async () => {
  const b = fakeBackend();
  expect((await handleWebhook(await hook(event({ app_user_id: ANON, aliases: [ANON] })), b.deps)).status).toBe(200);
  expect(b.events.get('e1')?.processed_at).not.toBeNull();
  expect(b.callsTo('revenuecat')).toBe(0);
});

it('a deleted player: a log and 200, and the others are still refreshed', async () => {
  const b = fakeBackend();
  b.users.delete(PLAYER);
  b.accounts.delete(PLAYER);
  const transfer = { event: { id: 'e1', type: 'TRANSFER', transferred_from: [PLAYER], transferred_to: [OTHER] } };
  expect((await handleWebhook(await hook(transfer), b.deps)).status).toBe(200);
  expect(b.events.get('e1')).toMatchObject({ user_ids: [PLAYER, OTHER], processed_at: expect.any(String) });
  expect(b.entitlements.has(`${OTHER} PRODUCTION`)).toBe(true);
  expect(b.logs.join()).toContain('the player is gone');
  expect(b.callsTo(`subscribers/${PLAYER}`)).toBe(0);
});

it('a payer without a profile yet: 503 and an open event, stored once the profile is there', async () => {
  const b = fakeBackend();
  b.users.delete(PLAYER);
  b.customers.set(PLAYER, paidPlus());
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(503);
  expect(b.events.get('e1')?.processed_at).toBeNull();
  expect(b.callsTo('revenuecat')).toBe(0);
  b.users.add(PLAYER);
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(200);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual(PLUS);
});

it.each([[true, 503], [false, 200]])('a profile that goes while RevenueCat is asked, login still there %s: %i', async (login, status) => {
  const b = fakeBackend();
  if (!login) b.accounts.delete(PLAYER);
  b.broken.set('apply_entitlements', () => new Response('{"code":"P0002"}', { status: 500 }));
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(status);
  expect(b.events.get('e1')?.processed_at === null).toBe(login);
});

it('no profile and auth not answering: 503, event open', async () => {
  const b = fakeBackend();
  b.users.delete(PLAYER);
  b.broken.set('/admin/users/', () => new Response('{}', { status: 500 }));
  expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(503);
  expect(b.events.get('e1')?.processed_at).toBeNull();
});

describe('when something is down: 5xx, entitlements untouched, and the retry does the work', () => {
  const http = (status: number, body = '{}') => () => new Response(body, { status });
  const down = (): Response => { throw new TypeError('network down: player@mail.test'); };
  it.each([
    ['RevenueCat unreachable', 'revenuecat', down],
    ['RevenueCat 500', 'revenuecat', http(500)],
    ['RevenueCat 404', 'revenuecat', http(404)],
    ['RevenueCat 200 with no customer', 'revenuecat', http(200)],
    ['RevenueCat 200 with no JSON', 'revenuecat', http(200, '<html>')],
    ['the event not stored', 'POST https://db.test/rest/v1/billing_events', http(500)],
    ['the profile not readable', 'profiles', http(403)],
    ['apply_entitlements failing', 'apply_entitlements', http(503)],
    ['Supabase unreachable', '//db.test/', down],
  ])('%s', async (_, part, answer) => {
    const b = fakeBackend();
    const before = [{ key: 'voyage', expires_at: null }];
    b.entitlements.set(`${PLAYER} PRODUCTION`, before);
    b.customers.set(PLAYER, paidPlus());
    b.broken.set(part, answer);
    expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(503);
    expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual(before);
    expect(b.events.get('e1')?.processed_at ?? null).toBeNull();

    b.broken.clear();
    expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(200);
    expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual(PLUS);
    expect(b.logs.join()).not.toMatch(/rc-key|service-key|signing-secret|Bearer|mail\.test/);
  });

  it('only one of the two RevenueCat readings failing counts as down', async () => {
    const b = fakeBackend();
    let n = 0;
    b.broken.set('revenuecat', () => (n++ === 0 ? http(200, JSON.stringify(paidPlus()))() : http(500)()));
    expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(503);
    expect(b.entitlements.size).toBe(0);
  });

  it('an event that could not be closed is processed again', async () => {
    const b = fakeBackend();
    b.broken.set('PATCH', http(500));
    expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(503);
    b.broken.clear();
    expect((await handleWebhook(await hook(event()), b.deps)).status).toBe(200);
    expect(b.callsTo('revenuecat')).toBe(4);
  });
});
