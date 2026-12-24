import { mayOffer, type Access, type AccessKey } from '../../../../domain/access';
import type { AccessState } from '../../../../game/hooks/useAccess';
import { useArchiveList } from '../../../../game/hooks/useArchive';
import { billing } from '../../../../services/billing';

export interface Shop {
  /** what the screens draw locks, counters and offers from. null draws every screen as it was before payments: they are
      off, the server hasn't said, or this build has nothing to sell with */
  access: Access | null;
  /** the past nights the archive holds; null when there is no archive to speak of */
  archiveDays: ReadonlySet<number> | null;
  /** the archive's nights have been asked for and are still to come */
  archiveLoading: boolean;
  canOffer: (key: AccessKey) => boolean;
}

/* The one place that decides whether Stargazer talks about buying at all. */
export function useShop(state: AccessState): Shop {
  const known = billing.available ? state.access : null;
  /* a member keeps seeing (and can cancel) their subscription even while payments are switched off */
  const access = known && (known.paymentsOn || known.plus) ? known : null;
  const { days: archiveDays, loading: archiveLoading } = useArchiveList(access);
  return { access, archiveDays, archiveLoading, canOffer: key => mayOffer(access, key) };
}
