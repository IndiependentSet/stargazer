import { useState } from 'react';
import type { Purchase } from '../../../../game/hooks/usePurchase';
import type { PlanId } from '../../../../services/billing';
import { Button } from '../../kit/Button';
import { Split } from '../../kit/Layout';
import { Eyebrow, Note } from '../../kit/Page';
import { CheckoutActions } from './CheckoutActions';
import { busyLabel, offerEyebrow, buyLabel, buyTerms, PLAN_MISSING, PLUS, plusFeatures } from './plusCopy';
import type { Offer } from './offers';
import { Features, Legal, ShopNote, Title } from './parts';
import { PlanPicker } from './PlanPicker';
import styles from './Plus.module.css';

interface Props {
  offer: Offer;
  freeUntil: number;
  ownsVoyage: boolean;
  /** the nights the archive holds; null while it isn't known */
  days: ReadonlySet<number> | null;
  /** null for a signed-out visitor: what it opens, and the way to sign in instead of the plans */
  purchase: Purchase | null;
  onSignIn: () => void;
  onLeave: () => void;
}

/* Stargazer+: what it opens, the two plans the shop has, and one button. */
export function BuyPlus({ offer, freeUntil, ownsVoyage, days, purchase, onSignIn, onLeave }: Props) {
  const [picked, setPicked] = useState<PlanId>('yearly');
  const state = purchase?.state ?? null;
  const plans = state && 'plans' in state ? state.plans : null;
  const plan = plans && (plans[picked] ?? plans.yearly ?? plans.monthly);
  const buying = state?.step === 'buying';
  const features = plusFeatures(freeUntil, ownsVoyage, days);
  const told = purchase && state?.step === 'failed' && !!plans;   // a word on what went wrong takes the room of the small print
  return (
    <Split
      lead={
        <div className={styles.pitch}>
          <Eyebrow>{offerEyebrow(offer)}</Eyebrow>
          <Title>{PLUS}</Title>
          <Features items={told ? features.map(f => ({ title: f.title })) : features} />
          {told && <ShopNote state={state} onRetry={purchase.open} />}
        </div>
      }
      after={
        <div className={styles.buy}>
          {state && purchase && !told && <ShopNote state={state} onRetry={purchase.open} />}
          {plans && !plan && <Note>{PLAN_MISSING.plus}</Note>}
          {purchase && plans && plan && (
            <>
              <PlanPicker plans={plans} value={plan.id} onChange={setPicked} disabled={buying} />
              <Button block disabled={buying} onClick={() => purchase.buy(plan.id)}>{busyLabel(purchase.state) ?? buyLabel(plan)}</Button>
              <p className={styles.fine}>{buyTerms(plan)}</p>
            </>
          )}
          {!purchase && (
            <>
              <Button block onClick={onSignIn}>Sign in to see the plans</Button>
              <p className={styles.fine}>It’s kept with your account, so it follows you to any device. Tonight stays free.</p>
            </>
          )}
          <div className={styles.foot}><CheckoutActions purchase={purchase} onLeave={onLeave} /><Legal /></div>
        </div>
      } />
  );
}
