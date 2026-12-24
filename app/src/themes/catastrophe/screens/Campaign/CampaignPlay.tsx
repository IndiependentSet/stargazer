import type { CampaignClears, Chapter } from '../../../../domain/campaign';
import { GameScreen } from '../../game/GameScreen';
import type { RecordClear, SaveClear } from '../../../../game/hooks/useCampaignClears';
import { useCampaignSession } from '../../../../game/useCampaignSession';
import type { StaffBadgeInfo } from '../../../../ui';
import { Notice } from '../Notice';

interface Props {
  chapter: Chapter;
  startLevelNo: number;
  clears: CampaignClears;
  record: RecordClear;
  saveClear: SaveClear;
  userId: string | null;
  voyageOpen?: boolean;
  badge: StaffBadgeInfo;
  onOpenAccount: () => void;
  onOpenHub: () => void;
}

/* One chapter on the board. Mounted only while it is being played, so its board state ends with it; the clears live above, in the Shell. */
export function CampaignPlay({ chapter, startLevelNo, clears, record, saveClear, userId, voyageOpen, badge, onOpenAccount, onOpenHub }: Props) {
  const session = useCampaignSession(chapter, startLevelNo, clears, record, saveClear, voyageOpen);
  if (session.locked) return <Notice onBack={onOpenHub}>THIS LEVEL IS LOCKED — OPEN STARGAZER TO UNLOCK IT</Notice>;
  return <GameScreen session={session} userId={userId} badge={badge} onOpenAccount={onOpenAccount} onOpenHub={onOpenHub} />;
}
