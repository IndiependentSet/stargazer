// @vitest-environment node
import { fakeBackend, NOW, OTHER, paidPlus, PLAYER, subscriber } from './fakeBackend.ts';
import { EVENTS_PER_CALL, handleReconcile, HOLDERS_PER_CALL } from './reconcile.ts';

const PLUS = [{ key: 'plus', expires_at: '2027-01-10T00:00:00.000Z' }];
const HOUR = 3_600_000;
const ask = (Authorization: string | null = 'Bearer reconcile-secret', method = 'POST') =>
  new Request('https://fn.test/billing-reconcile', { method, headers: Authorization === null ? {} : { Authorization } });
const open = (ago = HOUR, ...user_ids: string[]) => ({ user_ids, received_at: new Date(NOW - ago).toISOString(), processed_at: null });
const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;

function crowd(n: number) {
  const b = fakeBackend();
  b.holders = Array.from({ length: n }, (_, i) => id(i));
  for (const user of b.holders) b.users.add(user);
  return b;
}

it('finds a refund whose notice was lost', async () => {
  const b = fakeBackend();
  b.holders = [PLAYER];
  b.entitlements.set(`${PLAYER} PRODUCTION`, [{ key: 'voyage', expires_at: null }]);
  b.customers.set(PLAYER, subscriber());
  const answer = await handleReconcile(ask(), b.deps);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ ok: true, players: 1, refreshed: 1, deleted: 0, no_profile: 0, failed: 0, skipped: 0,
    events_closed: 0, rate_limited: false, more: false });
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual([]);
});

it('processes an event the webhook never finished, players of events first', async () => {
  const b = fakeBackend();
  b.holders = [OTHER];
  b.events.set('e1', open(HOUR, PLAYER));
  b.customers.set(PLAYER, paidPlus());
  await handleReconcile(ask(), b.deps);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toEqual(PLUS);
  expect(b.events.get('e1')?.processed_at).not.toBeNull();
  expect(b.calls.find(c => c.url.includes('subscribers'))?.url).toContain(PLAYER);
});

it('closes an event only when all its players were refreshed or are gone', async () => {
  const b = fakeBackend();
  const [gone, noProfile] = [id(1), id(2)];
  b.accounts.add(noProfile);
  b.events.set('both', open(HOUR, PLAYER, OTHER));
  b.events.set('good', open(HOUR, OTHER, gone));
  b.events.set('waiting', open(HOUR, noProfile));
  b.events.set('nobody', open(HOUR));
  b.broken.set(`subscribers/${PLAYER}`, () => new Response('{}', { status: 500 }));
  const answer = await handleReconcile(ask(), b.deps);
  expect(answer.status).toBe(502);
  expect(await answer.json()).toMatchObject({ ok: false, refreshed: 1, deleted: 1, no_profile: 1, failed: 1, events_closed: 2 });
  expect([...b.events].filter(([, e]) => e.processed_at).map(([name]) => name)).toEqual(['good', 'nobody']);
});

it('leaves alone events just received and very old ones', async () => {
  const b = fakeBackend();
  b.events.set('new', open(60_000, PLAYER));
  b.events.set('old', open(31 * 24 * HOUR, PLAYER));
  expect(await (await handleReconcile(ask(), b.deps)).json()).toMatchObject({ players: 0, events_closed: 0 });
});

it('takes a bounded batch, few at a time, and says there is more', async () => {
  const b = crowd(HOLDERS_PER_CALL + 5);
  let running = 0;
  let most = 0;
  const deps = { ...b.deps, fetch: async (url: string, init?: RequestInit) => {
    const counted = url.includes('revenuecat');
    if (counted) most = Math.max(most, ++running);
    await new Promise(resolve => setTimeout(resolve));
    if (counted) running--;
    return b.deps.fetch(url, init);
  } };
  expect(await (await handleReconcile(ask(), deps)).json()).toMatchObject({ refreshed: HOLDERS_PER_CALL, more: true });
  expect(most).toBeLessThanOrEqual(8);
  expect(await (await handleReconcile(ask(), deps)).json()).toMatchObject({ refreshed: 5, more: false });
  expect(await (await handleReconcile(ask(), deps)).json()).toMatchObject({ players: 0, more: false });
  b.now += 24 * HOUR;
  expect(await (await handleReconcile(ask(), deps)).json()).toMatchObject({ refreshed: HOLDERS_PER_CALL, more: true });
});

it('takes a bounded number of events', async () => {
  const b = fakeBackend();
  for (let i = 0; i <= EVENTS_PER_CALL; i++) b.events.set(`e${i}`, open(HOUR, PLAYER));
  expect(await (await handleReconcile(ask(), b.deps)).json()).toMatchObject({ events_closed: EVENTS_PER_CALL, more: true });
});

it('stops when RevenueCat says to slow down: nobody failed, nothing closed', async () => {
  const b = crowd(20);
  b.events.set('e1', open(HOUR, PLAYER));
  b.broken.set('revenuecat', () => new Response('{}', { status: 429 }));
  const answer = await handleReconcile(ask(), b.deps);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toMatchObject({ refreshed: 0, failed: 0, skipped: 21, rate_limited: true, more: false });
  expect(b.callsTo('revenuecat')).toBeLessThanOrEqual(8);
  expect(b.entitlements.size).toBe(0);
  expect(b.events.get('e1')?.processed_at).toBeNull();
});

it('starts nobody once its time is up', async () => {
  const b = crowd(20);
  const deps = { ...b.deps, now: () => (b.now += 30_000) };
  const body = await (await handleReconcile(ask(), deps)).json();
  expect(body).toMatchObject({ failed: 0, more: true });
  expect(body.refreshed + body.skipped).toBe(20);
  expect(body.skipped).toBeGreaterThan(0);
});

describe('refuses, touching nothing,', () => {
  it.each([null, 'Bearer wrong', 'reconcile-secret', 'Bearer '])('Authorization %s: 401', async header => {
    const b = fakeBackend();
    expect((await handleReconcile(ask(header), b.deps)).status).toBe(401);
    expect(b.calls).toEqual([]);
  });

  it.each(['BILLING_RECONCILE_SECRET', 'REVENUECAT_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'])('everything without %s: 500', async name => {
    const b = fakeBackend({ [name]: '' });
    expect((await handleReconcile(ask(), b.deps)).status).toBe(500);
    expect((await handleReconcile(ask('Bearer '), b.deps)).status).toBe(500);
    expect(b.calls).toEqual([]);
  });

  it('a GET: 405', async () => {
    expect((await handleReconcile(ask(undefined, 'GET'), fakeBackend().deps)).status).toBe(405);
  });
});

it.each(['billing_reconcile_batch', 'billing_events', 'entitlement_syncs'])('%s down: 503', async part => {
  const b = fakeBackend();
  b.holders = [PLAYER];
  b.broken.set(part, () => new Response('{}', { status: 500 }));
  expect((await handleReconcile(ask(), b.deps)).status).toBe(503);
});

it('names nobody in its answer', async () => {
  const b = fakeBackend();
  b.holders = [PLAYER];
  b.broken.set('revenuecat', () => new Response('{}', { status: 500 }));
  expect(await (await handleReconcile(ask(), b.deps)).text()).not.toContain(PLAYER);
});
