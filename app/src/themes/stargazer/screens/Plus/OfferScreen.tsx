import { useEffect, useState } from 'react';
import { PAYMENTS_OFF, type AccessKey } from '../../../../domain/access';
import type { AccessState } from '../../../../game/hooks/useAccess';
import type { Purchase } from '../../../../game/hooks/usePurchase';
import type { AuthState } from '../../../../services/auth/authContext';
import { PLAN_KEY } from '../../../../services/billing';
import { Button } from '../../kit/Button';
import type { DeskDest } from '../../kit/DeskHeader';
import { DeskPage } from '../../kit/DeskPage';
import { Scroll } from '../../kit/Layout';
import { Note, TopBar } from '../../kit/Page';
import { SignIn } from '../Observatory/SignIn';
import { Unlocking, Welcome } from './AfterPaying';
import { BuyPlus } from './BuyPlus';
import { BuyVoyage } from './BuyVoyage';
import { OFFER_PARAM, offerToParam } from './offerLink';
import { offerStage, type Offer } from './offers';
import { nextLabel } from './plusCopy';
import styles from './Plus.module.css';

interface Props {
  offer: Offer;
  auth: Pick<AuthState, 'ready' | 'userId'>;
  access: AccessState;
  purchase: Purchase;
  /** the nights the archive holds; null while it isn't known */
  days: ReadonlySet<number> | null;
  onBack: () => void;
  /** it is theirs: on to what they came for */
  onDone: () => void;
}

const ACTIVE: Record<Offer['why'], DeskDest> = { night: 'me', archive: 'me', profile: 'me', rush: 'rush', level: 'voyage', arrived: 'voyage' };

/* The offer page: Stargazer+, or the voyage on its own. A signed-out visitor signs in here and the same offer carries
   on. Nothing on it unlocks anything: `done` is the server's word (usePurchase). */
export function OfferScreen({ offer, auth, access, purchase, days, onBack, onDone }: Props) {
  const [chosen, setKey] = useState<AccessKey>(offer.key);
  const [signingIn, setSigningIn] = useState(false);
  const { state, open, close } = purchase;
  const key = state.step === 'buying' ? PLAN_KEY[state.planId] : chosen;   // a checkout left open belongs to its own page
  const stage = offerStage(auth.ready, !!auth.userId, access, key, state.step);
  const freeUntil = (access.access ?? PAYMENTS_OFF).voyageFreeUntil;
  useEffect(() => { if (stage === 'buy' && state.step === 'idle') open(); }, [stage, state.step, open]);

  /* a payment on its way is kept: coming back finds it here, and it unlocks without the page */
  const leave = () => { close(); onBack(); };
  /* what was waiting may be another plan than this offer's: then the offer is next, as it was */
  const opened = !!access.access?.[offer.key];
  const done = () => { close(); if (opened) onDone(); else setKey(offer.key); };
  const back = () => (key !== offer.key && stage === 'buy' ? setKey(offer.key) : signingIn && stage === 'signIn' ? setSigningIn(false) : leave());

  const body = () => {
    switch (stage) {
      case 'checking': return <Note>Checking what’s open to you…</Note>;
      case 'unknown': return <><Note tone="error">Couldn’t check what’s open to you, so nothing is for sale yet.</Note><Button block onClick={() => void access.refresh()}>Try again</Button></>;
      case 'closed': return <><Note>Nothing is for sale right now.</Note><Button block onClick={leave}>Back</Button></>;
      case 'signIn': return signingIn
        ? <Scroll><Note>You need an account to buy. Open the email link in this browser and this page carries on by itself.</Note><SignIn returnTo={{ [OFFER_PARAM]: offerToParam(offer) }} /></Scroll>
        : <BuyPlus offer={offer} freeUntil={freeUntil} ownsVoyage={!!access.access?.voyageSource} days={days} purchase={null} onSignIn={() => setSigningIn(true)} onLeave={leave} />;
      case 'unlocking': return state.step === 'unlocking' && <Unlocking state={state} onCheck={purchase.checkAgain} onStartOver={purchase.startOver} onLeave={leave} />;
      case 'owned': case 'done':
        return <Welcome days={days} planId={state.step === 'done' ? state.planId : null} access={access.access} freeUntil={freeUntil} next={opened ? nextLabel(offer, freeUntil) : 'Go on'} onNext={done} />;
      case 'buy': return key === 'voyage'
        ? <BuyVoyage offer={offer} freeUntil={freeUntil} purchase={purchase} onPlus={() => setKey('plus')} onLeave={leave} />
        : <BuyPlus offer={offer} freeUntil={freeUntil} ownsVoyage={!!access.access?.voyageSource} days={days} purchase={purchase} onSignIn={() => {}} onLeave={leave} />;
    }
  };

  return (
    <DeskPage active={ACTIVE[offer.why]} tone="result" className={styles.page}>
      {stage !== 'done' && stage !== 'owned' && <TopBar onBack={state.step === 'buying' ? undefined : back} title={signingIn && stage === 'signIn' ? 'Sign in first' : undefined} small />}
      {body()}
    </DeskPage>
  );
}
