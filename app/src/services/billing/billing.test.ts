import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failureOf } from './billingErrors';
import { createFakeBilling } from './fakeBilling';
import { fakeOutcome } from './index';
import { plansOf, type SoldOffering } from './plans';
import { createRevenueCat, type Sdk } from './revenueCat';

vi.mock('../logger', () => ({ logger: { error: vi.fn() } }));

const pkg = (identifier: string, amountMicros: number, trial: { number: number; unit: 'day' | 'week' } | null = null) => ({
  identifier,
  product: {
    price: { amount: amountMicros / 10_000, amountMicros, currency: 'EUR', formattedPrice: '€' + (amountMicros / 1e6).toFixed(2) },
    freeTrialPhase: trial && { period: trial },
  },
}) as unknown as SoldOffering['packagesById'][string];

const monthly = pkg('$rc_monthly', 3_000_000, { number: 7, unit: 'day' });
const annual = pkg('$rc_annual', 20_000_000, { number: 1, unit: 'week' });
const voyage = pkg('voyage', 5_000_000);
const offering: SoldOffering = { monthly, annual, lifetime: null, packagesById: { voyage } };

describe('plansOf', () => {
  it('reads the prices and trials off the offering', () => {
    expect(plansOf(offering)).toEqual({
      monthly: { id: 'monthly', price: '€3.00', amountMicros: 3_000_000, currency: 'EUR', trial: { count: 7, unit: 'day' } },
      yearly: { id: 'yearly', price: '€20.00', amountMicros: 20_000_000, currency: 'EUR', trial: { count: 1, unit: 'week' } },
      voyage: { id: 'voyage', price: '€5.00', amountMicros: 5_000_000, currency: 'EUR', trial: null },
    });
  });
  it('takes the lifetime package for the voyage, and leaves out what is not on sale', () => {
    expect(plansOf({ monthly: null, annual: null, lifetime: voyage, packagesById: {} })).toEqual({ voyage: expect.objectContaining({ id: 'voyage' }) });
    expect(plansOf(null)).toEqual({});
  });
});

describe('failureOf', () => {
  it('knows the errors a player needs told apart, by the SDK’s codes', () => {
    expect([1, 6, 20, 2].map(errorCode => failureOf({ errorCode }))).toEqual(['cancelled', 'alreadyOwned', 'declined', 'failed']);
  });
  it('does not say a payment failed when nobody knows', () => {
    expect([0, 10].map(errorCode => failureOf({ errorCode }))).toEqual(['unknown', 'unknown']);
    for (const odd of [new Error('x'), null, 'x']) expect(failureOf(odd)).toBe('unknown');
  });
});

describe('createRevenueCat', () => {
  const shops: { user: string; purchase: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>; getOfferings: () => Promise<unknown> }[] = [];
  const configure = vi.fn(({ appUserId }: { apiKey: string; appUserId: string }) => {
    const shop = {
      user: appUserId, close: vi.fn(), purchase: vi.fn(async (): Promise<unknown> => ({})),
      getOfferings: vi.fn(async () => ({ current: offering })),
      getCustomerInfo: vi.fn(async () => ({ managementURL: 'https://manage.example/' + appUserId })),
    };
    shops.push(shop);
    return shop;
  });
  const load = vi.fn(async () => ({ Purchases: { configure } }) as unknown as Sdk);

  beforeEach(() => { shops.length = 0; vi.clearAllMocks(); });

  it('sells nothing, and downloads nothing, without a key', async () => {
    const shop = createRevenueCat(undefined, load);
    expect(shop.available).toBe(false);
    expect(await shop.loadPlans('u1')).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(load).not.toHaveBeenCalled();
  });

  it('downloads the SDK only when it is first asked something', async () => {
    const shop = createRevenueCat('key', load);
    expect(shop.available).toBe(true);
    expect(load).not.toHaveBeenCalled();
    expect(await shop.loadPlans('u1')).toMatchObject({ ok: true, data: { yearly: { currency: 'EUR' } } });
    expect(configure).toHaveBeenCalledExactlyOnceWith({
      apiKey: 'key', appUserId: 'u1', flags: { collectAnalyticsEvents: false, autoCollectUTMAsMetadata: false },
    });
  });

  it('never opens the shop for nobody', async () => {
    expect((await createRevenueCat('key', load).loadPlans('')).ok).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('sends the email only with a purchase, and says nothing about what is owned', async () => {
    const shop = createRevenueCat('key', load);
    await shop.loadPlans('u1');
    expect(JSON.stringify(configure.mock.calls)).not.toContain('@');
    expect(await shop.purchase({ userId: 'u1', planId: 'yearly', email: 'a@example.com' })).toEqual({ ok: true, data: null });
    expect(shops[0].purchase).toHaveBeenCalledExactlyOnceWith({ rcPackage: annual, customerEmail: 'a@example.com' });
    expect(configure).toHaveBeenCalledOnce();
  });

  it('gives each player a shop of their own, and leaves an open checkout with the player who opened it', async () => {
    const shop = createRevenueCat('key', load);
    let paid!: () => void;
    await shop.loadPlans('u1');
    shops[0].purchase.mockReturnValue(new Promise<void>(r => { paid = r; }));
    const first = shop.purchase({ userId: 'u1', planId: 'monthly', email: null });
    await vi.waitFor(() => expect(shops[0].purchase).toHaveBeenCalled());

    await shop.purchase({ userId: 'u2', planId: 'voyage', email: null });
    expect(shops.map(s => s.user)).toEqual(['u1', 'u2']);
    expect(shops[0].close).toHaveBeenCalledOnce();
    expect(shops[1].purchase).toHaveBeenCalledExactlyOnceWith({ rcPackage: voyage, customerEmail: undefined });
    paid();
    expect((await first).ok).toBe(true);
  });

  it('turns what the SDK throws into a failure', async () => {
    const shop = createRevenueCat('key', load);
    await shop.loadPlans('u1');
    shops[0].purchase.mockRejectedValue(Object.assign(new Error('closed'), { errorCode: 1 }));
    expect(await shop.purchase({ userId: 'u1', planId: 'monthly', email: null })).toEqual({ ok: false, error: 'closed', reason: 'cancelled' });
    load.mockRejectedValueOnce(new Error('chunk not found'));
    expect(await createRevenueCat('key', load).loadPlans('u1')).toMatchObject({ ok: false, reason: 'failed' });
  });

  it('calls the same network error a plain failure while the checkout has not opened', async () => {
    const shop = createRevenueCat('key', load);
    await shop.loadPlans('u1');
    const offline = Object.assign(new Error('offline'), { errorCode: 10 });
    shops[0].purchase.mockRejectedValueOnce(offline);
    expect(await shop.purchase({ userId: 'u1', planId: 'monthly', email: null })).toMatchObject({ ok: false, reason: 'unknown' });
    vi.mocked(shops[0].getOfferings).mockRejectedValueOnce(offline);
    expect(await shop.purchase({ userId: 'u1', planId: 'monthly', email: null })).toMatchObject({ ok: false, reason: 'failed' });
    expect(shops[0].purchase).toHaveBeenCalledOnce();
  });

  it('answers where the subscription is managed', async () => {
    expect(await createRevenueCat('key', load).manageUrl('u1')).toEqual({ ok: true, data: 'https://manage.example/u1' });
  });
});

/* Every source file as text, tests left out. */
const SOURCES = Object.entries(import.meta.glob<string>('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }))
  .filter(([file]) => !/\.test\.tsx?$/.test(file));
const filesWith = (what: RegExp) => SOURCES.filter(([, text]) => what.test(text)).map(([file]) => file);

describe('what a production build carries', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); window.history.replaceState(null, '', '/'); });
  const billingAt = async (dev: boolean) => {
    vi.resetModules();
    vi.stubEnv('DEV', dev);
    vi.stubEnv('VITE_REVENUECAT_API_KEY', '');
    window.history.replaceState(null, '', '/?billing=fake');
    return (await import('./index')).billing;
  };
  it('has no fake shop to turn on: only a dev build listens to the address', async () => {
    expect((await billingAt(true)).available).toBe(true);
    expect((await billingAt(false)).available).toBe(false);
  });
  it('reaches the fake shop from behind that guard only, so the bundler can drop it', () => {
    expect(filesWith(/from '[^']*fakeBilling'/)).toEqual(['/src/services/billing/index.ts']);
    const index = SOURCES.find(([file]) => file === '/src/services/billing/index.ts')![1];
    expect(index).toMatch(/function devFake\(\)[^{]*\{\s*if \(!import\.meta\.env\.DEV\) return null;/);
  });
  it('downloads the SDK in a chunk of its own: imported once, lazily, and otherwise for its types', () => {
    expect(filesWith(/import\(\s*'@revenuecat/)).toEqual(['/src/services/billing/revenueCat.ts']);
    expect(filesWith(/import (?!type\b)[^;]*from '@revenuecat|import '@revenuecat|export [^;]*from '@revenuecat/)).toEqual([]);
  });
});

describe('the fake shop', () => {
  it('is asked for in the address', () => {
    expect(['', '?billing=real', '?billing=fake', '?skin=catastrophe&billing=fake:cancelled'].map(fakeOutcome)).toEqual([null, null, 'paid', 'cancelled']);
  });
  it('ends a purchase the way it was told to', async () => {
    const order = { userId: 'u1', planId: 'monthly' as const, email: null };
    expect(await createFakeBilling('paid', 0).purchase(order)).toEqual({ ok: true, data: null });
    expect(await createFakeBilling('cancelled', 0).purchase(order)).toMatchObject({ ok: false, reason: 'cancelled' });
    expect((await createFakeBilling('unavailable', 0).loadPlans('u1')).ok).toBe(false);
  });
});
