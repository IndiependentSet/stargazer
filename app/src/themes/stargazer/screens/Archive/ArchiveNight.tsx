import { useEffect, useState } from 'react';
import type { SkyNames } from '../../../../game/hooks/useSkyNames';
import { useArchiveSession } from '../../../../game/useArchiveSession';
import { Button } from '../../kit/Button';
import { DeskPage } from '../../kit/DeskPage';
import { Note, TopBar } from '../../kit/Page';
import { nightDate } from '../../copy';
import { ARCHIVE_HINT, ARCHIVE_RULE } from '../Plus/plusCopy';
import { NightChartedScreen } from '../Sky/NightChartedScreen';
import { NightSky } from '../Sky/DailySky';
import { tonightState } from '../Tonight/tonight';

interface Props {
  day: number;
  userId: string;
  atlas: SkyNames;
  onSaved: () => void;
  onBack: () => void;
  /** the server says it has to be bought (Stargazer+ has just ended, say); null when there is nothing to offer */
  onLocked: (() => void) | null;
}

/* A past night, sky by sky, like tonight's, with its rule always in sight: nothing charted here counts anywhere. Mount it with a
   `key` per night. */
export function ArchiveNight({ day, userId, atlas, onSaved, onBack, onLocked }: Props) {
  const session = useArchiveSession(day, userId);
  const { status, state, levels, dispatch } = session;
  const [finished, setFinished] = useState(false);
  const t = tonightState(state.results, state.idx);

  /* a night half charted before opens on its first dark sky: only as it is read back, before anything has been touched */
  const resume = state.event === null && t.next !== state.idx ? t.next : null;
  useEffect(() => { if (resume !== null) dispatch({ type: 'go', idx: resume }); }, [resume, dispatch]);

  if (status !== 'open') {
    return (
      <DeskPage active="me" tone="night">
        <TopBar title={nightDate(day)} onBack={onBack} backLabel="Me" />
        {status === 'loading' && <Note>Finding that night’s skies…</Note>}
        {status === 'locked' && <><Note>{ARCHIVE_HINT.locked}</Note>{onLocked && <Button block onClick={onLocked}>See the plans</Button>}</>}
        {status === 'error' && <><Note tone="error">Couldn’t open that night.</Note><Button block onClick={session.reload}>Try again</Button></>}
      </DeskPage>
    );
  }
  if (finished) {
    return <NightChartedScreen day={day} results={state.results} figure={levels[levels.length - 1] ?? null} streak={0} signedIn atlas={atlas} past
      onSaved={onSaved} onSignIn={onBack} onBack={onBack} />;
  }
  return (
    <NightSky session={session} userId={userId} active="me" name={nightDate(day)} title={`${nightDate(day)} · sky ${state.idx + 1} of ${session.set.count}`}
      backLabel="Me" onBack={onBack} doneLabel="See the figure" onNightDone={() => setFinished(true)} rule={ARCHIVE_RULE} />
  );
}
