import type { CSSProperties } from 'react';
import type { NightOpening } from '../../../../domain/access';
import type { Night } from '../../../../domain/types';
import { ChevronIcon, LockIcon } from '../../kit/icons';
import { Moon } from '../../kit/Moon';
import { cx } from '../../kit/cx';
import { monthOf, nightDate, WEEK_LETTERS } from '../../copy';
import styles from './MonthCard.module.css';

const LEGEND: { label: string; night: Night | undefined }[] = [
  { label: 'Perfect night', night: { day: 0, charted: 7, perfect: 7 } },
  { label: 'Some at par', night: { day: 0, charted: 7, perfect: 3 } },
  { label: 'Not played', night: undefined },
];

/** What the archive adds to the month: nights to open, and the months before this one. */
export interface MonthArchive {
  opening: (day: number) => NightOpening;
  /** skies charted in the archive on a night: marked beside the moon, which they never fill */
  charted: (day: number) => number;
  onNight: (day: number) => void;
  /** null at either end */
  onEarlier: (() => void) | null;
  onLater: (() => void) | null;
  hint: string;
}

interface Props {
  today: number;
  month: Night[];
  /** any night of the month to show; tonight's when left out */
  shown?: number;
  wide?: boolean;
  fill?: boolean;
  /** null: the month is only its moons */
  archive?: MonthArchive | null;
}

const moonWords = (n: Night | undefined) => (!n || n.charted === 0 ? 'nothing charted' : `${n.charted} charted, ${n.perfect} at par`);

function NightCell({ day, date, night, today, size, archive }: { day: number; date: number; night: Night | undefined; today: number; size: number; archive: MonthArchive | null }) {
  const moon = <Moon night={night} size={size} today={day === today} future={day > today} day={date} />;
  const opening = archive?.opening(day);
  if (!archive || (opening !== 'open' && opening !== 'locked')) return moon;
  const again = archive.charted(day);
  const label = `${nightDate(day)}, ${moonWords(night)}${again ? `, ${again} charted in the archive` : ''}. ${opening === 'open' ? 'Open this night' : 'Locked: see how to open it'}`;
  return (
    <button className={styles.night} aria-label={label} onClick={() => archive.onNight(day)}>
      {moon}
      {opening === 'locked' ? <span className={styles.lock}><LockIcon size={9} /></span> : again > 0 && <span className={styles.again} />}
    </button>
  );
}

/** A month as moons, Monday first, with day 1 under its real weekday. `wide` is the desktop's larger card; `fill`
    takes the height a phone page has left, the moons sized to it, so the page never scrolls. */
export function MonthCard({ today, month, shown = today, wide = false, fill = false, archive = null }: Props) {
  const m = monthOf(shown);
  const last = m.days[m.days.length - 1];
  const weeks = Math.ceil((m.lead + m.days.length) / 7);
  const played = month.filter(n => n.charted > 0 && n.day >= m.days[0] && n.day <= Math.min(today, last)).length;
  const soFar = Math.min(today, last) - m.days[0] + 1;
  return (
    <section className={cx(styles.card, wide && styles.wide, fill && styles.fill)}>
      <div className={styles.head}>
        {archive ? (
          <div className={styles.months}>
            <button className={cx(styles.step, styles.earlier)} aria-label="Earlier month" disabled={!archive.onEarlier} onClick={archive.onEarlier ?? undefined}><ChevronIcon /></button>
            <h2 className={styles.title} aria-live="polite">{m.name}</h2>
            <button className={styles.step} aria-label="Later month" disabled={!archive.onLater} onClick={archive.onLater ?? undefined}><ChevronIcon /></button>
          </div>
        ) : <h2 className={styles.title}>{m.name}</h2>}
        <span className={styles.summary}>{played} of {soFar} nights played</span>
      </div>
      <div className={styles.moons} style={{ '--weeks': weeks } as CSSProperties}>
        <div className={styles.grid}>
          {WEEK_LETTERS.map((l, i) => <span key={i} className={styles.letter} aria-hidden="true">{l}</span>)}
          {Array.from({ length: m.lead }, (_, i) => <span key={'blank' + i} aria-hidden="true" />)}
          {m.days.map((d, i) => <NightCell key={d} day={d} date={i + 1} night={month.find(n => n.day === d)} today={today} size={wide ? 56 : 28} archive={archive} />)}
        </div>
      </div>
      {archive && <p className={styles.hint}>{archive.hint}</p>}
      <ul className={styles.legend} aria-label="What the moons mean">
        {LEGEND.map(l => <li key={l.label}><Moon night={l.night} size={16} /><span>{l.label}</span></li>)}
      </ul>
    </section>
  );
}
