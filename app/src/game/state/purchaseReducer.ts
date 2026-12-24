import type { BillingFailure, PlanId, Plans } from '../../services/billing';

/** Why an unlock is being waited for: the player has just paid, the shop says they already own it, or the shop lost track
    of the payment, so it may or may not have been taken (never tell them they have paid). */
export type UnlockCause = 'paid' | 'alreadyOwned' | 'unknown';

/** starting: making sure of what the player owns, just before · open: the checkout is over the page, or was and never
    answered · checking: it has closed unpaid, and the server is asked in case it was paid after all */
export type BuyingPhase = 'starting' | 'open' | 'checking';

/** idle: no offer open · loading: asking the shop for its plans · ready: the plans are here · buying: see `BuyingPhase` ·
    unlocking: paid, or possibly paid, but the server doesn't say so yet (`stalled`: it has been asked enough times, the
    player may ask again); it holds until the server says yes, whatever page is open · done: the server says it is theirs
    (`planId` null: it already was, and nothing was bought) · cancelled: the player closed the checkout · failed: `plans`
    are there when the purchase failed (declined: the payment was refused · tooOften:
    the shop has been asked too many times to be sure the player hasn't paid already, so the checkout stays shut for a few
    minutes · unchecked: the checkout closed, and whether it was paid could not be checked, so never say it wasn't: the next
    purchase checks first), null when the shop itself could not be opened */
export type PurchaseState =
  | { step: 'idle' }
  | { step: 'loading' }
  | { step: 'ready'; plans: Plans }
  | { step: 'buying'; plans: Plans; planId: PlanId; phase: BuyingPhase }
  | { step: 'unlocking'; plans: Plans; planId: PlanId; cause: UnlockCause; stalled: boolean }
  | { step: 'done'; planId: PlanId | null }
  | { step: 'cancelled'; plans: Plans; planId: PlanId }
  | { step: 'failed'; plans: Plans | null; failure: PurchaseFailure };

/** The server could not read the shop: before a checkout, or after one. */
type CheckFailure = 'tooOften' | 'unchecked';
export type PurchaseFailure = 'unavailable' | 'failed' | 'declined' | CheckFailure;

export type PurchaseAction =
  | { type: 'open' }
  | { type: 'loaded'; plans: Plans }
  | { type: 'notLoaded'; failure: BillingFailure }
  | { type: 'buy'; planId: PlanId }
  | { type: 'phase'; phase: BuyingPhase }
  | { type: 'paid' }
  | { type: 'paidAfterAll'; planId: PlanId }
  | { type: 'notPaid'; failure: BillingFailure | CheckFailure }
  | { type: 'stalled' }
  | { type: 'checkAgain' }
  | { type: 'startOver' }
  | { type: 'unlocked'; planId: PlanId | null }
  | { type: 'close' };

export const IDLE: PurchaseState = { step: 'idle' };

const shopFailure = (f: BillingFailure | CheckFailure): PurchaseFailure =>
  (f === 'cancelled' || f === 'alreadyOwned' || f === 'unknown' ? 'failed' : f);

/** The plans that can be bought from here: with an offer on screen and no payment under way. */
export const plansOnSale = (s: PurchaseState): Plans | null =>
  (s.step === 'ready' || s.step === 'cancelled' || s.step === 'failed' ? s.plans : null);

/** Money is on its way or may have been taken: neither opening the offer again nor closing it may forget that. */
const committed = (s: PurchaseState) => s.step === 'buying' || s.step === 'unlocking';

/** Only when nobody knows whether the player paid, and the server has said no several times, may they buy again. */
export const mayStartOver = (s: PurchaseState): boolean => s.step === 'unlocking' && s.stalled && s.cause === 'unknown';

export function purchaseReducer(s: PurchaseState, a: PurchaseAction): PurchaseState {
  switch (a.type) {
    case 'open': return committed(s) ? s : { step: 'loading' };
    case 'loaded': return s.step === 'loading' ? { step: 'ready', plans: a.plans } : s;
    case 'notLoaded': return s.step === 'loading' ? { step: 'failed', plans: null, failure: shopFailure(a.failure) } : s;
    case 'buy': {
      const plans = plansOnSale(s);
      return plans?.[a.planId] ? { step: 'buying', plans, planId: a.planId, phase: 'starting' } : s;
    }
    case 'phase': return s.step === 'buying' ? { ...s, phase: a.phase } : s;
    /* the shop's answer, come after the player stopped waiting for it, whatever they are looking at now. Only another
       checkout already open is left alone: the server is asked when that one ends */
    case 'paidAfterAll':
      if (s.step === 'unlocking') return s.planId === a.planId ? { ...s, cause: 'paid' } : s;
      if (s.step === 'done' || (s.step === 'buying' && s.phase !== 'starting')) return s;
      return { step: 'unlocking', plans: ('plans' in s && s.plans) || {}, planId: a.planId, cause: 'paid', stalled: false };
    case 'paid': return s.step === 'buying' ? { step: 'unlocking', plans: s.plans, planId: s.planId, cause: 'paid', stalled: false } : s;
    case 'notPaid': {
      if (s.step !== 'buying') return s;
      const { plans, planId } = s;
      if (a.failure === 'cancelled') return { step: 'cancelled', plans, planId };
      if (a.failure === 'alreadyOwned' || a.failure === 'unknown') return { step: 'unlocking', plans, planId, cause: a.failure, stalled: false };
      return { step: 'failed', plans, failure: shopFailure(a.failure) };
    }
    case 'stalled': return s.step === 'unlocking' ? { ...s, stalled: true } : s;
    case 'checkAgain': return s.step === 'unlocking' ? { ...s, stalled: false } : s;
    case 'startOver': return s.step === 'unlocking' && mayStartOver(s) ? { step: 'ready', plans: s.plans } : s;
    case 'unlocked': return committed(s) ? { step: 'done', planId: a.planId } : s;
    case 'close': return committed(s) ? s : IDLE;
  }
}
