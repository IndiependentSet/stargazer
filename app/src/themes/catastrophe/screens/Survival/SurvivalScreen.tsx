import { useCallback, useEffect, useRef, useState } from 'react';
import type { RunMode } from '../../../../domain/access';
import { betterRun, mergeBest, type RunSummary } from '../../../../domain/survival';
import { GameScreen } from '../../game/GameScreen';
import { useServerBest, useSurvivalBoard } from '../../../../game/hooks/useSurvivalRanking';
import { usePoolPublished } from '../../../../game/hooks/usePoolPublished';
import { useSurvivalSession, type RunBlock } from '../../../../game/useSurvivalSession';
import { UNPUBLISHED_COPY } from '../../../../services/repositories/levelPools';
import type { StaffBadgeInfo } from '../../../../ui';
import { Notice } from '../Notice';
import { SurvivalHud } from './SurvivalHud';
import { SurvivalSummary } from './SurvivalSummary';

interface Props {
  userId: string | null;
  badge: StaffBadgeInfo;
  /** the best run so far this session, kept above this screen so it outlives it */
  best: RunSummary | null;
  /** a run has ended, by the clock or by walking away from it */
  onFinish: (summary: RunSummary) => void;
  /** how a run deals with the server (domain/access.ts `runMode`) */
  mode?: RunMode;
  onOpenAccount: () => void;
  onOpenHub: () => void;
}

const BLOCKED_COPY: Record<RunBlock, string> = {
  signIn: 'SURVIVAL SHIFTS NEED A STAFF LOGIN',
  limit: 'NO SHIFTS LEFT TODAY — COME BACK TOMORROW',
  locked: 'THIS SHIFT IS LOCKED — SEE STARGAZER',
  error: 'THE SHIFT COULD NOT START — TRY AGAIN LATER',
};

function SurvivalRun({ userId, badge, best, mode, onFinish, onOpenAccount, onOpenHub, onAgain }: Props & { onAgain: () => void }) {
  const session = useSurvivalSession(undefined, undefined, userId, undefined, mode);
  const { over, summary, remainingMs, recording, recorded } = session;
  /* the record to beat: this session's best before the run, or the server's if that is better. The server's is read once, at
     the start, so the run itself never counts against it. */
  const [sessionBefore] = useState(best);
  const before = mergeBest(sessionBefore, useServerBest(userId));
  const board = useSurvivalBoard(over && recorded);

  const reported = useRef(false);
  const finish = useCallback(() => {
    if (reported.current || summary.sites === 0) return;
    reported.current = true;
    onFinish(summary);
  }, [summary, onFinish]);
  useEffect(() => { if (over) finish(); }, [over, finish]);

  const leave = () => { finish(); onOpenHub(); };
  const isRecord = summary.sites > 0 && betterRun(before, summary) === summary;

  if (session.blocked) return <Notice onBack={onOpenHub}>{BLOCKED_COPY[session.blocked]}</Notice>;
  return (
    <>
      <GameScreen session={session} userId={userId} badge={badge} locked={over}
        onOpenAccount={onOpenAccount} onOpenHub={leave}
        hud={<SurvivalHud remainingMs={remainingMs} summary={summary} signedIn={!!userId} recording={recording} />} />
      {over && (
        <SurvivalSummary summary={summary} before={before} isRecord={isRecord} signedIn={!!userId}
          recording={recording} board={board.rows} userId={userId} onAgain={onAgain} onOpenHub={leave} />
      )}
    </>
  );
}

/* Survival: as many sites as the clock allows. Each run is its own mount (and its own run seed), so PLAY AGAIN is a new key. */
export function SurvivalScreen(props: Props) {
  const [run, setRun] = useState(0);
  const pool = usePoolPublished('survival');
  if (pool === 'empty') {
    return <Notice onBack={props.onOpenHub}>{UNPUBLISHED_COPY}</Notice>;
  }
  return <SurvivalRun key={run} {...props} onAgain={() => setRun(n => n + 1)} />;
}
