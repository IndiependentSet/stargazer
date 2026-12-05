import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { prelitOf } from '../domain/cover';
import type { DeepSkyStop } from '../domain/deepSky';
import type { PlayFeatures, PlaySet } from '../domain/types';
import { prefersMoreContrast } from './env';
import { useDeepSkyLevels } from './hooks/useDeepSkyLevels';
import type { generateAsync } from '../services/generation/generationClient';
import type { PlaySession } from './session';
import { gameReducer, initialGameState, type GameAction } from './state/gameReducer';

const DEEP_SKY_FEATURES: PlayFeatures = { hints: true, invoice: false, share: false };

/* One Deep Sky stop as a game session: its skies are the board's sites. Nothing is recorded yet (a preview of the
   mode): the results live as long as the session. A sky whose stop pre-lights stars opens with them lit, so `go` and
   `reset` are handed the level they open. */
export function useDeepSkySession(week: number, stop: DeepSkyStop, build?: typeof generateAsync): PlaySession {
  const levels = useDeepSkyLevels(week, stop, build);
  const set = useMemo<PlaySet>(() => ({ count: stop.skies, name: i => `Sky ${i + 1}`, unitLabel: 'LEVEL', finishLabel: 'DONE' }), [stop.skies]);
  const [state, raw] = useReducer(gameReducer, stop.skies, initialGameState);
  const level = levels[state.idx];

  const dispatch = useCallback((a: GameAction) => {
    if (a.type === 'go') raw({ ...a, lv: a.lv ?? levels[a.idx] });
    else if (a.type === 'reset') raw({ ...a, lv: a.lv ?? level });
    else raw(a);
  }, [levels, level]);

  /* the open sky arrived after it was opened: light its pre-lit stars (they can't be dimmed, so an empty board with
     pre-lit stars is always one that hasn't had them yet) */
  useEffect(() => {
    if (level && !state.placed.length && prelitOf(level).length) raw({ type: 'reset', lv: level });
  }, [level, state.placed.length]);

  const [expanded, setExpanded] = useState(false);
  const [dim, setDim] = useState(prefersMoreContrast);
  const toggleExpanded = useCallback(() => setExpanded(v => !v), []);
  const toggleDim = useCallback(() => setDim(v => !v), []);

  return {
    day: stop.day, levels, level, state, dispatch, set, features: DEEP_SKY_FEATURES, save: null,
    view: { expanded, dim, toggleExpanded, toggleDim },
  };
}
