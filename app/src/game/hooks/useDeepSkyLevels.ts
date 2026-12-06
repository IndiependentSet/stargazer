import { useEffect, useState } from 'react';
import { SKY_TRIES, skyRequest, withStopRules, type DeepSkyStop } from '../../domain/deepSky';
import type { Level } from '../../domain/types';
import { generateAsync } from '../../services/generation/generationClient';

type Builder = typeof generateAsync;

/* A Deep Sky stop's skies, built on the device one at a time in a worker (nothing is published yet): the first sky
   first, the rest queued behind it. `null` means still being built; a sky that can't be built from its seed is tried
   from the next ones (SKY_TRIES in all), and stays `null` if none works. A caller that changes the week or the
   stop remounts (keys) the page using it, so the list starts empty. */
export function useDeepSkyLevels(week: number, stop: DeepSkyStop, build: Builder = generateAsync): (Level | null)[] {
  const [levels, setLevels] = useState<(Level | null)[]>(() => Array(stop.skies).fill(null));

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      for (let i = 0; i < stop.skies; i++) {
        for (let attempt = 0; attempt < SKY_TRIES; attempt++) {
          const req = skyRequest(week, stop, i, attempt);
          const r = await build(req, { signal: ctrl.signal });
          if (ctrl.signal.aborted) return;
          if (r.ok && r.data.level) {
            const level = withStopRules(r.data.level, stop, req.seed);
            setLevels(prev => prev.map((x, j) => (j === i ? level : x)));
            break;
          }
        }
      }
    })();
    return () => ctrl.abort();
  }, [week, stop, build]);

  return levels;
}
