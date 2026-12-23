import { useCallback, useMemo, useReducer, useState } from 'react';
import type { DeepSkyStop } from '../domain/deepSky';
import type { PlayFeatures, PlaySet } from '../domain/types';
import { prefersMoreContrast } from './env';
import { useDeepSkyLevels } from './hooks/useDeepSkyLevels';
import type { generateAsync } from '../services/generation/generationClient';
import type { PlaySession } from './session';
import { gameReducer, initialGameState } from './state/gameReducer';

const DEEP_SKY_FEATURES: PlayFeatures = { hints: true, invoice: false, share: false };

/* One Deep Sky stop as a game session: its skies are the board's sites. Nothing is recorded yet (a preview of the
   mode): the results live as long as the session. */
export function useDeepSkySession(week: number, stop: DeepSkyStop, build?: typeof generateAsync): PlaySession {
  const levels = useDeepSkyLevels(week, stop, build);
  const set = useMemo<PlaySet>(() => ({ count: stop.skies, name: i => `Sky ${i + 1}`, unitLabel: 'LEVEL', finishLabel: 'DONE' }), [stop.skies]);
  const [state, dispatch] = useReducer(gameReducer, stop.skies, initialGameState);
  const level = levels[state.idx];

  const [expanded, setExpanded] = useState(false);
  const [dim, setDim] = useState(prefersMoreContrast);
  const toggleExpanded = useCallback(() => setExpanded(v => !v), []);
  const toggleDim = useCallback(() => setDim(v => !v), []);

  return {
    day: stop.day, levels, level, state, dispatch, set, features: DEEP_SKY_FEATURES, save: null,
    view: { expanded, dim, toggleExpanded, toggleDim },
  };
}
