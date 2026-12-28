import { parseAccess, PAYMENTS_OFF, type Access } from '../../domain/access';
import { fail, ok, type Result } from '../result';
import { supabase } from '../supabase/client';
import { isMissingFunction, toResult } from '../supabase/guard';

/** Why the server would not read the purchases again. signedOut: the session is gone · noProfile: the account has no
    profile yet · tooOften: a few minutes' rest · tryLater: the shop did not answer the server */
export type SyncRefusal = 'signedOut' | 'noProfile' | 'tooOften' | 'tryLater';

const REFUSALS: Partial<Record<string, SyncRefusal>> = {
  signed_out: 'signedOut', no_profile: 'noProfile', too_many_requests: 'tooOften', try_again: 'tryLater',
};

/* supabase-js turns every non-2xx reply into one error, with the reply itself in `context`: the code is in its body. */
async function refusalOf(error: unknown): Promise<{ code: string; reason: SyncRefusal } | null> {
  const reply = (error as { context?: unknown } | null)?.context;
  if (!(reply instanceof Response)) return null;
  const body = await reply.json().catch(() => null) as { error?: unknown } | null;
  const code = typeof body?.error === 'string' ? body.error : '';
  const reason = REFUSALS[code];
  return reason ? { code, reason } : null;
}

/** What the caller (signed in or not) may open. A missing function means payments are off: a deploy can go live a minute
    before its migration lands. Any other failure stays a failure: "could not ask" is not "nothing is for sale". */
export async function getAccess(): Promise<Result<Access>> {
  const { data, error } = await supabase.rpc('my_access');
  if (isMissingFunction(error)) return ok(PAYMENTS_OFF);
  const res = toResult('getAccess', data as unknown, error);
  if (!res.ok) return res;
  const access = parseAccess(res.data);
  return access ? ok(access) : fail('my_access: the server sent something that is not an access');
}

/** Have the server read the signed-in player's purchases again from RevenueCat (supabase/functions/billing-sync). It says
    nothing about what they own: ask `getAccess` after it. It may refuse when asked too often. */
export async function syncBilling(): Promise<Result<null, SyncRefusal>> {
  const { data, error } = await supabase.functions.invoke('billing-sync', { method: 'POST' });
  const refusal = await refusalOf(error);
  if (refusal) return fail(refusal.code, refusal.reason);
  const res = toResult('syncBilling', data as { ok?: unknown } | null, error as Error | null);
  if (!res.ok) return fail(res.error);
  return res.data?.ok === true ? ok(null) : fail('billing-sync: no confirmation');
}
