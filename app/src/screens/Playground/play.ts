/* Play-testing a generated level by hand, in either view. Pure. */
import { coverCost, coveredEdges, isClouded } from '../../domain/cover';
import type { Level } from '../../domain/types';

/** Light a star, or dim the one already lit. */
export function togglePlaced(placed: readonly number[], node: number): number[] {
  return placed.includes(node) ? placed.filter(n => n !== node) : [...placed, node];
}

/** Whether a tap on this star does anything: a clouded star (Deep Sky) can't be lit. */
export const lightable = (lv: Pick<Level, 'twist'>, node: number): boolean => !isClouded(lv, node);

export interface PlayStatus {
  /** what the lit stars cost: their number, or with bright stars (2 each) their cost */
  used: number;
  par: number;
  /** par is a cost, not a count (the level has bright stars) */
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
  return { used, par: lv.k, costed: (lv.twist?.bright.length ?? 0) > 0, open, cleared: open === 0, overPar: used - lv.k };
}
