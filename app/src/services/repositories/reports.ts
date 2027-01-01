import type { PlayerMessage, Report, ReportOutcome, ReportReason, ReportWhat } from '../../domain/reports';
import { ok, type Result } from '../result';
import { supabase } from '../supabase/client';
import { toResult } from '../supabase/guard';

/* Reports of handles and pictures, all through the functions in app/sql/2027-01-01-player-reports.sql: the table itself
   can't be read or written from here, and the admin ones are checked in Postgres. */

export async function reportPlayer(playerId: string, what: ReportWhat, reason: ReportReason, details: string): Promise<Result<null>> {
  const { error } = await supabase.rpc('report_player', { p_player: playerId, p_what: what, p_reason: reason, p_details: details });
  return toResult('reportPlayer', null, error);
}

/** Decisions the signed-in player should know of, newest first. */
export async function myMessages(): Promise<Result<PlayerMessage[]>> {
  const { data, error } = await supabase.rpc('my_messages');
  return toResult('myMessages', (data || []) as PlayerMessage[], error);
}

export async function messagesSeen(): Promise<Result<null>> {
  const { error } = await supabase.rpc('messages_seen');
  return toResult('messagesSeen', null, error);
}

/** Admins: what is open, and what was decided in the last 30 days. */
export async function listReports(): Promise<Result<Report[]>> {
  const { data, error } = await supabase.rpc('list_reports');
  return toResult('listReports', (data || []) as Report[], error);
}

/** Admins: how many handles and pictures wait for a decision. */
export async function openReports(): Promise<Result<number>> {
  const { data, error } = await supabase.rpc('open_reports');
  const res = toResult('openReports', data as number | null, error);
  return res.ok ? ok(Number(res.data) || 0) : res;
}

/** Admins: settle every open report of the same handle or picture. */
export async function decideReport(id: number, remove: boolean, note: string): Promise<Result<ReportOutcome>> {
  const { data, error } = await supabase.rpc('decide_report', { p_id: id, p_remove: remove, p_note: note });
  return toResult('decideReport', data as ReportOutcome, error);
}
