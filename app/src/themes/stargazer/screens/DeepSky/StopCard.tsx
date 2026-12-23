import type { DeepSkyStop, StarKind } from '../../../../domain/deepSky';
import { cx } from '../../kit/cx';
import { Planet } from '../../kit/Planet';
import { TwistIcon } from './TwistIcon';
import { WEEKDAYS, starsText, stopArt, stopDetail, stopTitle } from './deepSkyCopy';
import styles from './DeepSky.module.css';

interface Props { stop: DeepSkyStop; today: boolean; onOpen: (stop: DeepSkyStop) => void }

const label = (stop: DeepSkyStop, today: boolean) => `${stopTitle(stop)}${today ? ', today' : ''}. ${stopDetail(stop)}`;

const Twists = ({ stop }: { stop: DeepSkyStop }) => <span className={styles.twists}>{stop.twists.map(t => <TwistIcon key={t} twist={t} />)}</span>;

/** One planet of the week: its day, the planet, its nickname, the signs of its twists and how big its skies are. */
export const PlanetCard = ({ stop, today, onOpen }: Props) => (
  <button className={cx(styles.card, today && styles.today)} aria-label={label(stop, today)} onClick={() => onOpen(stop)}>
    <span className={styles.day}>{today ? 'Today' : WEEKDAYS[stop.weekday]}</span>
    <span className={styles.world}><Planet art={stopArt(stop)} className={styles.globe} /></span>
    <span className={styles.nickname}>{stop.nickname}</span>
    <Twists stop={stop} />
    <span className={styles.size}>{starsText(stop)}</span>
  </button>
);

/** The Heart, the week's finale: a wide card lit by the system's own star. `name`: what the player called it. */
export const HeartCard = ({ stop, star, name, today, onOpen }: Props & { star: StarKind; name?: string | null }) => (
  <button className={cx(styles.card, styles.heartCard, styles['star-' + star], today && styles.today)}
    aria-label={label(stop, today) + (name ? `. You named it ${name}` : '')} onClick={() => onOpen(stop)}>
    <span className={styles.sun} aria-hidden="true" />
    <span className={styles.heartText}>
      <span className={styles.day}>{today ? 'Today' : 'Sunday'} · the Heart</span>
      <span className={styles.heartName}>{name ? `“${name}”` : stop.name}</span>
      <span className={styles.heartFoot}><Twists stop={stop} /><span className={styles.size}>One sky, {starsText(stop)}</span></span>
    </span>
  </button>
);
