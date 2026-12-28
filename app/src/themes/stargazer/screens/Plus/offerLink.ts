import type { Offer } from './offers';

/* An offer in the address, so that signing in with Google, which leaves the page, comes back to it. It only opens a
   page: what may be offered is still asked first, and the server still decides what is open. */

export const OFFER_PARAM = 'offer';
const PLAIN: Partial<Record<string, Offer>> = {
  archive: { key: 'plus', why: 'archive' }, rush: { key: 'plus', why: 'rush' }, profile: { key: 'plus', why: 'profile' },
  level: { key: 'voyage', why: 'level' }, arrived: { key: 'voyage', why: 'arrived' },
};

/** "rush", "night-200" */
export const offerToParam = (o: Offer): string => (o.why === 'night' ? `night-${o.day}` : o.why);

/** The offer an address carries; null when it has none, or not one of ours. */
export function offerFromSearch(search: string): Offer | null {
  const value = new URLSearchParams(search).get(OFFER_PARAM) ?? '';
  const night = /^night-(\d{1,5})$/.exec(value);
  if (night) return { key: 'plus', why: 'night', day: Number(night[1]) };
  return Object.hasOwn(PLAIN, value) ? PLAIN[value] ?? null : null;
}

/** The address without it. The part after # stays: a sign-in still being read is in there. */
export function withoutOffer(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(OFFER_PARAM);
  return url.href;
}
