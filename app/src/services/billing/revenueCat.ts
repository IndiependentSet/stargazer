import type { Purchases } from '@revenuecat/purchases-js';
import { logger } from '../logger';
import { fail, ok } from '../result';
import { failureOf } from './billingErrors';
import type { BillingFailure, BillingResult, BillingService } from './billingService';
import { packagesOf, plansOf } from './plans';

/** The SDK's own analytics and campaign tracking are on by default; the game sends neither. */
const QUIET = { collectAnalyticsEvents: false, autoCollectUTMAsMetadata: false };

/** The part of the SDK this service uses. */
export type Shop = Pick<Purchases, 'getOfferings' | 'purchase' | 'getCustomerInfo' | 'close'>;
export interface Sdk { Purchases: { configure(config: { apiKey: string; appUserId: string; flags: typeof QUIET }): Shop } }

/* About 330 KB compressed: a chunk of its own, asked for only when an offer (or the subscription page) opens. */
const loadSdk = (): Promise<Sdk> => import('@revenuecat/purchases-js');

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const nothingToSell = (error: string): { ok: false; error: string; reason?: BillingFailure } => fail(error, 'unavailable');

/* RevenueCat Web Billing. Each player gets an SDK instance of their own, configured with their id, rather than one whose
   user is changed under it: the SDK reads its user late in `purchase`, so changing it while a checkout is opening would
   put one player's payment on another's account. A checkout stays with the instance, and so the player, it began with. */
export function createRevenueCat(apiKey: string | undefined, load: () => Promise<Sdk> = loadSdk): BillingService {
  let current: { userId: string; shop: Shop } | null = null;

  async function shopFor(key: string, userId: string): Promise<Shop> {
    const { Purchases } = await load();
    if (current?.userId !== userId) {
      current?.shop.close();
      current = null;   // so a failed configure doesn't leave the last player's shop open
      current = { userId, shop: Purchases.configure({ apiKey: key, appUserId: userId, flags: QUIET }) };
    }
    return current.shop;
  }

  async function ask<T>(scope: string, userId: string, question: (shop: Shop) => Promise<BillingResult<T>>): Promise<BillingResult<T>> {
    if (!apiKey) return nothingToSell('no billing key');
    if (!userId) return fail('nobody is signed in', 'failed');
    try {
      return await question(await shopFor(apiKey, userId));
    } catch (e) {
      logger.error(scope, e);
      return fail(message(e), 'failed');
    }
  }

  return {
    available: !!apiKey,
    loadPlans: userId => ask('loadPlans', userId, async shop => {
      const plans = plansOf((await shop.getOfferings()).current);
      return Object.keys(plans).length ? ok(plans) : nothingToSell('nothing is on sale');
    }),
    purchase: ({ userId, planId, email }) => ask('purchase', userId, async shop => {
      const offering = (await shop.getOfferings()).current;
      const rcPackage = offering && packagesOf(offering)[planId];
      if (!rcPackage) return nothingToSell('not on sale: ' + planId);
      /* what the SDK says the player now owns is left unread on purpose: the server decides */
      try {
        await shop.purchase({ rcPackage, customerEmail: email ?? undefined });
        return ok(null);
      } catch (e) {
        const reason = failureOf(e);
        if (reason === 'failed' || reason === 'unknown') logger.error('purchase', e);
        return fail(message(e), reason);
      }
    }),
    manageUrl: userId => ask('manageUrl', userId, async shop => ok((await shop.getCustomerInfo()).managementURL)),
  };
}
