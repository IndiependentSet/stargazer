import type { RushStart as Start } from '../../../../domain/access';
import { Button } from '../../kit/Button';
import { cx } from '../../kit/cx';
import { Note } from '../../kit/Page';
import { PRACTICE_RULE } from '../Plus/plusCopy';
import styles from './Rush.module.css';

export interface RushStartProps {
  /** what may be started now (domain/access.ts `rushStart`) */
  start: Start;
  onStart: () => void;
  onPractice: () => void;
  onSignIn: () => void;
  /** open the offer that brings practice; null when there is none to make */
  onOffer: (() => void) | null;
}

function Runs({ used, of }: { used: number; of: number }) {
  return (
    <div className={styles.runs}>
      <span><b>Runs that count today</b>{used < of ? `Run ${used + 1} of ${of} is next` : `All ${of} used. ${of} more tomorrow, for everyone.`}</span>
      <span className={styles.pips} aria-hidden="true">{Array.from({ length: of }, (_, i) => <i key={i} className={cx(i < used && styles.pipUsed)} />)}</span>
    </div>
  );
}

/** The way into a run, on the lobby and at dawn: one button while there is no limit, otherwise today's counted runs and
    practice, which is always apart from them. `practised`: a practice run has just ended, so another is the first choice,
    and the button that uses up a run says so. */
export function RushStart({ start, label, onStart, onPractice, onSignIn, onOffer, practised = false }: RushStartProps & { label: string; practised?: boolean }) {
  if (!('of' in start)) {
    if (start.kind === 'asToday') return <Button block onClick={onStart}>{label}</Button>;
    return <><Note>Everyone gets the same few runs a day, so Meteor Rush needs you signed in.</Note><Button block onClick={onSignIn}>Sign in to rush</Button></>;
  }
  const spent = start.kind === 'spent';
  const first = start.practice && (spent || practised);   // practice is the main button
  const practice = start.practice && <Button block kind={first ? 'primary' : 'outline'} size={first ? 'lg' : 'md'} onClick={onPractice}>{practised ? 'Practice again' : 'Practice run'}</Button>;
  return (
    <>
      <Runs used={start.kind === 'counted' ? start.run - 1 : start.of} of={start.of} />
      {first && practice}
      {!spent && <Button block kind={first ? 'outline' : 'primary'} size={first ? 'md' : 'lg'} onClick={onStart}>{label}</Button>}
      {spent && !start.practice && <Button block disabled>Back tomorrow</Button>}
      {!first && practice}
      {spent && !start.practice && onOffer && <Button block kind="outline" size="md" onClick={onOffer}>Practice now with Stargazer+</Button>}
      {!practised && (start.practice || (spent && onOffer)) && <div className={styles.foot}>{PRACTICE_RULE}</div>}
    </>
  );
}
