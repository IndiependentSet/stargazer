import type { DeepSkyStop, DeepSkyWeek } from '../../../../domain/deepSky';
import { Button } from '../../kit/Button';
import { DeskPage } from '../../kit/DeskPage';
import { ListCard, ListRow } from '../../kit/ListCard';
import { Scroll } from '../../kit/Layout';
import { Eyebrow, TopBar } from '../../kit/Page';
import { Planet } from '../../kit/Planet';
import { nightDate } from '../../copy';
import { STAR_COPY, stopArt, stopDetail, stopTitle, weekSummary } from './deepSkyCopy';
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

/* Deep Sky's week: the star system the fleet reached on Monday, a planet a day and the Heart on Sunday, each with its
   twists. The Heart has its own card under the planets, so it stays in view however the list scrolls. A preview:
   every stop is open, other weeks can be looked at, and nothing is saved. */
export function DeepSkyScreen({ plan, heartName, today, offset, onWeek, onOpen, onBack }: Props) {
  const week = weekSummary(plan);
  const planets = plan.stops.filter(s => s.kind === 'planet'), heart = plan.stops.find(s => s.kind === 'heart');
  const row = (stop: DeepSkyStop) => (
    <ListRow key={stop.weekday} title={stopTitle(stop)} description={stopDetail(stop)}
      badge={stop.day === today ? 'Today' : undefined} detail={stop.kind === 'heart' && heartName ? `“${heartName}”` : undefined}
      icon={<Planet art={stopArt(stop)} size={36} />} onClick={() => onOpen(stop)} />
  );
  return (
    <DeskPage active="tonight" tone="deep">
      <TopBar title="Deep Sky" onBack={onBack} backLabel="Tonight" />
      <div className={styles.head}>
        <Eyebrow>Week of {nightDate(plan.firstDay)} · {STAR_COPY[plan.star]}</Eyebrow>
        <h2 className={styles.system}>{plan.system}</h2>
        <p className={styles.about}>
          Running through the week: <b>{week.headline.toLowerCase()}</b> ({week.days}). {week.line}
          {week.also && <> Also this week: {week.also}.</>}
        </p>
        <div className={styles.weeks}>
          <Button size="xs" kind="outline" disabled={plan.week <= 0} onClick={() => onWeek(offset - 1)}>‹ Week before</Button>
          <span className={styles.weekLabel}>{offset === 0 ? 'This week' : offset > 0 ? `${offset} ahead` : `${-offset} back`}</span>
          <Button size="xs" kind="outline" onClick={() => onWeek(offset + 1)}>Week after ›</Button>
        </div>
      </div>
      <Scroll label="The week's planets">
        <ListCard>{planets.map(row)}</ListCard>
      </Scroll>
      {heart && (
        <section className={styles.heart} aria-label="The Heart">
          <Eyebrow tone="soft">Sunday · the Heart</Eyebrow>
          <ListCard>{row(heart)}</ListCard>
        </section>
      )}
      <p className={styles.preview}>Preview: every stop is open, and the Heart can skip straight to naming. Nothing is saved.</p>
    </DeskPage>
  );
}
