import { ENVIRONMENTS } from './billing.ts';
import type { Database } from './database.ts';
import type { Deps } from './deps.ts';
import { fetchCustomerState } from './revenuecat.ts';

/** `deleted`: the account is gone, there is nothing left to do. `no_profile`: the account is there but its profile
    isn't yet, so there is nowhere to store a purchase: to be tried again. */
export type RefreshResult = 'applied' | 'deleted' | 'no_profile';

/** Reads a player's state from RevenueCat and stores it whole, both environments, so what is gone disappears. Nothing
    is written unless RevenueCat gave a complete answer, and it is only asked about players we have: asking about
    anyone else would create them there. */
export async function refreshUser(deps: Deps, db: Database, key: string, user: string): Promise<RefreshResult> {
  const withoutProfile = async () => (await db.accountExists(user) ? 'no_profile' : 'deleted');
  if (!await db.profileExists(user)) return withoutProfile();
  // before asking: of two refreshes at once, the one that asked last must win, whichever writes last
  const fetchedAt = deps.now();
  const state = await fetchCustomerState(deps, key, user);
  for (const environment of ENVIRONMENTS) {
    if (!await db.applyEntitlements(user, environment, state[environment], fetchedAt)) return withoutProfile();
  }
  return 'applied';
}
