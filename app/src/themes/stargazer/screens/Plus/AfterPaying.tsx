import { useState } from 'react';
import type { Access } from '../../../../domain/access';
import { mayStartOver, type PurchaseState } from '../../../../game/state/purchaseReducer';
import type { PlanId } from '../../../../services/billing';
import { Button } from '../../kit/Button';
import { MiniStar } from '../../kit/MiniStar';
import { Moon } from '../../kit/Moon';
import { supportLink } from './legal';
import { Features, Help, Title } from './parts';
import { plusLine, plusFeatures, unlockText, welcomeTitle } from './plusCopy';
import styles from './Plus.module.css';

const FULL = { day: 0, charted: 7, perfect: 7 };

/** Paid, or perhaps paid, and the server hasn't said so yet. Once it has been asked enough times the player can ask again, or leave: the
    unlock carries on without the page. */
export function Unlocking({ state, onCheck, onStartOver, onLeave }: { state: Extract<PurchaseState, { step: 'unlocking' }>; onCheck: () => void; onStartOver: () => void; onLeave: () => void }) {
  const { title, text } = unlockText(state.cause, state.stalled);
  return (
    <div className={styles.after}>
      <div className={state.stalled ? styles.stars : styles.starsBusy} aria-hidden="true"><MiniStar state="over" /><MiniStar state="par" size={44} /><MiniStar state="over" /></div>
      <Title focus>{title}</Title>
      <p className={styles.blurb} role="status">{text}</p>
      {state.stalled && supportLink() && <p className={styles.fine}>Still waiting after a while? <Help /></p>}
      <div className={styles.buy}>
        {state.stalled && <Button block onClick={onCheck}>Check again</Button>}
        {mayStartOver(state) && <Button block kind="outline" size="md" onClick={onStartOver}>Back to the plans</Button>}
        <Button block kind="ghost" size="md" onClick={onLeave}>Keep playing</Button>
      </div>
    </div>
  );
}

/** It is theirs. `access` says until when; `planId` null for someone who turned out to own it already. */
export function Welcome({ planId, access, freeUntil, days, next, onNext }: { planId: PlanId | null; access: Access | null; freeUntil: number; days: ReadonlySet<number> | null; next: string; onNext: () => void }) {
  const [now] = useState(Date.now);
  const features = plusFeatures(freeUntil, !!access?.voyageSource, days);
  const plus = planId ? planId !== 'voyage' : !!access?.plus;
  return (
    <div className={styles.after}>
      <span aria-hidden="true"><Moon night={FULL} size={72} /></span>
      <Title focus>{planId ? welcomeTitle(planId) : 'This is already open to you'}</Title>
      <p className={styles.blurb}>{plus && access?.plus ? plusLine(access, now) : `Levels ${freeUntil + 1} and on are open, for good.`}</p>
      {plus && <Features items={features.map(f => ({ title: f.title }))} />}
      <div className={styles.buy}><Button block onClick={onNext}>{next}</Button></div>
    </div>
  );
}
