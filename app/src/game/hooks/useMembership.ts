import { useCallback, useEffect, useRef, useState } from 'react';
import { billing, type BillingService } from '../../services/billing';
import type { AccessState, SyncOutcome } from './useAccess';

/** none: this account has no subscription to manage (a gift, say) · failed: the shop could not be asked */
export type ManageProblem = 'none' | 'failed';

export interface Membership {
  busy: 'restore' | 'manage' | null;
  /** what the last "Restore purchases" found; null before it is asked */
  restored: SyncOutcome | null;
  manageProblem: ManageProblem | null;
  restore: () => void;
  /** open the shop's own page for the subscription, where it can be cancelled */
  manage: () => void;
}

const goTo = (url: string) => window.location.assign(url);

/* Looking after what has been bought: reading the purchases again, and the way to the shop's subscription page. The shop
   is only asked when a button is pressed. An answer that lands after the page has gone is dropped. */
export function useMembership(
  access: Pick<AccessState, 'sync'>, userId: string, service: BillingService = billing, open: (url: string) => void = goTo,
): Membership {
  const [busy, setBusy] = useState<Membership['busy']>(null);
  const [restored, setRestored] = useState<SyncOutcome | null>(null);
  const [manageProblem, setManageProblem] = useState<ManageProblem | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { sync } = access;

  const start = (what: 'restore' | 'manage') => { setBusy(what); setRestored(null); setManageProblem(null); };

  const restore = useCallback(async () => {
    start('restore');
    const outcome = await sync(userId);
    if (!mounted.current) return;
    setBusy(null);
    setRestored(outcome);
  }, [sync, userId]);

  const manage = useCallback(async () => {
    start('manage');
    const res = await service.manageUrl(userId);
    if (!mounted.current) return;
    setBusy(null);
    if (res.ok && res.data) return open(res.data);
    setManageProblem(res.ok ? 'none' : 'failed');
  }, [service, userId, open]);

  return { busy, restored, manageProblem, restore, manage };
}
