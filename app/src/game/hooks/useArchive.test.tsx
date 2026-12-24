import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import { ok } from '../../services/result';

const getArchiveDays = vi.fn(async () => ok([9, 8]));
const getArchiveClears = vi.fn(async () => ok([{ day: 9, site: 2, used: 4, par: 4, stars: 1 }]));
vi.mock('../../services/repositories/archive', () => ({ getArchiveDays, getArchiveClears, getArchiveWeek: vi.fn() }));
const { useArchiveDays, useArchiveNights } = await import('./useArchive');

const MEMBER: Access = { ...PAYMENTS_OFF, plus: true, voyage: true };
const both = (a: Access | null) => renderHook(() => ({ days: useArchiveDays(a), mine: useArchiveNights(a, 'u1', 1, 10) }));

beforeEach(() => vi.clearAllMocks());

describe('the archive with payments turned off', () => {
  it('stays with who has Stargazer+', async () => {
    const { result } = both(MEMBER);
    await waitFor(() => expect(result.current.days).toEqual(new Set([8, 9])));
    expect(result.current.mine.clears).toHaveLength(1);
  });
  it('is not even asked about for anybody else', () => {
    for (const a of [PAYMENTS_OFF, null]) expect(both(a).result.current.days).toBeNull();
    expect(getArchiveDays).not.toHaveBeenCalled();
    expect(getArchiveClears).not.toHaveBeenCalled();
  });
});
