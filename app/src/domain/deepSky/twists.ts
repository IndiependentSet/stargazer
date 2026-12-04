/* Deep Sky's twists: the rule changes a planet's skies can carry, what each one is, and which go together. Data and
   small lookups only; the planner (week.ts) reads it. Nothing here is a generator or solver yet: `ready` says whether
   the game can build a twist's skies, and only ready twists are planned unless a caller asks for more. */

export type Twist = 'clouds' | 'bright' | 'mirror' | 'noUndo' | 'prelit' | 'rover';

/** main: a rule of its own, a planet can be about it. modifier: only ever on top of a main twist (no take-backs).
    warmup: an aid for the week's first planet only (some stars start lit). */
export type TwistKind = 'main' | 'modifier' | 'warmup';

export interface TwistInfo {
  id: Twist;
  kind: TwistKind;
  /** the generator and solver can build it today */
  ready: boolean;
  /** the largest sky it can be built for (the rover's route: unique answers dry up above ~20 stars) */
  maxStars?: number;
  /** the other main twists it may share a planet with; modifiers go with any main twist that allows pairs */
  pairsWith: readonly Twist[];
}

export const TWISTS: Readonly<Record<Twist, TwistInfo>> = {
  /* a clouded star can't be lit, so every star it shares a line with must be */
  clouds: { id: 'clouds', kind: 'main', ready: true, pairsWith: ['bright', 'mirror'] },
  /* a bright star costs 2 towards par: a weighted cover */
  bright: { id: 'bright', kind: 'main', ready: true, pairsWith: ['clouds', 'mirror'] },
  /* lighting a star lights its twin across the axis: needs the half-and-mirror generator */
  mirror: { id: 'mirror', kind: 'main', ready: false, pairsWith: ['clouds', 'bright'] },
  /* the lit stars must form one connected route: alone only, and only on small skies */
  rover: { id: 'rover', kind: 'main', ready: false, maxStars: 20, pairsWith: [] },
  /* a lit star can't be dimmed again */
  noUndo: { id: 'noUndo', kind: 'modifier', ready: true, pairsWith: [] },
  /* some answer stars start lit */
  prelit: { id: 'prelit', kind: 'warmup', ready: true, pairsWith: [] },
};

export const TWIST_IDS = Object.keys(TWISTS) as Twist[];

/** The twists the game can build today: what a week is planned from unless a caller says otherwise. */
export const READY_TWISTS: readonly Twist[] = TWIST_IDS.filter(t => TWISTS[t].ready);

export const isMain = (t: Twist) => TWISTS[t].kind === 'main';

/** Two main twists may share a planet (both ways round, so the table can't disagree with itself). */
export const mainsPair = (a: Twist, b: Twist): boolean =>
  a !== b && isMain(a) && isMain(b) && TWISTS[a].pairsWith.includes(b) && TWISTS[b].pairsWith.includes(a);

/** A main twist that may be combined with anything at all (the rover's route may not). */
export const combines = (t: Twist): boolean => isMain(t) && TWISTS[t].pairsWith.length > 0;

/** The largest sky a set of twists can be built for. */
export const starCap = (twists: readonly Twist[], cap: number): number =>
  twists.reduce((c, t) => Math.min(c, TWISTS[t].maxStars ?? c), cap);
