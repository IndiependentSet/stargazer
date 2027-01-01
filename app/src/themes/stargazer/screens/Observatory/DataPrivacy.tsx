import { useState } from 'react';
import { PRIVACY_URL, TERMS_URL } from '../../../../domain/legal';
import { useAccountData } from '../../../../game/account/useAccountData';
import { Button } from '../../kit/Button';
import { Scroll } from '../../kit/Layout';
import { ListCard, ListRow } from '../../kit/ListCard';
import { Eyebrow, Note } from '../../kit/Page';
import styles from './Observatory.module.css';

/* Me sub-page "Privacy and data": the two legal pages, decisions on reports, a copy of everything kept about the player, and deleting the account. */
export function DataPrivacy({ onDeleted, onMessages }: { onDeleted: () => void; onMessages: () => void }) {
  const data = useAccountData(onDeleted);
  const [asking, setAsking] = useState(false);
  const open = (url: string) => () => window.location.assign(url);
  return (
    <Scroll label="Privacy and data">
      <ListCard>
        <ListRow title="Privacy" description="What we keep and why" onClick={open(PRIVACY_URL)} />
        <ListRow title="Terms" description="The rules of the game" onClick={open(TERMS_URL)} />
        <ListRow title="Messages" description="What was decided about reports" onClick={onMessages} />
        <ListRow title="Download my data" description="Everything we keep about you, as a file" action={data.busy === 'export' ? '…' : 'Download'} onClick={data.exportData} />
        {!asking && <ListRow title="Delete my account" description="For good" action="Delete" actionTone="mars" onClick={() => setAsking(true)} />}
      </ListCard>
      {asking && (
        <section className={styles.card} aria-label="Delete my account">
          <Eyebrow tone="mars">Delete my account</Eyebrow>
          <p className={styles.copy}>
            Your email, handle, picture, nights, atlas, voyage, runs, rating and friends are deleted for good. Nobody can bring them back.
            Past duels stay in your opponents’ records without your name, and a squad you made passes to another member.
          </p>
          <Button block kind="outline" size="md" disabled={data.busy !== null} onClick={data.deleteAccount}>{data.busy === 'delete' ? 'Deleting…' : 'Yes, delete everything'}</Button>
          <Button block size="md" disabled={data.busy !== null} onClick={() => setAsking(false)}>Keep my account</Button>
        </section>
      )}
      {data.error && <Note tone="error">{data.error}</Note>}
    </Scroll>
  );
}
