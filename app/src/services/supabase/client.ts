import { createClient } from '@supabase/supabase-js';

/* Public anon key — Supabase's model gates access with GRANTs (see app/sql/),
   not secrecy of this key, so it is meant to ship client-side. Users live
   entirely in Supabase Auth; nothing here is a custom auth/session system.
   Read from Vite env vars (inlined at build time, overridable per Vercel
   environment). */
/* With no settings (a fresh checkout, no .env) the client still has to exist, or nothing loads: it then points at a
   host that can't resolve, so every read fails fast and the game plays as it does offline. */
const OFFLINE_URL = 'https://supabase.invalid';
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || OFFLINE_URL;
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'offline';

export const supabase = createClient(url, anonKey);

/** Magic-link / OAuth redirect target; each environment points at its own origin. */
export const APP_BASE_URL: string = import.meta.env.VITE_APP_BASE_URL || window.location.origin;
