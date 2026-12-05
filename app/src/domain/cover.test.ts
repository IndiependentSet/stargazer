import { describe, expect, it } from 'vitest';
import { coverCost, coveredEdges, isCleared, isClouded, starWeights } from './cover';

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
  const lv = { nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }, { c: 2, r: 0 }], twist: { clouds: [0], bright: [2] } };
  it('a bright star costs 2, others 1', () => {
    expect(coverCost(lv, [1, 2])).toBe(3);
    expect(starWeights(lv)).toEqual([1, 1, 2]);
    expect(coverCost({}, [0, 1, 2])).toBe(3);
  });
  it('knows a clouded star', () => {
    expect(isClouded(lv, 0)).toBe(true);
    expect(isClouded(lv, 1)).toBe(false);
    expect(isClouded({}, 0)).toBe(false);
  });
});
