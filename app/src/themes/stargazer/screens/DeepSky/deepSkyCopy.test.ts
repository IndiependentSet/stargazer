import { describe, expect, it } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { stopArt, stopDetail, stopTitle, twistNames, weekSummary } from './deepSkyCopy';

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

describe('weekSummary', () => {
  it('says the headline runs through the week, on which days, and what else the week brings', () => {
    const plan = {
      headline: 'twins' as const,
      stops: [['twins'], ['bright'], ['bright', 'noUndo'], ['bright', 'twins'], ['twins', 'noUndo'], ['bright', 'twins', 'noUndo'], ['bright', 'twins']]
        .map((twists, weekday) => ({ ...planWeek(1).stops[weekday], twists: twists as never })),
    };
    expect(weekSummary(plan)).toEqual({
      headline: 'Twin stars', line: 'Twins wear the same ring: light one and both shine, for the cost of one.',
      days: 'Mon, Thu, Fri, Sat and Sun', also: 'bright stars and no take-backs',
    });
  });
});
