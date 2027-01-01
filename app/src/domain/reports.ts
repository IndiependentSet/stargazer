/* Reporting a handle or picture: what can be reported, why, and what each side is told once an admin has decided.
   app/sql/2027-01-01-player-reports.sql is the authority on who may do what. Pure. */

export type ReportWhat = 'handle' | 'picture';
export type ReportReason = 'illegal' | 'abusive' | 'impersonation' | 'other';
/** `gone`: the player had already changed it when an admin looked */
export type ReportOutcome = 'kept' | 'removed' | 'gone';

export const REPORT_REASONS: readonly { id: ReportReason; label: string }[] = [
  { id: 'abusive', label: 'Insulting, hateful or sexual' },
  { id: 'impersonation', label: 'Pretends to be someone, or shows them without permission' },
  { id: 'illegal', label: 'Against the law' },
  { id: 'other', label: 'Something else' },
];
export const reasonLabel = (reason: ReportReason): string => REPORT_REASONS.find(r => r.id === reason)?.label ?? reason;

/** The longest explanation or note the server takes (the column checks say the same). */
export const REPORT_TEXT_MAX = 500;
/** These two say too little on their own: the player has to explain. */
export const needsDetails = (reason: ReportReason): boolean => reason === 'illegal' || reason === 'other';

/** A decision the player should know of: about something of theirs (`mine`), or about a report they made. */
export interface PlayerMessage {
  id: number;
  mine: boolean;
  what: ReportWhat;
  handle: string;
  reason: ReportReason;
  status: ReportOutcome;
  note: string;
  decided_at: string;
  seen: boolean;
}

export function messageText(m: PlayerMessage): { title: string; body: string } {
  if (m.mine) {
    return {
      title: m.what === 'picture' ? 'Your picture was removed' : `Your handle @${m.handle} was replaced`,
      body: `It was reported as “${reasonLabel(m.reason)}” and a person checked it against the Terms. You can choose another one.`,
    };
  }
  const thing = m.what === 'picture' ? `@${m.handle}’s picture` : `the handle @${m.handle}`;
  return {
    title: `You reported ${thing}`,
    body: m.status === 'removed' ? 'A person checked it and it was removed. Thank you.'
      : m.status === 'gone' ? 'It had already been changed when we looked. Thank you.'
      : 'A person checked it and it can stay: it isn’t against the Terms.',
  };
}

/** A report as an admin sees it. */
export interface Report {
  id: number;
  player_id: string;
  what: ReportWhat;
  reason: ReportReason;
  details: string;
  /** the handle when it was reported, and the one the player has now */
  handle: string;
  handle_now: string;
  picture: string | null;
  still_there: boolean;
  reporter: string;
  status: 'open' | ReportOutcome;
  note: string;
  created_at: string;
  decided_at: string | null;
}

/** Every open report of one handle or picture: one decision settles them together. Oldest first, as the server lists them. */
export function groupReports(reports: readonly Report[]): Report[][] {
  const groups = new Map<string, Report[]>();
  for (const r of reports) {
    if (r.status !== 'open') continue;
    const key = [r.player_id, r.what, r.picture ?? r.handle].join('|');
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()];
}

/** What was decided lately, newest first, each decision once. */
export function settledReports(reports: readonly Report[]): Report[] {
  const seen = new Set<string>();
  return reports.filter(r => {
    const key = [r.player_id, r.what, r.decided_at].join('|');
    if (r.status === 'open' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
