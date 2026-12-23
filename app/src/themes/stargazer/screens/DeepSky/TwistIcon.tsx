import type { ReactNode } from 'react';
import type { Twist } from '../../../../domain/deepSky';
import { cx } from '../../kit/cx';
import styles from './DeepSky.module.css';

const ART: Record<Twist, ReactNode> = {
  /* a star in its ring, as the board draws a bright one */
  bright: <><circle cx="12" cy="12" r="9.5" /><circle cx="12" cy="12" r="4" className={styles.solid} /></>,
  /* two stars joined by an arc */
  twins: <><path d="M6 15C7 6 17 6 18 15" /><circle cx="5.5" cy="17" r="3.2" className={styles.solid} /><circle cx="18.5" cy="17" r="3.2" className={styles.solid} /></>,
  /* locked: a lit star stays lit */
  noUndo: <><rect x="5" y="11" width="14" height="9.5" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
};

/** A twist's sign: the same on the week's legend and on every stop that has it. Told apart by shape, not only colour. */
export const TwistIcon = ({ twist, size = 18 }: { twist: Twist; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className={cx(styles.twist, styles['twist-' + twist])} data-twist={twist} aria-hidden="true">{ART[twist]}</svg>
);
