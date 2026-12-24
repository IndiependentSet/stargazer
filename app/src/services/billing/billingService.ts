import type { AccessKey, Money } from '../../domain/access';
import type { Result } from '../result';

/** What is sold. Which package of the shop each one is, is in `plans.ts`. */
export type PlanId = 'monthly' | 'yearly' | 'voyage';

/** What owning a plan opens. */
export const PLAN_KEY: Record<PlanId, AccessKey> = { monthly: 'plus', yearly: 'plus', voyage: 'voyage' };

export interface TrialLength { count: number; unit: 'day' | 'week' | 'month' | 'year' }

export interface Plan extends Money {
  id: PlanId;
  /** the price as the shop writes it, currency included */
  price: string;
  /** a free trial this player may still take; null when there is none */
  trial: TrialLength | null;
}

/** The plans on sale now; one the shop doesn't have is left out. */
export type Plans = Partial<Record<PlanId, Plan>>;

/** cancelled: the checkout was closed · alreadyOwned: the shop says they have it · declined: the payment was refused ·
    unknown: the checkout was open and the shop lost track of it, so they may have paid · unavailable: nothing can be sold
    here (no key, no offering, no such plan) · failed: anything else.
    None of them proves that no money moved ("cancelled" is also what Back on the "you have paid" page gives): once a
    checkout has been open, ask the server before selling again. */
export type BillingFailure = 'cancelled' | 'alreadyOwned' | 'declined' | 'unknown' | 'unavailable' | 'failed';
export type BillingResult<T> = Result<T, BillingFailure>;

export interface PurchaseOrder {
  /** the Supabase user id: the shop knows a player by nothing else, and never as an anonymous one */
  userId: string;
  planId: PlanId;
  /** pre-fills the checkout; it leaves the app only here, once the player has chosen to buy */
  email: string | null;
}

/** The shop. It sells and it states prices; it never says what is unlocked — that is the server's (`useAccess`). */
export interface BillingService {
  /** false when nothing can be sold in this build: show no offer */
  available: boolean;
  loadPlans(userId: string): Promise<BillingResult<Plans>>;
  /** Opens the checkout over the page. `ok` means paid, not unlocked. It may never settle, even once paid: the SDK loses
      its answer when the request it makes after a payment fails. Never leave a player with nothing but this to wait for. */
  purchase(order: PurchaseOrder): Promise<BillingResult<null>>;
  /** Where the player manages their subscription; null when they have none. */
  manageUrl(userId: string): Promise<BillingResult<string | null>>;
}
