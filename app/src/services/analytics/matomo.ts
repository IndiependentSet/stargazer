/* Matomo, set up to collect as little as possible: no cookies, no browser fingerprinting, no user id, and page names
   we choose ourselves instead of the address bar (a sign-in link can leave tokens there). It is off unless the build
   has VITE_MATOMO_URL and VITE_MATOMO_SITE_ID, and for a browser that asks not to be tracked. */

type Command = [string, ...unknown[]];

declare global {
  interface Window { _paq?: Command[] }
}

let lastUrl: string | null = null;

const optedOut = (): boolean => {
  const nav = window.navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1';
};

/** Only the site the player came from, never its path or query. */
const originOf = (address: string): string => {
  try { return new URL(address).origin; } catch { return ''; }
};

function start(base: string, siteId: string): Command[] {
  const queue: Command[] = (window._paq = window._paq ?? []);
  queue.push(['disableCookies'], ['disableBrowserFeatureDetection'], ['setTrackerUrl', base + 'matomo.php'], ['setSiteId', siteId]);
  const script = document.createElement('script');
  script.async = true;
  script.src = base + 'matomo.js';
  document.head.appendChild(script);
  return queue;
}

/** Counts a view of one of the game's pages. The game has no router, so `page` is the name the caller gives it. */
export function trackPageView(page: string): void {
  const url = import.meta.env.VITE_MATOMO_URL as string | undefined;
  const siteId = import.meta.env.VITE_MATOMO_SITE_ID as string | undefined;
  if (!url || !siteId || optedOut()) return;
  const address = `${window.location.origin}/${page}`;
  if (address === lastUrl) return;
  const queue = lastUrl === null ? start(url.replace(/\/*$/, '/'), siteId) : (window._paq as Command[]);
  queue.push(['setReferrerUrl', lastUrl ?? originOf(document.referrer)], ['setCustomUrl', address], ['setDocumentTitle', page], ['trackPageView']);
  lastUrl = address;
}
