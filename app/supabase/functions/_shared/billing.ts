/* The pure part of the billing functions: checking a webhook's signature, reading an event, and turning what
   RevenueCat says about a customer into the entitlements the database stores. No Deno, npm or network here, so
   Vitest covers all of it. */

export type Environment = 'PRODUCTION' | 'SANDBOX';
export const ENVIRONMENTS: readonly Environment[] = ['PRODUCTION', 'SANDBOX'];

/** The entitlements the game knows. RevenueCat's identifiers must be spelled the same. */
export const ENTITLEMENT_KEYS = ['plus', 'voyage'] as const;
export type EntitlementKey = (typeof ENTITLEMENT_KEYS)[number];

/** One element of `apply_entitlements`'s `p_entitlements`; `expires_at: null` never expires. */
export interface Entitlement { key: EntitlementKey; expires_at: string | null }
export type CustomerState = Record<Environment, Entitlement[]>;

/** RevenueCat's answer is not in the shape we know. Never to be read as "owns nothing". */
export class MalformedStateError extends Error {
  override name = 'MalformedStateError';
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isKey = (v: string): v is EntitlementKey => (ENTITLEMENT_KEYS as readonly string[]).includes(v);

/* ---- signature ---- */

/** How far a signature's timestamp may be from now, either way. */
export const SIGNATURE_TOLERANCE_S = 300;

const utf8 = new TextEncoder();

function hexBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Checks a `t=<unix seconds>,v1=<hex>` header: HMAC-SHA256 over `<t>.<raw body>`. The comparison is WebCrypto's own. */
export async function verifySignature(header: string | null, body: Uint8Array, secret: string, nowMs: number): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(',').map(part => part.trim());
  const times = parts.filter(p => p.startsWith('t=')).map(p => p.slice(2));
  const time = times[0];
  if (times.length !== 1 || time === undefined || !/^\d{1,12}$/.test(time)) return false;
  if (Math.abs(nowMs / 1000 - Number(time)) > SIGNATURE_TOLERANCE_S) return false;

  const prefix = utf8.encode(`${time}.`);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix);
  signed.set(body, prefix.length);
  const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const part of parts) {
    const mac = part.startsWith('v1=') ? hexBytes(part.slice(3)) : null;
    if (mac && await crypto.subtle.verify('HMAC', key, mac, signed)) return true;
  }
  return false;
}

/** Compares two strings without the time taken saying where they differ (or how long the secret is). */
export async function sameSecret(given: string | null, expected: string): Promise<boolean> {
  if (given === null || !expected) return false;
  const [a, b] = (await Promise.all([given, expected].map(s => crypto.subtle.digest('SHA-256', utf8.encode(s)))))
    .map(digest => new Uint8Array(digest)) as [Uint8Array, Uint8Array];
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

/* ---- events ---- */

export interface BillingEvent {
  id: string;
  type: string;
  environment: Environment | null;
  /** Our players among the ids the event names, each once; anonymous RevenueCat ids are left out. */
  users: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);

/** Reads a webhook body. Null when it is not an event at all; unknown types and fields are fine. */
export function parseEvent(text: string): BillingEvent | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  const event = isObject(body) ? body.event : null;
  if (!isObject(event) || typeof event.id !== 'string' || !event.id || typeof event.type !== 'string') return null;
  const ids = [event.app_user_id, event.original_app_user_id, event.aliases, event.transferred_from, event.transferred_to].flatMap(list);
  return {
    id: event.id,
    type: event.type,
    environment: ENVIRONMENTS.find(e => e === event.environment) ?? null,
    users: [...new Set(ids.filter(isUuid).map(id => id.toLowerCase()))],
  };
}

/* ---- customer state ---- */

function readObject(parent: Json, field: string): Json {
  const value = parent[field];
  if (!isObject(value)) throw new MalformedStateError(`${field} is not an object`);
  return value;
}

/** A date field in milliseconds, null when RevenueCat says null. A missing one is null only where `optional`. */
function readDate(parent: Json, field: string, optional = false): number | null {
  const value = parent[field];
  if (value === null || (optional && value === undefined)) return null;
  const ms = typeof value === 'string' && /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:?\d\d)$/.test(value) ? Date.parse(value) : NaN;
  if (Number.isNaN(ms)) throw new MalformedStateError(`${field} is not a date`);
  return ms;
}

/** The purchase behind an entitlement: subscriptions first, as RevenueCat's SDK looks it up. A one-off product can
    have several purchases; the one made when the entitlement says, or none if that leaves a doubt that matters. */
function purchaseOf(entitlement: Json, subscriptions: Json, nonSubscriptions: Json): Json | null {
  const product = entitlement.product_identifier;
  if (typeof product !== 'string') return null;
  const subscription = Object.hasOwn(subscriptions, product) ? subscriptions[product] : null;
  if (isObject(subscription)) return subscription;
  const entry = Object.hasOwn(nonSubscriptions, product) ? nonSubscriptions[product] : null;
  const purchases = Array.isArray(entry) ? entry.filter(isObject) : [];
  const dated = purchases.filter(p => p.purchase_date === entitlement.purchase_date);
  const candidates = dated.length > 0 ? dated : purchases;
  const agree = candidates.every(p => p.is_sandbox === candidates[0]?.is_sandbox);
  return agree ? candidates.at(-1) ?? null : null;
}

/** Refunded, and not bought or renewed again since. */
function isRefunded(purchase: Json): boolean {
  const refunded = readDate(purchase, 'refunded_at', true);
  if (refunded === null) return false;
  const bought = readDate(purchase, 'purchase_date', true);
  return bought === null || refunded >= bought;
}

/** Purchases still running that no entitlement names. RevenueCat names one product per entitlement, so one of these
    may be the same entitlement bought another way, hidden behind the one it names. */
function hiddenPurchases(named: ReadonlySet<Json | null>, subscriptions: Json, nonSubscriptions: Json, now: number): Json[] {
  const live = (purchase: Json) => {
    try {
      const ends = [readDate(purchase, 'expires_date', true), readDate(purchase, 'grace_period_expires_date', true)].filter(d => d !== null);
      return !isRefunded(purchase) && (ends.length === 0 || Math.max(...ends) > now);
    } catch {
      return true; // only ever worth a warning: say it rather than fail the refresh
    }
  };
  return [...Object.values(subscriptions), ...Object.values(nonSubscriptions).flat()].filter(isObject).filter(p => !named.has(p) && live(p));
}

const laterOf = (a: string | null, b: string | null) => (a === null || b === null ? null : a > b ? a : b);

function add(to: Entitlement[], entitlement: Entitlement) {
  const same = to.find(e => e.key === entitlement.key);
  if (same) same.expires_at = laterOf(same.expires_at, entitlement.expires_at);
  else to.push({ ...entitlement });
}

/** `GET /v1/subscribers/{id}` → the complete entitlements of each environment. Throws `MalformedStateError` rather
    than guess; `warn` hears of what was set aside or may be hidden. Expired ones are kept: the database compares the dates. */
export function customerState(answer: unknown, now: number, warn: (message: string) => void = () => {}): CustomerState {
  if (!isObject(answer)) throw new MalformedStateError('the answer is not an object');
  const subscriber = readObject(answer, 'subscriber');
  const entitlements = readObject(subscriber, 'entitlements');
  const subscriptions = readObject(subscriber, 'subscriptions');
  const nonSubscriptions = readObject(subscriber, 'non_subscriptions');

  const named = new Set(Object.values(entitlements).filter(isObject).map(e => purchaseOf(e, subscriptions, nonSubscriptions)));
  const hidden = hiddenPurchases(named, subscriptions, nonSubscriptions, now);

  const state: CustomerState = { PRODUCTION: [], SANDBOX: [] };
  for (const [key, value] of Object.entries(entitlements)) {
    if (!isKey(key)) {
      warn(`entitlement "${key}" is not one the game knows`);
      continue;
    }
    if (!isObject(value)) throw new MalformedStateError(`entitlement ${key} is not an object`);
    const expires = readDate(value, 'expires_date');
    const grace = readDate(value, 'grace_period_expires_date', true);
    const purchase = purchaseOf(value, subscriptions, nonSubscriptions);
    if (purchase && isRefunded(purchase)) {
      if (hidden.length > 0) warn(`entitlement "${key}" dropped for a refund, but another purchase is still running`);
      continue;
    }
    const sandbox = purchase?.is_sandbox;
    if (typeof sandbox !== 'boolean') warn(`entitlement "${key}": no telling its environment, taken as SANDBOX`);
    const environment = sandbox === false ? 'PRODUCTION' : 'SANDBOX';
    if (hidden.some(p => (p.is_sandbox === false ? 'PRODUCTION' : 'SANDBOX') !== environment)) {
      warn(`entitlement "${key}" taken as ${environment}, but a purchase in the other environment is still running`);
    }
    add(state[environment], {
      key,
      expires_at: expires === null ? null : new Date(Math.max(expires, grace ?? expires)).toISOString(),
    });
  }
  return state;
}

/** Two readings of one customer as one: everything either has, with the later expiry. */
export function mergeStates(a: CustomerState, b: CustomerState): CustomerState {
  const merged: CustomerState = { PRODUCTION: [], SANDBOX: [] };
  for (const env of ENVIRONMENTS) for (const e of [...a[env], ...b[env]]) add(merged[env], e);
  return merged;
}
