import { useState } from 'react';
import type { DeepSkyWeek } from '../../../../domain/deepSky';
import type { Level } from '../../../../domain/types';
import { Button } from '../../kit/Button';
import { DeskPage } from '../../kit/DeskPage';
import { Figure } from '../../kit/Figure';
import { Fit, Split } from '../../kit/Layout';
import { Eyebrow, Note, TopBar } from '../../kit/Page';
import { cx } from '../../kit/cx';
import styles from './DeepSky.module.css';

/** What a player has said about one week's Heart: their own name for it and their vote for the fleet's. */
export interface HeartChoice { name: string; vote: string | null }

interface Props {
  plan: DeepSkyWeek;
  /** the Heart's sky, charted */
  figure: Level;
  choice: HeartChoice | null;
  onSave: (choice: HeartChoice) => void;
  onBack: () => void;
}

const MAX_NAME = 40;

/* The Heart charted: the player names it for their own atlas and votes for one of the week's three name ideas, the name
   the fleet will know it by. A preview: nothing is saved and no votes are counted yet. */
export function HeartScreen({ plan, figure, choice, onSave, onBack }: Props) {
  const ideas = plan.heartNames;
  const [name, setName] = useState(choice?.name ?? ideas[0]);
  const [vote, setVote] = useState<string | null>(choice?.vote ?? null);
  const clean = name.trim();
  const saved = !!choice && choice.name === clean && choice.vote === vote;
  return (
    <DeskPage active="tonight" tone="result">
      <TopBar onBack={onBack} backLabel="Deep Sky" />
      <Split
        before={<>
          <Eyebrow>Heart of {plan.system} · charted</Eyebrow>
          <h1 className={styles.heartTitle}>The heart of the system.</h1>
        </>}
        lead={<Fit max={260}><Figure figure={figure} mode="lit" lit={figure.sol} /></Fit>}
        after={<>
          <div className={styles.naming}>
            <label className={styles.label} htmlFor="heart-name">Your name for it</label>
            <input id="heart-name" className={styles.input} value={name} maxLength={MAX_NAME} onChange={e => setName(e.target.value)} />
          </div>
          <div className={styles.naming} role="radiogroup" aria-label="The fleet's vote">
            <span className={styles.label}>The fleet’s vote: which name should everyone know it by?</span>
            {ideas.map(i => (
              <button key={i} role="radio" aria-checked={vote === i} className={cx(styles.vote, vote === i && styles.voted)} onClick={() => setVote(i)}>{i}</button>
            ))}
          </div>
          {saved && <Note>Named “{choice.name}”{choice.vote ? `, and your vote is in for “${choice.vote}”` : ''}. The fleet’s name is read out on Monday.</Note>}
          <Note>Preview: nothing is saved and no votes are counted yet.</Note>
          <Button block disabled={!clean || saved} onClick={() => onSave({ name: clean, vote })}>{vote ? 'Name it and vote' : 'Name it'}</Button>
        </>} />
    </DeskPage>
  );
}
