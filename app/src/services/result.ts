/** The one shape every service call returns: no throwing, no ad-hoc `{ error }` objects. `reason` is set only when a
    caller has to tell one failure from another: 'locked' is the server saying "this has to be bought" (PT402). */
export type Result<T, R extends string = 'locked'> = { ok: true; data: T } | { ok: false; error: string; reason?: R };

export const ok = <T>(data: T): { ok: true; data: T } => ({ ok: true, data });
export const fail = <R extends string = never>(error: string, reason?: R): { ok: false; error: string; reason?: R } =>
  (reason === undefined ? { ok: false, error } : { ok: false, error, reason });

/** The server refused because the player has not bought this, as opposed to anything going wrong. */
export const isLocked = (r: Result<unknown>): boolean => !r.ok && r.reason === 'locked';

/** Unwrap with a fallback, for callers that treat a failure as "nothing there". */
export const dataOr = <T>(r: Result<T>, fallback: T): T => (r.ok ? r.data : fallback);

/** A Result that gives up with `fail('timed out')` after `ms`, for reads the UI won't wait on forever. */
export function withTimeout<T, R extends string = 'locked'>(p: Promise<Result<T, R>>, ms: number): Promise<Result<T, R>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Result<T, R>>(resolve => { timer = setTimeout(() => resolve(fail('timed out')), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}
