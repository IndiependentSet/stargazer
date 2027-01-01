import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Report } from '../../domain/reports';

const repo = vi.hoisted(() => ({ listReports: vi.fn(), decideReport: vi.fn() }));
vi.mock('../../services/repositories/reports', () => repo);
const { ReportsScreen } = await import('./ReportsScreen');

const report = (id: number, patch: Partial<Report> = {}): Report => ({
  id, player_id: 'p', what: 'picture', reason: 'abusive', details: '', handle: 'rude', handle_now: 'rude', picture: 'data:image/jpeg;base64,AAAA',
  still_there: true, reporter: 'ann', status: 'open', note: '', created_at: '2027-01-01T00:00:00Z', decided_at: null, ...patch,
});
const list = (...data: Report[]) => repo.listReports.mockResolvedValue({ ok: true, data });
beforeEach(() => { vi.clearAllMocks(); repo.decideReport.mockResolvedValue({ ok: true, data: 'removed' }); });

describe('the reports page', () => {
  it('shows one card per thing, and removes it only with a note to the player', async () => {
    list(report(1), report(2, { reporter: 'bob', details: 'look at it' }));
    render(<ReportsScreen />);
    const remove = await screen.findByRole('button', { name: 'Remove the picture' });
    expect(screen.getByText('look at it')).toBeTruthy();
    expect(remove).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox'), 'Nudity');
    await userEvent.click(remove);
    expect(repo.decideReport).toHaveBeenCalledWith(1, true, 'Nudity');
    expect(repo.listReports).toHaveBeenCalledTimes(2);
  });

  it('can leave it, and only close what has already changed', async () => {
    list(report(1, { what: 'handle', picture: null }), report(2, { player_id: 'q', still_there: false }));
    render(<ReportsScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Leave it' }));
    expect(repo.decideReport).toHaveBeenCalledWith(1, false, '');
    expect(await screen.findByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove the picture' })).toBeNull();
  });
});
