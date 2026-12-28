import type { PlaySession } from '../../../../game/session';
import type { DeskDest } from '../../kit/DeskHeader';
import { SkyPlay } from '../../play/SkyPlay';
import { skyEntries } from '../../play/sky';
import { tonightState } from '../Tonight/tonight';
import styles from './DailySky.module.css';

interface Props {
  session: PlaySession;
  userId: string | null;
  onBack: () => void;
  /** all seven are charted: on to the night's result */
  onNightDone: () => void;
}

interface NightProps extends Props {
  active: DeskDest;
  /** the night's name over its list of skies (desktop), and the board's title */
  name: string;
  title: string;
  backLabel: string;
  doneLabel: string;
  /** a line under the board, all through the night */
  rule?: string;
}

/* A night's seven skies on the board. "Chart this sky" moves on to the next one still dark; once all seven are charted
   it opens the night's result instead. */
export function NightSky({ session, userId, active, name, title, backLabel, doneLabel, rule, onBack, onNightDone }: NightProps) {
  const { state, levels, set, dispatch } = session;
  const t = tonightState(state.results, state.idx);
  const goTo = (i: number) => { if (i >= 0 && i < set.count && levels[i]) dispatch({ type: 'go', idx: i }); };
  /* the next sky still dark after this one, wrapping round; failing that, simply the next */
  const nextDark = () => {
    for (let k = 1; k <= set.count; k++) { const i = (state.idx + k) % set.count; if (!state.results[i]) return i; }
    return state.idx + 1;
  };
  return (
    <SkyPlay session={session} userId={userId} active={active} title={title} onBack={onBack} backLabel={backLabel}
      skies={{ entries: skyEntries(state.results, state.idx), heading: name, canOpen: i => !!levels[i], onOpen: goTo }}
      footer={rule && <div className={styles.rule}>{rule}</div>}
      primary={t.done ? { label: doneLabel, onClick: onNightDone, disabled: false }
        : levels[nextDark()] ? { label: 'Chart this sky', onClick: () => goTo(nextDark()) }
        : { label: 'The next sky is still rising…', disabled: true }} />
  );
}

/* Tonight's seven skies on the board (1c, 1n). */
export const DailySky = (p: Props) => (
  <NightSky {...p} active="tonight" name="Tonight" title={`Sky ${p.session.state.idx + 1} of ${p.session.set.count}`} backLabel="Tonight" doneLabel="See tonight’s figure" />
);
