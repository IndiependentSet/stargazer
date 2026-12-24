import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { RunMode } from '../domain/access';
import { remainingMs, runSummary, SURVIVAL_LIMIT_MS, SURVIVAL_SET, type RunSummary } from '../domain/survival';
import type { PlayFeatures, SiteResult } from '../domain/types';
import { levelSource } from '../services/levels';
import type { LevelSource } from '../services/levels';
import { isNoRunsLeft, isSignInNeeded } from '../services/repositories/survival';
import type { Result } from '../services/result';
import { useBoardView } from './hooks/useBoardView';
import { useSurvivalLevels, type SurvivalLevels } from './hooks/useSurvivalLevels';
import { useSurvivalRecorder, type RecordStatus, type SurvivalRecorderRepo } from './hooks/useSurvivalRecorder';
import type { PlaySession } from './session';
import { gameReducer, initialGameState, type GameAction, type GameState } from './state/gameReducer';

const SURVIVAL_FEATURES: PlayFeatures = { hints: false, invoice: false, share: false };
const TICK_MS = 250;

/** Why a run can't be played: signIn: it needs a signed-in player · limit: today's counted runs are used up (back
    tomorrow; buying doesn't change it) · locked: practice, which has to be bought · error: anything else, worth trying again */
export type RunBlock = 'signIn' | 'limit' | 'locked' | 'error';

export interface SurvivalSession extends PlaySession {
  /** set when there will be no run: show why instead of the board */
  blocked: RunBlock | null;
  /** off the board: nothing is sent to the server */
  practice: boolean;
  /** the run to report as a possible best; null while it has nothing to report, and always in practice */
  bestCandidate: RunSummary | null;
  /** time left on the clock; the full limit until it starts: with the first site on the board, or, for a run that is
      registered first, as soon as it is */
  remainingMs: number;
  over: boolean;
  summary: RunSummary;
  /** whether the run is being registered on the server, and whether every site has been answered for */
  recording: RecordStatus;
  recorded: boolean;
}

/* The board holds a single site; the run is the sites cleared so far, which is also the index of the one on the board. */
interface RunState { game: GameState; runs: SiteResult[] }
type RunAction = GameAction | { type: 'advance' };

const initialRun = (): RunState => ({ game: initialGameState(1), runs: [] });

export function runReducer(s: RunState, a: RunAction): RunState {
  if (a.type !== 'advance') return { ...s, game: gameReducer(s.game, a) };
  const e = s.game.event;
  /* only a clear moves the run on, and only once: after it the board is a fresh site */
  if (!e || e.kind !== 'cleared') return s;
  return { game: gameReducer(s.game, { type: 'restart', count: 1 }), runs: [...s.runs, e.run] };
}

/* It stops ticking once it runs out. */
function useSurvivalClock(started: boolean): number {
  const [left, setLeft] = useState(SURVIVAL_LIMIT_MS);

  useEffect(() => {
    if (!started) return;
    const startedAt = Date.now();
    const id = setInterval(() => {
      const remaining = remainingMs(startedAt, Date.now());
      setLeft(remaining);
      if (remaining === 0) clearInterval(id);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [started]);

  return left;
}

/* A level the server fails to send for another reason leaves a free run waiting for it, as it always has. */
function blockOf(counted: boolean, userId: string | null, opened: Result<string> | null, refusal: SurvivalLevels['refusal']): RunBlock | null {
  if (counted && !userId) return 'signIn';
  if (counted && opened && !opened.ok) return isNoRunsLeft(opened.error) ? 'limit' : 'error';
  if (!refusal) return null;
  if (refusal.locked) return 'locked';
  if (!userId && isSignInNeeded(refusal.error)) return 'signIn';
  return counted ? 'error' : null;
}

/* A run settles on its mode once: what is read later (a purchase, a refresh) is for the next run, not this one. */
function useSettledMode(mode: RunMode): RunMode {
  const [settled, setSettled] = useState(mode);
  if (settled === 'wait' && mode !== 'wait') setSettled(mode);
  return settled;
}

/* One survival run as a game session. Every clear is added to the run and the board restarts on the next site, which
   was asked for ahead of time. The run seed only names the run to the level source: which puzzle comes back is the
   source's business, never decided here. A signed-in player's run is also registered on the server, which keeps its
   own clock.
   `mode` (domain/access.ts `runMode`) is how the two meet. free: the levels come first and the board never waits for the
   server; the clock starts with the first site, so loading is not the player's time. counted: the server hands out
   levels only for a run it has opened, so the run is registered first, and the clock starts when that is asked, so that
   it never outlasts the server's; no run, no levels. practice: levels only. Each run needs a seed of its own (the server
   refuses one used before): mount a new session for a new run. */
export function useSurvivalSession(
  source: LevelSource = levelSource,
  newSeed: () => string = () => crypto.randomUUID(),
  userId: string | null = null,
  recorderRepo?: SurvivalRecorderRepo,
  mode: RunMode = 'free',
): SurvivalSession {
  const [runSeed] = useState(newSeed);
  const [{ game: state, runs }, dispatch] = useReducer(runReducer, undefined, initialRun);
  const step = runs.length;
  const settled = useSettledMode(mode);
  const counted = settled === 'counted', practice = settled === 'practice';
  const recorder = useSurvivalRecorder(practice ? null : userId, recorderRepo);
  const { begin, record, opened } = recorder;
  const { level, refusal } = useSurvivalLevels(runSeed, step, source, settled === 'free' || practice || (counted && !!opened?.ok));
  const view = useBoardView();

  const blocked = blockOf(counted, userId, opened, step === 0 ? refusal : null);
  const started = !blocked && (counted || level !== null || step > 0);
  /* before the effect that registers the run, so the clock has started by the time the request leaves */
  const left = useSurvivalClock(started);
  const over = left === 0;
  useEffect(() => { if (started) begin(runSeed); }, [started, begin, runSeed]);

  const cleared = state.event?.kind === 'cleared';
  /* each clear is banked once, in the commit it happens: `level`, `step` and the cats are still the cleared site's
     until `advance` lands in the next render */
  const banked = useRef(0);
  const clearSeq = state.event?.kind === 'cleared' ? state.event.seq : 0;
  const { placed } = state;
  useEffect(() => {
    if (!clearSeq || over || !level || clearSeq <= banked.current) return;
    banked.current = clearSeq;
    record(step, placed);
  }, [clearSeq, over, level, step, placed, record]);

  useEffect(() => {
    if (cleared && !over) dispatch({ type: 'advance' });
  }, [cleared, over]);

  const levels = useMemo(() => [level], [level]);
  const summary = useMemo(() => runSummary(runs), [runs]);

  return {
    /* no work order here: the score card never shows, so the number is unused */
    day: 0, levels, level, state, dispatch,
    set: SURVIVAL_SET, features: SURVIVAL_FEATURES, save: null, siteOffset: step, view,
    blocked, practice, bestCandidate: practice || summary.sites === 0 ? null : summary,
    remainingMs: left, over, summary, recording: recorder.status, recorded: recorder.settled,
  };
}
