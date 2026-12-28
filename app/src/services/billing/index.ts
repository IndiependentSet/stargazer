import type { BillingService } from './billingService';
import { createFakeBilling } from './fakeBilling';
import { createRevenueCat } from './revenueCat';

export { PLAN_KEY } from './billingService';
export type { BillingFailure, BillingResult, BillingService, Plan, PlanId, Plans, PurchaseOrder, TrialLength } from './billingService';

const FAKE = 'fake';

/** `?billing=fake`, or `?billing=fake:cancelled` to say how a purchase ends (see fakeBilling.ts). */
export function fakeOutcome(search: string): string | null {
  const [name, outcome] = (new URLSearchParams(search).get('billing') ?? '').split(':');
  return name === FAKE ? outcome || 'paid' : null;
}

/* `import.meta.env.DEV` is the constant `false` in a production build, so the bundler drops this branch and the fake
   shop with it: no address can turn it on there. */
function devFake(): BillingService | null {
  if (!import.meta.env.DEV) return null;
  const outcome = fakeOutcome(window.location.search);
  return outcome === null ? null : createFakeBilling(outcome);
}

/** The shop this build sells through. */
export const billing: BillingService = devFake() ?? createRevenueCat(import.meta.env.VITE_REVENUECAT_API_KEY as string | undefined);
