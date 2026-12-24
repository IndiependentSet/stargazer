import { useState } from 'react';
import { nightAccess, type Access } from '../../../../domain/access';
import type { Night } from '../../../../domain/types';
import { useArchiveNights } from '../../../../game/hooks/useArchive';
import { useNights } from '../../../../game/hooks/useNights';
import { monthOf } from '../../copy';
import { ARCHIVE_HINT } from '../Plus/plusCopy';
import { MonthCard } from './MonthCard';

/** What Me needs to know about buying and past nights; null draws it as it was before payments. */
export interface ArchiveDoor {
  access: Access;
  /** the nights the archive holds; null while it isn't known */
  days: ReadonlySet<number> | null;
  /** a past night was tapped: open it, or say how it opens */
  onNight: (day: number, opening: 'open' | 'locked') => void;
}

interface Props {
  userId: string;
  today: number;
  /** this month's nights */
  month: Night[];
  door: ArchiveDoor;
  wide?: boolean;
  fill?: boolean;
}

/* Me's calendar with the archive behind it: every month that has a night to open, and each past night a way in. */
export function ArchiveMonths({ userId, today, month, door, wide, fill }: Props) {
  const { access, days } = door;
  const [shown, setShown] = useState(today);
  const m = monthOf(shown);
  const first = m.days[0], last = m.days[m.days.length - 1];
  const thisMonth = today >= first && today <= last;
  const earlierNights = useNights(thisMonth ? null : userId, first, last, today, []);
  const again = useArchiveNights(access, userId, first, last);
  if (!days?.size) return <MonthCard today={today} month={month} wide={wide} fill={fill} />;

  const oldest = Math.min(...days);
  return (
    <MonthCard today={today} month={thisMonth ? month : earlierNights} shown={shown} wide={wide} fill={fill} archive={{
      opening: day => nightAccess(access, day, today, days),
      charted: day => again.nights.find(n => n.day === day)?.charted ?? 0,
      onNight: day => door.onNight(day, access.plus ? 'open' : 'locked'),
      onEarlier: first > oldest ? () => setShown(first - 1) : null,
      onLater: thisMonth ? null : () => setShown(last + 1),
      hint: access.plus ? ARCHIVE_HINT.open : ARCHIVE_HINT.locked,
    }} />
  );
}
