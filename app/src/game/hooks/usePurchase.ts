import { useCallback, useReducer, useRef } from 'react';
import { owns } from '../../domain/access';
import { billing, PLAN_KEY, type BillingService, type PlanId } from '../../services/billing';
import { IDLE, plansOnSale, purchaseReducer, type PurchaseAction, type PurchaseState } from '../state/purchaseReducer';
import type { AccessState } from './useAccess';

/** How long to wait before each time the server is asked whether a payment has arrived: about half a minute in all. */
export const UNLOCK_WAITS_MS: readonly number[] = [0, 2000, 4000, 8000, 15000];

const wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

export interface Purchase {
  state: PurchaseState;
  /** open the offer: only now is the shop's SDK downloaded and asked for its plans */
  open: () => void;
  buy: (planId: PlanId) => void;
  /** after a stalled unlock: ask the server again */
  checkAgain: () => void;
  /** put the offer away (not while the checkout is open) */
  close: () => void;
}

/* The state belongs to the player it happened to. */
interface Owned { userId: string | null; state: PurchaseState }
type OwnedAction = PurchaseAction & { userId: string };

/* Opening an offer takes it over for the player who opens it; anything else that is not about the player it holds is
   an answer that came too late, for somebody who has since signed out. */
function ownedReducer(s: Owned, { userId, ...a }: OwnedAction): Owned {
  if (s.userId !== userId) return a.type === 'open' ? { userId, state: purchaseReducer(IDLE, a) } : s;
  const state = purchaseReducer(s.state, a);
  return state === s.state ? s : { userId, state };
}

/* Buying, from opening the offer to the server saying it is unlocked. The shop's word is only ever "paid": `done` comes
   from the server, through `sync`. Every step carries the player it is about, so a checkout that ends after somebody
   else has signed in is neither shown to them nor synced as theirs; the payment is still the first player's (see
   services/billing/revenueCat.ts) and the server unlocks it for them. */
export function usePurchase(
  access: Pick<AccessState, 'sync'>, userId: string | null, email: string | null, service: BillingService = billing,
): Purchase {
  const [{ userId: owner, state: held }, dispatch] = useReducer(ownedReducer, { userId: null, state: IDLE });
  const state = owner === userId ? held : IDLE;
  const { sync } = access;
  /** whose checkout is open: a second tap must not open another */
  const buying = useRef<string | null>(null);

  const waitForUnlock = useCallback(async (who: string, planId: PlanId) => {
    for (const ms of UNLOCK_WAITS_MS) {
      if (ms) await wait(ms);
      const { access: now } = await sync(who);
      if (owns(now, PLAN_KEY[planId])) return dispatch({ type: 'unlocked', planId, userId: who });
    }
    dispatch({ type: 'stalled', userId: who });
  }, [sync]);

  const open = useCallback(() => {
    if (!userId) return;
    dispatch({ type: 'open', userId });
    void service.loadPlans(userId).then(res => dispatch(
      res.ok ? { type: 'loaded', plans: res.data, userId } : { type: 'notLoaded', failure: res.reason ?? 'failed', userId }));
  }, [userId, service]);

  const buy = useCallback((planId: PlanId) => {
    if (!userId || buying.current === userId || !plansOnSale(state)?.[planId]) return;
    buying.current = userId;
    dispatch({ type: 'buy', planId, userId });
    void service.purchase({ userId, planId, email }).then(res => {
      if (buying.current === userId) buying.current = null;
      dispatch(res.ok ? { type: 'paid', userId } : { type: 'notPaid', failure: res.reason ?? 'failed', userId });
      if (res.ok || res.reason === 'alreadyOwned' || res.reason === 'pending') return waitForUnlock(userId, planId);
    });
  }, [userId, email, service, state, waitForUnlock]);

  const checkAgain = useCallback(() => {
    if (!userId || state.step !== 'unlocking' || !state.stalled) return;
    dispatch({ type: 'checkAgain', userId });
    void waitForUnlock(userId, state.planId);
  }, [userId, state, waitForUnlock]);

  const close = useCallback(() => { if (userId) dispatch({ type: 'close', userId }); }, [userId]);

  return { state, open, buy, checkAgain, close };
}
