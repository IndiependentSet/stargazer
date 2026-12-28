import { SURVIVAL_LIMIT_MS, formatClock, type RunSummary } from '../../../../domain/survival';
import { cx } from '../../kit/cx';
import { CloseIcon } from '../../kit/icons';
import styles from './Rush.module.css';

/** the ring turns urgent for the last half minute */
const LOW_MS = 30_000;
const RING = 264;   // the ring's circumference, 2π × 42

/** Over a run's board: the clock until dawn and the skies so far. A practice run says so all the way through. */
export function RushTop({ remainingMs, summary, best, practice, onQuit }: { remainingMs: number; summary: RunSummary; best: RunSummary | null; practice: boolean; onQuit: () => void }) {
  const left = Math.max(0, remainingMs) / SURVIVAL_LIMIT_MS;
  return (
    <>
      <div className={styles.top}>
        <button className={styles.icon} aria-label="Quit" onClick={onQuit}><CloseIcon /></button>
        <div className={styles.title}>{practice ? 'Practice · off the board' : 'Meteor Rush'}</div>
        <div className={styles.spacer} />
      </div>
      <div className={styles.hud}>
        <div className={styles.ring}>
          <svg viewBox="0 0 100 100" width="96" height="96" aria-hidden="true">
            <circle cx="50" cy="50" r="42" className={styles.ringTrack} />
            <circle cx="50" cy="50" r="42" className={cx(styles.ringFill, remainingMs <= LOW_MS && styles.ringLow)}
              strokeDasharray={RING} strokeDashoffset={RING * (1 - left)} />
          </svg>
          <div className={styles.clock} role="timer" aria-label="time until dawn">{formatClock(remainingMs)}</div>
        </div>
        <div className={styles.tally}>
          <div className={styles.skies}>{summary.sites} <span>{summary.sites === 1 ? 'sky' : 'skies'}</span></div>
          <div className={styles.chips}>
            <span className={styles.chipMars}>×{summary.perfect} at par</span>
            {best && best.sites > 0 && <span className={styles.chip}>Best {best.sites}</span>}
          </div>
        </div>
      </div>
    </>
  );
}
