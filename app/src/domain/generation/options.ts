/** The generator's settings: what the game plays by default, how far each one
    may be turned, and how a partial set is filled in. Pure. */
import type { GenOptions, Strategy } from '../types';

/** The rules the game's levels are generated under. Every field here is a
    constant the generator used to hard-code; the playground overrides them. */
export const DEFAULT_GEN: GenOptions = {
  strategy: 'gadgets',
  maxDegree: 3, minDegree: 0, reach: 1.5, clearance: 0.4, crossings: false,
  menu: null, extraEdges: null,
  density: 2.6, spread: 2, lengthBias: 0, girth: 3,
  maxOptima: 1, greedyMustFail: false, minBoundGap: 0, matchStars: true,
  attempts: 400, repairs: 18, budgetMs: 500, solverCap: 600000, clock: true,
  clouds: 0, bright: 0, twins: 0,
};

/** The biggest level the game plays, daily or campaign: more junctions than this and a house stops fitting a screen of thought. */
export const MAX_LEVEL_NODES = 40;

export const STRATEGIES: readonly Strategy[] = ['gadgets', 'free'];

export interface Limit { min: number; max: number; step?: number }

/** How far each number may be turned: shared by the playground's controls and
    by parseSchedule(), so an edited setting is never one the UI couldn't make. */
export const OPTION_LIMITS = {
  /** target node count */
  size: { min: 4, max: 80 },
  diff: { min: 1, max: 3 },
  maxDegree: { min: 1, max: 8 },
  minDegree: { min: 0, max: 6 },
  reach: { min: 1, max: 3.2 },
  clearance: { min: 0, max: 0.7, step: 0.05 },
  extraEdges: { min: 0, max: 3, step: 0.1 },
  density: { min: 1, max: 5, step: 0.1 },
  spread: { min: 1, max: 5, step: 0.25 },
  lengthBias: { min: -1, max: 1, step: 0.1 },
  girth: { min: 3, max: 6 },
  maxOptima: { min: 0, max: 50 },
  minBoundGap: { min: 0, max: 10 },
  /** copies of one gadget in a menu */
  gadgetWeight: { min: 0, max: 9 },
  attempts: { min: 1, max: 10000 },
  /** at least one: each round is a solve, so 0 would never accept anything */
  repairs: { min: 1, max: 200 },
  budgetMs: { min: 10, max: 60000, step: 100 },
  solverCap: { min: 1000, max: 50_000_000, step: 50000 },
  /** Deep Sky twists: the share of stars clouded / bright / in twin pairs */
  clouds: { min: 0, max: 0.4, step: 0.05 },
  bright: { min: 0, max: 0.5, step: 0.05 },
  twins: { min: 0, max: 0.4, step: 0.05 },
} as const satisfies Record<string, Limit>;

/** A full option set: the defaults with whatever was given on top
    (an explicit `undefined` keeps the default rather than erasing it). */
export function resolveOptions(opts: Partial<GenOptions> = {}): GenOptions {
  const set = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined));
  return { ...DEFAULT_GEN, ...set };
}
