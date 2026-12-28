import type { Purchase } from '../../../../game/hooks/usePurchase';
import { Button } from '../../kit/Button';
import styles from './Plus.module.css';

/** The way off an offer page. While a checkout is open, "Not now" would leave a payment nobody has asked about, so the
    way out is to have the server check it (the button is only in reach once the checkout has gone from the page). */
export function CheckoutActions({ purchase, onLeave }: { purchase: Purchase | null; onLeave: () => void }) {
  const state = purchase?.state;
  if (purchase && state?.step === 'buying') {
    return state.phase === 'open'
      ? <><p className={styles.fine}>Checkout gone from the page?</p><Button block kind="outline" size="md" onClick={purchase.leaveCheckout}>Check how it ended</Button></>
      : <p className={styles.fine} role="status">{state.phase === 'checking' ? 'Making sure how that ended. Nothing more to do here.' : 'Checking your account first.'}</p>;
  }
  return <Button block kind="ghost" size="md" onClick={onLeave}>Not now</Button>;
}
