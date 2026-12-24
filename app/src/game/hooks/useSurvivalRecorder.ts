import { useCallback, useEffect, useRef, useState } from 'react';
import type { RunSummary } from '../../domain/survival';
import { logger } from '../../services/logger';
import { fail, withTimeout, type Result } from '../../services/result';
import { isFinalRefusal, startSurvivalRun, submitSurvivalSite } from '../../services/repositories/survival';
import { retryDelay } from './useSurvivalLevels';

/** The two server calls a recorded run makes. */
export interface SurvivalRecorderRepo {
  start: (seed: string) => Promise<Result<string>>;
  submit: (runId: string, step: number, nodes: number[]) => Promise<Result<RunSummary>>;
}

const SERVER_REPO: SurvivalRecorderRepo = { start: startSurvivalRun, submit: submitSurvivalSite };

/** local: nobody signed in · ranked: signed in, all good so far · syncing: a call is out · unsaved: the server said no or never answered */
export type RecordStatus = 'local' | 'ranked' | 'syncing' | 'unsaved';

export interface SurvivalRecorder {
  status: RecordStatus;
  /** true when no call is waiting on the server, so the board can be read without missing the last site */
  settled: boolean;
  /** the server's answer to `begin`: the run's id, or why there is no run; null until it has answered */
  opened: Result<string> | null;
  /** open the run on the server under its seed; the first call wins, later ones do nothing. `tries`: how often to ask, with
      the same seed, while no answer comes: the server gives back the run it had already opened, so a lost reply costs
      the player nothing */
  begin: (seed: string, tries?: number) => void;
  record: (step: number, nodes: number[]) => void;
}

/** Longest wait for one answer to a start that will be tried again. */
export const START_TIMEOUT_MS = 8000;

const wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

/* Registers a survival run on the server for a signed-in player. The run is still played locally whatever happens
   here: a missing migration or a dropped connection only turns `status` to 'unsaved'. Submits go out one at a
   time, in order, and an answer that lands after the screen has gone is dropped. */
export function useSurvivalRecorder(userId: string | null, repo: SurvivalRecorderRepo = SERVER_REPO): SurvivalRecorder {
  const [calls, setCalls] = useState({ pending: 0, failed: false });
  const [opened, setOpened] = useState<Result<string> | null>(null);
  const mounted = useRef(true);
  const failed = useRef(false);
  const runId = useRef<Promise<string | null> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const settle = useCallback((ok: boolean) => {
    if (!ok) failed.current = true;
    if (mounted.current) setCalls(c => ({ pending: c.pending - 1, failed: c.failed || !ok }));
  }, []);
  const open = useCallback(() => {
    if (mounted.current) setCalls(c => ({ ...c, pending: c.pending + 1 }));
  }, []);

  const seed = useRef('');
  const begin = useCallback((runSeed: string, tries = 1) => {
    if (!userId || runId.current) return;
    seed.current = runSeed;
    open();
    const start = () => repo.start(runSeed).catch((e: unknown): Result<string> => {
      logger.error('survival start', e);
      return fail(String(e));
    });
    const persist = async (): Promise<Result<string>> => {
      for (let failures = 1; ; failures++) {
        const r = await withTimeout(start(), START_TIMEOUT_MS);
        if (r.ok || failures >= tries || !mounted.current || isFinalRefusal(r.error)) return r;
        await wait(retryDelay(failures));
      }
    };
    runId.current = (tries > 1 ? persist() : start()).then(r => {
      settle(r.ok);
      if (mounted.current) setOpened(r);
      return r.ok ? r.data : null;
    });
  }, [userId, repo, open, settle]);

  const record = useCallback((step: number, nodes: number[]) => {
    if (!userId) return;
    begin(seed.current);
    open();
    queue.current = queue.current.then(async () => {
      const id = await runId.current;
      if (!id || failed.current) return settle(id !== null && !failed.current);
      try {
        const r = await repo.submit(id, step, nodes);
        settle(r.ok);
      } catch (e) {
        logger.error('survival submit', e);
        settle(false);
      }
    });
  }, [userId, repo, begin, open, settle]);

  const status: RecordStatus = !userId ? 'local' : calls.failed ? 'unsaved' : calls.pending > 0 ? 'syncing' : 'ranked';
  return { status, settled: calls.pending === 0, opened, begin, record };
}
