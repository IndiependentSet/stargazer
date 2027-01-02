import type { Profile } from './types';

/** How a player's handle is shown. */
export function displayName(p: Pick<Profile, 'username'> | null | undefined): string {
  return p && p.username ? '@' + p.username : '';
}

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 16;

/** Normalise typed handle input to the shape the profiles table accepts. */
export function cleanUsername(raw: string | null | undefined): string {
  return (raw || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, USERNAME_MAX);
}

const HANDLE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** The handle a new player starts with, `star_` and six random characters: a handle is public, so it says nothing about
    who they are. `random` answers 0..1; the caller retries a collision. */
export function startingUsername(random: () => number): string {
  return 'star_' + Array.from({ length: 6 }, () => HANDLE_CHARS[Math.floor(random() * HANDLE_CHARS.length)]).join('');
}

/** Is this the handle the game used to make out of an email (its part before the @, cut short, with four random
    characters after it when that was taken)? Those players are told, so they can pick another. */
export function isEmailHandle(username: string, email: string | null | undefined): boolean {
  if (!email || !username) return false;
  const local = email.split('@')[0].toLowerCase();
  return [local.replace(/[^a-z0-9_]/g, '_'), local.replace(/[^a-z0-9]+/g, '_')].some(name => {
    const base = name.slice(0, 12).padEnd(USERNAME_MIN, '0');
    const stem = base.slice(0, 11) + '_';
    return username === base || (username.startsWith(stem) && /^[a-z0-9]{4}$/.test(username.slice(stem.length)));
  });
}

/** First letter for an avatar bubble. */
export function initial(p: Pick<Profile, 'username'> | null | undefined): string {
  return (displayName(p).replace('@', '')[0] || 'S').toUpperCase();
}
