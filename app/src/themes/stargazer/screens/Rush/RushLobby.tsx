import { SURVIVAL_LIMIT_MS, formatClock, type RunSummary } from '../../../../domain/survival';
import { cx } from '../../kit/cx';
import { DeskPage } from '../../kit/DeskPage';
import { Eyebrow, Note, TopBar } from '../../kit/Page';
import { plural } from '../../copy';
import { BoardPanel } from '../Board/BoardPanel';
import { COUNTS_ONCE_STARTED } from '../Plus/plusCopy';
import { RushStart, type RushStartProps } from './RushStart';
import styles from './Rush.module.css';

interface Props {
  userId: string | null;
  best: RunSummary | null;
  /** what may be started, and how */
  run: RushStartProps;
  onBack: () => void;
  onSignIn: () => void;
}

/* Before a Rush: the leaderboard, and a button that starts the clock (a run's clock starts when it mounts). */
export function RushLobby({ userId, best, run, onBack, onSignIn }: Props) {
  return (
    <DeskPage active="rush" tone="rush">
      <TopBar title="Meteor Rush" onBack={onBack} backLabel="Tonight" />
      <Eyebrow tone="mars">Leaderboard</Eyebrow>
      <Note>
        Chart as many skies as you can in {formatClock(SURVIVAL_LIMIT_MS)}.
        {best && best.sites > 0 ? ` Your best is ${plural(best.sites, 'sky', 'skies')}.` : ''}
        {run.start.kind === 'counted' ? ` ${COUNTS_ONCE_STARTED}` : ''}
      </Note>
      <BoardPanel kind="rush" userId={userId} onSignIn={onSignIn} />
      <div className={cx(styles.actions, styles.lobbyActions)}>
        <RushStart {...run} label="Start rush" />
      </div>
    </DeskPage>
  );
}
