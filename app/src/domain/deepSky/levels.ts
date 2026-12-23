/* A Deep Sky stop's skies: what to ask the generator for, and the rules a stop adds on top of what it builds. Pure and
   seeded by the week, the day and the sky, so the whole fleet plays the same skies (with the generator's clock off; a
   device builds them itself until weeks are published, like Tonight's on-device week).

   The generator makes the bright stars and the twins (and settles the one answer with them, generation/twist.ts); no
   take-backs is a rule on the finished sky, so it is added here. */
import type { GenerateRequest } from '../generation';
import type { Level } from '../types';
import type { DeepSkyStop } from './week';

/** When a stop has that twist: about this share of a sky's stars is bright, or in twin pairs. */
export const TWIST_SHARE = { bright: 0.25, twins: 0.2 } as const;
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
      bright: stop.twists.includes('bright') ? TWIST_SHARE.bright : 0,
      twins: stop.twists.includes('twins') ? TWIST_SHARE.twins : 0,
    },
  };
}

/** A built sky with the rule its stop adds on top: no take-backs. */
export function withStopRules(level: Level, stop: Pick<DeepSkyStop, 'twists'>): Level {
  return stop.twists.includes('noUndo') ? { ...level, twist: { bright: [], ...level.twist, noUndo: true } } : level;
}
