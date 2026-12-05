import { describe, expect, it } from 'vitest';
import { planWeek } from '../../../../domain/deepSky';
import { stopArt, stopDetail, stopTitle, twistNames, weekSummary } from './deepSkyCopy';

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

describe('weekSummary', () => {
  it('says the headline runs through the week, on which days, and what else the week brings', () => {
    const plan = {
      headline: 'clouds' as const,
      stops: [['clouds', 'prelit'], ['bright'], ['bright'], ['clouds', 'bright'], ['clouds', 'noUndo'], ['clouds', 'bright', 'noUndo'], ['clouds', 'bright']]
        .map((twists, weekday) => ({ ...planWeek(1).stops[weekday], twists: twists as never })),
    };
    expect(weekSummary(plan)).toEqual({
      headline: 'Clouds', line: 'Clouded stars can’t be lit: light the stars beside them.',
      days: 'Mon, Thu, Fri, Sat and Sun', also: 'bright stars and no take-backs',
    });
  });
});
