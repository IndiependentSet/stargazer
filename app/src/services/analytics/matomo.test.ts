import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const load = async () => (await import('./matomo')).trackPageView;
const scripts = () => [...document.head.querySelectorAll('script')].map((s) => s.src);
const sent = (name: string) => (window._paq ?? []).filter((c) => c[0] === name).map((c) => c[1]);

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_MATOMO_URL', 'https://stats.example');
  vi.stubEnv('VITE_MATOMO_SITE_ID', '3');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  delete window._paq;
  delete (window.navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;
  document.head.querySelectorAll('script').forEach((s) => s.remove());
  window.history.replaceState(null, '', '/');
});

describe('trackPageView', () => {
  it('does nothing until Matomo is configured', async () => {
    vi.stubEnv('VITE_MATOMO_URL', '');
    (await load())('tonight');
    expect(window._paq).toBeUndefined();
    expect(scripts()).toEqual([]);
  });

  it('does nothing for a browser that asks not to be tracked', async () => {
    Object.defineProperty(window.navigator, 'globalPrivacyControl', { value: true, configurable: true });
    (await load())('tonight');
    expect(window._paq).toBeUndefined();
    expect(scripts()).toEqual([]);
  });

  it('loads Matomo once, turning cookies and fingerprinting off before anything is sent', async () => {
    const track = await load();
    track('tonight');
    track('atlas');
    expect(scripts()).toEqual(['https://stats.example/matomo.js']);
    expect(window._paq?.slice(0, 4)).toEqual([
      ['disableCookies'], ['disableBrowserFeatureDetection'], ['setTrackerUrl', 'https://stats.example/matomo.php'], ['setSiteId', '3'],
    ]);
  });

  it('never sends the address bar, and counts a page once until it changes', async () => {
    window.history.replaceState(null, '', '/?code=secret#access_token=secret');
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://mail.example/inbox/42?user=me');
    const track = await load();
    track('tonight');
    track('tonight');
    track('atlas');
    const origin = window.location.origin;
    expect(sent('setCustomUrl')).toEqual([origin + '/tonight', origin + '/atlas']);
    expect(sent('setReferrerUrl')).toEqual(['https://mail.example', origin + '/tonight']);
    expect(sent('trackPageView')).toHaveLength(2);
    expect(JSON.stringify(window._paq)).not.toContain('secret');
  });
});
