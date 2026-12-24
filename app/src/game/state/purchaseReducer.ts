import type { BillingFailure, PlanId, Plans } from '../../services/billing';

/** Why an unlock is being waited for: the player has just paid, the shop says they already own it, or the payment has
    not settled yet. */
export type UnlockCause = 'paid' | 'alreadyOwned' | 'pending';

/** idle: no offer open · loading: asking the shop for its plans · ready: the plans are here · buying: the checkout is
    open · unlocking: paid, but the server doesn't say so yet (`stalled`: it has been asked enough times, the player may
    ask again) · done: the server says it is theirs · cancelled: the player closed the checkout · failed: `plans` are
    there when the purchase failed, null when the shop itself could not be opened */
export type PurchaseState =
  | { step: 'idle' }
  | { step: 'loading' }
  | { step: 'ready'; plans: Plans }
  | { step: 'buying'; plans: Plans; planId: PlanId }
  | { step: 'unlocking'; plans: Plans; planId: PlanId; cause: UnlockCause; stalled: boolean }
  | { step: 'done'; planId: PlanId }
  | { step: 'cancelled'; plans: Plans; planId: PlanId }
  | { step: 'failed'; plans: Plans | null; failure: 'unavailable' | 'failed' };

export type PurchaseAction =
  | { type: 'open' }
  | { type: 'loaded'; plans: Plans }
  | { type: 'notLoaded'; failure: BillingFailure }
  | { type: 'buy'; planId: PlanId }
  | { type: 'paid' }
  | { type: 'notPaid'; failure: BillingFailure }
  | { type: 'stalled' }
  | { type: 'checkAgain' }
  | { type: 'unlocked'; planId: PlanId }
  | { type: 'close' };

export const IDLE: PurchaseState = { step: 'idle' };

const shopFailure = (f: BillingFailure): 'unavailable' | 'failed' => (f === 'unavailable' ? f : 'failed');

/** The plans that can be bought from here: with an offer on screen and no payment under way. */
export const plansOnSale = (s: PurchaseState): Plans | null =>
  (s.step === 'ready' || s.step === 'cancelled' || s.step === 'failed' ? s.plans : null);

/** Money is on its way or has been taken: opening the offer again must not start over. */
const committed = (s: PurchaseState) => s.step === 'buying' || s.step === 'unlocking';

export function purchaseReducer(s: PurchaseState, a: PurchaseAction): PurchaseState {
  switch (a.type) {
    case 'open': return committed(s) ? s : { step: 'loading' };
    case 'loaded': return s.step === 'loading' ? { step: 'ready', plans: a.plans } : s;
    case 'notLoaded': return s.step === 'loading' ? { step: 'failed', plans: null, failure: shopFailure(a.failure) } : s;
    case 'buy': {
      const plans = plansOnSale(s);
      return plans?.[a.planId] ? { step: 'buying', plans, planId: a.planId } : s;
    }
    case 'paid': return s.step === 'buying' ? { ...s, step: 'unlocking', cause: 'paid', stalled: false } : s;
    case 'notPaid': {
      if (s.step !== 'buying') return s;
      const { plans, planId } = s;
      if (a.failure === 'cancelled') return { step: 'cancelled', plans, planId };
      if (a.failure === 'alreadyOwned' || a.failure === 'pending') return { step: 'unlocking', plans, planId, cause: a.failure, stalled: false };
      return { step: 'failed', plans, failure: shopFailure(a.failure) };
    }
    case 'stalled': return s.step === 'unlocking' ? { ...s, stalled: true } : s;
    case 'checkAgain': return s.step === 'unlocking' ? { ...s, stalled: false } : s;
    case 'unlocked': return s.step === 'unlocking' ? { step: 'done', planId: a.planId } : s;
    case 'close': return s.step === 'buying' ? s : IDLE;
  }
}
