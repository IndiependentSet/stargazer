import { useState } from 'react';
import type { Access } from '../../../../domain/access';
import type { AccessState } from '../../../../game/hooks/useAccess';
import { useMembership } from '../../../../game/hooks/useMembership';
import { Button } from '../../kit/Button';
import { PLUS, plusLine, restoreText, voyageLine } from './plusCopy';
import styles from './Plus.module.css';

export const PlusBadge = () => <span className={styles.badge}>{PLUS}</span>;

interface Props {
  userId: string;
  access: Access;
  sync: AccessState['sync'];
  /** null when there is nothing left to offer */
  onPlans: (() => void) | null;
}

const PROBLEM = { none: 'There’s no subscription to manage on this account.', failed: 'Couldn’t reach the shop. Try again in a moment.' };

/** Part of Edit profile: what the player has, until when, and the ways to manage or restore it. */
export function MemberCard({ userId, access, sync, onPlans }: Props) {
  const m = useMembership({ sync }, userId);
  const [now] = useState(Date.now);
  const voyage = voyageLine(access);
  const restored = m.restored && restoreText(m.restored);
  return (
    <section className={styles.member} aria-label={PLUS}>
      <div><PlusBadge /></div>
      <p>{plusLine(access, now)}{voyage && <><br />{voyage}</>}</p>
      {access.plus && <p>If you cancel, your moons, atlas and voyage progress are kept.</p>}
      <div className={styles.memberActions}>
        {access.plus && <Button size="sm" kind="soft" disabled={!!m.busy} onClick={m.manage}>{m.busy === 'manage' ? 'Opening…' : 'Manage subscription'}</Button>}
        {onPlans && <Button size="sm" onClick={onPlans}>See the plans</Button>}
        <Button size="sm" kind="ghost" disabled={!!m.busy} onClick={m.restore}>{m.busy === 'restore' ? 'Checking…' : 'Restore purchases'}</Button>
      </div>
      <div role="status">
        {restored && <p className={restored.error ? styles.error : undefined}>{restored.text}</p>}
        {m.manageProblem && <p className={styles.error}>{PROBLEM[m.manageProblem]}</p>}
      </div>
    </section>
  );
}
