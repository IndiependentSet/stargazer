/* A Deep Sky stop's skies: what to ask the generator for, and the rules a stop adds on top of what it builds. Pure and
   seeded by the week, the day and the sky, so the whole fleet plays the same skies (with the generator's clock off; a
   device builds them itself until weeks are published, like Tonight's on-device week).

   The generator makes the clouds and the bright stars (and settles the one answer with them, generation/twist.ts);
   the warm-up's pre-lit stars and no take-backs are rules on the finished sky, so they are added here. */
import type { GenerateRequest } from '../generation';
import { rngFromSeed, ri } from '../rng';
import { litWith } from '../cover';
import type { Level, LevelTwist } from '../types';
import type { DeepSkyStop } from './week';

/** When a stop has that twist: at most this share of a sky's stars is clouded (each cloud only goes where it settles the
    one answer, generation/twist.ts), and about this share is bright, or in twin pairs. */
export const TWIST_SHARE = { clouds: 0.15, bright: 0.25, twins: 0.2 } as const;
/** About this share of the answer starts lit on the warm-up (at least one star, never the whole answer). */
export const PRELIT_SHARE = 1 / 3;
/** A sky that can't be built from its seed is tried again from the next ones, this many times in all. */
export const SKY_TRIES = 4;

/** How big each of a stop's skies is: spread evenly from its smallest to its largest. */
export function skySizes(stop: Pick<DeepSkyStop, 'skies' | 'stars'>): number[] {
  const { min, max } = stop.stars;
  if (stop.skies <= 1) return [max];
  return Array.from({ length: stop.skies }, (_, i) => Math.round(min + (max - min) * i / (stop.skies - 1)));
}

/** The seed of one sky of one stop (and of its retries). */
export const skySeed = (week: number, weekday: number, sky: number, attempt = 0): number =>
  (Math.imul(week + 1, 0x2545f491) ^ Math.imul(weekday * 8 + sky + 1, 0x9e3779b1) ^ Math.imul(attempt, 0x85ebca6b)) >>> 0;

/** The gadget menu by size: the hardest techniques only pay off on bigger skies. */
const diffFor = (size: number): number => (size >= 25 ? 3 : size >= 12 ? 2 : 1);

/** What to ask the generator for, for sky `sky` of a stop (`attempt` > 0: a retry from another seed). */
export function skyRequest(week: number, stop: DeepSkyStop, sky: number, attempt = 0): GenerateRequest {
  const size = skySizes(stop)[sky];
  return {
    seed: skySeed(week, stop.weekday, sky, attempt), size, diff: diffFor(size),
    options: {
      /* attempt-limited, never timed: a slow phone must build the same sky as a fast one */
      clock: false,
      clouds: stop.twists.includes('clouds') ? TWIST_SHARE.clouds : 0,
      bright: stop.twists.includes('bright') ? TWIST_SHARE.bright : 0,
      twins: stop.twists.includes('twins') ? TWIST_SHARE.twins : 0,
    },
  };
}

/** A built sky with its stop's other rules: some answer stars pre-lit (the warm-up), no take-backs. */
export function withStopRules(level: Level, stop: Pick<DeepSkyStop, 'twists'>, seed: number): Level {
  const prelit = stop.twists.includes('prelit') ? pickPrelit(level, seed) : [];
  const noUndo = stop.twists.includes('noUndo');
  if (!prelit.length && !noUndo) return level;
  const twist: LevelTwist = {
    clouds: [], bright: [], ...level.twist,
    ...(prelit.length ? { prelit } : {}), ...(noUndo ? { noUndo } : {}),
  };
  return { ...level, twist };
}

function pickPrelit(level: Level, seed: number): number[] {
  /* one star per light: a pair of twins starts lit together */
  const answer = level.sol.filter(v => litWith(level, v).every(u => v <= u));
  if (answer.length < 2) return [];
  const rng = rngFromSeed(seed ^ 0x51ed);
  const want = Math.min(answer.length - 1, Math.max(1, Math.round(answer.length * PRELIT_SHARE)));
  const pool = [...answer];
  return Array.from({ length: want }, () => pool.splice(ri(rng, pool.length), 1)[0]).flatMap(v => litWith(level, v)).sort((a, b) => a - b);
}
