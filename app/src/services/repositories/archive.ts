import { isMatchLevel } from '../../domain/match';
import { SITE_COUNT } from '../../domain/sites';
import type { Level } from '../../domain/types';
import { fail, ok, type Result } from '../result';
import { supabase } from '../supabase/client';
import { isMissingFunction, isMissingTable, toResult } from '../supabase/guard';
import type { StoredClear } from './siteClears';

/* Past nights (app/sql/…-archive.sql). Their clears live in a table of their own, which no streak, moon, board or
   statistic reads. */

/** The past nights that can be opened, whoever asks. No function yet reads as no archive. */
export async function getArchiveDays(): Promise<Result<number[]>> {
  const { data, error } = await supabase.rpc('archive_days');
  if (isMissingFunction(error)) return ok([]);
  const res = toResult('getArchiveDays', data as unknown, error);
  if (!res.ok) return res;
  return ok(Array.isArray(res.data) ? res.data.filter((d): d is number => Number.isInteger(d)) : []);
}

/** A past night's seven levels, in site order. Needs Stargazer+: without it the failure's reason is 'locked'. */
export async function getArchiveWeek(day: number): Promise<Result<Level[]>> {
  const { data, error } = await supabase.rpc('archive_week', { p_day: day });
  const res = toResult('getArchiveWeek', data as unknown, error);
  if (!res.ok) return res;
  const week = res.data;
  if (Array.isArray(week) && week.length === SITE_COUNT && week.every(isMatchLevel)) return ok(week);
  return fail('archive night ' + day + ': the server sent something that is not a week');
}

/** Record a cleared archive sky. The server checks the stars lit against its own level and keeps the better run. */
export async function recordArchiveClear(day: number, idx: number, nodes: readonly number[]): Promise<Result<null>> {
  const { error } = await supabase.rpc('record_archive_clear', { p_day: day, p_idx: idx, p_nodes: nodes });
  return toResult('recordArchiveClear', null, error);
}

export interface ArchiveClear extends StoredClear { day: number }

interface Row { day_number: number; site_index: number; cats_used: number; par: number; stars: number }

/** The player's own archive clears between two days (inclusive). */
export async function getArchiveClears(userId: string | null, fromDay: number, toDay: number): Promise<Result<ArchiveClear[]>> {
  if (!userId) return ok([]);
  const { data, error } = await supabase.from('archive_clears')
    .select('day_number, site_index, cats_used, par, stars').eq('user_id', userId).gte('day_number', fromDay).lte('day_number', toDay);
  if (isMissingTable(error)) return ok([]);
  const res = toResult('getArchiveClears', (data ?? []) as Row[], error);
  return res.ok ? ok(res.data.map(r => ({ day: r.day_number, site: r.site_index, used: r.cats_used, par: r.par, stars: r.stars }))) : res;
}
