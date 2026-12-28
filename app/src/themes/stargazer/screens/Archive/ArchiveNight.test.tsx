import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Level } from '../../../../domain/types';
import type { SkyNames } from '../../../../game/hooks/useSkyNames';
import { fail, ok } from '../../../../services/result';

const repo = vi.hoisted(() => ({ getArchiveWeek: vi.fn(), getArchiveClears: vi.fn(), recordArchiveClear: vi.fn(), getArchiveDays: vi.fn() }));
vi.mock('../../../../services/repositories/archive', () => repo);
const { ArchiveNight } = await import('./ArchiveNight');

/* three stars in a row: lighting the middle one is par */
const sky: Level = { nodes: [{ c: 1, r: 0 }, { c: 0, r: 0 }, { c: 2, r: 0 }], edges: [[0, 1], [0, 2]], adj: [[1, 2], [0], [0]], k: 1, sol: [0], stars: 1 };
const atlas: SkyNames = { names: [], loading: false, error: null, saving: false, name: async () => null };
const charted = (n: number) => Array.from({ length: n }, (_, site) => ({ day: 200, site, used: 1, par: 1, stars: 1 }));
const onLocked = vi.fn(), onBack = vi.fn();
const show = async (locked: (() => void) | null = onLocked) => {
  render(<ArchiveNight day={200} userId="u1" atlas={atlas} onSaved={vi.fn()} onBack={onBack} onLocked={locked} />);
  await act(async () => {});
};

beforeEach(() => {
  vi.clearAllMocks();
  repo.getArchiveWeek.mockResolvedValue(ok(Array(7).fill(sky)));
  repo.getArchiveClears.mockResolvedValue(ok([]));
  repo.recordArchiveClear.mockResolvedValue(ok(null));
});

describe('ArchiveNight', () => {
  it('leads to the offer when the server says the night is locked, if there is one to make', async () => {
    repo.getArchiveWeek.mockResolvedValue(fail('needs plus', 'locked'));
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'See the plans' }));
    expect(onLocked).toHaveBeenCalledOnce();
    document.body.innerHTML = '';
    await show(null);
    expect(screen.queryByRole('button', { name: 'See the plans' })).toBeNull();
  });
  it('tries again after a failure, which it never calls locked', async () => {
    repo.getArchiveWeek.mockResolvedValueOnce(fail('offline'));
    await show();
    expect(screen.getByText('Couldn’t open that night.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See the plans' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/sky 1 of 7/)).toBeInTheDocument();
  });
  it('opens on the first dark sky, keeps its rule in sight, and saves the last one to the archive only', async () => {
    repo.getArchiveClears.mockResolvedValue(ok(charted(6)));
    await show();
    expect(await screen.findByText(/sky 7 of 7/)).toBeInTheDocument();
    expect(screen.getByText(/A past night: no points/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('button', { name: 'See the figure' }));
    expect(repo.recordArchiveClear).toHaveBeenCalledExactlyOnceWith(200, 6, expect.anything());
    expect(screen.getByText(/A past night: no points/)).toBeInTheDocument();
    expect(screen.queryByText('night streak')).toBeNull();
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Me' }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
