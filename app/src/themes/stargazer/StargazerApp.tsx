import { useMemo, useState, type ReactElement } from 'react';
import { CHAPTERS, chapterOf, chapterProgress, unlockedUpTo, type Chapter } from '../../domain/campaign';
import { initial } from '../../domain/profile';
import type { BoardKind } from '../../domain/ranking';
import { useMyPlace } from '../../game/hooks/useBoard';
import { useChallenge } from '../../game/match/useChallenge';
import { useIncomingChallenges } from '../../game/hooks/useIncomingChallenges';
import { useNights } from '../../game/hooks/useNights';
import { useSkyNames } from '../../game/hooks/useSkyNames';
import { useStreak } from '../../game/hooks/useStreak';
import type { AppState } from '../../game/useAppState';
import { useOrientation } from '../../game/useOrientation';
import { DeskContext } from './kit/DeskContext';
import type { DeskDest, DeskProps } from './kit/DeskHeader';
import type { Tab } from './kit/TabBar';
import { skyEntries } from './play/sky';
import { monthOf, planetOf, plural, weekOf } from './copy';
import { AtlasScreen } from './screens/Atlas/AtlasScreen';
import { BoardScreen } from './screens/Board/BoardScreen';
import { previewWeek, type DeepSkyStop } from '../../domain/deepSky';
import { weekNumber } from '../../domain/calendar';
import { DEEP_SKY_OPEN } from './deepSkyOpen';
import { DeepSkyPlay } from './screens/DeepSky/DeepSkyPlay';
import { DeepSkyScreen } from './screens/DeepSky/DeepSkyScreen';
import { HeartScreen, type HeartChoice } from './screens/DeepSky/HeartScreen';
import type { Level } from '../../domain/types';
import { twistNames } from './screens/DeepSky/deepSkyCopy';
import { DuelLobby } from './screens/Duel/DuelLobby';
import { DuelScreen } from './screens/Duel/DuelScreen';
import { FirstNightScreen } from './screens/FirstNight/FirstNightScreen';
import { ObservatoryScreen } from './screens/Observatory/ObservatoryScreen';
import { RushScreen } from './screens/Rush/RushScreen';
import { StatsScreen } from './screens/Stats/StatsScreen';
import { DailySky } from './screens/Sky/DailySky';
import { NightChartedScreen } from './screens/Sky/NightChartedScreen';
import { TonightScreen } from './screens/Tonight/TonightScreen';
import { previewLevel, tonightState } from './screens/Tonight/tonight';
import { VoyagePlay } from './screens/Voyage/VoyagePlay';
import { VoyageScreen } from './screens/Voyage/VoyageScreen';
import { VoyageTransit } from './screens/Voyage/VoyageTransit';

type Route = 'tonight' | 'sky' | 'charted' | 'atlas' | 'me' | 'voyage' | 'voyagePlay' | 'rush' | 'duel' | 'duelPlay' | 'board' | 'stats' | 'deepSky' | 'deepSkyPlay' | 'heart';

/** what Back reads on a board page opened from each page */
const BACK_LABEL: Partial<Record<Route, string>> = { tonight: 'Tonight', charted: 'Night charted', voyage: 'Voyage', duel: 'Star Duel', stats: 'Stats' };

interface Props {
  app: AppState;
  /** the hidden way to the old CATASTROPHE INC. look (seven taps on the title) */
  onSecret: () => void;
}

/* Stargazer: which page is showing. The state every page shares (tonight's board, the voyage record, the best
   Meteor Rush) comes from the app shell, so it is the same board the CATASTROPHE INC. look plays. */
export function StargazerApp({ app, onSecret }: Props) {
  const { auth, session, campaign, survivalBest, finishSurvival, survivalRecord } = app;
  const { userId } = auth;
  const [route, setRoute] = useState<Route>('tonight');
  const [playing, setPlaying] = useState<{ chapter: Chapter; levelNo: number } | null>(null);
  /** the flight between worlds, over the Voyage screen; `openChapter` keeps that screen on the world just charted */
  const [transit, setTransit] = useState<{ from: number; to: number } | null>(null);
  const [openChapter, setOpenChapter] = useState<number | null>(null);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [duelWith, setDuelWith] = useState<string | null>(null);
  /** a board page open from `from`: which boards it offers, and the page its Back returns to */
  /** Deep Sky's preview: which week is on show (weeks from this one) and the stop being played */
  const [deepOffset, setDeepOffset] = useState(0);
  const [deepStop, setDeepStop] = useState<DeepSkyStop | null>(null);
  /** the Heart just charted, and what the player named and voted for each week's (in memory: a preview saves nothing) */
  const [heartFigure, setHeartFigure] = useState<Level | null>(null);
  const [hearts, setHearts] = useState<Record<number, HeartChoice>>({});
  const [boardAt, setBoardAt] = useState<{ kinds: BoardKind[]; from: Route }>({ kinds: ['night', 'week', 'alltime'], from: 'tonight' });
  const openBoard = (kinds: BoardKind[], from: Route) => { setBoardAt({ kinds, from }); setRoute('board'); };
  const challenger = useChallenge();
  const ladder = boardAt.kinds.includes('duel');
  /* the last level of a world charted: the voyage screen on that world (its last stop done) with the flight to the next on top */
  const startTransit = (chapter: Chapter) => { setRoute('voyage'); setOpenChapter(chapter.index); setTransit({ from: chapter.index, to: chapter.index + 1 }); };
  const endTransit = () => { setTransit(null); setOpenChapter(null); };
  const home = route === 'tonight' || route === 'me' || route === 'charted' || route === 'stats';
  const streak = useStreak(userId, home);
  const challenges = useIncomingChallenges(userId, route === 'tonight');
  const atlas = useSkyNames(userId);
  const orientation = useOrientation({ ready: auth.ready, signedIn: !!userId, onEntry: route === 'tonight' });

  const day = session.day;
  const results = session.state.results;
  const week = weekOf(day);
  const month = monthOf(day);
  const nights = useNights(userId, Math.min(week[0].day, month.days[0]), Math.max(week[6].day, month.days[month.days.length - 1]), day, results);

  const deepWeek = Math.max(0, weekNumber(day) + deepOffset);
  const deepPlan = useMemo(() => (DEEP_SKY_OPEN ? previewWeek(deepWeek) : null), [deepWeek]);

  const tab = (t: Tab) => setRoute(t === 'tonight' ? 'tonight' : t === 'atlas' ? 'atlas' : 'me');
  const signIn = () => setRoute('me');
  const go = (d: DeskDest) => setRoute(d === 'duel' && !userId ? 'me' : d);
  const desk: DeskProps = { streak: streak.current, initial: initial({ username: auth.username }) || '?', avatar: auth.avatar, onGo: go };
  const tonight = tonightState(results, session.state.idx);
  const nightPlace = useMyPlace('night', userId, { day, enabled: (route === 'tonight' || route === 'charted') && tonight.charted > 0, refresh: String(tonight.charted) });
  const voyagePlace = useMyPlace('voyage', userId, { enabled: route === 'voyage', refresh: String(campaign.clears.size) });
  const openSky = () => {
    if (tonight.done) return setRoute('charted');
    if (tonight.next !== session.state.idx && session.levels[tonight.next]) session.dispatch({ type: 'go', idx: tonight.next });
    setRoute('sky');
  };

  if (orientation.open) {
    return <DeskContext.Provider value={desk}><FirstNightScreen onStart={() => { orientation.hide(); openSky(); }} onClose={orientation.hide} /></DeskContext.Provider>;
  }

  /* the page for the route; the pages that wear the desktop header read its props from the context below */
  const page = (): ReactElement => {
    switch (route) {
      case 'sky':
        return <DailySky session={session} userId={userId} onBack={() => setRoute('tonight')} onNightDone={() => setRoute('charted')} />;

      case 'charted':
        return (
          <NightChartedScreen day={day} results={results} figure={session.levels[session.levels.length - 1] ?? null}
            streak={streak.current} signedIn={!!userId} atlas={atlas} place={nightPlace} onBoard={() => openBoard(['night', 'week', 'alltime'], 'charted')}
            onSaved={() => setRoute('atlas')} onSignIn={signIn} onBack={() => setRoute('tonight')} />
        );

      case 'atlas':
        return <AtlasScreen today={day} signedIn={!!userId} atlas={atlas} onTab={tab} onSignIn={signIn} onTonight={() => setRoute('tonight')} />;

      case 'me':
        return (
          <ObservatoryScreen auth={auth} today={day} month={nights} streak={streak.current} named={atlas.names.length}
            desk={desk} onTab={tab} onDuel={id => { setDuelWith(id); setRoute('duel'); }} onStats={() => setRoute('stats')} onHowTo={orientation.show} />
        );

      case 'voyage':
        return (
          <>
            <VoyageScreen key={openChapter ?? 'reach'} initialChapter={openChapter ?? undefined}
              signedIn={!!userId} clears={campaign.clears} persistence={campaign.persistence} onSignIn={signIn}
              place={voyagePlace} onBoard={() => openBoard(['voyage'], 'voyage')}
              onBack={() => setRoute('tonight')}
              onOpenLevel={levelNo => {
                const chapter = chapterOf(levelNo);
                if (!chapter || campaign.persistence === 'loading' || levelNo > unlockedUpTo(campaign.clears)) return;
                setPlaying({ chapter, levelNo });
                setRoute('voyagePlay');
              }} />
            {transit && <VoyageTransit from={transit.from} to={transit.to} clears={campaign.clears} onDone={endTransit} />}
          </>
        );

      case 'voyagePlay':
        if (!playing) break;
        return (
          <VoyagePlay key={playing.chapter.index + ':' + playing.levelNo} chapter={playing.chapter} startLevelNo={playing.levelNo}
            clears={campaign.clears} record={campaign.record} saveClear={campaign.save} userId={userId} onBack={() => setRoute('voyage')} onWorldDone={startTransit} />
        );

      case 'stats':
        return <StatsScreen userId={userId} today={day} desk={desk} onBoard={kinds => openBoard(kinds, 'stats')} onSignIn={signIn} onBack={() => setRoute('me')} />;

      case 'board':
        return (
          <BoardScreen kinds={boardAt.kinds} userId={userId} day={day} backLabel={BACK_LABEL[boardAt.from] ?? 'Back'} onBack={() => setRoute(boardAt.from)} onSignIn={signIn}
            onChallenge={ladder ? id => { challenger.challenge(id).then(m => { if (m) { setMatchId(m); setRoute('duelPlay'); } }); } : undefined}
            challengeBusy={challenger.busy} challengeError={ladder ? challenger.error : null}
            onFindRanked={ladder ? () => setRoute('duel') : undefined} />
        );

      case 'deepSky':
        if (!deepPlan) break;
        return (
          <DeepSkyScreen plan={deepPlan} heartName={hearts[deepWeek]?.name} today={day} offset={deepOffset} onWeek={setDeepOffset}
            onOpen={stop => { setDeepStop(stop); setRoute('deepSkyPlay'); }} onBack={() => setRoute('tonight')} />
        );

      case 'deepSkyPlay':
        if (!deepPlan || !deepStop) break;
        return (
          <DeepSkyPlay key={deepWeek + ':' + deepStop.weekday} week={deepWeek} stop={deepStop} onBack={() => setRoute('deepSky')}
            onHeartCharted={figure => { setHeartFigure(figure); setRoute('heart'); }} />
        );

      case 'heart':
        if (!deepPlan || !heartFigure) break;
        return (
          <HeartScreen plan={deepPlan} figure={heartFigure} choice={hearts[deepWeek] ?? null}
            onSave={choice => setHearts(h => ({ ...h, [deepWeek]: choice }))} onBack={() => setRoute('deepSky')} />
        );

      case 'rush':
        return <RushScreen userId={userId} best={survivalBest} onFinish={finishSurvival} onSignIn={signIn} onBack={() => setRoute('tonight')} />;

      case 'duel':
        if (!userId) break;
        return (
          <DuelLobby userId={userId} preselect={duelWith} onBack={() => { setDuelWith(null); setRoute('tonight'); }}
            onOpenMatch={id => { setMatchId(id); setRoute('duelPlay'); }} onLadder={() => openBoard(['duel', 'season'], 'duel')} />
        );

      case 'duelPlay':
        if (!userId || !matchId) break;
        return (
          <DuelScreen key={matchId} matchId={matchId} userId={userId} initial={initial({ username: auth.username })} avatar={auth.avatar}
            onOpenLobby={() => setRoute('duel')} onOpenHub={() => setRoute('tonight')} />
        );
    }

    /* ---- Tonight ---- */
    const reach = chapterOf(unlockedUpTo(campaign.clears)) ?? CHAPTERS[0];
    const progress = chapterProgress(campaign.clears, reach);
    const planet = planetOf(reach.index);
    const levelInWorld = unlockedUpTo(campaign.clears) - reach.from + 1;
    return (
      <TonightScreen day={day} tonight={tonight} skies={skyEntries(results, tonight.done ? -1 : tonight.next)}
        preview={previewLevel(session.levels, tonight)} streak={streak.current}
        initial={desk.initial} avatar={auth.avatar}
        voyage={{
          art: planet.art,
          detail: userId ? `${planet.name} · ${progress.cleared} of ${progress.total} levels` : 'Sign in to fly',
          action: userId ? `Fly to ${levelInWorld}` : 'Sign in', onOpen: () => setRoute('voyage'),
        }}
        rush={{
          detail: survivalRecord && survivalRecord.sites > 0 ? `Best run: ${plural(survivalRecord.sites, 'sky', 'skies')}` : 'Chart skies before dawn',
          action: 'Play', onOpen: () => setRoute('rush'),
        }}
        duel={{
          detail: !userId ? 'Sign in to duel' : 'Same sky, fewest stars wins', badge: userId && challenges > 0 ? `${challenges} waiting` : null,
          action: !userId ? 'Sign in' : 'Open', onOpen: () => setRoute(userId ? 'duel' : 'me'),
        }}
        deepSky={deepPlan ? {
          detail: `${deepPlan.system} · ${twistNames([deepPlan.headline])} this week`, action: 'Explore', onOpen: () => setRoute('deepSky'),
        } : undefined}
        place={nightPlace} onBoard={() => openBoard(['night', 'week', 'alltime'], 'tonight')}
        onContinue={openSky} onTab={tab} onGo={go} onSecret={onSecret} />
    );
  };
  return <DeskContext.Provider value={desk}>{page()}</DeskContext.Provider>;
}
