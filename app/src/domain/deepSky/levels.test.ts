import { describe, expect, it } from 'vitest';
import { generate } from '../generation';
import type { Level } from '../types';
import { planWeek } from './week';
import { PRELIT_SHARE, skyRequest, skySizes, withStopRules } from './levels';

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
      expect((r.options?.clouds ?? 0) > 0).toBe(stop.twists.includes('clouds'));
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
    expect(withStopRules(level, { twists: ['clouds'] }, 1)).toBe(level);
  });
  it('pre-lights part of the answer, never all of it', () => {
    for (let seed = 0; seed < 20; seed++) {
      const lv = withStopRules(level, { twists: ['bright', 'prelit'] }, seed);
      const prelit = lv.twist!.prelit!;
      expect(prelit.length).toBe(Math.round(level.sol.length * PRELIT_SHARE));
      expect(prelit.every(n => level.sol.includes(n))).toBe(true);
      expect(lv.twist!.clouds).toEqual([]);
    }
  });
  it('pre-lights twins together', () => {
    const [a, b] = level.sol, twin = { ...level, twist: { clouds: [], bright: [], twins: [[a, b]] as [number, number][] } };
    for (let seed = 0; seed < 20; seed++) {
      const { prelit, twins } = withStopRules(twin, { twists: ['twins', 'prelit'] }, seed).twist!;
      expect(twins).toEqual([[a, b]]);
      expect(prelit!.includes(a)).toBe(prelit!.includes(b));
      expect(prelit!.length).toBeLessThan(level.sol.length);
    }
  });
  it('marks no take-backs, keeping the generator\'s twists', () => {
    const twisted = { ...level, twist: { clouds: [0], bright: [] } };
    expect(withStopRules(twisted, { twists: ['clouds', 'noUndo'] }, 1).twist).toEqual({ clouds: [0], bright: [], noUndo: true });
  });
});
