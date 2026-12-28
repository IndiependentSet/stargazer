import { describe, expect, it } from 'vitest';
import { weekStart } from '../calendar';
import { MAX_LEVEL_NODES } from '../generation';
import { DAY_SHAPES, HEART_TWISTS, MIN_STARS, isMain, planWeek, planWeeks, signature, type Twist } from '.';

const year = () => planWeeks(30, 52);
const mains = (ts: Twist[]) => ts.filter(isMain);

describe('planWeek', () => {
  it('is the same for the same week and history', () => {
    const recent = planWeeks(20, 8);
    expect(planWeek(28, recent)).toEqual(planWeek(28, recent));
    expect(planWeek(40)).toEqual(planWeek(40));
  });

  it('opens a planet a day, Monday to Saturday, and the Heart on Sunday', () => {
    const w = planWeek(33);
    expect(w.firstDay).toBe(weekStart(33));
    expect(w.stops.map(s => s.day)).toEqual([0, 1, 2, 3, 4, 5, 6].map(i => w.firstDay + i));
    expect(w.stops.map(s => s.letter)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', null]);
    expect(w.stops.map(s => s.kind)).toEqual([...Array(6).fill('planet'), 'heart']);
    expect(w.stops[0].name).toBe(`${w.system} b`);
    expect(w.stops[6].name).toBe(`Heart of ${w.system}`);
    expect(new Set(w.stops.slice(0, 6).map(s => s.nickname)).size).toBe(6);
    expect(w.stops.map(s => s.skies)).toEqual(DAY_SHAPES.map(d => d.skies));
  });

  it('frees only Monday', () => {
    for (const w of year()) expect(w.stops.map(s => s.free)).toEqual([true, false, false, false, false, false, false]);
  });

  it('teaches, then tests: a twist a day, no take-backs, pairs, then the pair of main twists with no take-backs', () => {
    for (const w of year()) {
      const t = w.stops.map(s => s.twists);
      expect(t[0]).toEqual([w.headline]);
      expect(t[1]).toHaveLength(1);
      expect(t[1][0]).not.toBe(w.headline);
      expect(mains(t[2])).toHaveLength(1);
      expect(t[2]).toContain('noUndo');
      for (const d of [3, 4]) expect(t[d]).toHaveLength(2);
      expect(t[3]).not.toEqual(t[2]);
      expect(t[4]).not.toEqual(t[3]);
      expect(t[5]).toContain('noUndo');
      expect(mains(t[5])).toHaveLength(2);
    }
  });

  it('carries the headline through the week: Thursday, Saturday and the Heart', () => {
    for (const w of year()) for (const d of [3, 5, 6]) expect(w.stops[d].twists).toContain(w.headline);
  });

  it('builds the Heart from main twists the week used', () => {
    for (const w of year()) {
      const heart = w.stops[6].twists;
      expect(heart.length).toBeGreaterThan(1);
      expect(heart.length).toBeLessThanOrEqual(HEART_TWISTS);
      expect(heart.every(isMain)).toBe(true);
    }
  });

  it('keeps every sky within the game’s sizes', () => {
    for (const w of year()) for (const s of w.stops) {
      expect(s.stars.min).toBeGreaterThanOrEqual(MIN_STARS);
      expect(s.stars.min).toBeLessThanOrEqual(s.stars.max);
      expect(s.stars.max).toBeLessThanOrEqual(MAX_LEVEL_NODES);
    }
  });

  it('never repeats a headline two weeks running, nor a week within eight', () => {
    const weeks = year();
    weeks.forEach((w, i) => {
      if (i > 0) expect(w.headline).not.toBe(weeks[i - 1].headline);
      for (const before of weeks.slice(Math.max(0, i - 8), i)) expect(signature(before)).not.toBe(signature(w));
    });
  });

  it('plans against the weeks it is given', () => {
    const before = planWeeks(10, 8);
    const chained = planWeeks(10, 9).at(-1)!;
    expect(planWeek(18, before)).toEqual(chained);
  });

  it('gives the fleet three Heart names to vote on', () => {
    const w = planWeek(33);
    expect(w.heartNames).toHaveLength(3);
    expect(new Set(w.heartNames).size).toBe(3);
    expect(planWeek(34).heartNames).not.toEqual(w.heartNames);
  });
});
