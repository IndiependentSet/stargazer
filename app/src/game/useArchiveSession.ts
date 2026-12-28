import { useCallback, useEffect, useReducer } from 'react';
import { resultsFromClears } from '../domain/scoring';
import { DAILY_SET, SITE_COUNT } from '../domain/sites';
import type { Level, PlayFeatures } from '../domain/types';
import { getArchiveClears, recordArchiveClear } from '../services/repositories/archive';
import { useArchiveWeek, type ArchiveWeek } from './hooks/useArchive';
import { useBoardView } from './hooks/useBoardView';
import type { ClearSaver, PlaySession } from './session';
import { gameReducer, initialGameState } from './state/gameReducer';

/* no invoice to share: a past night's score goes nowhere */
const ARCHIVE_FEATURES: PlayFeatures = { hints: true, invoice: false, share: false };
const NO_LEVELS: (Level | null)[] = Array(SITE_COUNT).fill(null);

export interface ArchiveSession extends PlaySession {
  status: ArchiveWeek['status'];
  /** read the night again after an error, or once it has been bought */
  reload: () => void;
}

/* A past night as a game session: its own board, apart from tonight's. A clear is written to the archive and nowhere
   else, so it can't touch the streak, the moons, a board, the statistics or the night kept on the device for a
   signed-out player (`pendingNight`). The board starts from what the player had charted in the archive before. Mount it
   with a `key` per night. */
export function useArchiveSession(day: number, userId: string | null): ArchiveSession {
  const { status, levels: week, reload } = useArchiveWeek(day, userId);
  const [state, dispatch] = useReducer(gameReducer, undefined, () => initialGameState());
  const view = useBoardView();
  const levels = week ?? NO_LEVELS;

  useEffect(() => {
    if (!userId || status !== 'open') return;
    let live = true;
    getArchiveClears(userId, day, day).then(r => {
      if (live && r.ok) dispatch({ type: 'restore', results: resultsFromClears(r.data, SITE_COUNT) });
    });
    return () => { live = false; };
  }, [userId, day, status]);

  /* the server scores the stars themselves; a clear is saved in the commit it happens in, when `placed` is still its cover */
  const { placed } = state;
  const save = useCallback<ClearSaver>((_userId, idx) => recordArchiveClear(day, idx, placed), [day, placed]);

  return {
    status, reload, day, levels, level: levels[state.idx] ?? null, state, dispatch,
    set: DAILY_SET, features: ARCHIVE_FEATURES, save, view,
  };
}
