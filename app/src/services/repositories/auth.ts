import { APP_BASE_URL, supabase } from '../supabase/client';
import { type Result } from '../result';
import { toResult } from '../supabase/guard';

export type OAuthProvider = 'google';

export async function sendMagicLink(email: string): Promise<Result<null>> {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: APP_BASE_URL } });
  return toResult('sendMagicLink', null, error);
}

export async function signInWithOAuth(provider: OAuthProvider): Promise<Result<null>> {
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: APP_BASE_URL } });
  return toResult('signInWithOAuth', null, error);
}

/** A copy of everything kept about the signed-in player (`export_my_data`, app/sql/2026-12-31-your-data.sql). */
export async function exportMyData(): Promise<Result<unknown>> {
  const { data, error } = await supabase.rpc('export_my_data');
  return toResult('exportMyData', data as unknown, error);
}

/** Deletes the signed-in player's account and everything kept about them, for good, then forgets the session here. */
export async function deleteMyAccount(): Promise<Result<null>> {
  const { error } = await supabase.rpc('delete_my_account');
  if (!error) await supabase.auth.signOut({ scope: 'local' });
  return toResult('deleteMyAccount', null, error);
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
