import type { Chapter } from './campaign';

/* What a player may open, from what the server says they have (`my_access`, app/sql/…-billing-entitlements.sql).
   These answers only decide what a screen shows: Postgres checks again before it hands anything out, so a wrong one
   can never open a level. No price lives here: prices come from the shop (services/billing). */

/** What can be owned: Stargazer+ (which includes the voyage), or the voyage alone. */
export type AccessKey = 'plus' | 'voyage';
export type VoyageSource = 'revenuecat' | 'early_player' | 'gift';

export interface Access {
  paymentsOn: boolean;
  plus: boolean;
  /** when Stargazer+ ends unless it renews (ISO); null when there is none, or it has no end */
  plusUntil: string | null;
  /** the whole voyage is open, on its own or through Stargazer+ */
  voyage: boolean;
  /** how the voyage came to be the player's own; null when it isn't, or is open only through Stargazer+ */
  voyageSource: VoyageSource | null;
  /** the last voyage level everyone may fly to */
  voyageFreeUntil: number;
  /** Meteor Rush runs that count, a day (UTC) */
  rushDailyRuns: number;
  rushRunsToday: number;
}

/** Nothing is for sale and nothing is locked: the game as it was before payments. */
export const PAYMENTS_OFF: Access = {
  paymentsOn: false, plus: false, plusUntil: null, voyage: false, voyageSource: null,
  voyageFreeUntil: 22, rushDailyRuns: 3, rushRunsToday: 0,
};

const SOURCES: readonly unknown[] = ['revenuecat', 'early_player', 'gift'] satisfies VoyageSource[];
const count = (v: unknown, fallback: number): number =>
  (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : fallback);

/** The server's reply as an `Access`; null when it doesn't even say whether payments are on. Anything else missing or
    malformed reads as "not owned", never as owned. */
export function parseAccess(json: unknown): Access | null {
  if (typeof json !== 'object' || json === null) return null;
  const o = json as Record<string, unknown>;
  if (typeof o.payments_on !== 'boolean') return null;
  const plus = o.plus === true;
  const until = typeof o.plus_until === 'string' && !Number.isNaN(Date.parse(o.plus_until)) ? o.plus_until : null;
  return {
    paymentsOn: o.payments_on,
    plus,
    plusUntil: plus ? until : null,
    voyage: plus || o.voyage === true,
    voyageSource: SOURCES.includes(o.voyage_source) ? o.voyage_source as VoyageSource : null,
    voyageFreeUntil: count(o.voyage_free_until, PAYMENTS_OFF.voyageFreeUntil),
    rushDailyRuns: count(o.rush_daily_runs, PAYMENTS_OFF.rushDailyRuns),
    rushRunsToday: count(o.rush_runs_today, 0),
  };
}

/* Every question below takes `null` for "the server has not said, or could not be asked". The answer is then never
   'locked' and never an offer: the screen does what it always did, and the server refuses what it must. */

/** Whether to offer it: payments are on and the player can't already open what it opens. */
export const mayOffer = (a: Access | null, key: AccessKey): boolean => !!a && a.paymentsOn && !a[key];

/** Whether the player has it, for telling a purchase has arrived: the voyage bought by someone with Stargazer+ is only
    there once it is theirs on its own. */
export const owns = (a: Access | null, key: AccessKey): boolean =>
  !!a && (key === 'plus' ? a.plus : a.voyageSource !== null);

export type Opening = 'open' | 'locked' | 'unknown';

/** Whether a voyage level has been paid for (whether it has been reached is `unlockedUpTo`'s business). */
export function levelAccess(a: Access | null, levelNo: number): Opening {
  if (!a) return 'unknown';
  return !a.paymentsOn || a.voyage || levelNo <= a.voyageFreeUntil ? 'open' : 'locked';
}

/** The same for a world: open when its first level is. */
export const chapterAccess = (a: Access | null, ch: Pick<Chapter, 'from'>): Opening => levelAccess(a, ch.from);

/** tonight: the night everyone plays · open: a past night the player may open · locked: one Stargazer+ opens ·
    unpublished: a past night the archive doesn't have · future: not yet · asToday: there is no archive to speak of
    (payments off, or not known), so a past night is just its moon */
export type NightOpening = 'tonight' | 'open' | 'locked' | 'unpublished' | 'future' | 'asToday';

/** `published` is the archive's list of nights; null while it isn't known. */
export function nightAccess(a: Access | null, day: number, today: number, published: ReadonlySet<number> | null): NightOpening {
  if (day === today) return 'tonight';
  if (day > today) return 'future';
  if (!a || !a.paymentsOn || !published) return 'asToday';
  if (!published.has(day)) return 'unpublished';
  return a.plus ? 'open' : 'locked';
}

/** asToday: no limit to speak of · signIn: a run needs a signed-in player · counted: run `run` of `of` is next ·
    spent: today's counted runs are used up, back tomorrow (UTC). `practice`: unlimited runs off the board are open. */
export type RushStart =
  | { kind: 'asToday' | 'signIn' }
  | { kind: 'counted'; run: number; of: number; practice: boolean }
  | { kind: 'spent'; of: number; practice: boolean };

export function rushStart(a: Access | null, signedIn: boolean): RushStart {
  if (!a || !a.paymentsOn) return { kind: 'asToday' };
  if (!signedIn) return { kind: 'signIn' };
  const of = a.rushDailyRuns, practice = a.plus;
  return a.rushRunsToday < of ? { kind: 'counted', run: a.rushRunsToday + 1, of, practice } : { kind: 'spent', of, practice };
}

/** How a Meteor Rush run deals with the server.
    wait: not known yet, hold the run · free: levels first, the run is registered once the first is on the board
    (payments off) · counted: the run is registered first, and only then are its levels asked for · practice: never
    registered, never a best run */
export type RunMode = 'wait' | 'free' | 'counted' | 'practice';

/** The mode for a run about to start. Asked for as practice it is never registered, whatever is known: it must not cost
    the player a counted run. `a` null after loading means the server could not say: a signed-in player's run is then
    registered first, which is right whether payments are on or not. */
export function runMode(a: Access | null, loading: boolean, signedIn: boolean, practice = false): RunMode {
  if (practice) return 'practice';
  if (!a) return loading ? 'wait' : signedIn ? 'counted' : 'free';
  return a.paymentsOn ? 'counted' : 'free';
}

/** An amount of money as the shop states it: millionths of the currency's unit. */
export interface Money { amountMicros: number; currency: string }

/** What a year costs less than twelve months, as a whole percent rounded down; null when it can't be said (different
    currencies, no monthly price) or there is nothing to say. */
export function yearlySaving(monthly: Money, yearly: Money): number | null {
  if (monthly.currency !== yearly.currency) return null;
  const twelve = monthly.amountMicros * 12;
  if (!(twelve > 0) || !(yearly.amountMicros > 0)) return null;
  const percent = Math.floor(((twelve - yearly.amountMicros) * 100) / twelve);
  return percent > 0 ? percent : null;
}
