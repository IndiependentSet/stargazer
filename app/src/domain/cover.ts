import type { Level } from './types';

/** Indices of the edges covered by at least one placed cat. */
export function coveredEdges(lv: Pick<Level, 'edges'>, placed: Iterable<number>): Set<number> {
  const p = new Set(placed);
  const out = new Set<number>();
  lv.edges.forEach(([u, v], i) => { if (p.has(u) || p.has(v)) out.add(i); });
  return out;
}

export function isCleared(lv: Pick<Level, 'edges'>, placed: Iterable<number>): boolean {
  return coveredEdges(lv, placed).size === lv.edges.length;
}

/* ---------- Deep Sky's twists (a level without `twist` is the plain puzzle) ---------- */

/** A clouded star can't be lit. */
export const isClouded = (lv: Pick<Level, 'twist'>, node: number): boolean => lv.twist?.clouds.includes(node) ?? false;

/** What lighting a star costs towards par: 2 for a bright one, else 1. */
export const starCost = (lv: Pick<Level, 'twist'>, node: number): number => (lv.twist?.bright.includes(node) ? 2 : 1);

/** What the lit stars cost together; for a plain level, how many there are. Par (`k`) is in the same units. */
export function coverCost(lv: Pick<Level, 'twist'>, placed: Iterable<number>): number {
  let total = 0;
  for (const node of placed) total += starCost(lv, node);
  return total;
}

/** The stars a sky starts with lit (none for a plain level). */
export const prelitOf = (lv: Pick<Level, 'twist'>): number[] => lv.twist?.prelit ?? [];

/** A star the player can't dim: pre-lit, or anything lit under no take-backs. */
export const isFixed = (lv: Pick<Level, 'twist'>, node: number): boolean => !!lv.twist?.noUndo || prelitOf(lv).includes(node);

/** Every star's cost, as the solver takes it. */
export const starWeights = (lv: Pick<Level, 'nodes' | 'twist'>): number[] => lv.nodes.map((_, i) => starCost(lv, i));
