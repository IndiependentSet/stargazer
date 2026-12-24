import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Access } from '../../domain/access';
import { getAccess, syncBilling } from '../../services/repositories/access';
import { withTimeout, type Result } from '../../services/result';

/** How long a screen waits to hear what the player may open before it goes on without knowing. */
export const ACCESS_TIMEOUT_MS = 5000;

/** The two server calls behind it. */
export interface AccessRepo { read: () => Promise<Result<Access>>; sync: () => Promise<Result<null>> }
const SERVER_REPO: AccessRepo = { read: getAccess, sync: syncBilling };

export interface SyncOutcome {
  /** false when the shop could not be asked again (offline, or asked too often) */
  synced: boolean;
  /** what the server says now; null when it could not say, or another player has signed in meanwhile */
  access: Access | null;
}

export interface AccessState {
  /** loading: not asked yet, or no answer yet · known: `access` is the server's word · unknown: it could not say */
  status: 'loading' | 'known' | 'unknown';
  /** null unless `known`; the rules in domain/access.ts take it as it is, and read null as "no offers, nothing locked" */
  access: Access | null;
  /** ask the server again, e.g. on the way back from a Meteor Rush run */
  refresh: () => Promise<Access | null>;
  /** have the server read the player's purchases again from the shop, then ask it: after paying, or for "Restore
      purchases". `forUser` is who it is for: it does nothing when they are no longer the one signed in. */
  sync: (forUser: string) => Promise<SyncOutcome>;
}

/** The last thing the server said, and to whom (`userId` null: a signed-out visitor); `access` null when it could not say. */
interface Answer { userId: string | null; access: Access | null }

/* What this player may open, asked on every sign-in change. An answer belongs to the player it was asked for, so one
   player's is never shown to another, and the newest question wins over a slower, older one. When the server can't be
   asked, that is `unknown`, not "payments off": nothing is offered, nothing is claimed to be open, and the server still
   refuses what it must. A failed re-read keeps what the server last said to this player. */
export function useAccess(userId: string | null, ready: boolean, repo: AccessRepo = SERVER_REPO): AccessState {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const player = useRef(userId);
  const asked = useRef(0);

  const refresh = useCallback(async (): Promise<Access | null> => {
    const mine = ++asked.current, who = player.current;
    const res = await withTimeout(repo.read(), ACCESS_TIMEOUT_MS);
    if (player.current !== who) return null;
    const access = res.ok ? res.data : null;
    if (mine === asked.current) {
      setAnswer(prev => (access === null && prev?.userId === who && prev.access ? prev : { userId: who, access }));
    }
    return access;
  }, [repo]);

  const sync = useCallback(async (forUser: string): Promise<SyncOutcome> => {
    if (player.current !== forUser) return { synced: false, access: null };
    const res = await repo.sync();
    if (player.current !== forUser) return { synced: false, access: null };
    return { synced: res.ok, access: await refresh() };   // the webhook may have got there first, so read even when it failed
  }, [repo, refresh]);

  useEffect(() => {
    player.current = userId;
    if (ready) void refresh();
  }, [userId, ready, refresh]);

  const mine = ready && answer && answer.userId === userId ? answer : null;
  const status = !mine ? 'loading' : mine.access ? 'known' : 'unknown';
  const access = mine?.access ?? null;
  return useMemo(() => ({ status, access, refresh, sync }), [status, access, refresh, sync]);
}
