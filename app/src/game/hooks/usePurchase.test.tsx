import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import type { BillingResult, BillingService, PlanId, Plans } from '../../services/billing';
import type { ensureProfile } from '../../services/repositories/profiles';
import { fail, ok } from '../../services/result';
import type { SyncOutcome } from './useAccess';
import { PROFILE_TIMEOUT_MS, SYNC_TURNS, UNLOCK_WAITS_MS, usePurchase } from './usePurchase';

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true };
const VOYAGER: Access = { ...FREE, voyage: true, voyageSource: 'revenuecat' };
const plan = (id: PlanId) => ({ id, price: '€3.00', amountMicros: 3_000_000, currency: 'EUR', trial: null });
const plans: Plans = { monthly: plan('monthly'), yearly: plan('yearly'), voyage: plan('voyage') };

let pay: (r: BillingResult<null>) => void;
let shop: BillingService;
/* what the server would say if it were asked now; `known` is what the page last heard */
let server: Access | null;
let known: Access | null;
const sync = vi.fn<(who: string) => Promise<SyncOutcome>>();
const refresh = vi.fn<() => Promise<Access | null>>();
const ensure = vi.fn<typeof ensureProfile>();

beforeEach(() => {
  vi.useFakeTimers();
  server = known = FREE;
  sync.mockReset().mockImplementation(async () => ({ synced: true, access: server }));
  refresh.mockReset().mockImplementation(async () => server);
  ensure.mockReset().mockResolvedValue(ok(null));
  shop = {
    available: true,
    loadPlans: vi.fn(async () => ok(plans)),
    purchase: vi.fn(() => new Promise<BillingResult<null>>(r => { pay = r; })),
    manageUrl: vi.fn(),
  };
});
afterEach(() => vi.useRealTimers());

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const ALL_WAITS = UNLOCK_WAITS_MS.reduce((a, b) => a + b, 0);
const setup = () => renderHook(({ id }) => usePurchase({ access: known, refresh, sync }, id, id && id + '@example.com', shop, ensure),
  { initialProps: { id: 'u1' as string | null } });

async function checkout(planId: PlanId = 'monthly') {
  const hook = setup();
  act(() => hook.result.current.open());
  await tick();
  act(() => hook.result.current.buy(planId));
  await tick();
  sync.mockClear();   // the one before the checkout; what follows it is counted from here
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
    server = PLUS;
    await tick(UNLOCK_WAITS_MS[1]);
    expect(result.current.state).toEqual({ step: 'done', planId: 'monthly' });
    expect(sync).toHaveBeenCalledOnce();
  });

  it('gives up asking after a while, and asks again when told to', async () => {
    const { result } = await checkout();
    await settle(ok(null));
    await tick(ALL_WAITS);
    expect(result.current.state).toMatchObject({ step: 'unlocking', stalled: true });
    expect(sync).toHaveBeenCalledTimes(SYNC_TURNS.length);
    await tick(60_000);
    expect(sync).toHaveBeenCalledTimes(SYNC_TURNS.length);

    server = PLUS;
    act(() => result.current.checkAgain());
    await tick();
    expect(result.current.state.step).toBe('done');
  });

  it('waits for the voyage itself, not for the one Stargazer+ already opens', async () => {
    const { result } = await checkout('voyage');
    server = PLUS;   // bought on another device meanwhile
    await settle(ok(null));
    expect(result.current.state.step).toBe('unlocking');
    server = VOYAGER;
    await tick(UNLOCK_WAITS_MS[1]);
    expect(result.current.state.step).toBe('done');
  });

  it('goes back to the plans when the player closes the checkout, once the server has said it was not paid', async () => {
    const { result } = await checkout();
    await settle(fail('closed', 'cancelled'));
    expect(result.current.state).toEqual({ step: 'cancelled', plans, planId: 'monthly' });
    expect(sync).toHaveBeenCalledOnce();
    act(() => result.current.buy('monthly'));
    expect(result.current.state.step).toBe('buying');
  });

  it('opens one checkout however many times the button is pressed', async () => {
    const { result } = setup();
    act(() => result.current.open());
    await tick();
    act(() => { result.current.buy('monthly'); result.current.buy('voyage'); });
    await tick();
    expect(shop.purchase).toHaveBeenCalledOnce();
  });

  it('asks the server when the shop says it is owned already', async () => {
    const { result } = await checkout();
    server = PLUS;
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
    expect(sync).not.toHaveBeenCalled();
    rerender({ id: 'u1' });
    expect(result.current.state).toEqual({ step: 'idle' });
  });

  it('says so when the shop cannot be opened', async () => {
    vi.mocked(shop.loadPlans).mockResolvedValue(fail('no billing key', 'unavailable'));
    const { result } = setup();
    act(() => result.current.open());
    await tick();
    expect(result.current.state).toEqual({ step: 'failed', plans: null, failure: 'unavailable' });
  });

  describe('before the checkout', () => {
    const offered = async (planId: PlanId) => { const h = await checkout(planId); return h.result.current.state; };
    it('asks what the player owns now, and sells nothing they can already open', async () => {
      server = PLUS;   // the page still thinks they have nothing
      expect(await offered('monthly')).toEqual({ step: 'done', planId: null });
      expect(await offered('voyage')).toEqual({ step: 'done', planId: null });
      expect(shop.purchase).not.toHaveBeenCalled();
      server = VOYAGER;
      expect(await offered('monthly')).toMatchObject({ step: 'buying', phase: 'open' });
    });
    it('does not open without that answer, or once payments are off', async () => {
      server = null;
      expect(await offered('monthly')).toEqual({ step: 'failed', plans, failure: 'failed' });
      server = PAYMENTS_OFF;
      expect(await offered('monthly')).toEqual({ step: 'failed', plans, failure: 'unavailable' });
      expect(shop.purchase).not.toHaveBeenCalled();
    });
    it('does not open when the shop could not be read again, and says when that takes a few minutes', async () => {
      sync.mockResolvedValue({ synced: false, access: FREE });
      expect(await offered('monthly')).toEqual({ step: 'failed', plans, failure: 'failed' });
      sync.mockResolvedValue({ synced: false, refusal: 'tooOften', access: FREE });
      expect(await offered('monthly')).toEqual({ step: 'failed', plans, failure: 'tooOften' });
      expect(shop.purchase).not.toHaveBeenCalled();
      sync.mockResolvedValue({ synced: false, access: PLUS });   // no need to ask: it is already theirs
      expect(await offered('monthly')).toEqual({ step: 'done', planId: null });
    });
    it('makes sure of the profile the payment is filed under', async () => {
      ensure.mockResolvedValueOnce(fail('offline'));
      expect(await offered('monthly')).toMatchObject({ step: 'failed', failure: 'failed' });
      ensure.mockReturnValueOnce(new Promise(() => {}));
      const { result } = await checkout();
      await tick(PROFILE_TIMEOUT_MS);
      expect(result.current.state).toMatchObject({ step: 'failed', plans });
      expect(shop.purchase).not.toHaveBeenCalled();
      expect(ensure).toHaveBeenCalledWith({ id: 'u1', email: 'u1@example.com' });
      act(() => result.current.buy('monthly'));
      await tick();
      expect(shop.purchase).toHaveBeenCalledOnce();
    });
  });

  describe('a checkout that ended badly', () => {
    it('is done if it was paid after all, whatever the shop called it', async () => {
      for (const reason of ['cancelled', 'declined', 'failed', 'unknown'] as const) {
        server = FREE;
        const { result, unmount } = await checkout();
        server = PLUS;
        await settle(fail('x', reason));
        expect(result.current.state).toEqual({ step: 'done', planId: 'monthly' });
        unmount();
      }
    });
    it('is being checked meanwhile, with nothing for sale', async () => {
      const { result } = await checkout();
      sync.mockReturnValue(new Promise(() => {}));
      await settle(fail('closed', 'cancelled'));
      expect(result.current.state).toMatchObject({ step: 'buying', phase: 'checking' });
      act(() => result.current.buy('monthly'));
      await tick();
      expect(shop.purchase).toHaveBeenCalledOnce();
    });
    it('says a declined card was declined', async () => {
      const { result } = await checkout();
      await settle(fail('Payment charge failed', 'declined'));
      expect(result.current.state).toEqual({ step: 'failed', plans, failure: 'declined' });
    });
    it('waits when nobody knows whether it was paid, and only then lets the player start over', async () => {
      const { result } = await checkout();
      await settle(fail('Max attempts reached', 'unknown'));
      expect(result.current.state).toMatchObject({ step: 'unlocking', cause: 'unknown', stalled: false });
      act(() => result.current.startOver());
      expect(result.current.state.step).toBe('unlocking');
      await tick(ALL_WAITS);
      act(() => result.current.startOver());
      expect(result.current.state).toEqual({ step: 'ready', plans });
    });
  });

  describe('a checkout that never answers', () => {
    it('has a way out, which asks the server', async () => {
      const { result } = await checkout();
      await tick(600_000);
      expect(result.current.state).toMatchObject({ step: 'buying', phase: 'open' });
      act(() => result.current.leaveCheckout());
      expect(result.current.state).toMatchObject({ step: 'unlocking', cause: 'unknown' });
      server = PLUS;
      await tick(UNLOCK_WAITS_MS[1]);
      expect(result.current.state.step).toBe('done');
    });
    it('is over when the server says so on coming back to the page', async () => {
      const { result, rerender } = await checkout();
      known = PLUS;
      rerender({ id: 'u1' });
      expect(result.current.state).toEqual({ step: 'done', planId: 'monthly' });
    });
    it('is known to be paid if the shop answers late', async () => {
      const { result } = await checkout();
      act(() => result.current.leaveCheckout());
      await settle(ok(null));
      expect(result.current.state).toMatchObject({ step: 'unlocking', cause: 'paid' });
      expect(shop.purchase).toHaveBeenCalledOnce();
    });
  });

  describe('a payment not confirmed yet', () => {
    it('survives putting the offer away, and cannot be made twice', async () => {
      const { result } = await checkout();
      await settle(ok(null));
      act(() => result.current.close());
      act(() => result.current.open());
      await tick(ALL_WAITS);
      act(() => { result.current.buy('monthly'); result.current.buy('voyage'); result.current.startOver(); });
      await tick();
      expect(result.current.state).toMatchObject({ step: 'unlocking', planId: 'monthly', cause: 'paid', stalled: true });
      expect(shop.purchase).toHaveBeenCalledOnce();
    });
    it('opens by itself when the server says so long after', async () => {
      const { result, rerender } = await checkout();
      await settle(ok(null));
      await tick(ALL_WAITS);
      known = PLUS;
      rerender({ id: 'u1' });
      expect(result.current.state.step).toBe('done');
    });
    it('never finishes another purchase: an older wait is dropped', async () => {
      const { result, rerender } = await checkout();
      await settle(ok(null));
      known = PLUS;
      rerender({ id: 'u1' });   // unlocked from elsewhere, with the first wait still sleeping
      act(() => result.current.close());
      known = server = FREE;    // and gone again
      rerender({ id: 'u1' });
      act(() => result.current.open());
      await tick();
      act(() => result.current.buy('voyage'));
      await tick();
      await settle(ok(null));
      const asked = sync.mock.calls.length + refresh.mock.calls.length;
      server = PLUS;
      await tick(ALL_WAITS);
      expect(result.current.state).toMatchObject({ step: 'unlocking', planId: 'voyage' });
      expect(sync.mock.calls.length + refresh.mock.calls.length - asked).toBe(UNLOCK_WAITS_MS.length - 1);
    });
    it('is forgotten when the account changes, and nothing is asked once the app is gone', async () => {
      const { result, rerender, unmount } = await checkout();
      await settle(ok(null));
      rerender({ id: 'u2' });
      rerender({ id: 'u1' });
      expect(result.current.state).toEqual({ step: 'idle' });
      const asked = sync.mock.calls.length + refresh.mock.calls.length;
      await tick(ALL_WAITS);
      unmount();
      expect(sync.mock.calls.length + refresh.mock.calls.length).toBe(asked);
    });
  });

  /* The shop knows of a payment at once; the server's database only after a sync that works, or the webhook, which is
     late here. */
  describe('a payment the database has not heard of', () => {
    let inShop: Access;
    let reachable: boolean;
    beforeEach(() => {
      inShop = FREE;
      reachable = true;
      sync.mockImplementation(async () => {
        if (reachable) server = inShop;
        return { synced: reachable, access: server };
      });
    });

    it('is not made again as another plan after the page is loaded anew', async () => {
      const first = await checkout('monthly');
      inShop = PLUS;
      reachable = false;
      await settle(ok(null));
      expect(first.result.current.state.step).toBe('unlocking');
      first.unmount();

      reachable = true;
      expect(await refresh()).toEqual(FREE);
      const { result } = await checkout('yearly');
      expect(result.current.state).toEqual({ step: 'done', planId: null });
      expect(shop.purchase).toHaveBeenCalledOnce();
    });

    it('is not taken for a no when the checkout reads as cancelled and the shop cannot be reached', async () => {
      const { result } = await checkout('monthly');
      inShop = PLUS;
      reachable = false;
      await settle(fail('Back on the page that says it is paid', 'cancelled'));
      expect(result.current.state).toEqual({ step: 'failed', plans, failure: 'unchecked' });
      act(() => result.current.buy('yearly'));
      await tick();
      expect(result.current.state).toEqual({ step: 'failed', plans, failure: 'failed' });
      reachable = true;
      act(() => result.current.buy('yearly'));
      await tick();
      expect(result.current.state).toEqual({ step: 'done', planId: null });
      expect(shop.purchase).toHaveBeenCalledOnce();
    });

    /* a checkout left without an answer, asked about until the player is let back to the plans */
    async function startedOver() {
      const hook = await checkout('monthly');
      const answer = pay;
      act(() => hook.result.current.leaveCheckout());
      await tick(ALL_WAITS);
      act(() => hook.result.current.startOver());
      expect(hook.result.current.state).toEqual({ step: 'ready', plans });
      const paid = () => act(async () => { inShop = PLUS; reachable = false; answer(ok(null)); await vi.advanceTimersByTimeAsync(0); });
      return { ...hook, paid };
    }
    it('takes the plans off the page again when the shop says "paid" late', async () => {
      const { result, paid } = await startedOver();
      await paid();
      expect(result.current.state).toMatchObject({ step: 'unlocking', planId: 'monthly', cause: 'paid', stalled: false });
      act(() => result.current.buy('yearly'));
      reachable = true;
      await tick(ALL_WAITS);
      expect(result.current.state).toEqual({ step: 'done', planId: 'monthly' });
      expect(shop.purchase).toHaveBeenCalledOnce();
    });
    it('stops a second checkout that was about to open', async () => {
      const { result, paid } = await startedOver();
      let answerSync!: (o: SyncOutcome) => void;
      sync.mockReturnValueOnce(new Promise(r => { answerSync = r; }));
      act(() => result.current.buy('yearly'));
      await tick();
      await paid();
      await act(async () => { answerSync({ synced: true, access: FREE }); await vi.advanceTimersByTimeAsync(0); });
      expect(result.current.state).toMatchObject({ step: 'unlocking', planId: 'monthly' });
      expect(shop.purchase).toHaveBeenCalledOnce();
    });
    it('is found by the player who made it, and never shown to the next one', async () => {
      const { result, rerender, paid } = await startedOver();
      rerender({ id: 'u2' });
      await paid();
      expect(result.current.state).toEqual({ step: 'idle' });
      rerender({ id: 'u1' });
      expect(result.current.state).toEqual({ step: 'idle' });
    });

    it('stays inside the ten syncs a player has in ten minutes: two for a cancelled purchase, three for a paid one', async () => {
      const { result } = await checkout();   // its one sync is cleared
      await settle(fail('closed', 'cancelled'));
      expect(sync).toHaveBeenCalledTimes(2 - 1);
      sync.mockClear();
      act(() => result.current.buy('monthly'));
      await tick();
      await settle(ok(null));
      await tick(ALL_WAITS);
      expect(sync).toHaveBeenCalledTimes(3);
    });
  });
});
