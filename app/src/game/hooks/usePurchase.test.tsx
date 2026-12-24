import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import type { BillingResult, BillingService, Plans } from '../../services/billing';
import { fail, ok } from '../../services/result';
import type { SyncOutcome } from './useAccess';
import { UNLOCK_WAITS_MS, usePurchase } from './usePurchase';

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true };
const VOYAGER: Access = { ...FREE, voyage: true, voyageSource: 'revenuecat' };
const plan = (id: 'monthly' | 'voyage') => ({ id, price: '€3.00', amountMicros: 3_000_000, currency: 'EUR', trial: null });
const plans: Plans = { monthly: plan('monthly'), voyage: plan('voyage') };

let pay: (r: BillingResult<null>) => void;
let shop: BillingService;
const sync = vi.fn<(who: string) => Promise<SyncOutcome>>();

beforeEach(() => {
  vi.useFakeTimers();
  sync.mockReset().mockResolvedValue({ synced: true, access: FREE });
  shop = {
    available: true,
    loadPlans: vi.fn(async () => ok(plans)),
    purchase: vi.fn(() => new Promise<BillingResult<null>>(r => { pay = r; })),
    manageUrl: vi.fn(),
  };
});
afterEach(() => vi.useRealTimers());

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const setup = () => renderHook(({ id }) => usePurchase({ sync }, id, id && id + '@example.com', shop), { initialProps: { id: 'u1' as string | null } });

async function checkout(planId: 'monthly' | 'voyage' = 'monthly') {
  const hook = setup();
  act(() => hook.result.current.open());
  await tick();
  act(() => hook.result.current.buy(planId));
  return hook;
}
const settle = (r: BillingResult<null>) => act(async () => { pay(r); await vi.advanceTimersByTimeAsync(0); });

describe('usePurchase', () => {
  it('asks the shop only once an offer opens', async () => {
    const { result } = setup();
    expect(shop.loadPlans).not.toHaveBeenCalled();
    act(() => result.current.open());
    expect(result.current.state).toEqual({ step: 'loading' });
    await tick();
    expect(result.current.state).toEqual({ step: 'ready', plans });
    expect(shop.purchase).not.toHaveBeenCalled();
  });

  it('opens nothing for a signed-out visitor', async () => {
    const { result, rerender } = setup();
    rerender({ id: null });
    act(() => result.current.open());
    await tick();
    expect(shop.loadPlans).not.toHaveBeenCalled();
    expect(result.current.state.step).toBe('idle');
  });

  it('is done only when the server says so', async () => {
    const { result } = await checkout();
    expect(shop.purchase).toHaveBeenCalledExactlyOnceWith({ userId: 'u1', planId: 'monthly', email: 'u1@example.com' });
    await settle(ok(null));
    expect(result.current.state).toMatchObject({ step: 'unlocking', stalled: false });
    sync.mockResolvedValue({ synced: true, access: PLUS });
    await tick(UNLOCK_WAITS_MS[1]);
    expect(result.current.state).toEqual({ step: 'done', planId: 'monthly' });
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('gives up asking after a while, and asks again when told to', async () => {
    const { result } = await checkout();
    await settle(ok(null));
    await tick(UNLOCK_WAITS_MS.reduce((a, b) => a + b, 0));
    expect(result.current.state).toMatchObject({ step: 'unlocking', stalled: true });
    expect(sync).toHaveBeenCalledTimes(UNLOCK_WAITS_MS.length);
    await tick(60_000);
    expect(sync).toHaveBeenCalledTimes(UNLOCK_WAITS_MS.length);

    sync.mockResolvedValue({ synced: true, access: PLUS });
    act(() => result.current.checkAgain());
    await tick();
    expect(result.current.state.step).toBe('done');
  });

  it('waits for the voyage itself, not for the one Stargazer+ already opens', async () => {
    const { result } = await checkout('voyage');
    sync.mockResolvedValue({ synced: true, access: PLUS });
    await settle(ok(null));
    expect(result.current.state.step).toBe('unlocking');
    sync.mockResolvedValue({ synced: true, access: VOYAGER });
    await tick(UNLOCK_WAITS_MS[1]);
    expect(result.current.state.step).toBe('done');
  });

  it('goes back to the plans when the player closes the checkout, and syncs nothing', async () => {
    const { result } = await checkout();
    await settle(fail('closed', 'cancelled'));
    expect(result.current.state).toEqual({ step: 'cancelled', plans, planId: 'monthly' });
    expect(sync).not.toHaveBeenCalled();
    act(() => result.current.buy('monthly'));
    expect(result.current.state.step).toBe('buying');
  });

  it('opens one checkout however many times the button is pressed', async () => {
    const { result } = await checkout();
    act(() => { result.current.buy('monthly'); result.current.buy('voyage'); });
    expect(shop.purchase).toHaveBeenCalledOnce();
  });

  it('asks the server when the shop says it is owned already', async () => {
    const { result } = await checkout();
    sync.mockResolvedValue({ synced: true, access: PLUS });
    await settle(fail('owned', 'alreadyOwned'));
    expect(result.current.state.step).toBe('done');
  });

  it('does not give one player’s checkout to the next one', async () => {
    const { result, rerender } = await checkout();
    rerender({ id: 'u2' });
    expect(result.current.state).toEqual({ step: 'idle' });
    act(() => result.current.open());
    await tick();
    await settle(ok(null));
    expect(result.current.state).toEqual({ step: 'ready', plans });
    /* whatever is asked is asked in the first player's name, which `useAccess` refuses while another is signed in */
    expect(sync.mock.calls.every(([who]) => who === 'u1')).toBe(true);
  });

  it('says so when the shop cannot be opened', async () => {
    vi.mocked(shop.loadPlans).mockResolvedValue(fail('no billing key', 'unavailable'));
    const { result } = setup();
    act(() => result.current.open());
    await tick();
    expect(result.current.state).toEqual({ step: 'failed', plans: null, failure: 'unavailable' });
  });
});
