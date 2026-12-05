import { describe, expect, it } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { stopArt, stopDetail, stopTitle, twistNames } from './deepSkyCopy';

describe('Deep Sky copy', () => {
  const week = planWeek(12);
  it('names a stop, its twists and its skies', () => {
    const mon = week.stops[0];
    expect(stopTitle(mon)).toBe(`Mon · ${mon.name} “${mon.nickname}”`);
    expect(stopDetail(mon)).toMatch(/· 4 skies, \d+–\d+ stars$/);
    expect(twistNames(['clouds', 'noUndo'])).toBe('Clouds + No take-backs');
    const heart = week.stops[6];
    expect(stopTitle(heart)).toBe(`Sun · Heart of ${week.system}`);
    expect(stopDetail(heart)).toContain('one sky');
    expect(stopArt(heart)).toBe('moon');
  });
});
