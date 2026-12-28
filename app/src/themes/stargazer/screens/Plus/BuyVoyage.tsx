import type { Purchase } from '../../../../game/hooks/usePurchase';
import { usePoolPublished } from '../../../../game/hooks/usePoolPublished';
import { Button } from '../../kit/Button';
import { Fit, Split } from '../../kit/Layout';
import { Eyebrow, Note } from '../../kit/Page';
import { NO_SKIES } from '../../copy';
import { AheadPreview } from './AheadPreview';
import { CheckoutActions } from './CheckoutActions';
import { busyLabel, buyLabel, PLAN_MISSING, PLUS, voyageBlurb, voyageTitle } from './plusCopy';
import type { Offer } from './offers';
import { Legal, ShopNote, Title } from './parts';
import styles from './Plus.module.css';

interface Props {
  offer: Offer;
  freeUntil: number;
  purchase: Purchase;
  /** the same page, for Stargazer+ instead */
  onPlus: () => void;
  onLeave: () => void;
}

/* The rest of the voyage on its own: one payment, kept for good. Stargazer+ is the second choice here. */
export function BuyVoyage({ offer, freeUntil, purchase, onPlus, onLeave }: Props) {
  const { state } = purchase;
  const plans = 'plans' in state ? state.plans : null;
  const voyage = plans?.voyage;
  const pool = usePoolPublished('campaign');   // nothing to fly to yet is nothing to sell
  const buying = state.step === 'buying';
  const told = state.step === 'failed' && !!plans;   // a word on what went wrong takes the pitch's room
  return (
    <Split
      lead={<Fit><AheadPreview freeUntil={freeUntil} /></Fit>}
      after={<>
        <div className={styles.arrived}>
          {!told && <Eyebrow>{offer.why === 'arrived' ? 'Arrived' : `Levels ${freeUntil + 1} and on`}</Eyebrow>}
          <Title>{voyageTitle(offer, freeUntil)}</Title>
          {!told && <p className={styles.blurb}>{voyageBlurb(offer, freeUntil)}</p>}
        </div>
        <div className={styles.buy}>
          {pool === 'empty' ? <Note>{NO_SKIES}</Note> : <ShopNote state={state} onRetry={purchase.open} />}
          {plans && !voyage && pool !== 'empty' && <Note>{PLAN_MISSING.voyage}</Note>}
          {voyage && pool !== 'empty' && pool !== 'loading' && (
            <>
              <Button block disabled={buying} onClick={() => purchase.buy('voyage')}>{busyLabel(purchase.state) ?? buyLabel(voyage)}</Button>
              <p className={styles.fine}>One payment, yours to keep.</p>
            </>
          )}
          {plans && !buying && (plans.monthly || plans.yearly) && (
            <Button block kind="outline" size="md" onClick={onPlus}>Or get everything with {PLUS}</Button>
          )}
          <div className={styles.foot}><CheckoutActions purchase={purchase} onLeave={onLeave} /><Legal /></div>
        </div>
      </>} />
  );
}
