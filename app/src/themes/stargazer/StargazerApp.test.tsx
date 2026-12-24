import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import { scoreRun } from '../../domain/scoring';
import type { CampaignClear, Level } from '../../domain/types';
import type { AccessState } from '../../game/hooks/useAccess';
import { initialGameState } from '../../game/state/gameReducer';
import type { AppState } from '../../game/useAppState';

vi.mock('../../services/billing', async original => ({ ...await original<object>(), billing: { available: true } }));
vi.mock('../../services/repositories/archive', async original => ({
  ...await original<object>(), getArchiveDays: async () => ({ ok: true, data: [199, 200] }), getArchiveClears: async () => ({ ok: true, data: [] }),
}));
/* a server with nothing to say: every read is empty */
vi.mock('../../services/supabase/client', () => {
  const empty: object = new Proxy({}, { get: (_t, key) => (key === 'then' ? (done: (r: object) => void) => done({ data: null, error: null }) : () => empty) });
  return { APP_BASE_URL: 'http://localhost', supabase: { rpc: () => empty, from: () => empty } };
});
vi.mock('../../game/useOrientation', () => ({ useOrientation: () => ({ open: false, show: vi.fn(), hide: vi.fn() }) }));
const { StargazerApp } = await import('./StargazerApp');

const sky: Level = { nodes: [{ c: 1, r: 0 }, { c: 0, r: 0 }, { c: 2, r: 0 }], edges: [[0, 1], [0, 2]], adj: [[1, 2], [0], [0]], k: 1, sol: [0], stars: 1 };
const run = scoreRun(sky, 1);
const clears = new Map(Array.from({ length: 10 }, (_, i): [number, CampaignClear] => [i + 1, { levelNo: i + 1, run, campaignStars: 3 }]));
const OFFER = /Stargazer\+|See the plans|Unlock|Open the voyage|Missed a night|count today|counts once/i;   // not "locked": the voyage always said it of a level not reached

/** Every page an offer could open from, and what each says about buying. */
async function tour(access: Access | null, status: AccessState['status'], search = '') {
  window.history.replaceState(null, '', '/' + search);
  const app = {
    auth: { ready: true, userId: 'u1', email: null, username: 'luna', handle: '@luna', avatar: null },
    session: { day: 201, levels: Array(7).fill(sky), level: sky, set: { count: 7 }, state: { ...initialGameState(7), results: Array(7).fill(run) }, dispatch: vi.fn() },
    campaign: { clears, persistence: 'server', record: vi.fn(), save: vi.fn() },
    access: { access, status, refresh: vi.fn(async () => null), sync: vi.fn() },
    purchase: { state: { step: 'idle' }, open: vi.fn(), close: vi.fn() },
    survivalBest: null, survivalRecord: null, finishSurvival: vi.fn(),
  } as unknown as AppState;
  render(<StargazerApp app={app} onSecret={vi.fn()} />);
  await act(async () => {});
  const seen: Record<string, boolean> = {};
  const look = (page: string) => {
    const labels = [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' ');
    seen[page] = OFFER.test(`${document.body.textContent} ${labels}`);
  };
  const press = async (name: string | RegExp) => { fireEvent.click(screen.getAllByRole('button', { name })[0]); await act(async () => {}); };
  look('tonight');
  if (search) return seen;
  await press(/^Voyage/); look('voyage');
  await press('Tonight'); await press(/^Meteor Rush/); look('rush');
  await press('Tonight'); await press(/See tonight/); look('charted');
  await press('Tonight'); await press('Me'); look('me');
  await press('Edit'); look('edit');
  return seen;
}
const none = { tonight: false, voyage: false, rush: false, charted: false, me: false, edit: false };

beforeEach(() => { document.body.innerHTML = ''; });

describe('Stargazer with nothing for sale', () => {
  it('shows no offer on any page while payments are off', async () => {
    expect(await tour(PAYMENTS_OFF, 'known')).toEqual(none);
  });
  it('shows none when the server cannot say, or has not yet', async () => {
    expect(await tour(null, 'unknown')).toEqual(none);
    document.body.innerHTML = '';
    expect(await tour(null, 'loading')).toEqual(none);
  });
  it('opens none from an address either', async () => {
    expect(await tour(PAYMENTS_OFF, 'known', '?offer=rush')).toEqual({ tonight: false });
    document.body.innerHTML = '';
    expect(await tour(null, 'unknown', '?offer=night-200')).toEqual({ tonight: false });
  });
  it('would see them: the same tour finds every one once payments are on', async () => {
    expect(await tour({ ...PAYMENTS_OFF, paymentsOn: true }, 'known')).toEqual({ ...none, voyage: true, rush: true, charted: true, me: true, edit: true });
  });
});
