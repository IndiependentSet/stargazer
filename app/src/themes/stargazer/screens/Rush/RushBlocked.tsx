import type { RunBlock } from '../../../../game/useSurvivalSession';
import { Button } from '../../kit/Button';
import { DeskPage } from '../../kit/DeskPage';
import { Note, TopBar } from '../../kit/Page';

const WHY: Record<RunBlock, string> = {
  signIn: 'Everyone gets the same few runs a day, so Meteor Rush needs you signed in.',
  limit: 'Today’s runs are used up. More tomorrow, for everyone.',
  locked: 'Practice runs come with Stargazer+.',
  error: 'Couldn’t start the run. Check your connection and try again.',
};

/** Instead of the board, when the server won't start the run: why, and what can be done about it. */
export function RushBlocked({ why, onRetry, onSignIn, onOffer, onBack }: { why: RunBlock; onRetry: () => void; onSignIn: () => void; onOffer: (() => void) | null; onBack: () => void }) {
  return (
    <DeskPage active="rush" tone="rush">
      <TopBar title="Meteor Rush" onBack={onBack} backLabel="Tonight" />
      <Note tone={why === 'error' ? 'error' : undefined}>{WHY[why]}</Note>
      {why === 'signIn' && <Button block onClick={onSignIn}>Sign in to rush</Button>}
      {why === 'error' && <Button block onClick={onRetry}>Try again</Button>}
      {why === 'locked' && onOffer && <Button block onClick={onOffer}>See the plans</Button>}
      <Button block kind="ghost" size="md" onClick={onBack}>Back to tonight</Button>
    </DeskPage>
  );
}
