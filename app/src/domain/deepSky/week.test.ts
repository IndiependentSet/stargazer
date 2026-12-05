import { describe, expect, it } from 'vitest';
import { weekStart } from '../calendar';
import { MAX_LEVEL_NODES } from '../generation';
import {
  DAY_SHAPES, HEART_TWISTS, MIN_STARS, READY_TWISTS, TWISTS, TWIST_IDS, isMain, mainsPair, planWeek, planWeeks, signature,
  type DeepSkyWeek, type Twist,
} from '.';

const ALL: Twist[] = [...TWIST_IDS];
const year = (twists: readonly Twist[] = READY_TWISTS) => planWeeks(30, 52, { twists });
const mains = (ts: Twist[]) => ts.filter(isMain);

describe('the twist catalogue', () => {
  it('pairs main twists both ways round', () => {
    for (const a of TWIST_IDS) for (const b of TWIST_IDS) expect(mainsPair(a, b)).toBe(mainsPair(b, a));
  });
  it('plans only what the game can build by default', () => {
    expect(READY_TWISTS).not.toContain('mirror');
    expect(READY_TWISTS).not.toContain('rover');
    expect(READY_TWISTS.every(t => TWISTS[t].ready)).toBe(true);
  });
});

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

  it('teaches, then tests: one main twist a day, then pairs, then the hardest pair with no take-backs', () => {
    for (const w of year()) {
      const t = w.stops.map(s => s.twists);
      expect(w.headline).toBe(t[0][0]);
      expect(t[0]).toContain('prelit');
      for (const d of [0, 1, 2]) expect(mains(t[d])).toHaveLength(1);
      for (const d of [3, 4]) expect(t[d]).toHaveLength(2);
      expect(t[5]).toContain('noUndo');
      expect(mains(t[5])).toHaveLength(2);
      expect(t[1][0]).not.toBe(t[0][0]);
      expect(signature({ stops: [w.stops[3]] })).not.toBe(signature({ stops: [w.stops[4]] }));
    }
  });

  it('carries the headline through the week: Thursday, Saturday and the Heart', () => {
    for (const twists of [READY_TWISTS, ALL]) {
      for (const w of year(twists)) {
        const [, , , thu, , sat, heart] = w.stops;
        /* the rover's route shares a sky with nothing, so its weeks can't carry it into a pair or the Heart */
        if (w.headline === 'rover') { expect(heart.twists).not.toEqual(['rover']); continue; }
        expect(thu.twists).toContain(w.headline);
        expect(sat.twists).toContain(w.headline);
        expect(heart.twists).toContain(w.headline);
      }
    }
  });

  it('builds the Heart from main twists the week used that can share a sky', () => {
    for (const w of year(ALL)) {
      const heart = w.stops[6].twists, used = new Set(w.stops.slice(0, 6).flatMap(s => mains(s.twists)));
      expect(heart.length).toBeGreaterThan(0);
      expect(heart.length).toBeLessThanOrEqual(HEART_TWISTS);
      for (const t of heart) expect(used.has(t)).toBe(true);
      heart.forEach((a, i) => heart.slice(i + 1).forEach(b => expect(mainsPair(a, b)).toBe(true)));
    }
  });

  it('keeps every sky within the game’s sizes, and the rover’s route small and alone', () => {
    for (const w of year(ALL)) for (const s of w.stops) {
      expect(s.stars.min).toBeGreaterThanOrEqual(MIN_STARS);
      expect(s.stars.min).toBeLessThanOrEqual(s.stars.max);
      expect(s.stars.max).toBeLessThanOrEqual(MAX_LEVEL_NODES);
      if (s.twists.includes('rover')) {
        expect(s.stars.max).toBeLessThanOrEqual(TWISTS.rover.maxStars!);
        expect(mains(s.twists)).toEqual(['rover']);
      }
    }
  });

  it('never plans a twist it was not given', () => {
    for (const w of year()) for (const s of w.stops) for (const t of s.twists) expect(READY_TWISTS).toContain(t);
    expect(() => planWeek(1, [], { twists: ['noUndo', 'prelit'] })).toThrow();
  });

  it('never repeats a headline two weeks running, nor a week within eight', () => {
    for (const twists of [READY_TWISTS, ALL]) {
      const weeks = year(twists);
      weeks.forEach((w, i) => {
        if (i > 0) expect(w.headline).not.toBe(weeks[i - 1].headline);
        for (const before of weeks.slice(Math.max(0, i - 8), i)) expect(signature(before)).not.toBe(signature(w));
      });
    }
  });

  it('gets more varied as twists are added', () => {
    const variety = (ws: DeepSkyWeek[]) => new Set(ws.map(signature)).size;
    expect(variety(year(ALL))).toBeGreaterThan(variety(year()));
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
