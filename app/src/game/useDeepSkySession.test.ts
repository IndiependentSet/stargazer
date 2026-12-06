import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { planWeek } from '../domain/deepSky';
import { generate, type GenerateRequest } from '../domain/generation';
import { ok } from '../services/result';
import { useDeepSkySession } from './useDeepSkySession';

describe('useDeepSkySession', () => {
  it('opens each warm-up sky with its pre-lit stars lit', async () => {
    const week = planWeek(5), stop = week.stops[0];
    const build = async (req: GenerateRequest) => ok(generate(req));
    const { result } = renderHook(() => useDeepSkySession(5, stop, build));
    await waitFor(() => expect(result.current.levels.every(Boolean)).toBe(true), { timeout: 10_000 });
    expect(result.current.state.placed).toEqual(result.current.levels[0]!.twist!.prelit);
    act(() => result.current.dispatch({ type: 'go', idx: 2 }));
    expect(result.current.state.placed).toEqual(result.current.levels[2]!.twist!.prelit);
    expect(result.current.save).toBeNull();
  });
});
