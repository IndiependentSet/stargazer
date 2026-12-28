import { useCallback, useEffect, useReducer, useRef } from 'react';
import { mayBuy, owns } from '../../domain/access';
import { billing, PLAN_KEY, type BillingService, type PlanId } from '../../services/billing';
import { ensureProfile } from '../../services/repositories/profiles';
import { withTimeout } from '../../services/result';
import { IDLE, mayStartOver, plansOnSale, purchaseReducer, type PurchaseAction, type PurchaseState } from '../state/purchaseReducer';
import type { AccessState } from './useAccess';

/** How long to wait before each time the server is asked whether a payment has arrived: about half a minute in all. */
export const UNLOCK_WAITS_MS: readonly number[] = [0, 2000, 4000, 8000, 15000];

/** Which of those have the server read the shop again (it takes ten a player every ten minutes); the others only read what
    the shop has told it meanwhile. */
export const SYNC_TURNS: readonly number[] = [0, 3];

/** How long the checkout waits for the account's profile before it doesn't open. */
export const PROFILE_TIMEOUT_MS = 8000;

const wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

export interface Purchase {
  state: PurchaseState;
  /** open the offer: only now is the shop's SDK downloaded and asked for its plans */
  open: () => void;
  buy: (planId: PlanId) => void;
  /** the way out of a checkout that has gone from the page without an answer (`buying`, phase `open`): the server is asked
      whether it was paid */
  leaveCheckout: () => void;
  /** after a stalled unlock: ask the server again */
  checkAgain: () => void;
  /** after a stalled unlock whose cause is `unknown`: back to the plans */
  startOver: () => void;
  /** put the offer away; a checkout, or a payment waiting to be confirmed, stays */
  close: () => void;
}

/* The state belongs to the player it happened to. */
interface Owned { userId: string | null; state: PurchaseState }
type OwnedAction = (PurchaseAction | { type: 'signedOut' }) & { userId: string };
const NOBODY: Owned = { userId: null, state: IDLE };

/* Opening an offer takes it over for the player who opens it, as does a late "paid" for the player signed in (`paidLate`
   makes sure of that); anything else that is not about the player it holds is
   an answer that came too late, for somebody who has since signed out. */
function ownedReducer(s: Owned, { userId, ...a }: OwnedAction): Owned {
  if (a.type === 'signedOut') return s.userId === userId ? NOBODY : s;
  if (s.userId !== userId) return a.type === 'open' || a.type === 'paidAfterAll' ? { userId, state: purchaseReducer(IDLE, a) } : s;
  const state = purchaseReducer(s.state, a);
  return state === s.state ? s : { userId, state };
}

/* Buying, from opening the offer to the server saying it is unlocked. The shop's word is never taken for more than it is:
   `done` comes only from the server, and since a checkout that ended badly may still have been paid (services/billing/
   billingService.ts), the server is asked after every one that opened, before anything is for sale again.
   One for the whole app (`useAppState`). A checkout and a wait each have a number, and what an older one answers is
   dropped; signing out forgets both. The payment is still the player's who made it (services/billing/revenueCat.ts), and
   the server unlocks it for them.
   The server's database can be behind the shop, so before a checkout opens the server reads the shop again (`sync`);
   when it can't, nothing is sold: a plain read, or a sync that failed, says nothing about a payment just made. */
export function usePurchase(
  access: Pick<AccessState, 'access' | 'refresh' | 'sync'>, userId: string | null, email: string | null,
  service: BillingService = billing, ensure: typeof ensureProfile = ensureProfile,
): Purchase {
  const [{ userId: owner, state: held }, dispatch] = useReducer(ownedReducer, NOBODY);
  const state = owner === userId ? held : IDLE;
  const { access: known, refresh, sync } = access;
  const checkout = useRef(0);
  const waiting = useRef(0);
  /** the state a purchase was last started from: a second tap before the next render finds it again */
  const tapped = useRef<PurchaseState | null>(null);

  /** what is on screen now, for an answer that comes late */
  const latest = useRef({ userId, state, known });
  useEffect(() => { latest.current = { userId, state, known }; });

  useEffect(() => () => {
    checkout.current++;
    waiting.current++;
    if (userId) dispatch({ type: 'signedOut', userId });
  }, [userId]);

  /* the server can say yes at any time: on coming back to the page, after its own word with the shop */
  const buying = state.step === 'buying' && state.phase !== 'starting';
  const awaited = buying || state.step === 'unlocking' ? state.planId : null;
  useEffect(() => {
    if (!userId || !awaited || !owns(known, PLAN_KEY[awaited])) return;
    waiting.current++;
    dispatch({ type: 'unlocked', planId: awaited, userId });
  }, [userId, awaited, known]);

  const waitForUnlock = useCallback(async (who: string, planId: PlanId) => {
    const mine = ++waiting.current;
    for (const [turn, ms] of UNLOCK_WAITS_MS.entries()) {
      if (ms) await wait(ms);
      if (mine !== waiting.current) return;
      const now = SYNC_TURNS.includes(turn) ? (await sync(who)).access : await refresh();
      if (mine !== waiting.current) return;
      if (owns(now, PLAN_KEY[planId])) return dispatch({ type: 'unlocked', planId, userId: who });
    }
    dispatch({ type: 'stalled', userId: who });
  }, [sync, refresh]);

  const open = useCallback(() => {
    if (!userId) return;
    dispatch({ type: 'open', userId });
    void service.loadPlans(userId).then(res => dispatch(
      res.ok ? { type: 'loaded', plans: res.data, userId } : { type: 'notLoaded', failure: res.reason ?? 'failed', userId }));
  }, [userId, service]);

  const paidLate = useCallback((who: string, planId: PlanId) => {
    const { userId: here, state: now, known: has } = latest.current;
    if (here !== who || owns(has, PLAN_KEY[planId])) return;
    dispatch({ type: 'paidAfterAll', planId, userId: who });
    if (now.step === 'unlocking' || now.step === 'done' || (now.step === 'buying' && now.phase !== 'starting')) return;
    checkout.current++;   // one that was about to open must not
    void waitForUnlock(who, planId);
  }, [waitForUnlock]);

  const run = useCallback(async (who: string, planId: PlanId) => {
    const mine = ++checkout.current;
    /* the server files a payment under the profile, so there has to be one, also for the sync that follows */
    const profile = await withTimeout(ensure({ id: who, email: email ?? undefined }), PROFILE_TIMEOUT_MS);
    if (mine !== checkout.current) return;
    if (!profile.ok) return dispatch({ type: 'notPaid', failure: 'failed', userId: who });
    const { synced, refusal, access: now } = await sync(who);
    if (mine !== checkout.current) return;
    if (!now) return dispatch({ type: 'notPaid', failure: 'failed', userId: who });
    const verdict = mayBuy(now, PLAN_KEY[planId]);
    if (verdict === 'open') return dispatch({ type: 'unlocked', planId: null, userId: who });
    if (verdict === 'closed') return dispatch({ type: 'notPaid', failure: 'unavailable', userId: who });

    if (!synced) return dispatch({ type: 'notPaid', failure: refusal === 'tooOften' ? refusal : 'failed', userId: who });

    dispatch({ type: 'phase', phase: 'open', userId: who });
    const res = await service.purchase({ userId: who, planId, email });
    if (mine !== checkout.current) {
      if (res.ok) paidLate(who, planId);
      return;
    }
    const failure = res.ok ? null : res.reason ?? 'failed';
    if (failure === null || failure === 'alreadyOwned' || failure === 'unknown') {
      dispatch(failure ? { type: 'notPaid', failure, userId: who } : { type: 'paid', userId: who });
      return waitForUnlock(who, planId);
    }
    if (failure !== 'unavailable') {
      dispatch({ type: 'phase', phase: 'checking', userId: who });
      const { synced: sure, access: after } = await sync(who);
      if (mine !== checkout.current) return;
      if (owns(after, PLAN_KEY[planId])) return dispatch({ type: 'unlocked', planId, userId: who });
      /* no answer is not a no; a declined card is one, from the shop itself */
      if (!sure && failure !== 'declined') return dispatch({ type: 'notPaid', failure: 'unchecked', userId: who });
    }
    dispatch({ type: 'notPaid', failure, userId: who });
  }, [email, service, ensure, sync, waitForUnlock, paidLate]);

  const buy = useCallback((planId: PlanId) => {
    if (!userId || tapped.current === state || !plansOnSale(state)?.[planId]) return;
    tapped.current = state;
    dispatch({ type: 'buy', planId, userId });
    void run(userId, planId);
  }, [userId, state, run]);

  const leaveCheckout = useCallback(() => {
    if (!userId || state.step !== 'buying' || state.phase !== 'open') return;
    checkout.current++;
    dispatch({ type: 'notPaid', failure: 'unknown', userId });
    void waitForUnlock(userId, state.planId);
  }, [userId, state, waitForUnlock]);

  const checkAgain = useCallback(() => {
    if (!userId || state.step !== 'unlocking' || !state.stalled) return;
    dispatch({ type: 'checkAgain', userId });
    void waitForUnlock(userId, state.planId);
  }, [userId, state, waitForUnlock]);

  const startOver = useCallback(() => {
    if (userId && mayStartOver(state)) dispatch({ type: 'startOver', userId });
  }, [userId, state]);

  const close = useCallback(() => { if (userId) dispatch({ type: 'close', userId }); }, [userId]);

  return { state, open, buy, leaveCheckout, checkAgain, startOver, close };
}
