import { useEffect, useRef, useState } from 'react';
import type { Level } from '../../domain/types';
import { levelSource, requestKey } from '../../services/levels';
import type { LevelSource } from '../../services/levels';
import { logger } from '../../services/logger';
import { isLocked } from '../../services/result';

/** `refusal` is why the server has not handed over the open site: null while it hasn't answered, or once it has. */
export interface SurvivalLevels { level: Level | null; refusal: { error: string; locked: boolean } | null }

/* The level for `step` of a survival run, `null` until the source has answered. The step after it is asked for
   at the same time, so clearing a site finds the next one waiting. Replies are kept by request, so one that
   lands after the run has moved on is still useful, and one that lands after the screen has gone is dropped.
   Nothing is asked for until `ask`: with payments on, the server only answers for a run it has already opened. */
export function useSurvivalLevels(runSeed: string, step: number, source: LevelSource = levelSource, ask = true): SurvivalLevels {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Level>>(() => new Map());
  const [refused, setRefused] = useState<ReadonlyMap<string, { error: string; locked: boolean }>>(() => new Map());
  const asked = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!ask) return;
    for (const s of [step, step + 1]) {
      const req = { mode: 'survival', runSeed, step: s } as const;
      const key = requestKey(req);
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      source.getLevel(req).then(r => {
        if (!mounted.current) return;
        if (!r.ok) {
          asked.current.delete(key);
          const locked = isLocked(r);
          setRefused(prev => new Map(prev).set(key, { error: r.error, locked }));
          return locked ? undefined : logger.error('survival level ' + s, r.error);
        }
        setLoaded(prev => new Map(prev).set(key, r.data));
      });
    }
  }, [runSeed, step, source, ask]);

  const open = requestKey({ mode: 'survival', runSeed, step });
  const level = loaded.get(open) ?? null;
  return { level, refusal: level ? null : refused.get(open) ?? null };
}
