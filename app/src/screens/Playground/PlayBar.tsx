import { Info } from './Info';
import type { PlayStatus } from './play';
import styles from './Playground.module.css';

/** How the play-test is going: stars lit against par, lines still dark, the verdict. */
export function PlayBar({ status, showSol, onClear }: { status: PlayStatus; showSol: boolean; onClear: () => void }) {
  const { used, par, costed, open, cleared, overPar } = status;
  return (
    <div className={styles.playBar}>
      <span className={styles.toggle}>{costed ? 'Cost' : 'Lit'} <b>&nbsp;{used}&nbsp;</b> / par <b>&nbsp;{par}</b><Info k="play" /></span>
      <span>Dark lines <b>{open}</b></span>
      {cleared && <b className={overPar === 0 ? styles.good : styles.warn}>
        {overPar === 0 ? 'At par' : `Charted, ${overPar} over par`}</b>}
      {!cleared && used === 0 && !showSol && <span className={styles.muted}>tap a star to light it</span>}
      {!showSol && used > 0 && <button className={styles.link} onClick={onClear}>clear</button>}
    </div>
  );
}
