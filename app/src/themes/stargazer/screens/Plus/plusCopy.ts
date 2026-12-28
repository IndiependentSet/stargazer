/* Everything Stargazer says about buying, in one place. Never shown during play, and no price is written here: amounts
   come from the shop (services/billing). */
import { dayStartUtc } from '../../../../domain/calendar';
import { CHAPTERS } from '../../../../domain/campaign';
import type { Access } from '../../../../domain/access';
import { CAMPAIGN_LEVELS } from '../../../../domain/types';
import type { SyncOutcome } from '../../../../game/hooks/useAccess';
import type { BuyingPhase, PurchaseFailure, PurchaseState, UnlockCause } from '../../../../game/state/purchaseReducer';
import type { Plan, PlanId, TrialLength } from '../../../../services/billing';
import { nightDate, planetOf, plural } from '../../copy';
import { plusState, voyageState, type Offer } from './offers';

export const PLUS = 'Stargazer+';

const DATE = { day: 'numeric', month: 'short', year: 'numeric' } as const;
/** "31 Dec 2026", on the player's own calendar. */
export const dateText = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', DATE);

/** The first world past the free levels. */
export const firstPaidWorld = (freeUntil: number) => CHAPTERS.find(c => c.to > freeUntil) ?? CHAPTERS[CHAPTERS.length - 1];

/** "Past nights since 1 Nov 2026": the archive starts somewhere, so never "every" night. `days` null: not known yet. */
export const pastNights = (days: ReadonlySet<number> | null): string =>
  (days?.size ? `Past nights since ${new Date(dayStartUtc(Math.min(...days))).toLocaleDateString('en-GB', { ...DATE, timeZone: 'UTC' })}` : 'Past nights');

/** What Stargazer+ opens. A player whose voyage is already their own is not sold it again, nor anyone an archive known to
    be empty. */
export const plusFeatures = (freeUntil: number, ownsVoyage: boolean, days: ReadonlySet<number> | null): { title: string; text: string }[] => [
  ...(days?.size === 0 ? [] : [{ title: pastNights(days), text: 'Chart the nights you missed' }]),
  ...(ownsVoyage ? [] : [{ title: 'The whole voyage', text: `${planetOf(firstPaidWorld(freeUntil).index).name} to Neptune, levels ${freeUntil + 1}–${CAMPAIGN_LEVELS}` }]),
  { title: 'Meteor Rush practice', text: 'As many practice runs as you like' },
];

export function offerEyebrow(offer: Offer): string {
  switch (offer.why) {
    case 'night': return `${nightDate(offer.day)} is in the archive`;
    case 'archive': return 'Nights gone by';
    case 'rush': return 'Practice before dawn';
    case 'profile': return 'More sky';
    case 'level': case 'arrived': return 'The whole voyage, and more';
  }
}

/* ---- the voyage on its own ---- */

export const voyageTitle = (offer: Offer, freeUntil: number): string =>
  (offer.why === 'arrived' ? `${planetOf(firstPaidWorld(freeUntil).index).name} is waiting` : 'The whole voyage');

export function voyageBlurb(offer: Offer, freeUntil: number): string {
  const worlds = CHAPTERS.filter(c => c.to > freeUntil).length;
  const more = `${CAMPAIGN_LEVELS - freeUntil} more wait across ${plural(worlds, 'world')}, and the skies get bigger.`;
  return offer.why === 'arrived' ? `You’ve charted the first ${freeUntil} levels. ${more}` : `The first ${freeUntil} levels are free. ${more}`;
}

/* ---- plans ---- */

const PERIOD: Record<PlanId, string> = { monthly: ' a month', yearly: ' a year', voyage: '' };
export const PLAN_NAME: Record<PlanId, string> = { monthly: 'Monthly', yearly: 'Yearly', voyage: 'The whole voyage' };

/** A year's price as months, in the shop's own currency; empty when the currency can't be written. */
export function perMonth(yearly: Plan): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: yearly.currency }).format(yearly.amountMicros / 12 / 1_000_000) + ' a month';
  } catch { return ''; }
}

/** "7-day" */
const trialAdjective = (t: TrialLength) => `${t.count}-${t.unit}`;

export const buyLabel = (plan: Plan): string =>
  (plan.id === 'voyage' ? `Unlock the voyage · ${plan.price}` : plan.trial ? `Start ${trialAdjective(plan.trial)} free trial` : `Get ${PLUS}`);

/** What a plan costs and when, under the button that buys it. */
export const buyTerms = (plan: Plan): string =>
  `${plan.trial ? `Free for ${plural(plan.trial.count, plan.trial.unit)}, then ${plan.price}` : plan.price}${PERIOD[plan.id]}. It renews until you cancel, any time. Tonight stays free.`;

/* ---- how it went ---- */

export const CANCELLED = 'Checkout closed. You haven’t bought anything.';
/** a purchase that didn't happen, with the plans still there to try again */
export const PAYMENT_FAILED: Record<PurchaseFailure, string> = {
  declined: 'The payment was declined, so nothing has opened. Try again, or with another card.',
  failed: 'That didn’t go through, so nothing has opened. You can try again.',
  unavailable: 'That plan isn’t for sale right now.',
  tooOften: 'Checkout is resting after a few tries, so it didn’t open this time. If an earlier one was paid, it opens on its own. Try again in a few minutes.',
  unchecked: 'We couldn’t check whether that was paid. If it was, it opens on its own. We’ll check before you buy again.',
};
/** the shop is open, without the plan this page is about */
export const PLAN_MISSING = { plus: `${PLUS} isn’t for sale right now. Check back soon.`, voyage: 'The voyage isn’t for sale on its own right now.' };
const BUYING_LABEL: Record<BuyingPhase, string> = { starting: 'Opening checkout…', open: 'Checkout is open…', checking: 'Checking…' };
/** What the buying button reads while it is busy; null when it can be pressed. */
export const busyLabel = (state: PurchaseState): string | null => (state.step === 'buying' ? BUYING_LABEL[state.phase] : null);
const NO_SHOP = 'Couldn’t reach the shop. Check your connection and try again.';
/** the shop itself couldn't be opened */
export const SHOP_FAILED: Record<PurchaseFailure, string> = { unavailable: 'Nothing is for sale right now. Check back soon.', failed: NO_SHOP, declined: NO_SHOP, tooOften: NO_SHOP, unchecked: NO_SHOP };

export function unlockText(cause: UnlockCause, stalled: boolean): { title: string; text: string } {
  if (cause === 'unknown') {
    return stalled
      ? { title: 'We couldn’t tell', text: 'There’s no sign of a payment on your account yet. If one was taken, this opens by itself. Check again before you go back to the plans.' }
      : { title: 'Checking', text: 'Finding out how the checkout ended. This page moves on by itself.' };
  }
  const start = cause === 'paid' ? 'Your payment went through' : 'The shop says you already have this';
  return stalled
    ? { title: 'Taking longer than usual', text: `${start}, but your account hasn’t caught up yet. You don’t need to pay again: check again in a moment, or keep playing and come back.` }
    : { title: 'Unlocking', text: `${start}. Opening the sky now…` };
}

export const welcomeTitle = (planId: PlanId): string => (planId === 'voyage' ? 'The whole voyage is yours' : `Welcome to ${PLUS}`);

/** Where the player goes once it is theirs. */
export function nextLabel(offer: Offer, freeUntil: number): string {
  switch (offer.why) {
    case 'night': return `Open ${nightDate(offer.day)}`;
    case 'archive': return 'Open the archive';
    case 'rush': return 'Back to Meteor Rush';
    case 'profile': return 'Back to Me';
    case 'arrived': return `On to ${planetOf(firstPaidWorld(freeUntil).index).name}`;
    case 'level': return 'Back to the voyage';
  }
}

/* ---- the subscription, in Edit profile ---- */

export function plusLine(a: Access, now: number): string {
  const s = plusState(a, now);
  switch (s.kind) {
    case 'none': return `Past nights${a.voyageSource ? '' : ', the whole voyage'} and Meteor Rush practice come with ${PLUS}.`;
    case 'forever': return 'Open, with no end date.';
    case 'until': return `Open until ${dateText(s.until)}. A subscription renews then, unless you’ve cancelled.`;
    case 'settling': return `Your period ended ${dateText(s.until)}. If it’s renewing, everything stays open while that goes through; if you cancelled, it closes soon.`;
  }
}

/** The voyage's own line; null when there is nothing to add. */
export function voyageLine(a: Access): string | null {
  switch (voyageState(a)) {
    case 'revenuecat': return 'The whole voyage is yours to keep.';
    case 'early_player': return 'You flew this far early on, so the whole voyage is yours to keep.';
    case 'gift': return 'The whole voyage was a gift, yours to keep.';
    case 'plus': return 'The whole voyage is open too.';
    case 'none': return null;
  }
}

/** What "Restore purchases" came to. */
export function restoreText({ synced, access }: SyncOutcome): { text: string; error: boolean } {
  if (!access || (!synced && !access.plus && !access.voyageSource)) return { text: 'Couldn’t check your purchases. Try again in a few minutes.', error: true };
  if (access.plus) return { text: `${PLUS} is open on this account.`, error: false };
  if (access.voyageSource) return { text: 'The whole voyage is open on this account.', error: false };
  return { text: 'No purchases found for this account. Bought with another email? Sign in with that one.', error: false };
}

/* ---- the archive ---- */

export const ARCHIVE_RULE = 'A past night: no points, and your streak and moons stay as they are.';
export const ARCHIVE_HINT = { locked: `Past nights open with ${PLUS}.`, open: 'Past nights are open, and don’t change your moons.' };
export const LOCKED_LEVEL = 'This level is part of the whole voyage.';

/* ---- Meteor Rush ---- */

/** on the lobby, while runs are counted */
export const COUNTS_ONCE_STARTED = 'A run counts once it starts, even if you leave it.';
export const PRACTICE_RULE = 'Practice runs use skies from past nights. They never go on the board or into your stats.';
