import { describe, expect, it } from 'vitest';
import {
  chapterAccess, hasArchive, levelAccess, mayBuy, mayOffer, nightAccess, owns, parseAccess, PAYMENTS_OFF, runMode, rushStart, yearlySaving, type Access,
} from './access';
import { CHAPTERS } from './campaign';

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true, plusUntil: '2027-01-24T00:00:00Z' };
const VOYAGER: Access = { ...FREE, voyage: true, voyageSource: 'revenuecat' };

const reply = {
  payments_on: true, plus: true, plus_until: '2027-01-24T00:00:00Z', voyage: true, voyage_source: 'early_player',
  voyage_free_until: 20, rush_daily_runs: 4, rush_runs_today: 2,
};

describe('parseAccess', () => {
  it('trusts the server that Stargazer+ is on past its end date: a renewal has a day to arrive', () => {
    expect(parseAccess({ payments_on: true, plus: true, plus_until: '2020-01-01T00:00:00Z' }))
      .toMatchObject({ plus: true, voyage: true, plusUntil: '2020-01-01T00:00:00Z' });
  });
  it('reads the server’s reply', () => {
    expect(parseAccess(reply)).toEqual({
      paymentsOn: true, plus: true, plusUntil: '2027-01-24T00:00:00Z', voyage: true, voyageSource: 'early_player',
      voyageFreeUntil: 20, rushDailyRuns: 4, rushRunsToday: 2,
    });
  });
  it('does not guess when the reply does not say whether payments are on', () => {
    for (const bad of [null, undefined, 'x', 3, [], {}, { payments_on: 'false' }, { plus: true }]) expect(parseAccess(bad)).toBeNull();
  });
  it('reads anything missing or malformed as not owned', () => {
    expect(parseAccess({ payments_on: true })).toEqual(FREE);
    expect(parseAccess({
      payments_on: true, plus: 'true', plus_until: 5, voyage: 1, voyage_source: 'plus',
      voyage_free_until: -1, rush_daily_runs: '9', rush_runs_today: 1.5,
    })).toEqual(FREE);
  });
  it('opens the voyage with Stargazer+, without calling it the player’s own', () => {
    expect(parseAccess({ payments_on: true, plus: true, voyage: false, voyage_source: 'plus' }))
      .toMatchObject({ plus: true, plusUntil: null, voyage: true, voyageSource: null });
  });
});

describe('offers', () => {
  it('are made only with payments on, for what the player cannot open yet', () => {
    expect(mayOffer(FREE, 'plus') && mayOffer(FREE, 'voyage')).toBe(true);
    expect(mayOffer(PLUS, 'plus') || mayOffer(PLUS, 'voyage')).toBe(false);
    expect([mayOffer(VOYAGER, 'plus'), mayOffer(VOYAGER, 'voyage')]).toEqual([true, false]);
    for (const a of [PAYMENTS_OFF, null]) expect(mayOffer(a, 'plus') || mayOffer(a, 'voyage')).toBe(false);
  });
  it('tells what is owned, the voyage only when it is on its own', () => {
    expect([owns(PLUS, 'plus'), owns(PLUS, 'voyage')]).toEqual([true, false]);
    expect([owns(VOYAGER, 'plus'), owns(VOYAGER, 'voyage')]).toEqual([false, true]);
    expect(owns(null, 'plus')).toBe(false);
  });
});

describe('the voyage', () => {
  it('locks the levels past the free ones, for who has neither', () => {
    expect([levelAccess(FREE, 10), levelAccess(FREE, 11)]).toEqual(['open', 'locked']);
    expect([levelAccess(VOYAGER, 100), levelAccess(PLUS, 100)]).toEqual(['open', 'open']);
    expect(CHAPTERS.map(c => chapterAccess(FREE, c))).toEqual(['open', 'locked', 'locked', 'locked', 'locked', 'locked', 'locked']);
  });
  it('ends the free part where the server says, not where the app expects it', () => {
    const moved = parseAccess({ payments_on: true, voyage_free_until: 22 });
    expect([levelAccess(moved, 22), levelAccess(moved, 23)]).toEqual(['open', 'locked']);
  });
  it('locks nothing with payments off, and does not say when it is not known', () => {
    expect(levelAccess(PAYMENTS_OFF, 100)).toBe('open');
    expect(levelAccess(null, 100)).toBe('unknown');
  });
});

describe('nightAccess', () => {
  const published = new Set([8, 9]);
  it('tells tonight, the archive and what is not there apart', () => {
    expect([10, 11, 9, 7].map(d => nightAccess(FREE, d, 10, published))).toEqual(['tonight', 'future', 'locked', 'unpublished']);
    expect(nightAccess(PLUS, 9, 10, published)).toBe('open');
    expect(nightAccess(VOYAGER, 9, 10, published)).toBe('locked');
  });
  it('leaves the calendar as it is with payments off, or while something is not known', () => {
    for (const a of [PAYMENTS_OFF, null]) expect(nightAccess(a, 9, 10, published)).toBe('asToday');
    expect(nightAccess(FREE, 9, 10, null)).toBe('asToday');
  });
});

describe('with payments turned off again', () => {
  const MEMBER: Access = { ...PLUS, paymentsOn: false };
  it('leaves the archive to who has Stargazer+, and to nobody else', () => {
    expect([MEMBER, PAYMENTS_OFF, FREE, null].map(hasArchive)).toEqual([true, false, true, false]);
    const published = new Set([8, 9]);
    expect([9, 7].map(d => nightAccess(MEMBER, d, 10, published))).toEqual(['open', 'unpublished']);
    expect(rushStart(MEMBER, true)).toEqual({ kind: 'asToday' });
  });
});

describe('mayBuy', () => {
  it('sells nothing the player can already open', () => {
    expect([mayBuy(FREE, 'plus'), mayBuy(FREE, 'voyage')]).toEqual(['yes', 'yes']);
    expect([mayBuy(PLUS, 'plus'), mayBuy(PLUS, 'voyage')]).toEqual(['open', 'open']);
    expect([mayBuy(VOYAGER, 'plus'), mayBuy(VOYAGER, 'voyage')]).toEqual(['yes', 'open']);
    expect(mayBuy(PAYMENTS_OFF, 'plus')).toBe('closed');
  });
});

describe('Meteor Rush', () => {
  it('counts the day’s runs, then sends the player to tomorrow', () => {
    expect(rushStart(FREE, true)).toEqual({ kind: 'counted', run: 1, of: 3, practice: false });
    expect(rushStart({ ...FREE, rushRunsToday: 2 }, true)).toEqual({ kind: 'counted', run: 3, of: 3, practice: false });
    expect(rushStart({ ...FREE, rushRunsToday: 3 }, true)).toEqual({ kind: 'spent', of: 3, practice: false });
  });
  it('gives Stargazer+ practice, and no more counted runs', () => {
    expect(rushStart(PLUS, true)).toEqual({ kind: 'counted', run: 1, of: 3, practice: true });
    expect(rushStart({ ...PLUS, rushRunsToday: 4 }, true)).toEqual({ kind: 'spent', of: 3, practice: true });
  });
  it('asks a signed-out player to sign in only with payments on', () => {
    expect(rushStart(FREE, false)).toEqual({ kind: 'signIn' });
    expect(rushStart(PAYMENTS_OFF, false)).toEqual({ kind: 'asToday' });
    expect(rushStart(null, false)).toEqual({ kind: 'asToday' });
  });
  it('picks how a run deals with the server', () => {
    expect(runMode(PAYMENTS_OFF, true)).toBe('free');
    expect(runMode(FREE, true)).toBe('counted');
    expect(runMode(FREE, false)).toBe('counted');
    for (const a of [PLUS, FREE, null]) expect(runMode(a, true, true)).toBe('practice');   // never costs a counted run
    expect([runMode(null, true), runMode(null, false)]).toEqual(['unsure', 'free']);
  });
});

describe('yearlySaving', () => {
  const eur = (amountMicros: number) => ({ amountMicros, currency: 'EUR' });
  it('is a whole percent, rounded down', () => {
    expect(yearlySaving(eur(2_990_000), eur(19_990_000))).toBe(44);   // 44.28…
    expect(yearlySaving(eur(1_000_000), eur(6_000_000))).toBe(50);
  });
  it('says nothing across currencies, or when there is no saving', () => {
    expect(yearlySaving(eur(2_990_000), { amountMicros: 19_990_000, currency: 'USD' })).toBeNull();
    expect(yearlySaving(eur(1_000_000), eur(12_000_000))).toBeNull();
    expect(yearlySaving(eur(1_000_000), eur(15_000_000))).toBeNull();
    expect(yearlySaving(eur(0), eur(15_000_000))).toBeNull();
  });
});
