import { logger } from '../logger';
import { fail, ok, type Result } from '../result';

interface DbError { message: string; code?: string }

/** What the server answers when something has to be bought first (app/sql/…-paid-voyage.sql). */
export const PAYMENT_REQUIRED = 'PT402';

/** Turn a Supabase `{ data, error }` pair into a Result, logging failures once. A refusal for want of a purchase is an
    answer, not a fault: it comes back with the reason 'locked' and is not logged. */
export function toResult<T>(scope: string, data: T, error: DbError | null): Result<T> {
  if (error?.code === PAYMENT_REQUIRED) return fail(error.message, 'locked');
  if (error) {
    logger.error(scope, error);
    return fail(error.message);
  }
  return ok(data);
}

/** Postgres unique_violation. */
export const UNIQUE_VIOLATION = '23505';

/** The table doesn't exist (yet): Postgres undefined_table, or PostgREST's
    "not in the schema cache", which is how a missing table reaches the client. */
export const isMissingTable = (error: DbError | null): boolean =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205');

/** The function doesn't exist (yet): Postgres undefined_function, or PostgREST's "not in the schema cache". */
export const isMissingFunction = (error: DbError | null): boolean =>
  !!error && (error.code === '42883' || error.code === 'PGRST202');
