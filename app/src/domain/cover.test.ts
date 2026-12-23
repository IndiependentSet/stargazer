import { describe, expect, it } from 'vitest';
import { coverCost, coveredEdges, isCleared, isCosted, litWith, starWeights } from './cover';

const path = { edges: [[0, 1], [1, 2], [2, 3]] as [number, number][] };

describe('cover', () => {
  it('covers edges touching a placed node', () => {
    expect([...coveredEdges(path, [1])]).toEqual([0, 1]);
  });
  it('is cleared only when every edge is covered', () => {
    expect(isCleared(path, [1])).toBe(false);
    expect(isCleared(path, [1, 2])).toBe(true);
    expect(isCleared(path, [])).toBe(false);
  });
});

describe('Deep Sky costs', () => {
  const lv = { nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }, { c: 2, r: 0 }], twist: { bright: [2] } };
  it('a bright star costs 2, others 1', () => {
    expect(coverCost(lv, [1, 2])).toBe(3);
    expect(starWeights(lv)).toEqual([1, 1, 2]);
    expect(coverCost({}, [0, 1, 2])).toBe(3);
  });
  it('twins light together, and a lit pair costs 1', () => {
    const twin = { twist: { bright: [], twins: [[0, 2]] as [number, number][] } };
    expect(litWith(twin, 2)).toEqual([2, 0]);
    expect(litWith(twin, 1)).toEqual([1]);
    expect(coverCost(twin, [0, 1, 2])).toBe(2);
    expect([isCosted(twin), isCosted(lv), isCosted({}), isCosted({ twist: { bright: [], noUndo: true } })]).toEqual([true, true, false, false]);
  });
});
