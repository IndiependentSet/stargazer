import { useCallback, useEffect, useRef, useState } from 'react';
import { rushStart, runMode, type Access } from '../../../../domain/access';
import { coveredEdges } from '../../../../domain/cover';
import { betterRun, mergeBest, type RunSummary } from '../../../../domain/survival';
import type { AccessState } from '../../../../game/hooks/useAccess';
import { usePoolPublished } from '../../../../game/hooks/usePoolPublished';
import { useServerBest } from '../../../../game/hooks/useSurvivalRanking';
import { useSurvivalSession } from '../../../../game/useSurvivalSession';
import { Button } from '../../kit/Button';
import { DeskPage } from '../../kit/DeskPage';
import { Note, TopBar } from '../../kit/Page';
import { SkyPlay } from '../../play/SkyPlay';
import { NO_SKIES, plural } from '../../copy';
import { RushBlocked } from './RushBlocked';
import { RushLobby } from './RushLobby';
import type { RushStartProps } from './RushStart';
import { RushSummary } from './RushSummary';
import { RushTop } from './RushTop';
import styles from './Rush.module.css';

interface Props {
  userId: string | null;
  /** this session's best run, kept above the screen */
  best: RunSummary | null;
  /** the server's word on the player: how a run is registered goes by it, even in a build with nothing to sell */
  accessState: AccessState;
  /** the same for the screens' counters and offers; null shows neither */
  access: Access | null;
  onFinish: (run: RunSummary) => void;
  onBack: () => void;
  onSignIn: () => void;
  /** open the offer that brings practice; null when there is none to make */
  onOffer: (() => void) | null;
}

function RushRun({ userId, best, accessState, onFinish, onBack, onSignIn, onOffer, practice, run }: Props & { practice: boolean; run: RushStartProps }) {
  const { access, refresh } = accessState;
  const session = useSurvivalSession(undefined, undefined, userId, undefined, runMode(access, !!userId, practice));
  const { over, summary, remainingMs, recording, recorded, level, state, blocked, bestCandidate } = session;
  const [sessionBefore] = useState(best);
  const before = mergeBest(sessionBefore, useServerBest(userId));

  const reported = useRef(false);
  const finish = useCallback(() => {
    if (reported.current || !bestCandidate) return;
    reported.current = true;
    onFinish(bestCandidate);
  }, [bestCandidate, onFinish]);
  useEffect(() => { if (over) finish(); }, [over, finish]);
  const leave = () => { finish(); onBack(); };

  /* a counted run is used up as soon as the server opens it (its first sky is the proof), so ask again then, and once
     more when it ends or is refused: the lobby and dawn page must not offer a run that is gone */
  const limited = !!access?.paymentsOn && !practice;
  const opened = level !== null || summary.sites > 0;
  useEffect(() => { if (limited && (opened || over || blocked)) void refresh(); }, [limited, opened, over, blocked, refresh]);

  if (blocked) return <RushBlocked why={blocked} onRetry={practice ? run.onPractice : run.onStart} onSignIn={onSignIn} onOffer={onOffer} onBack={onBack} />;
  if (over) {
    return (
      <RushSummary summary={summary} before={before} isRecord={!!bestCandidate && betterRun(before, summary) === summary} practice={practice}
        signedIn={!!userId} unsaved={recording === 'unsaved'} recorded={recorded} userId={userId} run={run} onSignIn={onSignIn} onBack={leave} />
    );
  }

  const dark = level ? level.edges.length - coveredEdges(level, state.placed).size : 0;
  const status = level ? `${plural(dark, 'line')} still dark. Chart as many skies as you can before dawn.` : 'The first sky is rising…';
  const foot = practice ? 'Practice: this run isn’t ranked.' : !userId ? 'Sign in to rank your runs.' : recording === 'unsaved' ? 'Not saved: playing on this device only.' : null;
  return (
    <SkyPlay session={session} userId={userId} active="rush" tone="rush" title="Meteor Rush" onBack={leave} primary={null} status={status} pace="brisk"
      top={<RushTop remainingMs={remainingMs} summary={summary} best={practice ? null : before} practice={practice} onQuit={leave} />}
      footer={foot && <div className={styles.foot}>{foot}</div>} />
  );
}

/* Meteor Rush (1g): survival. The leaderboard first, then as many skies as the clock allows; each run is its own mount,
   so "Again" is a new key (and goes straight into the next run). */
export function RushScreen(props: Props) {
  const [run, setRun] = useState<{ n: number; practice: boolean } | null>(null);
  const pool = usePoolPublished('survival');
  if (pool === 'empty') {
    return (
      <DeskPage active="rush" tone="rush">
        <TopBar title="Meteor Rush" onBack={props.onBack} backLabel="Tonight" />
        <Note>{NO_SKIES}</Note>
        <Button block onClick={props.onBack}>Back to tonight</Button>
      </DeskPage>
    );
  }
  const go = (practice: boolean) => {
    if (props.accessState.status === 'unknown') void props.accessState.refresh();   // a last chance to hear, not waited for
    setRun(r => ({ n: (r?.n ?? 0) + 1, practice }));
  };
  const next: RushStartProps = {
    start: rushStart(props.access, !!props.userId), onStart: () => go(false), onPractice: () => go(true), onSignIn: props.onSignIn, onOffer: props.onOffer,
  };
  if (!run) return <RushLobby userId={props.userId} best={props.best} run={next} onBack={props.onBack} onSignIn={props.onSignIn} />;
  return <RushRun key={run.n} {...props} practice={run.practice} run={next} />;
}
