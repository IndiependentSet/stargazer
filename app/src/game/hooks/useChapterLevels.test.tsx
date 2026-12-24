import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CHAPTERS } from '../../domain/campaign';
import type { Level, LevelRequest } from '../../domain/types';
import { mockLevelSource } from '../../services/levels/mockLevelSource';
import { fail, type Result } from '../../services/result';
import { useChapterLevels } from './useChapterLevels';

vi.mock('../../services/logger', () => ({ logger: { error: vi.fn() } }));

describe('useChapterLevels', () => {
  it('has the levels of a chapter it comes back to', async () => {
    const { result, rerender } = renderHook(({ i }) => useChapterLevels(CHAPTERS[i], mockLevelSource), { initialProps: { i: 0 } });
    for (const i of [0, 1, 0]) {
      rerender({ i });
      await act(async () => {});
      expect(result.current.levels).toHaveLength(CHAPTERS[i].to - CHAPTERS[i].from + 1);
      expect(result.current.levels).not.toContain(null);
    }
  });

  it('asks again for the levels the player had to buy, once they have, and leaves the others alone', async () => {
    const chapter = CHAPTERS[1], last = chapter.from + 1;
    let bought = false;
    const getLevel = vi.fn(async (req: LevelRequest): Promise<Result<Level>> =>
      (bought || (req.mode === 'campaign' && req.levelNo <= last) ? mockLevelSource.getLevel(req) : fail('needs voyage', 'locked')));
    const source = { getLevel };
    const { result, rerender } = renderHook(({ paid }) => useChapterLevels(chapter, source, paid), { initialProps: { paid: false } });
    await act(async () => {});
    expect(result.current.locked.slice(0, 3)).toEqual([false, false, true]);
    const first = result.current.levels[0];
    expect(first).not.toBeNull();

    bought = true;
    const asked = getLevel.mock.calls.length;
    rerender({ paid: true });
    await act(async () => {});
    expect(result.current.locked).not.toContain(true);
    expect(result.current.levels).not.toContain(null);
    expect(result.current.levels[0]).toBe(first);
    expect(getLevel.mock.calls.length - asked).toBe(result.current.levels.length - 2);
  });
});
