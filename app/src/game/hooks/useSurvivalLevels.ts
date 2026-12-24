import { useEffect, useRef, useState } from 'react';
import type { Level } from '../../domain/types';
import { levelSource, requestKey } from '../../services/levels';
import type { LevelSource } from '../../services/levels';
import { logger } from '../../services/logger';
import { isFinalRefusal } from '../../services/repositories/survival';
import { isLocked, withTimeout } from '../../services/result';

/** Why the server has not handed over the open site: null while it hasn't answered, or once it has. `final`: it won't be
    asked again. */
export interface Refusal { error: string; locked: boolean; final: boolean }
export interface SurvivalLevels { level: Level | null; refusal: Refusal | null }

/** Longest wait for one answer, when a failed question is asked again. */
export const LEVEL_TIMEOUT_MS = 8000;
/** How long before asking again after the nth failure in a row: soon, then every four seconds. */
export const retryDelay = (failures: number): number => Math.min(4000, 500 * 2 ** (failures - 1));

/* The level for `step` of a survival run, `null` until the source has answered. The step after it is asked for
   at the same time, so clearing a site finds the next one waiting. Replies are kept by request, so one that
   lands after the run has moved on is still useful, and one that lands after the screen has gone is dropped.
   Nothing is asked for until `ask`: with payments on, the server only answers for a run it has already opened.
   `tries` is how often one level is asked for before giving up: with 1, a failed level is asked for again only when the
   run moves on to it. */
export function useSurvivalLevels(runSeed: string, step: number, source: LevelSource = levelSource, ask = true, tries = 1): SurvivalLevels {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Level>>(() => new Map());
  const [refused, setRefused] = useState<ReadonlyMap<string, Refusal>>(() => new Map());
  const [again, setAgain] = useState(0);
  const asked = useRef(new Set<string>());
  const failures = useRef(new Map<string, number>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const mounted = useRef(true);

  useEffect(() => {
    const pending = timers.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  useEffect(() => {
    if (!ask) return;
    for (const s of [step, step + 1]) {
      const req = { mode: 'survival', runSeed, step: s } as const;
      const key = requestKey(req);
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      const answer = source.getLevel(req);
      (tries > 1 ? withTimeout(answer, LEVEL_TIMEOUT_MS) : answer).then(r => {
        if (!mounted.current) return;
        if (!r.ok) {
          const failed = (failures.current.get(key) ?? 0) + 1;
          const locked = isLocked(r), final = failed >= tries || locked || isFinalRefusal(r.error);
          failures.current.set(key, failed);
          asked.current.delete(key);   // so that moving on to it asks once more
          if (!final) {
            const timer = setTimeout(() => { timers.current.delete(timer); setAgain(n => n + 1); }, retryDelay(failed));
            timers.current.add(timer);
          }
          setRefused(prev => new Map(prev).set(key, { error: r.error, locked, final }));
          return locked ? undefined : logger.error('survival level ' + s, r.error);
        }
        setLoaded(prev => new Map(prev).set(key, r.data));
      });
    }
  }, [runSeed, step, source, ask, tries, again]);

  const open = requestKey({ mode: 'survival', runSeed, step });
  const level = loaded.get(open) ?? null;
  return { level, refusal: level ? null : refused.get(open) ?? null };
}
