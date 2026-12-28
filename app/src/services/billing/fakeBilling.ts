import { fail, ok } from '../result';
import type { BillingFailure, BillingService, Plans } from './billingService';

/* A shop with no RevenueCat behind it, for tests and for walking through the screens in a browser. `index.ts` only
   reaches for it in a dev or test build. It takes no money and unlocks nothing: the server (or a stand-in for it) still
   has to say what the player owns. The amounts are made up. */

const PLANS: Plans = {
  monthly: { id: 'monthly', price: '€3.00', amountMicros: 3_000_000, currency: 'EUR', trial: { count: 7, unit: 'day' } },
  yearly: { id: 'yearly', price: '€20.00', amountMicros: 20_000_000, currency: 'EUR', trial: { count: 7, unit: 'day' } },
  voyage: { id: 'voyage', price: '€5.00', amountMicros: 5_000_000, currency: 'EUR', trial: null },
};

const FAILURES: readonly string[] = ['cancelled', 'alreadyOwned', 'declined', 'unknown', 'unavailable', 'failed'] satisfies BillingFailure[];

/** `outcome` is how a purchase ends: one of the failures, 'never' for one that doesn't, or anything else for a payment
    that goes through.
    'unavailable' also leaves the shop with nothing on sale. */
export function createFakeBilling(outcome = 'paid', delayMs = 600): BillingService {
  const failure = FAILURES.includes(outcome) ? outcome as BillingFailure : null;
  const later = <T>(value: T) => new Promise<T>(resolve => { setTimeout(() => resolve(value), delayMs); });
  return {
    available: true,
    loadPlans: () => later(failure === 'unavailable' ? fail('fake: nothing is on sale', failure) : ok(PLANS)),
    purchase: () => (outcome === 'never' ? new Promise(() => {}) : later(failure ? fail('fake: ' + failure, failure) : ok(null))),
    manageUrl: () => later(ok('https://example.com/fake-subscription')),
  };
}
