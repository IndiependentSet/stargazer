import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Level } from '../domain/types';
import { BASE_MAPS } from '../services/levels/fixtures/baseMaps';
import { fail, ok } from '../services/result';

const archive = vi.hoisted(() => ({ getArchiveDays: vi.fn(), getArchiveWeek: vi.fn(), getArchiveClears: vi.fn(), recordArchiveClear: vi.fn() }));
vi.mock('../services/repositories/archive', () => archive);
const recordClear = vi.hoisted(() => vi.fn());
vi.mock('../services/repositories/siteClears', () => ({ recordClear }));

const { useArchiveSession } = await import('./useArchiveSession');
const { useArchiveDays, useArchiveNights } = await import('./hooks/useArchive');
const { PAYMENTS_OFF } = await import('../domain/access');

const week: Level[] = Array.from({ length: 7 }, (_, i) => BASE_MAPS[i % BASE_MAPS.length]);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  archive.getArchiveWeek.mockResolvedValue(ok(week));
  archive.getArchiveClears.mockResolvedValue(ok([]));
  archive.recordArchiveClear.mockResolvedValue(ok(null));
});

describe('useArchiveSession', () => {
  it('plays a past night, and records a clear in the archive only', async () => {
    const { result } = renderHook(() => useArchiveSession(9, 'u1'));
    expect(result.current).toMatchObject({ status: 'loading', level: null });
    await waitFor(() => expect(result.current.status).toBe('open'));
    act(() => result.current.dispatch({ type: 'go', idx: 2 }));
    const lv = result.current.level!;
    for (const node of lv.sol) act(() => result.current.dispatch({ type: 'tap', node, lv }));
    const e = result.current.state.event;
    if (e?.kind !== 'cleared') throw new Error('not cleared');
    await result.current.save!('u1', 2, e.run, 0);
    expect(archive.recordArchiveClear).toHaveBeenCalledExactlyOnceWith(9, 2, [...lv.sol]);
    expect(recordClear).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
  });

  it('starts from what was charted in the archive before', async () => {
    archive.getArchiveClears.mockResolvedValue(ok([{ day: 9, site: 1, used: 4, par: 4, stars: 2 }]));
    const { result } = renderHook(() => useArchiveSession(9, 'u1'));
    await waitFor(() => expect(result.current.state.results[1]).toMatchObject({ used: 4, status: 'perfect' }));
    expect(archive.getArchiveClears).toHaveBeenCalledWith('u1', 9, 9);
  });

  it('tells a night to buy from one that could not be read, and reads it again once bought', async () => {
    archive.getArchiveWeek.mockResolvedValue(fail('needs plus: past nights', 'locked'));
    const { result } = renderHook(() => useArchiveSession(9, 'u1'));
    await waitFor(() => expect(result.current.status).toBe('locked'));
    archive.getArchiveWeek.mockResolvedValue(ok(week));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe('open'));
    archive.getArchiveWeek.mockResolvedValue(fail('offline'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.status).toBe('error'));
  });
});

describe('the archive’s nights', () => {
  const on = { ...PAYMENTS_OFF, paymentsOn: true };
  it('are not even asked for with payments off, or while it is not known', () => {
    for (const a of [PAYMENTS_OFF, null]) {
      expect(renderHook(() => useArchiveDays(a)).result.current).toBeNull();
      expect(renderHook(() => useArchiveNights(a, 'u1', 1, 9)).result.current.nights).toEqual([]);
    }
    expect(archive.getArchiveDays).not.toHaveBeenCalled();
    expect(archive.getArchiveClears).not.toHaveBeenCalled();
  });
  it('are listed, with what the player charted in each', async () => {
    archive.getArchiveDays.mockResolvedValue(ok([9, 8]));
    archive.getArchiveClears.mockResolvedValue(ok([{ day: 9, site: 1, used: 4, par: 4, stars: 2 }, { day: 9, site: 2, used: 5, par: 4, stars: 2 }]));
    const days = renderHook(() => useArchiveDays(on));
    await waitFor(() => expect(days.result.current).toEqual(new Set([8, 9])));
    const nights = renderHook(() => useArchiveNights(on, 'u1', 1, 9));
    await waitFor(() => expect(nights.result.current.nights).toEqual([{ day: 9, charted: 2, perfect: 1 }]));
  });
});
