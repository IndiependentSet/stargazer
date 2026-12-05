import type { DeepSkyStop } from '../../../../domain/deepSky';
import type { Level } from '../../../../domain/types';
import { useDeepSkySession } from '../../../../game/useDeepSkySession';
import { Button } from '../../kit/Button';
import { SkyPlay } from '../../play/SkyPlay';
import { skyEntries } from '../../play/sky';
import { twistNames } from './deepSkyCopy';

interface Props {
  week: number;
  stop: DeepSkyStop;
  onBack: () => void;
  /** the Heart charted: on to naming it */
  onHeartCharted?: (figure: Level) => void;
}

/* One Deep Sky stop on the board: its skies in turn, any of them open from the dots or the list. Nothing is saved.
   The Heart can be skipped straight to naming it (this whole page is a preview behind VITE_DEEP_SKY). */
export function DeepSkyPlay({ week, stop, onBack, onHeartCharted }: Props) {
  const session = useDeepSkySession(week, stop);
  const { state, levels, set, dispatch } = session;
  const goTo = (i: number) => { if (i >= 0 && i < set.count && levels[i]) dispatch({ type: 'go', idx: i }); };
  const next = state.idx + 1;
  const done = state.results.every(Boolean);
  const heart = stop.kind === 'heart' && onHeartCharted && session.level && state.results[state.idx] ? session.level : null;
  const skippable = stop.kind === 'heart' && onHeartCharted && session.level && !state.results[state.idx] ? session.level : null;
  const where = stop.kind === 'heart' ? stop.name : `${stop.name}${stop.nickname ? ` “${stop.nickname}”` : ''}`;
  return (
    <SkyPlay session={session} userId={null} active="tonight" title={set.count > 1 ? `${where} · sky ${state.idx + 1} of ${set.count}` : where}
      onBack={onBack} backLabel="Deep Sky"
      skies={set.count > 1 ? { entries: skyEntries(state.results, state.idx), heading: `${where} · ${twistNames(stop.twists)}`, canOpen: i => !!levels[i], onOpen: goTo } : undefined}
      primary={heart ? { label: 'Name the Heart', onClick: () => onHeartCharted?.(heart), disabled: false }
        : done || next >= set.count ? { label: 'Back to the system', onClick: onBack, disabled: done ? false : undefined }
        : levels[next] ? { label: 'Next sky', onClick: () => goTo(next) }
        : { label: 'The next sky is still rising…', disabled: true }}
      footer={skippable && <Button block kind="ghost" size="md" onClick={() => onHeartCharted?.(skippable)}>Skip to naming (preview)</Button>} />
  );
}
