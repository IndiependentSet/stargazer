import type { DeepSkyStop, DeepSkyWeek } from '../../../../domain/deepSky';
import { cx } from '../../kit/cx';
import { DeskPage } from '../../kit/DeskPage';
import { BackIcon, ChevronIcon } from '../../kit/icons';
import { Fit, Split } from '../../kit/Layout';
import { Eyebrow, TopBar } from '../../kit/Page';
import { nightDate } from '../../copy';
import { HeartCard, PlanetCard } from './StopCard';
import { TwistIcon } from './TwistIcon';
import { STAR_COPY, TWIST_COPY, weekTwists } from './deepSkyCopy';
import styles from './DeepSky.module.css';

interface Props {
  plan: DeepSkyWeek;
  /** what the player called this week's Heart, once they have */
  heartName?: string | null;
  /** today's puzzle day: its stop is marked */
  today: number;
  /** the week on show is this many weeks from this one (0 = this week) */
  offset: number;
  onWeek: (offset: number) => void;
  onOpen: (stop: DeepSkyStop) => void;
  onBack: () => void;
}

/* Deep Sky's week on one screen, nothing to scroll: the star system the fleet reached on Monday, a card for each day's
   planet and a wide one for Sunday's Heart. The cards carry only their twists' signs; the legend above says once what
   each sign is, and which twist runs through the week. A preview: every stop is open, other weeks can be looked at, and
   nothing is saved. */
export function DeepSkyScreen({ plan, heartName, today, offset, onWeek, onOpen, onBack }: Props) {
  const planets = plan.stops.filter(s => s.kind === 'planet'), heart = plan.stops.find(s => s.kind === 'heart');
  const headline = TWIST_COPY[plan.headline];
  return (
    <DeskPage active="tonight" tone="deep">
      <Split
        before={<>
          <TopBar title="Deep Sky" onBack={onBack} backLabel="Tonight" right={
            <div className={styles.weeks}>
              <button className={styles.step} aria-label="Week before" disabled={plan.week <= 0} onClick={() => onWeek(offset - 1)}><BackIcon /></button>
              <span className={styles.weekLabel}>{offset === 0 ? 'This week' : offset > 0 ? `${offset} ahead` : `${-offset} back`}</span>
              <button className={styles.step} aria-label="Week after" onClick={() => onWeek(offset + 1)}><ChevronIcon size={22} /></button>
            </div>
          } />
          <div className={styles.head}>
            <Eyebrow>Week of {nightDate(plan.firstDay)} · {STAR_COPY[plan.star]}</Eyebrow>
            <h2 className={styles.system}>{plan.system}</h2>
            <ul className={styles.legend} aria-label="This week's twists">
              {weekTwists(plan).map(t => (
                <li key={t} className={cx(styles.chip, t === plan.headline && styles.chipMain)}><TwistIcon twist={t} size={16} />{TWIST_COPY[t].name}</li>
              ))}
            </ul>
            <p className={styles.about}><b>{headline.name}</b> run through this week. {headline.line}</p>
          </div>
        </>}
        lead={
          <Fit>
            <div className={styles.stops}>
              {planets.map(s => <PlanetCard key={s.weekday} stop={s} today={s.day === today} onOpen={onOpen} />)}
              {heart && <HeartCard stop={heart} star={plan.star} name={heartName} today={heart.day === today} onOpen={onOpen} />}
            </div>
          </Fit>
        }
        after={<p className={styles.preview}>Preview: every stop is open and nothing is saved.</p>}
      />
    </DeskPage>
  );
}
