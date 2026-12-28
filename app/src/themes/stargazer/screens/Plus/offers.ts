import type { Access, AccessKey, VoyageSource } from '../../../../domain/access';
import type { AccessState } from '../../../../game/hooks/useAccess';
import type { PurchaseState } from '../../../../game/state/purchaseReducer';

/* What an offer page is about and what it shows: pure, so every state can be tested without a shop. */

/** Why the offer opened, which is also where the player goes once it is theirs.
    night: a locked past night · archive: the past nights in general · rush: practice · profile: from Edit profile ·
    level: a locked voyage level or world · arrived: the flight has just reached the first world to buy */
export type Offer =
  | { key: 'plus'; why: 'night'; day: number }
  | { key: 'plus'; why: 'archive' | 'rush' | 'profile' }
  | { key: 'voyage'; why: 'level' | 'arrived' };

/** The part of the offer page to show.
    checking: who the player is, or what they own, isn't known yet · signIn: nobody can buy without an account ·
    unknown: the server could not say what they own, so nothing is sold · closed: nothing is for sale any more ·
    owned: it is theirs already (they have just signed in, say) · buy: the plans · unlocking: paid, or perhaps paid, waiting for
    the server · done: the server says it is theirs */
export type OfferStage = 'checking' | 'signIn' | 'unknown' | 'closed' | 'owned' | 'buy' | 'unlocking' | 'done';

export function offerStage(ready: boolean, signedIn: boolean, access: Pick<AccessState, 'status' | 'access'>, key: AccessKey, step: PurchaseState['step']): OfferStage {
  if (step === 'done' || step === 'unlocking') return step;
  if (step === 'buying') return 'buy';   // a checkout is open: nothing read meanwhile may take the page away from under it
  if (!ready) return 'checking';
  if (!signedIn) return 'signIn';
  if (access.status === 'loading') return 'checking';
  if (!access.access) return 'unknown';
  if (!access.access.paymentsOn) return 'closed';
  return access.access[key] ? 'owned' : 'buy';
}

/** Stargazer+ as a player who has it reads it. settling: past its end date and still open, the renewal is on its way. */
export type PlusState = { kind: 'none' } | { kind: 'forever' } | { kind: 'until' | 'settling'; until: string };

export function plusState(a: Access, now: number): PlusState {
  if (!a.plus) return { kind: 'none' };
  if (!a.plusUntil) return { kind: 'forever' };
  return { kind: Date.parse(a.plusUntil) > now ? 'until' : 'settling', until: a.plusUntil };
}

/** How the voyage is open: the player's own (and how they got it), only while Stargazer+ lasts, or not at all. */
export const voyageState = (a: Access): VoyageSource | 'plus' | 'none' => a.voyageSource ?? (a.voyage ? 'plus' : 'none');
