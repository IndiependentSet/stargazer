// @vitest-environment node
import { fakeBackend, OTHER, paidPlus, PLAYER } from './fakeBackend.ts';
import { handleSync } from './sync.ts';

const ORIGIN = 'https://play.test';
function ask(headers: Record<string, string | null> = {}, method = 'POST', body = '{}') {
  const all: Record<string, string | null> = { Origin: ORIGIN, Authorization: 'Bearer session', ...headers };
  return new Request('https://fn.test/billing-sync', { method, ...(method === 'POST' ? { body } : {}),
    headers: Object.fromEntries(Object.entries(all).filter((h): h is [string, string] => h[1] !== null)) });
}

it('refreshes the player the session belongs to, whatever the body says', async () => {
  const b = fakeBackend();
  b.customers.set(PLAYER, paidPlus());
  const answer = await handleSync(ask({}, 'POST', JSON.stringify({ user: OTHER, user_id: OTHER, p_user: OTHER })), b.deps);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({ ok: true });
  expect(answer.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  expect([...b.entitlements.keys()]).toEqual([`${PLAYER} PRODUCTION`, `${PLAYER} SANDBOX`]);
});

it.each([null, 'Bearer', 'Bearer stale', 'Basic session'])('turns away Authorization %s: 401', async Authorization => {
  const b = fakeBackend();
  expect((await handleSync(ask({ Authorization }), b.deps)).status).toBe(401);
  expect(b.callsTo('revenuecat') + b.callsTo('/rest/')).toBe(0);
});

it('stops a player who asks too often, before RevenueCat is asked', async () => {
  const b = fakeBackend();
  b.syncsLeft = 1;
  expect((await handleSync(ask(), b.deps)).status).toBe(200);
  const asked = b.callsTo('revenuecat');
  const last = await handleSync(ask(), b.deps);
  expect(last.status).toBe(429);
  expect(b.callsTo('revenuecat')).toBe(asked);
  expect(last.headers.get('Retry-After')).toBe('600');
  expect(last.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
});

describe('CORS', () => {
  it('answers the preflight of an allowed origin without a session', async () => {
    const b = fakeBackend();
    const answer = await handleSync(ask({ Authorization: null, Origin: 'http://localhost:5180' }, 'OPTIONS'), b.deps);
    expect(answer.status).toBe(204);
    expect(answer.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5180');
    expect(answer.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
    expect(answer.headers.get('Vary')).toBe('Origin');
    expect(b.calls).toEqual([]);
  });

  it.each(['OPTIONS', 'POST'])('refuses %s from any other origin', async method => {
    const b = fakeBackend();
    const answer = await handleSync(ask({ Origin: 'https://play.test.evil.test' }, method), b.deps);
    expect(answer.status).toBe(403);
    expect(answer.headers.has('Access-Control-Allow-Origin')).toBe(false);
    expect(b.calls).toEqual([]);
  });

  it('a call with no Origin (not a browser) still needs the session', async () => {
    expect((await handleSync(ask({ Origin: null }), fakeBackend().deps)).status).toBe(200);
    expect((await handleSync(ask({ Origin: null, Authorization: null }), fakeBackend().deps)).status).toBe(401);
  });
});

it.each([['BILLING_ALLOWED_ORIGINS', undefined], ['BILLING_ALLOWED_ORIGINS', '*'], ['REVENUECAT_SECRET_KEY', undefined], ['SUPABASE_SERVICE_ROLE_KEY', undefined]])(
  'refuses everything with %s = %s: 500 and a log', async (name, value) => {
    const b = fakeBackend({ [name]: value });
    expect((await handleSync(ask(), b.deps)).status).toBe(500);
    expect(b.calls).toEqual([]);
    expect(b.logs).toHaveLength(1);
  });

it('refuses a GET', async () => {
  expect((await handleSync(ask({}, 'GET'), fakeBackend().deps)).status).toBe(405);
});

it.each(['revenuecat', 'billing_sync_allowed', '/auth/v1/user', 'apply_entitlements'])('%s down: 503, entitlements untouched', async part => {
  const b = fakeBackend();
  b.entitlements.set(`${PLAYER} PRODUCTION`, 'before');
  b.broken.set(part, () => new Response('{}', { status: 500 }));
  expect((await handleSync(ask(), b.deps)).status).toBe(503);
  expect(b.entitlements.get(`${PLAYER} PRODUCTION`)).toBe('before');
});

it('a session whose player has no profile: 409', async () => {
  const b = fakeBackend();
  b.users.delete(PLAYER);
  const answer = await handleSync(ask(), b.deps);
  expect(answer.status).toBe(409);
  expect(await answer.json()).toEqual({ ok: false, error: 'no_profile' });
  expect(b.callsTo('revenuecat')).toBe(0);
});
