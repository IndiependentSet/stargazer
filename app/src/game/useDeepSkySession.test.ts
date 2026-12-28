import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { planWeek } from '../domain/deepSky';
import { generate, type GenerateRequest } from '../domain/generation';
import { ok } from '../services/result';
import { useDeepSkySession } from './useDeepSkySession';

describe('useDeepSkySession', () => {
  it('plays a stop\'s skies, each from an empty board, and saves nothing', async () => {
    const week = planWeek(5), stop = week.stops[0];
    const build = async (req: GenerateRequest) => ok(generate(req));
    const { result } = renderHook(() => useDeepSkySession(5, stop, build));
    await waitFor(() => expect(result.current.levels.every(Boolean)).toBe(true), { timeout: 10_000 });
    act(() => result.current.dispatch({ type: 'tap', node: 0, lv: result.current.level! }));
    expect(result.current.state.placed.length).toBeGreaterThan(0);
    act(() => result.current.dispatch({ type: 'go', idx: 2 }));
    expect(result.current.level).toBe(result.current.levels[2]);
    expect(result.current.state.placed).toEqual([]);
    expect(result.current.save).toBeNull();
  });
});
