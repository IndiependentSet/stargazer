/* A Deep Sky week, planned: the star system the fleet reaches on a Monday, the planet that opens each day and its
   twists, and the Heart that closes the week on Sunday. Pure and seeded: the same week number, the same recent weeks and
   the same twists give the same plan everywhere.

   The week teaches, then tests: Monday and Tuesday each bring one main twist alone (Monday's is the week's headline),
   Wednesday brings no take-backs on top of one of them, Thursday and Friday are pairs, Saturday is a pair of main twists
   with no take-backs, and Sunday's Heart is one big sky with the week's main twists together. The headline carries
   through: it is in Thursday's and Saturday's pairs and in the Heart.

   Weeks are planned against the ones before them so they don't feel the same: the headline never repeats the week
   before, and the whole week's twists (its signature) not within `lookback` weeks. When the twists on offer are too few
   for that, the plan that breaks the fewest of those rules wins. A published week is stored, so changing the catalogue
   or these rules only ever reaches weeks still to come. */
import { MAX_LEVEL_NODES } from '../generation';
import { rngFromSeed, pick } from '../rng';
import type { Rng } from '../types';
import { heartNameIdeas, planetNicknames, PLANET_LETTERS, systemName } from './names';
import { TWIST_IDS, isMain, type Twist } from './twists';
import { weekStart } from '../calendar';

export type StarKind = 'redDwarf' | 'orangeDwarf' | 'yellowSun' | 'blueGiant' | 'binary';
export const STAR_KINDS: readonly StarKind[] = ['redDwarf', 'orangeDwarf', 'yellowSun', 'blueGiant', 'binary'];
/** a red dwarf's planets come a little smaller, a blue giant's a little bigger; otherwise the star is only the look */
const STAR_NUDGE: Record<StarKind, number> = { redDwarf: -2, orangeDwarf: 0, yellowSun: 0, blueGiant: 2, binary: 0 };

export interface StarRange { min: number; max: number }

/** Monday (0) to Sunday (6): how many skies open that day and how big they are, before the star's nudge. */
export const DAY_SHAPES: readonly { skies: number; stars: StarRange }[] = [
  { skies: 4, stars: { min: 10, max: 14 } },
  { skies: 4, stars: { min: 12, max: 18 } },
  { skies: 4, stars: { min: 16, max: 24 } },
  { skies: 4, stars: { min: 20, max: 28 } },
  { skies: 4, stars: { min: 24, max: 32 } },
  { skies: 4, stars: { min: 28, max: 36 } },
  { skies: 1, stars: { min: 36, max: 40 } },
];
/** the smallest sky a stop is ever given: twins can't be placed on fewer stars (generation/twist.ts) */
export const MIN_STARS = 8;
/** the Heart combines at most this many main twists */
export const HEART_TWISTS = 3;

export interface DeepSkyStop {
  /** the puzzle day it opens on */
  day: number;
  /** 0 = Monday … 6 = Sunday */
  weekday: number;
  kind: 'planet' | 'heart';
  /** "b"… for a planet, null for the Heart */
  letter: string | null;
  /** "Lyra-482 b", or "Heart of Lyra-482" */
  name: string;
  /** a planet's nickname ("Cloudwake"), null for the Heart */
  nickname: string | null;
  /** main twists first, then the modifier */
  twists: Twist[];
  skies: number;
  stars: StarRange;
  /** open to players without the subscription (the week's first planet) */
  free: boolean;
}

export interface DeepSkyWeek {
  week: number;
  /** the Monday's puzzle day */
  firstDay: number;
  system: string;
  star: StarKind;
  /** Monday's twist: what the week is about */
  headline: Twist;
  /** seven stops, Monday to Sunday */
  stops: DeepSkyStop[];
  /** what the fleet votes on to name the Heart */
  heartNames: string[];
}

export interface PlanOptions {
  /** how many weeks back a week's signature may not repeat (default 8) */
  lookback?: number;
  /** how many candidate plans to try before settling for the best (default 32) */
  attempts?: number;
}

const SEED_MIX = 0x9e3779b9;
const twistSeed = (week: number) => (Math.imul(week + 1, 2_654_435_761) ^ 0x5eed) >>> 0;
const nameSeed = (week: number) => (twistSeed(week) ^ SEED_MIX) >>> 0;

/** Catalogue order: main twists first. */
const ordered = (twists: Twist[]): Twist[] => TWIST_IDS.filter(t => twists.includes(t));

/** What a week's twists add up to, day by day: two weeks with the same signature play alike. */
export const signature = (w: Pick<DeepSkyWeek, 'stops'>): string => w.stops.map(s => s.twists.join('+')).join('|');

const sameSet = (a: Twist[], b: Twist[]) => a.length === b.length && a.every(t => b.includes(t));
const pickOther = <T>(rng: Rng, from: T[], not: (x: T) => boolean): T => {
  const rest = from.filter(x => !not(x));
  return pick(rng, rest.length ? rest : from);
};

/** One candidate: each day's twists. */
function draftTwists(rng: Rng): Twist[][] {
  const mains = TWIST_IDS.filter(isMain);
  const a = pick(rng, mains);
  const b = pickOther(rng, mains, t => t === a);
  const strict: Twist[] = [pick(rng, [a, b]), 'noUndo'];

  const mainPairs: Twist[][] = mains.flatMap((x, i) => mains.slice(i + 1).map(y => [x, y]));
  const pairs: Twist[][] = [...mainPairs, ...mains.map((m): Twist[] => [m, 'noUndo'])];
  /* the headline carries through the week: it is in Thursday's pair (not Wednesday's again), in Saturday's and in the
     Heart; Friday's is another pair, with or without it */
  const withA = (ps: Twist[][]) => ps.filter(p => p.includes(a));
  const p1 = pickOther(rng, withA(pairs), p => sameSet(p, strict));
  const p2 = pickOther(rng, pairs, p => sameSet(p, p1));
  const p3: Twist[] = [...pick(rng, withA(mainPairs)), 'noUndo'];

  const heart = [...new Set([a, b, ...p1, ...p2, ...p3])].filter(isMain).slice(0, HEART_TWISTS);
  return [[a], [b], strict, p1, p2, p3, heart].map(ordered);
}

function range(weekday: number, star: StarKind): StarRange {
  const { min, max } = DAY_SHAPES[weekday].stars, nudge = STAR_NUDGE[star];
  const top = Math.min(MAX_LEVEL_NODES, max + nudge);
  return { min: Math.min(top, Math.max(MIN_STARS, min + nudge)), max: top };
}

/** How badly a candidate repeats the recent weeks: a repeated headline outweighs any number of repeated signatures. */
function repeats(candidate: DeepSkyWeek, recent: readonly DeepSkyWeek[], lookback: number): number {
  const prev = recent.find(w => w.week === candidate.week - 1);
  const sig = signature(candidate);
  const window = recent.filter(w => w.week < candidate.week && w.week >= candidate.week - lookback);
  return (prev?.headline === candidate.headline ? 100 : 0) + window.filter(w => signature(w) === sig).length;
}

/** Plan one week, given the weeks before it (any order; only the last `lookback` matter, and the publish job passes
    the ones it published). */
export function planWeek(week: number, recent: readonly DeepSkyWeek[] = [], options: PlanOptions = {}): DeepSkyWeek {
  const lookback = options.lookback ?? 8, attempts = Math.max(1, options.attempts ?? 32);
  const names = rngFromSeed(nameSeed(week));
  const system = systemName(names), star = pick(names, [...STAR_KINDS]);
  const nicknames = planetNicknames(names, PLANET_LETTERS.length);
  const firstDay = weekStart(week);
  const rng = rngFromSeed(twistSeed(week));

  let best: DeepSkyWeek | null = null, bestScore = Infinity;
  for (let i = 0; i < attempts && bestScore > 0; i++) {
    const days = draftTwists(rng);
    const stops: DeepSkyStop[] = days.map((twists, weekday) => {
      const heart = weekday === 6, letter = heart ? null : PLANET_LETTERS[weekday];
      return {
        day: firstDay + weekday, weekday, kind: heart ? 'heart' : 'planet', letter,
        name: heart ? `Heart of ${system}` : `${system} ${letter}`, nickname: heart ? null : nicknames[weekday],
        twists, skies: DAY_SHAPES[weekday].skies, stars: range(weekday, star), free: weekday === 0,
      };
    });
    const candidate: DeepSkyWeek = { week, firstDay, system, star, headline: days[0][0], stops, heartNames: heartNameIdeas(week) };
    const score = repeats(candidate, recent, lookback);
    if (score < bestScore) { best = candidate; bestScore = score; }
  }
  return best!;
}

/** `count` weeks in a row from `first`, each planned against the ones before it (and `recent`, the weeks before
    `first`). Previews only: the real chain is whatever was published. */
export function planWeeks(first: number, count: number, options: PlanOptions = {}, recent: readonly DeepSkyWeek[] = []): DeepSkyWeek[] {
  const out: DeepSkyWeek[] = [...recent];
  for (let w = first; w < first + count; w++) out.push(planWeek(w, out, options));
  return out.slice(recent.length);
}

/** One week as a preview plans it: against the `lookback` weeks before it, themselves planned in a row. The real chain
    is whatever was published, so a preview may differ from what ships once weeks are stored. */
export function previewWeek(week: number, lookback = 8): DeepSkyWeek {
  const first = Math.max(0, week - lookback);
  return planWeeks(first, week - first + 1, { lookback }).at(-1)!;
}
