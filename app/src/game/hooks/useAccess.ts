import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Access } from '../../domain/access';
import { msToNextDay } from '../../domain/calendar';
import { getAccess, syncBilling, type SyncRefusal } from '../../services/repositories/access';
import { withTimeout, type Result } from '../../services/result';

/** How long a screen waits to hear what the player may open before it goes on without knowing. */
export const ACCESS_TIMEOUT_MS = 5000;
/** How long the server has to read the player's purchases from the shop. */
export const SYNC_TIMEOUT_MS = 15_000;
/** Coming back to the page asks again, but not more often than this. */
export const REASK_GAP_MS = 5000;
/** The day's Rush runs start again at midnight UTC; asked a little after, by the server's clock too. */
const PAST_MIDNIGHT_MS = 2000;

/** The two server calls behind it. */
export interface AccessRepo { read: () => Promise<Result<Access>>; sync: () => Promise<Result<null, SyncRefusal>> }
const SERVER_REPO: AccessRepo = { read: getAccess, sync: syncBilling };

export interface SyncOutcome {
  /** false when the shop could not be asked again (offline, or asked too often) */
  synced: boolean;
  /** why not, when the server said */
  refusal?: SyncRefusal;
  /** what the server says now; null when it could not say, or another player has signed in meanwhile */
  access: Access | null;
}

export interface AccessState {
  /** loading: not asked yet, or no answer yet · known: `access` is the server's word · unknown: it could not say */
  status: 'loading' | 'known' | 'unknown';
  /** null unless `known`; the rules in domain/access.ts take it as it is, and read null as "no offers, nothing locked" */
  access: Access | null;
  /** ask the server again, e.g. on the way back from a Meteor Rush run; null when it can't say in time */
  refresh: () => Promise<Access | null>;
  /** have the server read the player's purchases again from the shop, then ask it: after paying, or for "Restore
      purchases". `forUser` is who it is for: it does nothing when they are no longer the one signed in. */
  sync: (forUser: string) => Promise<SyncOutcome>;
}

/** The last thing the server said, and to whom (`userId` null: a signed-out visitor); `access` null when it could not say. */
interface Answer { userId: string | null; access: Access | null }

/* What this player may open, asked on every sign-in change, on coming back to the page or online, and when the day turns.
   An answer belongs to the player it was asked for, so one player's is never shown to another, and the newest question
   wins over a slower, older one; its answer is taken however late it is. When the server can't be asked, that is
   `unknown`, not "payments off": nothing is offered, nothing is claimed to be open, and the server still refuses what it
   must. A failed re-read keeps what the server last said to this player. */
export function useAccess(userId: string | null, ready: boolean, repo: AccessRepo = SERVER_REPO): AccessState {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const player = useRef(userId);
  const asked = useRef({ n: 0, at: 0 });

  const refresh = useCallback(async (): Promise<Access | null> => {
    const mine = asked.current.n + 1, who = player.current;
    asked.current = { n: mine, at: Date.now() };
    const take = (res: Result<Access>) => {
      if (player.current !== who || mine !== asked.current.n) return;
      const access = res.ok ? res.data : null;
      setAnswer(prev => (access === null && prev?.userId === who && prev.access ? prev : { userId: who, access }));
    };
    let answered = false;
    const reading = repo.read().then(res => { answered = true; take(res); return res; });
    const res = await withTimeout(reading, ACCESS_TIMEOUT_MS);
    if (!answered) take(res);
    return res.ok && player.current === who ? res.data : null;
  }, [repo]);

  const sync = useCallback(async (forUser: string): Promise<SyncOutcome> => {
    if (player.current !== forUser) return { synced: false, access: null };
    const res = await withTimeout(repo.sync(), SYNC_TIMEOUT_MS);
    if (player.current !== forUser) return { synced: false, access: null };
    const access = await refresh();   // the webhook may have got there first, so read even when it failed
    return res.ok || !res.reason ? { synced: res.ok, access } : { synced: false, refusal: res.reason, access };
  }, [repo, refresh]);

  useEffect(() => {
    player.current = userId;
    if (ready) void refresh();
  }, [userId, ready, refresh]);

  useEffect(() => {
    if (!ready) return;
    const again = () => { void refresh(); };
    const back = () => {
      if (document.visibilityState === 'visible' && Date.now() - asked.current.at >= REASK_GAP_MS) again();
    };
    let midnight: ReturnType<typeof setTimeout>;
    const plan = () => { midnight = setTimeout(() => { again(); plan(); }, msToNextDay(Date.now()) + PAST_MIDNIGHT_MS); };
    plan();
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', again);
    return () => {
      clearTimeout(midnight);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', again);
    };
  }, [ready, refresh]);

  const mine = ready && answer && answer.userId === userId ? answer : null;
  const status = !mine ? 'loading' : mine.access ? 'known' : 'unknown';
  const access = mine?.access ?? null;
  return useMemo(() => ({ status, access, refresh, sync }), [status, access, refresh, sync]);
}
