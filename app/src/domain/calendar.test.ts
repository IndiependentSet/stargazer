import { describe, expect, it } from 'vitest';
import { DAY_EPOCH, dayNumber, daySeed, dayStartUtc, mondayOf, seasonOf, weekNumber, weekStart, weekdayOf } from './calendar';

describe('calendar', () => {
  it('never goes below day 1', () => expect(dayNumber(DAY_EPOCH - 5 * 86_400_000)).toBe(1));
  it('counts whole days from the epoch', () => {
    expect(dayNumber(DAY_EPOCH + 3 * 86_400_000 + 1000)).toBe(3);
  });
  it('knows when a day starts', () => {
    expect(dayNumber(dayStartUtc(176))).toBe(176);
    expect(dayNumber(dayStartUtc(176) - 1)).toBe(175);
  });
  it('seeds off the day', () => expect(daySeed(5)).toBe(16));
});

describe('seasonOf', () => {
  const dayOf = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m, d) - DAY_EPOCH) / 86_400_000);
  it('is the calendar month the day starts in, and counts the days left including that day', () => {
    expect(seasonOf(dayOf(2026, 9, 23))).toEqual({ month: 9, year: 2026, daysLeft: 9 });
    expect(seasonOf(dayOf(2026, 9, 31))).toEqual({ month: 9, year: 2026, daysLeft: 1 });
    expect(seasonOf(dayOf(2026, 10, 1))).toEqual({ month: 10, year: 2026, daysLeft: 30 });
  });
  it('rolls over a year', () => {
    expect(seasonOf(dayOf(2026, 11, 31))).toEqual({ month: 11, year: 2026, daysLeft: 1 });
    expect(seasonOf(dayOf(2027, 0, 1))).toEqual({ month: 0, year: 2027, daysLeft: 31 });
  });
});

describe('weeks, Monday first', () => {
  const dayOf = (y: number, m: number, d: number) => Math.round((Date.UTC(y, m, d) - DAY_EPOCH) / 86_400_000);
  it('knows the weekday (day 0, 15 April 2026, was a Wednesday)', () => {
    expect(weekdayOf(0)).toBe(2);
    expect(weekdayOf(dayOf(2026, 11, 7))).toBe(0);
    expect(weekdayOf(dayOf(2026, 11, 13))).toBe(6);
  });
  it('cuts weeks on Mondays, not every seventh day from day 0', () => {
    const monday = dayOf(2026, 11, 7);
    expect(mondayOf(monday + 6)).toBe(monday);
    expect(weekNumber(monday + 6)).toBe(weekNumber(monday));
    expect(weekNumber(monday + 7)).toBe(weekNumber(monday) + 1);
    expect(weekNumber(monday - 1)).toBe(weekNumber(monday) - 1);
    expect(weekNumber(0)).toBe(0);
  });
  it('weekStart is the inverse of weekNumber', () => {
    for (const w of [0, 1, 33, 100]) {
      expect(weekNumber(weekStart(w))).toBe(w);
      expect(weekdayOf(weekStart(w))).toBe(0);
    }
  });
});
