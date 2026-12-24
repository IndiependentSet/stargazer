// @vitest-environment node
import { customerState, MalformedStateError, mergeStates, parseEvent, sameSecret, verifySignature } from './billing.ts';
import { NOW, sign } from './fakeBackend.ts';

const T = NOW / 1000;
const bytes = (s: string) => new TextEncoder().encode(s);

describe('verifySignature', () => {
  const body = '{"event":{"id":"é"}}';
  const check = (header: string | null, sent = body, now = NOW, secret = 'signing-secret') => verifySignature(header, bytes(sent), secret, now);

  it('agrees with a signature made by openssl', async () => {
    expect(await check('t=1798070400,v1=469f68146826b04deda1b2d7204da2e3f57debfef20359ff0d686431b717342a', '{"event":{"id":"e1","type":"TEST"}}', 1798070400_000)).toBe(true);
  });

  it('accepts the HMAC of the timestamp and raw body, in either case', async () => {
    expect(await check(`t=${T},v1=${await sign(body, T)}`)).toBe(true);
    expect(await check(`t=${T}, v1=${(await sign(body, T)).toUpperCase()}`)).toBe(true);
  });

  it('accepts any of several signatures (a secret being rotated)', async () => {
    expect(await check(`t=${T},v1=${await sign(body, T, 'old')},v1=${await sign(body, T)}`)).toBe(true);
  });

  it('refuses a changed body, timestamp or secret', async () => {
    const good = await sign(body, T);
    expect(await check(`t=${T},v1=${good}`, `${body} `)).toBe(false);
    expect(await check(`t=${T + 1},v1=${good}`)).toBe(false);
    expect(await check(`t=${T},v1=${await sign(body, T, 'other')}`)).toBe(false);
    expect(await check(`t=${T},v1=${good}`, body, NOW, '')).toBe(false);
  });

  it('refuses a timestamp more than 300 s away, either way', async () => {
    const header = `t=${T},v1=${await sign(body, T)}`;
    expect(await check(header, body, NOW + 300_000)).toBe(true);
    expect(await check(header, body, NOW + 301_000)).toBe(false);
    expect(await check(header, body, NOW - 301_000)).toBe(false);
  });

  it('refuses a header in any other shape', async () => {
    const good = await sign(body, T);
    for (const header of [null, '', 'nonsense', `t=${T}`, `v1=${good}`, `t=${T},v1=`, `t=${T},v1=zz`, `t=${T},v1=${good.slice(2)}`,
      `t=${T},t=${T},v1=${good}`, `t=NaN,v1=${await sign(body, 'NaN')}`, `t=-1,v1=${await sign(body, -1)}`]) expect(await check(header)).toBe(false);
  });
});

it('sameSecret compares whole values and never matches an empty secret', async () => {
  expect(await sameSecret('Bearer abc', 'Bearer abc')).toBe(true);
  expect(await sameSecret('Bearer abd', 'Bearer abc')).toBe(false);
  expect(await sameSecret('Bearer', 'Bearer abc')).toBe(false);
  expect(await sameSecret(null, 'Bearer abc')).toBe(false);
  expect(await sameSecret('', '')).toBe(false);
});

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('parseEvent', () => {
  const parse = (event: unknown) => parseEvent(JSON.stringify({ api_version: '1.0', event }));

  it('collects our players once each, leaving anonymous ids out', () => {
    expect(parse({ id: 'e1', type: 'RENEWAL', environment: 'PRODUCTION', app_user_id: A, original_app_user_id: '$RCAnonymousID:abc',
      aliases: ['$RCAnonymousID:abc', A.toUpperCase(), B, 7], new_field: {} })).toEqual({ id: 'e1', type: 'RENEWAL', environment: 'PRODUCTION', users: [A, B] });
  });

  it('reads both sides of a transfer', () => {
    expect(parse({ id: 'e2', type: 'TRANSFER', transferred_from: [A], transferred_to: [B] })?.users).toEqual([A, B]);
  });

  it('tolerates types and environments it does not know', () => {
    expect(parse({ id: 'e3', type: 'SOMETHING_NEW', environment: 'MOON' })).toEqual({ id: 'e3', type: 'SOMETHING_NEW', environment: null, users: [] });
  });

  it('is null for what is not an event', () => {
    for (const text of ['', 'null', '[]', '{}', '{"event":[]}', '{"event":{"type":"TEST"}}', '{"event":{"id":"","type":"TEST"}}', '{"event":{"id":"x"}}']) {
      expect(parseEvent(text)).toBeNull();
    }
  });
});

const answer = (entitlements: unknown, subscriptions: unknown = {}, non_subscriptions: unknown = {}) =>
  ({ request_date: '2026-12-24T00:00:00Z', subscriber: { entitlements, subscriptions, non_subscriptions } });
const plus = (extra: object = {}) => ({ expires_date: '2027-01-10T00:00:00Z', grace_period_expires_date: null, product_identifier: 'monthly', purchase_date: '2026-12-10T00:00:00Z', ...extra });
const voyage = (extra: object = {}) => ({ expires_date: null, product_identifier: 'voyage_once', purchase_date: '2026-12-01T00:00:00Z', ...extra });
const EXPIRES = '2027-01-10T00:00:00.000Z';

describe('customerState', () => {
  it('sorts a subscription and a one-off purchase into their environments', () => {
    expect(customerState(answer({ plus: plus(), voyage: voyage() }, { monthly: { is_sandbox: false } },
      { voyage_once: [{ id: 'p', is_sandbox: true, purchase_date: '2026-12-01T00:00:00Z' }] }), NOW))
      .toEqual({ PRODUCTION: [{ key: 'plus', expires_at: EXPIRES }], SANDBOX: [{ key: 'voyage', expires_at: null }] });
  });

  it('gives an empty list to a customer with nothing', () => {
    expect(customerState(answer({}), NOW)).toEqual({ PRODUCTION: [], SANDBOX: [] });
  });

  it('takes the later of the expiry and the grace period', () => {
    const until = (grace: string) => customerState(answer({ plus: plus({ grace_period_expires_date: grace }) }, { monthly: { is_sandbox: false } }), NOW).PRODUCTION[0]?.expires_at;
    expect(until('2027-01-15T00:00:00Z')).toBe('2027-01-15T00:00:00.000Z');
    expect(until('2027-01-02T00:00:00Z')).toBe(EXPIRES);
  });

  it.each([
    ['a product found nowhere', {}, {}],
    ['a product without is_sandbox', { monthly: {} }, {}],
    ['a one-off bought in both, with no matching date', {}, { monthly: [{ is_sandbox: true, purchase_date: 'x' }, { is_sandbox: false, purchase_date: 'y' }] }],
    ['a product with no purchases', {}, { monthly: [] }],
  ])('treats %s as sandbox and says so', (_, subscriptions, once) => {
    const warn = vi.fn();
    const state = customerState(answer({ plus: plus() }, subscriptions, once), NOW, warn);
    expect(state).toEqual({ PRODUCTION: [], SANDBOX: [{ key: 'plus', expires_at: EXPIRES }] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no telling its environment'));
  });

  it('matches a one-off bought in both environments by its date', () => {
    const once = { voyage_once: [{ is_sandbox: false, purchase_date: '2026-12-01T00:00:00Z' }, { is_sandbox: true, purchase_date: '2026-12-02T00:00:00Z' }] };
    expect(customerState(answer({ voyage: voyage() }, {}, once), NOW).PRODUCTION).toHaveLength(1);
  });

  it('drops a refunded purchase, but not one bought again since', () => {
    const state = (refunded_at: string) => customerState(answer({ plus: plus() }, { monthly: { is_sandbox: false, purchase_date: '2026-12-10T00:00:00Z', refunded_at } }), NOW);
    expect(state('2026-12-12T00:00:00Z')).toEqual({ PRODUCTION: [], SANDBOX: [] });
    expect(state('2026-11-12T00:00:00Z').PRODUCTION).toHaveLength(1);
  });

  it('keeps a cancelled subscription until it runs out', () => {
    expect(customerState(answer({ plus: plus() }, { monthly: { is_sandbox: false, unsubscribe_detected_at: '2026-12-11T00:00:00Z', refunded_at: null } }), NOW).PRODUCTION)
      .toEqual([{ key: 'plus', expires_at: EXPIRES }]);
  });

  describe('warns when a purchase may be hidden behind the one RevenueCat names', () => {
    const live = { is_sandbox: false, purchase_date: '2026-12-10T00:00:00Z', expires_date: '2027-01-10T00:00:00Z' };
    const refunded = { ...live, refunded_at: '2026-12-12T00:00:00Z' };
    const warnings = (subscriptions: object, once: object = {}, entitlements: object = { plus: plus() }) => {
      const warn = vi.fn();
      customerState(answer(entitlements, subscriptions, once), NOW, warn);
      return warn.mock.calls.flat();
    };

    it('a refund, while something else is still running', () => {
      expect(warnings({ monthly: refunded, yearly: live })).toEqual([expect.stringContaining('dropped for a refund')]);
      expect(warnings({ monthly: refunded, yearly: { ...live, expires_date: 'nonsense' } })).toHaveLength(1);
      expect(warnings({ monthly: refunded })).toEqual([]);
      expect(warnings({ monthly: refunded, yearly: { ...live, expires_date: '2026-12-20T00:00:00Z' } })).toEqual([]);
    });

    it('a sandbox purchase, while one in production is still running', () => {
      expect(warnings({ monthly: { ...live, is_sandbox: true }, yearly: live })).toEqual([expect.stringContaining('taken as SANDBOX')]);
      expect(warnings({ monthly: live, yearly: live })).toEqual([]);
    });

    it('but not when each purchase has its own entitlement', () => {
      const once = { voyage_once: [{ is_sandbox: true, purchase_date: '2026-12-01T00:00:00Z' }] };
      expect(warnings({ monthly: live }, once, { plus: plus(), voyage: voyage() })).toEqual([]);
    });
  });

  it('sets aside entitlements the game does not know', () => {
    const warn = vi.fn();
    expect(customerState(answer({ gold: 'whatever' }), NOW, warn)).toEqual({ PRODUCTION: [], SANDBOX: [] });
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each([null, [], {}, { subscriber: null }, { code: 7225, message: 'Invalid API Key.' }, { subscriber: { entitlements: {} } },
    answer([]), answer({ plus: null }), answer({ plus: {} }), answer({ plus: plus({ expires_date: 'soon' }) }), answer({ plus: plus({ expires_date: '2027-01-10' }) }),
    answer({ plus: plus({ grace_period_expires_date: 5 }) })])('refuses the malformed answer %j', bad => {
    expect(() => customerState(bad, NOW)).toThrow(MalformedStateError);
  });
});

it('mergeStates keeps everything either reading has, with the later expiry', () => {
  const e = (expires_at: string | null) => ({ key: 'plus' as const, expires_at });
  expect(mergeStates({ PRODUCTION: [e('2027-01-01T00:00:00.000Z')], SANDBOX: [e(null)] },
    { PRODUCTION: [e('2027-02-01T00:00:00.000Z'), { key: 'voyage', expires_at: null }], SANDBOX: [e('2027-02-01T00:00:00.000Z')] }))
    .toEqual({ PRODUCTION: [e('2027-02-01T00:00:00.000Z'), { key: 'voyage', expires_at: null }], SANDBOX: [e(null)] });
});
