import { describe, expect, it } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { stopArt, stopDetail, stopTitle, twistNames, weekTwists } from './deepSkyCopy';

describe('Deep Sky copy', () => {
  const week = planWeek(12);
  it('names a stop, its twists and its skies', () => {
    const mon = week.stops[0];
    expect(stopTitle(mon)).toBe(`Mon · ${mon.name} “${mon.nickname}”`);
    expect(stopDetail(mon)).toMatch(/· 4 skies, \d+–\d+ stars$/);
    expect(twistNames(['bright', 'noUndo'])).toBe('Bright stars + No take-backs');
    const heart = week.stops[6];
    expect(stopTitle(heart)).toBe(`Sun · Heart of ${week.system}`);
    expect(stopDetail(heart)).toContain('one sky');
    expect(stopArt(heart)).toBe('moon');
  });
});

describe('weekTwists', () => {
  it('names every twist of the week once, the headline first', () => {
    for (let w = 1; w < 20; w++) {
      const plan = planWeek(w), twists = weekTwists(plan);
      expect(twists[0]).toBe(plan.headline);
      expect([...twists].sort()).toEqual([...new Set(plan.stops.flatMap(s => s.twists))].sort());
    }
  });
});
