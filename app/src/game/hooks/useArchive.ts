import { useMemo } from 'react';
import { hasArchive, type Access } from '../../domain/access';
import { tallyNights } from '../../domain/nights';
import type { Level, Night } from '../../domain/types';
import { useResource } from '../../hooks/useResource';
import { getArchiveClears, getArchiveDays, getArchiveWeek, type ArchiveClear } from '../../services/repositories/archive';

const NO_CLEARS: ArchiveClear[] = [];

/** The past nights the archive holds, for `nightAccess`. days: null while it isn't known, or when there is no archive to
    speak of (not even asked) · loading: an answer is still on its way */
export function useArchiveList(access: Access | null): { days: ReadonlySet<number> | null; loading: boolean } {
  const res = useResource(hasArchive(access) ? 'archive-days' : null, getArchiveDays);
  const days = useMemo(() => (res.data ? new Set(res.data) : null), [res.data]);
  return { days, loading: res.loading };
}

export const useArchiveDays = (access: Access | null): ReadonlySet<number> | null => useArchiveList(access).days;

export interface ArchiveNights {
  /** the player's own archive clears in the range */
  clears: ArchiveClear[];
  /** the same, counted by night: apart from `useNights`, because an archive clear never fills a moon */
  nights: Night[];
  reload: () => void;
}

/** What the player has charted in the archive from `fromDay` to `toDay`. A failed read shows nothing charted. */
export function useArchiveNights(access: Access | null, userId: string | null, fromDay: number, toDay: number): ArchiveNights {
  /* somebody whose Stargazer+ has ended still sees what they charted */
  const asked = userId && hasArchive(access);
  const res = useResource(asked ? `archive-clears:${userId}:${fromDay}:${toDay}` : null, () => getArchiveClears(userId, fromDay, toDay));
  const clears = res.data ?? NO_CLEARS;
  const nights = useMemo(() => tallyNights(clears.map(c => ({ day: c.day, site: c.site, perfect: c.used <= c.par }))), [clears]);
  return { clears, nights, reload: res.reload };
}

export interface ArchiveWeek {
  /** locked: the server says Stargazer+ opens it · error: it could not be read, worth trying again */
  status: 'loading' | 'open' | 'locked' | 'error';
  levels: Level[] | null;
  reload: () => void;
}

/** One past night's seven levels, from the server, which checks that the player may have them. */
export function useArchiveWeek(day: number, userId: string | null): ArchiveWeek {
  const res = useResource(`archive-week:${userId}:${day}`, () => getArchiveWeek(day));
  const status = res.loading ? 'loading' : res.data ? 'open' : res.locked ? 'locked' : 'error';
  return { status, levels: res.data ?? null, reload: res.reload };
}
