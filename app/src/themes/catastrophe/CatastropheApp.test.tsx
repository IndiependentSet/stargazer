import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import type { AccessState } from '../../game/hooks/useAccess';
import type { AppState } from '../../game/useAppState';
import { initialGameState } from '../../game/state/gameReducer';

/* How the survival shift is told to deal with the server: from what the player may open, and without waiting for it. */
const survival = vi.hoisted(() => vi.fn());
vi.mock('./screens/Survival/SurvivalScreen', () => ({ SurvivalScreen: (p: unknown) => { survival(p); return <p>SHIFT</p>; } }));
vi.mock('./screens/Hub/HubScreen', () => ({ HubScreen: (p: { onOpenSurvival: () => void }) => <button onClick={p.onOpenSurvival}>SURVIVAL</button> }));
vi.mock('../../game/hooks/useStreak', () => ({ useStreak: () => ({ current: 0 }) }));
vi.mock('../../game/hooks/useIncomingChallenges', () => ({ useIncomingChallenges: () => 0 }));
vi.mock('../../game/useOrientation', () => ({ useOrientation: () => ({ open: false, show: vi.fn(), hide: vi.fn() }) }));
const { CatastropheApp } = await import('./CatastropheApp');

const refresh = vi.fn(async () => null);
const ON: Access = { ...PAYMENTS_OFF, paymentsOn: true };

async function shift(access: Access | null, status: AccessState['status'], userId: string | null = 'u1') {
  const app = {
    auth: { ready: true, userId, email: null, username: '', handle: '', avatar: null },
    session: { day: 1, set: { count: 7 }, state: initialGameState(7) },
    campaign: { clears: new Map(), persistence: 'server' },
    access: { access, status, refresh, sync: vi.fn() },
    survivalBest: null, survivalRecord: null, finishSurvival: vi.fn(),
  } as unknown as AppState;
  const { unmount } = render(<CatastropheApp app={app} onLeave={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'SURVIVAL' }));
  expect(screen.getByText('SHIFT')).toBeInTheDocument();
  unmount();
  return (survival.mock.lastCall![0] as { mode: string }).mode;
}

beforeEach(() => vi.clearAllMocks());

describe('CATASTROPHE INC.’s survival shift', () => {
  it('is counted with payments on, and as it always was with them off', async () => {
    expect(await shift(ON, 'known')).toBe('counted');
    expect(await shift(PAYMENTS_OFF, 'known')).toBe('free');
    expect(refresh).not.toHaveBeenCalled();
  });
  it('starts without waiting to know, and asks once more when nobody could say', async () => {
    expect(await shift(null, 'loading')).toBe('unsure');
    expect(await shift(null, 'loading', null)).toBe('free');
    expect(refresh).not.toHaveBeenCalled();
    expect(await shift(null, 'unknown')).toBe('unsure');
    expect(refresh).toHaveBeenCalledOnce();
  });
});
