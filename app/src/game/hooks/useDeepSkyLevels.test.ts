import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { generate } from '../../domain/generation';
import { planWeek } from '../../domain/deepSky';
import { fail, ok } from '../../services/result';
import { useDeepSkyLevels } from './useDeepSkyLevels';

const week = planWeek(5);

describe('useDeepSkyLevels', () => {
  it('builds each sky of a stop in turn, with the stop\'s rules', async () => {
    const stop = week.stops[0];   // Monday: the headline twist with a warm-up
    const build = vi.fn(async (req: Parameters<typeof generate>[0]) => ok(generate(req)));
    const { result } = renderHook(() => useDeepSkyLevels(5, stop, build));
    await waitFor(() => expect(result.current.every(Boolean)).toBe(true), { timeout: 10_000 });
    expect(result.current).toHaveLength(stop.skies);
    for (const lv of result.current) expect(lv!.twist?.prelit?.length).toBeGreaterThan(0);
  });

  it('tries the next seed when a sky can\'t be built', async () => {
    const stop = week.stops[1];
    let calls = 0;
    const build = vi.fn(async (req: Parameters<typeof generate>[0]) => (calls++ === 0 ? fail('nope') : ok(generate(req))));
    const { result } = renderHook(() => useDeepSkyLevels(5, stop, build));
    await waitFor(() => expect(result.current[0]).not.toBeNull(), { timeout: 10_000 });
    expect(build.mock.calls[1][0].seed).not.toBe(build.mock.calls[0][0].seed);
  });
});
