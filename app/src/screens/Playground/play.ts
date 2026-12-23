/* Play-testing a generated level by hand, in either view. Pure. */
import { coverCost, coveredEdges, isClouded, isCosted, litWith } from '../../domain/cover';
import type { Level } from '../../domain/types';

/** Light a star, or dim the one already lit (and its twin with it, Deep Sky). */
export function togglePlaced(placed: readonly number[], node: number, lv: Pick<Level, 'twist'> = {}): number[] {
  const nodes = litWith(lv, node);
  return placed.includes(node) ? placed.filter(n => !nodes.includes(n)) : [...placed, ...nodes];
}

/** Whether a tap on this star does anything: a clouded star (Deep Sky) can't be lit. */
export const lightable = (lv: Pick<Level, 'twist'>, node: number): boolean => !isClouded(lv, node);

export interface PlayStatus {
  /** what the lit stars cost: their number, or with bright stars (2 each) or twins (1 a pair) their cost */
  used: number;
  par: number;
  /** par is a cost, not a count (the level has bright stars or twins) */
  costed: boolean;
  /** lines no lit star touches yet */
  open: number;
  cleared: boolean;
  /** cost beyond par; only meaningful once cleared */
  overPar: number;
}

export function playStatus(lv: Pick<Level, 'edges' | 'k' | 'twist'>, placed: readonly number[]): PlayStatus {
  const open = lv.edges.length - coveredEdges(lv, placed).size;
  const used = coverCost(lv, placed);
  return { used, par: lv.k, costed: isCosted(lv), open, cleared: open === 0, overPar: used - lv.k };
}
