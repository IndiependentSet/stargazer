import { useEffect, useRef, type ReactNode } from 'react';
import type { PurchaseState } from '../../../../game/state/purchaseReducer';
import { Button } from '../../kit/Button';
import { Icon } from '../../kit/icons';
import { Note } from '../../kit/Page';
import { legalLinks, supportLink } from './legal';
import { CANCELLED, PAYMENT_FAILED, SHOP_FAILED } from './plusCopy';
import styles from './Plus.module.css';

/** The page's heading. `focus` moves the reader to it when the page changes under them (paid, unlocked). */
export function Title({ children, focus = false }: { children: ReactNode; focus?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) ref.current?.focus(); }, [focus]);
  return <h1 ref={ref} tabIndex={-1} className={styles.title}>{children}</h1>;
}

export const Features = ({ items }: { items: { title: string; text?: string }[] }) => (
  <ul className={styles.features}>
    {items.map(f => (
      <li key={f.title}>
        <span className={styles.check}><Icon size={14}><path d="M20 6 9 17l-5-5" /></Icon></span>
        <span className={styles.featureText}><b>{f.title}</b>{f.text && <span>{f.text}</span>}</span>
      </li>
    ))}
  </ul>
);

/** Where to ask about a payment, only when this build knows. */
export function Help() {
  const href = supportLink();
  return href && <a className={styles.help} href={href} target="_blank" rel="noreferrer">Get help with a payment</a>;
}

/** What the shop has to say above its button: it is being asked, it couldn't be, or how the last try ended. */
export function ShopNote({ state, onRetry }: { state: PurchaseState; onRetry: () => void }) {
  if (state.step === 'loading' || state.step === 'idle') return <Note>Asking the shop for today’s prices…</Note>;
  if (state.step === 'cancelled') return <Note>{CANCELLED}</Note>;
  if (state.step !== 'failed') return null;
  if (state.plans) return <Note tone="error">{PAYMENT_FAILED[state.failure]}{state.failure === 'unchecked' && <> <Help /></>}</Note>;
  return (
    <>
      <Note tone="error">{SHOP_FAILED[state.failure]}</Note>
      {state.failure !== 'unavailable' && <Button block kind="outline" size="md" onClick={onRetry}>Try again</Button>}
    </>
  );
}

/** Terms and privacy, only when this build knows where they are. */
export function Legal() {
  const links = legalLinks();
  if (!links.length) return null;
  return <div className={styles.legal}>{links.map(l => <a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>)}</div>;
}
