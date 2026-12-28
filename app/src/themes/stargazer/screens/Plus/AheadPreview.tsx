import { CHAPTERS } from '../../../../domain/campaign';
import type { SkyFigure } from '../../../../domain/types';
import { Figure } from '../../kit/Figure';
import { Planet } from '../../kit/Planet';
import { planetOf } from '../../copy';
import { firstPaidWorld } from './plusCopy';
import styles from './Plus.module.css';

/** A sky drawn by hand for this page, to show how big they get. It is no level of the game: the real ones ahead stay on
    the server until they are open. */
const AHEAD: SkyFigure = {
  nodes: [
    { c: 0, r: 1 }, { c: 1, r: 0 }, { c: 2, r: 1 }, { c: 3, r: 0 }, { c: 4, r: 1 }, { c: 5, r: 0 }, { c: 6, r: 1 },
    { c: 0, r: 3 }, { c: 1, r: 2 }, { c: 2, r: 3 }, { c: 3, r: 2 }, { c: 4, r: 3 }, { c: 5, r: 2 }, { c: 6, r: 3 },
    { c: 1, r: 4 }, { c: 3, r: 4 }, { c: 5, r: 4 }, { c: 2, r: 5 }, { c: 4, r: 5 },
  ],
  edges: [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [0, 8], [2, 8], [2, 10], [4, 10], [4, 12], [6, 12], [7, 8], [8, 9], [9, 10],
    [10, 11], [11, 12], [12, 13], [7, 14], [9, 14], [9, 15], [11, 15], [11, 16], [13, 16], [14, 17], [15, 17], [15, 18], [16, 18],
  ],
};
const LIT = [2, 8, 4];

/** What comes after the free levels, as a picture: the worlds still to fly to over one of their bigger skies. */
export function AheadPreview({ freeUntil }: { freeUntil: number }) {
  const worlds = CHAPTERS.slice(firstPaidWorld(freeUntil).index);
  return (
    <div className={styles.ahead} role="img" aria-label={`Ahead: ${worlds.map(w => planetOf(w.index).name).join(', ')}, with bigger skies`}>
      <Figure figure={AHEAD} mode="lit" lit={LIT} className={styles.aheadSky} />
      <div className={styles.aheadWorlds}>{worlds.map(w => <Planet key={w.index} art={planetOf(w.index).art} className={styles.aheadWorld} />)}</div>
    </div>
  );
}
