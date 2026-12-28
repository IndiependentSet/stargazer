import { describe, expect, it } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../../../domain/access';
import type { Plan } from '../../../../services/billing';
import { legalLinks, supportLink } from './legal';
import { offerStage, plusState, voyageState, type Offer } from './offers';
import { offerFromSearch, offerToParam, withoutOffer } from './offerLink';
import { PAYMENT_FAILED, buyLabel, buyTerms, firstPaidWorld, perMonth, plusFeatures, plusLine, restoreText, unlockText, voyageBlurb } from './plusCopy';

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true };
const known = (access: Access) => ({ status: 'known' as const, access });
const yearly: Plan = { id: 'yearly', price: '€24.00', amountMicros: 24_000_000, currency: 'EUR', trial: { count: 7, unit: 'day' } };

describe('offerStage', () => {
  it('signs a visitor in, waits for the server, then sells', () => {
    expect(offerStage(false, false, known(FREE), 'plus', 'idle')).toBe('checking');
    expect(offerStage(true, false, known(FREE), 'plus', 'idle')).toBe('signIn');
    expect(offerStage(true, true, { status: 'loading', access: null }, 'plus', 'idle')).toBe('checking');
    expect(offerStage(true, true, known(FREE), 'plus', 'idle')).toBe('buy');
  });
  it('sells nothing it cannot vouch for, and nothing already owned', () => {
    expect(offerStage(true, true, { status: 'unknown', access: null }, 'plus', 'idle')).toBe('unknown');
    expect(offerStage(true, true, known(PAYMENTS_OFF), 'plus', 'idle')).toBe('closed');
    expect(offerStage(true, true, known(PLUS), 'voyage', 'idle')).toBe('owned');
  });
  it('never takes a payment under way off the page', () => {
    for (const step of ['unlocking', 'done'] as const) expect(offerStage(true, true, { status: 'loading', access: null }, 'plus', step)).toBe(step);
    expect(offerStage(true, true, known(PLUS), 'plus', 'buying')).toBe('buy');
  });
});

describe('what the player has', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  it('still reads as open after its end date, for as long as the server says so', () => {
    const late = { ...PLUS, plusUntil: '2026-12-24T00:00:00Z' };
    expect(plusState(late, now).kind).toBe('settling');
    expect(plusLine(late, now)).toBe('Your period ended 24 Dec 2026. If it’s renewing, everything stays open while that goes through; if you cancelled, it closes soon.');
    expect(plusLine({ ...PLUS, plusUntil: '2027-01-24T00:00:00Z' }, now)).toBe('Open until 24 Jan 2027. A subscription renews then, unless you’ve cancelled.');
    expect(plusState(PLUS, now).kind).toBe('forever');
  });
  it('tells a voyage of one’s own from one that comes with Stargazer+', () => {
    expect(voyageState(PLUS)).toBe('plus');
    expect(voyageState({ ...PLUS, voyageSource: 'revenuecat' })).toBe('revenuecat');
    expect(voyageState(FREE)).toBe('none');
  });
  it('says what a restore found, and never that nothing was found when it could not look', () => {
    expect(restoreText({ synced: false, access: FREE }).error).toBe(true);
    expect(restoreText({ synced: true, access: null }).error).toBe(true);
    expect(restoreText({ synced: true, access: FREE }).text).toContain('No purchases found');
    expect(restoreText({ synced: false, access: PLUS }).error).toBe(false);
  });
});

describe('the words on an offer', () => {
  it('takes the trial and every amount from the shop', () => {
    expect(buyLabel(yearly)).toBe('Start 7-day free trial');
    expect(buyTerms(yearly)).toContain('Free for 7 days, then €24.00 a year');
    expect(perMonth(yearly)).toBe('€2.00 a month');
    const plain = { ...yearly, trial: null };
    expect(buyLabel(plain)).toBe('Get Stargazer+');
    expect(buyTerms(plain)).not.toMatch(/free for/i);
  });
  it('counts what is past the free levels', () => {
    expect(firstPaidWorld(10).index).toBe(1);
    expect(voyageBlurb({ key: 'voyage', why: 'arrived' }, 10)).toContain('90 more wait across 6 worlds');
    expect(plusFeatures(10, false, null)[1].text).toBe('Mercury to Neptune, levels 11–100');
    expect(voyageBlurb({ key: 'voyage', why: 'level' }, 22)).toContain('78 more wait across 5 worlds');
    expect(plusFeatures(10, true, null).map(f => f.title)).not.toContain('The whole voyage');
  });
  it('says where the archive starts, and never promises every night', () => {
    expect(plusFeatures(10, false, new Set([252, 200]))[0].title).toBe('Past nights since 1 Nov 2026');
    expect(plusFeatures(10, false, null)[0].title).toBe('Past nights');
    expect(plusFeatures(10, false, new Set())[0].title).toBe('The whole voyage');
  });
  it('does not claim a payment nobody has seen', () => {
    for (const stalled of [true, false]) expect(unlockText('unknown', stalled).text).not.toMatch(/went through|you('|’)ve paid|pay again/i);
    for (const text of Object.values(PAYMENT_FAILED)) expect(text).not.toMatch(/you('|’)ve paid|payment went/i);
  });
  it('links to terms and privacy only where it is told they are', () => {
    expect(legalLinks({})).toEqual([]);
    expect(legalLinks({ VITE_TERMS_URL: 'https://a.example/terms', VITE_PRIVACY_URL: 'javascript:alert(1)' })).toEqual([{ label: 'Terms', href: 'https://a.example/terms' }]);
  });
});

describe('help with a payment', () => {
  it('is a page or an email address, and only when configured', () => {
    expect(supportLink({ VITE_SUPPORT_URL: 'https://a.example/help' })).toBe('https://a.example/help');
    expect(supportLink({ VITE_SUPPORT_URL: 'mailto:help@a.example' })).toBe('mailto:help@a.example');
    for (const v of [undefined, '', 'javascript:alert(1)', 'mailto:']) expect(supportLink({ VITE_SUPPORT_URL: v })).toBeNull();
  });
  it('never says an unchecked checkout wasn’t paid', () => {
    expect(PAYMENT_FAILED.unchecked).not.toMatch(/nothing (has|was)|haven’t bought|didn’t go through/i);
    expect(PAYMENT_FAILED.tooOften).not.toMatch(/nothing|charged/i);
    expect(PAYMENT_FAILED.tooOften).toMatch(/If an earlier one was paid, it opens on its own/);
  });
});

describe('an offer in the address', () => {
  it('comes back as the same offer', () => {
    const all: Offer[] = [{ key: 'plus', why: 'night', day: 200 }, ...(['archive', 'rush', 'profile'] as const).map(why => ({ key: 'plus' as const, why })),
      { key: 'voyage', why: 'level' }, { key: 'voyage', why: 'arrived' }];
    for (const o of all) expect(offerFromSearch('?offer=' + offerToParam(o))).toEqual(o);
  });
  it('is nothing when it is not one of ours', () => {
    for (const s of ['', '?offer=', '?offer=night', '?offer=night--1', '?offer=night-1e9', '?offer=toString', '?offer=__proto__']) expect(offerFromSearch(s)).toBeNull();
  });
  it('leaves the address without touching the rest', () => {
    expect(withoutOffer('https://a.example/?skin=x&offer=rush#access_token=t')).toBe('https://a.example/?skin=x#access_token=t');
  });
});
