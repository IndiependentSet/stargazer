/* What the handlers need from outside. The index.ts of each function passes Deno's; the tests pass fakes. */

export type LogFields = Record<string, string | number | null>;

export interface Deps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  env: (name: string) => string | undefined;
  /** Milliseconds, as `Date.now`. */
  now: () => number;
  /** Never pass a key, an email or a whole body. */
  log: (level: 'info' | 'warn' | 'error', message: string, fields?: LogFields) => void;
}

/** A setting without its stray spaces and newlines; empty when it isn't set. */
export const setting = (deps: Deps, name: string): string => deps.env(name)?.trim() ?? '';

/** Every call out gives up after this long: RevenueCat wants its answer within 60 s, and a webhook makes at most 8 calls in a row. */
const TIMEOUT_MS = 7_000;

/** `fetch` with the time limit, never following a redirect (it would carry our keys along). */
export const call = (deps: Deps, url: string, init: RequestInit = {}): Promise<Response> =>
  deps.fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });

export const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/** An error as something safe to log: our own errors say nothing secret, anyone else's are named only. */
export class ServiceError extends Error {
  override name = 'ServiceError';
  /** The service's own error code (a Postgres SQLSTATE for the database), if it gave one. */
  readonly code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.code = code;
  }
}

/** The code of a `ServiceError` that means "slow down". */
export const RATE_LIMITED = 'rate_limited';
export const isRateLimit = (error: unknown): boolean => error instanceof ServiceError && error.code === RATE_LIMITED;

export function reason(error: unknown): string {
  if (error instanceof Error) {
    return ['ServiceError', 'MalformedStateError'].includes(error.name) ? error.message : error.name;
  }
  return 'unknown error';
}
