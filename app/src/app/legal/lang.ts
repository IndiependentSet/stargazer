import type { Lang } from './types';

/** `?lang=it|en` when the address says so, else Italian for an Italian browser and English for everyone else. */
export function langFrom(search: string, browser: string): Lang {
  const asked = new URLSearchParams(search).get('lang');
  if (asked === 'it' || asked === 'en') return asked;
  return browser.toLowerCase().startsWith('it') ? 'it' : 'en';
}
