import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CHAPTERS } from '../../../domain/campaign';
import { fail } from '../../../services/result';

/* With payments on, the server refuses some levels. This look sells nothing: it says so in a line, with the way back. */
const getLevel = vi.hoisted(() => vi.fn());
vi.mock('../../../services/logger', () => ({ logger: { error: vi.fn() } }));
vi.mock('../../../services/levels', async original => ({ ...await original<object>(), levelSource: { getLevel } }));
vi.mock('../../../services/repositories/survival', async original => ({
  ...await original<object>(),
  startSurvivalRun: vi.fn(async () => ({ ok: false, error: 'no counted runs left today' })),
  getSurvivalLeaderboard: vi.fn(async () => ({ ok: true, data: [] })),
  getBestRun: vi.fn(async () => ({ ok: true, data: null })),
}));

const { CampaignPlay } = await import('./Campaign/CampaignPlay');
const { SurvivalScreen } = await import('./Survival/SurvivalScreen');
const badge = { label: 'STAFF', sub: '' };

describe('CATASTROPHE INC. in front of something locked', () => {
  it('says a campaign level is locked', async () => {
    getLevel.mockResolvedValue(fail('needs voyage: level 11 is not free', 'locked'));
    const onOpenHub = vi.fn();
    render(<CampaignPlay chapter={CHAPTERS[1]} startLevelNo={11} clears={new Map()} record={vi.fn()} saveClear={vi.fn()} userId="u1" badge={badge}
      onOpenAccount={vi.fn()} onOpenHub={onOpenHub} />);
    expect(await screen.findByText('THIS LEVEL IS LOCKED — OPEN STARGAZER TO UNLOCK IT')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'BACK TO DASHBOARD' }));
    expect(onOpenHub).toHaveBeenCalledOnce();
  });

  it('says the day’s survival shifts are used up, or need a login', async () => {
    const props = { badge, best: null, onFinish: vi.fn(), onOpenAccount: vi.fn(), onOpenHub: vi.fn(), mode: 'counted' as const };
    const first = render(<SurvivalScreen {...props} userId="u1" />);
    expect(await screen.findByText('NO SHIFTS LEFT TODAY — COME BACK TOMORROW')).toBeInTheDocument();
    first.unmount();
    render(<SurvivalScreen {...props} userId={null} />);
    expect(await screen.findByText('SURVIVAL SHIFTS NEED A STAFF LOGIN')).toBeInTheDocument();
  });
});
