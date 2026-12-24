import type { Offering, Package, PricingPhase } from '@revenuecat/purchases-js';
import type { Plan, PlanId, Plans, TrialLength } from './billingService';

/** The voyage's package in the current offering: RevenueCat's own "lifetime" one, or a custom one with this name. */
export const VOYAGE_PACKAGE = 'voyage';

/* The parts of the SDK's types read here, so a test can write an offering by hand. */
type SoldPackage = Pick<Package, 'identifier'> & { product: Pick<Package['product'], 'price' | 'freeTrialPhase'> };
export type SoldOffering = { [K in 'monthly' | 'annual' | 'lifetime']: SoldPackage | null } & { packagesById: Record<string, SoldPackage> };

/** The package behind each plan, in the offering on sale. */
export function packagesOf<T extends SoldPackage>(o: { monthly: T | null; annual: T | null; lifetime: T | null; packagesById: Record<string, T> }): Record<PlanId, T | null> {
  return { monthly: o.monthly, yearly: o.annual, voyage: o.lifetime ?? o.packagesById[VOYAGE_PACKAGE] ?? null };
}

/* A trial is there only while this player may still take it: the shop leaves out offers they are not entitled to. */
const trialOf = (phase: Pick<PricingPhase, 'period'> | null): TrialLength | null =>
  (phase?.period ? { count: phase.period.number, unit: phase.period.unit } : null);

function planOf(id: PlanId, pkg: SoldPackage): Plan {
  const { price, freeTrialPhase } = pkg.product;
  return { id, price: price.formattedPrice, amountMicros: price.amountMicros, currency: price.currency, trial: trialOf(freeTrialPhase) };
}

/** What is on sale, as the screens read it. */
export function plansOf(offering: SoldOffering | Offering | null): Plans {
  if (!offering) return {};
  const plans: Plans = {};
  for (const [id, pkg] of Object.entries(packagesOf<SoldPackage>(offering)) as [PlanId, SoldPackage | null][]) {
    if (pkg) plans[id] = planOf(id, pkg);
  }
  return plans;
}
