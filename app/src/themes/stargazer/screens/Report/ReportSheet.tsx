import { useEffect, useRef } from 'react';
import { parseAvatar } from '../../../../domain/avatar';
import { TERMS_URL } from '../../../../domain/legal';
import { displayName, initial } from '../../../../domain/profile';
import { needsDetails, REPORT_REASONS, REPORT_TEXT_MAX } from '../../../../domain/reports';
import { useReport } from '../../../../game/account/useReport';
import { Button } from '../../kit/Button';
import { Avatar, Note } from '../../kit/Page';
import { Pills } from '../../kit/Pills';
import type { Reportable } from '../../kit/ReportContext';
import styles from './Report.module.css';

/* Reporting a player, over the page it was opened from: their handle or (when it is a photo) their picture, why, and a
   few words. A person reads it on /reports.html; the answer comes back under Me. */
export function ReportSheet({ player, onClose }: { player: Reportable; onClose: () => void }) {
  const photo = parseAvatar(player.avatar)?.kind === 'photo';
  const r = useReport(player.id, photo ? 'picture' : 'handle');
  const name = displayName(player) || 'this player';
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus();
  }, []);

  return (
    <div className={`sg ${styles.scrim}`} onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div ref={panel} className={styles.sheet} role="dialog" aria-modal="true" aria-label={`Report ${name}`} tabIndex={-1}>
        <div className={styles.head}>
          <Avatar letter={initial(player)} avatar={player.avatar} size={44} tone="soft" />
          <h2>{r.phase === 'sent' ? 'Report sent' : `Report ${name}`}</h2>
        </div>
        {r.phase === 'sent' ? (
          <>
            <p className={styles.copy}>Thank you. A person will look at it, and the answer will be waiting for you under Me.</p>
            <Button block size="md" onClick={onClose}>Done</Button>
          </>
        ) : (
          <>
            {photo && <Pills stretch label="What to report" value={r.what} onChange={r.setWhat} items={[{ id: 'picture', label: 'Picture' }, { id: 'handle', label: 'Handle' }]} />}
            <fieldset className={styles.reasons}>
              <legend>What’s wrong with their {r.what}?</legend>
              {REPORT_REASONS.map(o => (
                <label key={o.id} className={styles.reason}>
                  <input type="radio" name="reason" checked={r.reason === o.id} onChange={() => r.setReason(o.id)} />{o.label}
                </label>
              ))}
            </fieldset>
            <label className={styles.details}>
              {r.reason && needsDetails(r.reason) ? 'Tell us why' : 'Anything to add? (optional)'}
              <textarea rows={2} maxLength={REPORT_TEXT_MAX} value={r.details} onChange={e => r.setDetails(e.target.value)} />
            </label>
            <p className={styles.copy}>Only send what you honestly believe is true. They won’t know who reported them. <a href={TERMS_URL}>Terms</a></p>
            {r.error && <Note tone="error">{r.error}</Note>}
            <div className={styles.actions}>
              <Button kind="ghost" size="md" onClick={onClose}>Cancel</Button>
              <Button size="md" disabled={!r.ready} onClick={r.send}>{r.phase === 'sending' ? 'Sending…' : 'Send report'}</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
