import { APP_BASE_URL, supabase } from '../supabase/client';
import { type Result } from '../result';
import { toResult } from '../supabase/guard';

export type OAuthProvider = 'google';

export async function sendMagicLink(email: string): Promise<Result<null>> {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: APP_BASE_URL } });
  return toResult('sendMagicLink', null, error);
}

/** Where a sign-in that leaves the page comes back to. `extra` goes in the address only when the build was told its own
    (VITE_APP_BASE_URL): Supabase takes any address on the project's Site URL, but one on another host has to match the
    redirect list whole, query included, or the player is sent to the Site URL instead. */
export function returnUrl(base: string, configured: boolean, extra: Record<string, string> = {}): string {
  if (!configured || !Object.keys(extra).length) return base;
  const url = new URL(base);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  return url.href;
}

export async function signInWithOAuth(provider: OAuthProvider, returnTo?: Record<string, string>): Promise<Result<null>> {
  const redirectTo = returnUrl(APP_BASE_URL, !!import.meta.env.VITE_APP_BASE_URL, returnTo);
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
  return toResult('signInWithOAuth', null, error);
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
