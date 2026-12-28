import { describe, expect, it } from 'vitest';
import { generate } from '../generation';
import type { Level } from '../types';
import { planWeek } from './week';
import { skyRequest, skySizes, withStopRules } from './levels';

const level: Level = {
  nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }, { c: 2, r: 0 }, { c: 3, r: 0 }, { c: 4, r: 0 }, { c: 5, r: 0 }, { c: 6, r: 0 }],
  edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]], adj: [], k: 3, sol: [1, 3, 5], stars: 1,
};

describe('skySizes', () => {
  it('spreads a stop from its smallest sky to its largest', () => {
    expect(skySizes({ skies: 4, stars: { min: 8, max: 14 } })).toEqual([8, 10, 12, 14]);
    expect(skySizes({ skies: 1, stars: { min: 36, max: 40 } })).toEqual([40]);
  });
});

describe('skyRequest', () => {
  const week = planWeek(30);
  it('asks for the stop\'s twists, seeded per sky and per retry', () => {
    for (const stop of week.stops) {
      const r = skyRequest(30, stop, 0);
      expect((r.options?.twins ?? 0) > 0).toBe(stop.twists.includes('twins'));
      expect((r.options?.bright ?? 0) > 0).toBe(stop.twists.includes('bright'));
      expect(r.size).toBe(skySizes(stop)[0]);
      /* never timed: every device builds the same sky */
      expect(r.options?.clock).toBe(false);
    }
    const stop = week.stops[0];
    expect(skyRequest(30, stop, 0)).toEqual(skyRequest(30, stop, 0));
    expect(skyRequest(30, stop, 1).seed).not.toBe(skyRequest(30, stop, 0).seed);
    expect(skyRequest(30, stop, 0, 1).seed).not.toBe(skyRequest(30, stop, 0).seed);
  });

  it('builds a twisted sky for a real stop', () => {
    const stop = week.stops[1];
    const { level: lv } = generate(skyRequest(30, stop, 0));
    expect(lv).not.toBeNull();
    expect(lv!.twist).toBeDefined();
  });
});

describe('withStopRules', () => {
  it('leaves a sky with no stop rules alone', () => {
    expect(withStopRules(level, { twists: ['bright'] })).toBe(level);
  });
  it('marks no take-backs, keeping the generator\'s twists', () => {
    const twisted = { ...level, twist: { bright: [0] } };
    expect(withStopRules(twisted, { twists: ['bright', 'noUndo'] }).twist).toEqual({ bright: [0], noUndo: true });
  });
});
