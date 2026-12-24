import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunMode } from '../domain/access';
import { SURVIVAL_LIMIT_MS } from '../domain/survival';
import type { Level } from '../domain/types';
import { mockLevelSource } from '../services/levels/mockLevelSource';
import { fail, ok, type Result } from '../services/result';
import { useSurvivalSession } from './useSurvivalSession';

/* How a run meets the server once payments are on; the free mode (payments off) is in useSurvivalSession.test.tsx. */
vi.mock('../services/logger', () => ({ logger: { error: vi.fn() } }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function setup(mode: RunMode, userId: string | null = 'u1') {
  let answer!: (r: Result<string>) => void;
  const source = { getLevel: vi.fn<typeof mockLevelSource.getLevel>(req => mockLevelSource.getLevel(req)) };
  const repo = {
    start: vi.fn(() => new Promise<Result<string>>(r => { answer = r; })),
    submit: vi.fn(async () => ok({ sites: 1, perfect: 1, score: 20 })),
  };
  const hook = renderHook(({ m }) => useSurvivalSession(source, () => 'seed-1', userId, repo, m), { initialProps: { m: mode } });
  const started = (r: Result<string>) => act(async () => { answer(r); await vi.advanceTimersByTimeAsync(0); });
  const clear = () => {
    const lv = hook.result.current.level as Level;
    for (const node of lv.sol) act(() => hook.result.current.dispatch({ type: 'tap', node, lv }));
  };
  return { source, repo, started, clear, ...hook };
}

describe('a counted run', () => {
  it('is registered before any of its levels is asked for', async () => {
    const s = setup('counted');
    await tick(500);
    expect(s.repo.start).toHaveBeenCalledExactlyOnceWith('seed-1');
    expect(s.source.getLevel).not.toHaveBeenCalled();
    await s.started(ok('run-1'));
    expect(s.source.getLevel).toHaveBeenCalledWith({ mode: 'survival', runSeed: 'seed-1', step: 0 });
    expect(s.result.current.level).not.toBeNull();
    expect(s.result.current.blocked).toBeNull();
    s.clear();
    await tick();
    expect(s.repo.submit).toHaveBeenCalledOnce();
    expect(s.result.current.bestCandidate).toMatchObject({ sites: 1 });
  });

  it('starts the clock when the run is asked for, so it never outlasts the server’s', async () => {
    const s = setup('counted');
    await tick(4000);
    await s.started(ok('run-1'));
    expect(s.result.current.remainingMs).toBe(SURVIVAL_LIMIT_MS - 4000);
  });

  it('asks for no level when the server opens no run, and says why', async () => {
    const spent = setup('counted');
    await spent.started(fail('no counted runs left today'));
    expect(spent.result.current).toMatchObject({ blocked: 'limit', level: null });
    const broken = setup('counted');
    await broken.started(fail('Failed to fetch'));
    expect(broken.result.current.blocked).toBe('error');
    await tick(SURVIVAL_LIMIT_MS * 2);
    expect(broken.result.current.over).toBe(false);
    expect(spent.source.getLevel).not.toHaveBeenCalled();
    expect(broken.source.getLevel).not.toHaveBeenCalled();
  });

  it('needs a signed-in player', async () => {
    const s = setup('counted', null);
    await tick();
    expect(s.result.current.blocked).toBe('signIn');
    expect(s.source.getLevel).not.toHaveBeenCalled();
  });
});

describe('practice', () => {
  it('never registers a run, and has no best to report', async () => {
    const s = setup('practice');
    await tick();
    s.clear();
    await tick();
    expect(s.result.current.summary.sites).toBe(1);
    expect(s.result.current).toMatchObject({ practice: true, bestCandidate: null, blocked: null });
    await tick(SURVIVAL_LIMIT_MS);
    expect(s.result.current.over).toBe(true);
    expect(s.repo.start).not.toHaveBeenCalled();
    expect(s.repo.submit).not.toHaveBeenCalled();
  });

  it('is locked, not broken, for who has not bought it', async () => {
    const source = { getLevel: vi.fn(async () => fail('needs plus: Meteor Rush practice', 'locked')) };
    const { result } = renderHook(() => useSurvivalSession(source, () => 'seed-2', 'u1', undefined, 'practice'));
    await tick();
    expect(result.current.blocked).toBe('locked');
  });
});

describe('the mode of a run', () => {
  it('is waited for, then does not change under it', async () => {
    const s = setup('wait');
    await tick(1000);
    expect(s.repo.start).not.toHaveBeenCalled();
    expect(s.source.getLevel).not.toHaveBeenCalled();
    s.rerender({ m: 'counted' });
    await s.started(ok('run-1'));
    s.rerender({ m: 'practice' });
    expect(s.result.current.practice).toBe(false);
  });

  it('asks a signed-out player to sign in when the server does, though it could not say so before', async () => {
    const source = { getLevel: vi.fn(async () => fail('sign in to play a survival run')) };
    const { result } = renderHook(() => useSurvivalSession(source, () => 's', null, undefined, 'free'));
    await tick();
    expect(result.current.blocked).toBe('signIn');
  });
});
