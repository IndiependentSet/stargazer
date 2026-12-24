import type { ErrorCode } from '@revenuecat/purchases-js';
import type { BillingFailure } from './billingService';

/* The SDK's error codes that mean something to a player. Written out, and checked against the SDK by their types, because
   importing the enum itself would bring the whole SDK into the page. */
const CANCELLED: ErrorCode.UserCancelledError = 1;
const ALREADY_OWNED: ErrorCode.ProductAlreadyPurchasedError = 6;
/* what the web checkout throws for a declined card, whatever the code is called */
const DECLINED: ErrorCode.PaymentPendingError = 20;
/* "gave up asking whether the payment went through", and "lost the connection", which can be after it did */
const LOST: ErrorCode.UnknownError = 0;
const NETWORK: ErrorCode.NetworkError = 10;

const FAILURES: ReadonlyMap<unknown, BillingFailure> = new Map<unknown, BillingFailure>([
  [CANCELLED, 'cancelled'], [ALREADY_OWNED, 'alreadyOwned'], [DECLINED, 'declined'], [LOST, 'unknown'], [NETWORK, 'unknown'],
]);

/** How a checkout that had opened ended, from whatever the SDK threw (a `PurchasesError`, or anything at all: without a
    code there is no telling). */
export function failureOf(error: unknown): BillingFailure {
  const code = typeof error === 'object' && error !== null ? (error as { errorCode?: unknown }).errorCode : undefined;
  return typeof code === 'number' ? FAILURES.get(code) ?? 'failed' : 'unknown';
}
