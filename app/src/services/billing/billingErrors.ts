import type { ErrorCode } from '@revenuecat/purchases-js';
import type { BillingFailure } from './billingService';

/* The SDK's error codes that mean something to a player. Written out, and checked against the SDK by their types, because
   importing the enum itself would bring the whole SDK into the page. */
const CANCELLED: ErrorCode.UserCancelledError = 1;
const ALREADY_OWNED: ErrorCode.ProductAlreadyPurchasedError = 6;
const PENDING: ErrorCode.PaymentPendingError = 20;

const FAILURES: ReadonlyMap<unknown, BillingFailure> = new Map<unknown, BillingFailure>([
  [CANCELLED, 'cancelled'], [ALREADY_OWNED, 'alreadyOwned'], [PENDING, 'pending'],
]);

/** What went wrong, from whatever the SDK threw (a `PurchasesError`, or anything at all). */
export function failureOf(error: unknown): BillingFailure {
  const code = typeof error === 'object' && error !== null ? (error as { errorCode?: unknown }).errorCode : undefined;
  return FAILURES.get(code) ?? 'failed';
}
