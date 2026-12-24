import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../../../domain/access';
import { ok } from '../../../../services/result';

const repo = vi.hoisted(() => ({ clears: vi.fn(), archive: vi.fn() }));
vi.mock('../../../../services/repositories/siteClears', async original => ({ ...await original<object>(), getClearsBetween: repo.clears }));
vi.mock('../../../../services/repositories/archive', () => ({ getArchiveClears: repo.archive, getArchiveDays: vi.fn(), getArchiveWeek: vi.fn() }));
vi.mock('../../../../services/supabase/client', () => ({ supabase: {}, APP_BASE_URL: 'http://localhost' }));
const { ArchiveMonths } = await import('./ArchiveMonths');

const TODAY = 253;   // 24 December 2026
const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true };
const days = new Set([TODAY - 1, TODAY - 30]);   // 23 December, 24 November
const onNight = vi.fn();
const show = async (access: Access, held: ReadonlySet<number> | null = days) => {
  render(<ArchiveMonths userId="u1" today={TODAY} month={[{ day: TODAY - 1, charted: 7, perfect: 7 }]} door={{ access, days: held, onNight }} />);
  await act(async () => {});
};
const press = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await act(async () => {}); };

beforeEach(() => { vi.clearAllMocks(); repo.clears.mockResolvedValue(ok([])); repo.archive.mockResolvedValue(ok([])); });

describe('ArchiveMonths', () => {
  it('is the plain calendar while there is no archive', async () => {
    for (const held of [null, new Set<number>()]) { await show(PLUS, held); expect(screen.queryAllByRole('button')).toEqual([]); document.body.innerHTML = ''; }
  });
  it('goes back as far as the archive does, and to today', async () => {
    await show(FREE);
    expect(screen.getByRole('button', { name: 'Later month' })).toBeDisabled();
    await press('Earlier month');
    expect(screen.getByRole('heading', { name: 'November' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Earlier month' })).toBeDisabled();
    await press('Later month');
    expect(screen.getByRole('heading', { name: 'December' })).toBeInTheDocument();
  });
  it('says whether a night is open or has to be bought', async () => {
    await show(FREE);
    await press(/Locked/);
    expect(onNight).toHaveBeenLastCalledWith(TODAY - 1, 'locked');
    document.body.innerHTML = '';
    await show(PLUS);
    await press(/Open this night/);
    expect(onNight).toHaveBeenLastCalledWith(TODAY - 1, 'open');
  });
  it('counts what was charted in the archive apart from the moons', async () => {
    repo.archive.mockImplementation(async (_u: string, from: number) => ok(from > TODAY - 30 ? [] : [0, 1].map(site => ({ day: TODAY - 30, site, used: 1, par: 1, stars: 1 }))));
    await show(PLUS);
    await press('Earlier month');
    expect(screen.getByRole('button', { name: /2 charted in the archive/ })).toBeInTheDocument();
    expect(screen.getByText('0 of 30 nights played')).toBeInTheDocument();
  });
});
