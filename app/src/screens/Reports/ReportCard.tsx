import { useState } from 'react';
import { initial } from '../../domain/profile';
import { reasonLabel, REPORT_TEXT_MAX, type Report } from '../../domain/reports';
import { Button } from '../../themes/stargazer/kit/Button';
import { Avatar } from '../../themes/stargazer/kit/Page';
import styles from './Reports.module.css';

/** One reported handle or picture: how it looked, everyone's reasons, a note to its owner, and the decision. */
export function ReportCard({ group, busy, onDecide }: { group: Report[]; busy: boolean; onDecide: (remove: boolean, note: string) => void }) {
  const [note, setNote] = useState('');
  const r = group[0];
  return (
    <section className={styles.card} aria-label={`${r.what} of @${r.handle}`}>
      <div className={styles.about}>
        {r.what === 'picture' && <Avatar letter={initial({ username: r.handle })} avatar={r.picture} size={128} />}
        <div>
          <h2>@{r.handle}</h2>
          <p>Reported: their {r.what}{r.handle_now !== r.handle && <> · now @{r.handle_now}</>}</p>
        </div>
      </div>
      <ul className={styles.reasons}>
        {group.map(x => <li key={x.id}><b>{reasonLabel(x.reason)}</b> · @{x.reporter}{x.details && <q>{x.details}</q>}</li>)}
      </ul>
      {r.still_there ? (
        <>
          <label className={styles.note}>If you remove it, a note to the player: which rule, and why
            <textarea rows={2} maxLength={REPORT_TEXT_MAX} value={note} onChange={e => setNote(e.target.value)} />
          </label>
          <div className={styles.actions}>
            <Button size="sm" disabled={busy || !note.trim()} onClick={() => onDecide(true, note)}>{r.what === 'picture' ? 'Remove the picture' : 'Replace the handle'}</Button>
            <Button size="sm" kind="outline" disabled={busy} onClick={() => onDecide(false, '')}>Leave it</Button>
          </div>
        </>
      ) : (
        <div className={styles.actions}>
          <span>They have already changed it.</span>
          <Button size="sm" kind="outline" disabled={busy} onClick={() => onDecide(true, '')}>Close</Button>
        </div>
      )}
    </section>
  );
}
