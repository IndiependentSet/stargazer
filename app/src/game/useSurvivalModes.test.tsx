import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunMode } from '../domain/access';
import { SURVIVAL_LIMIT_MS } from '../domain/survival';
import type { Level } from '../domain/types';
import { mockLevelSource } from '../services/levels/mockLevelSource';
import { fail, ok, type Result } from '../services/result';
import { retryDelay } from './hooks/useSurvivalLevels';
import { START_TIMEOUT_MS } from './hooks/useSurvivalRecorder';
import { FIRST_LEVEL_TRIES, START_TRIES, useSurvivalSession } from './useSurvivalSession';

/* How a run meets the server once payments are on; the free mode (payments off) is in useSurvivalSession.test.tsx. */
vi.mock('../services/logger', () => ({ logger: { error: vi.fn() } }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/* the same in small steps: React only renders between them, and what a render asks for next has to get its turn */
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 250) await tick(250); };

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
    broken.repo.start.mockImplementation(async () => fail('Failed to fetch'));
    await broken.started(fail('Failed to fetch'));
    expect(broken.result.current.blocked).toBeNull();
    await tick(10_000);
    expect(broken.repo.start).toHaveBeenCalledTimes(START_TRIES.counted);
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

describe('a run whose mode is not known', () => {
  it('is registered first, and saved like any other when that works', async () => {
    const s = setup('unsure');
    await tick(300);
    expect(s.source.getLevel).not.toHaveBeenCalled();
    expect(s.result.current.remainingMs).toBe(SURVIVAL_LIMIT_MS);
    await s.started(ok('run-1'));
    s.clear();
    await tick();
    expect(s.repo.submit).toHaveBeenCalledWith('run-1', 0, expect.any(Array));
    expect(s.result.current).toMatchObject({ blocked: null, recording: 'ranked' });
    await tick(SURVIVAL_LIMIT_MS - 1000);
    expect(s.result.current.remainingMs).toBeLessThanOrEqual(700);   // counted from the question, as the server does
    expect(s.result.current.remainingMs).toBeGreaterThan(0);
  });

  it('is played all the same, unsaved and with a full clock, when it cannot be registered', async () => {
    const s = setup('unsure');
    s.repo.start.mockImplementation(async () => fail('Failed to fetch'));
    await s.started(fail('Failed to fetch'));
    await tick(retryDelay(1));
    expect(s.repo.start).toHaveBeenCalledTimes(START_TRIES.unsure);
    expect(s.result.current).toMatchObject({ blocked: null, recording: 'unsaved', remainingMs: SURVIVAL_LIMIT_MS });
    s.clear();
    await tick();
    expect(s.result.current.summary.sites).toBe(1);
    expect(s.repo.submit).not.toHaveBeenCalled();
  });

  it('stops for the day’s limit, and for a session that has ended', async () => {
    const spent = setup('unsure');
    await spent.started(fail('no counted runs left today'));
    expect(spent.result.current.blocked).toBe('limit');
    const gone = setup('unsure');
    await gone.started(fail('sign in to rank a survival run'));
    expect(gone.result.current.blocked).toBe('signIn');
    expect(gone.source.getLevel).not.toHaveBeenCalled();
  });
});

describe('a bad connection', () => {
  it('asks for the same run again when the reply is lost, and never for a second one', async () => {
    const s = setup('counted');
    s.repo.start.mockImplementationOnce(async () => ok('run-1'));   // the next ask; the first never answers
    await tick(START_TIMEOUT_MS + retryDelay(1));
    expect(s.repo.start.mock.calls).toEqual([['seed-1'], ['seed-1']]);
    expect(s.result.current).toMatchObject({ blocked: null, recording: 'ranked' });
    expect(s.result.current.level).not.toBeNull();
    expect(s.result.current.remainingMs).toBeLessThanOrEqual(SURVIVAL_LIMIT_MS - START_TIMEOUT_MS);
  });

  it('does not end a counted run: the level is asked for until it comes', async () => {
    const s = setup('counted');
    let failures = 0;
    s.source.getLevel.mockImplementation(async req =>
      (req.mode === 'survival' && req.step === 1 && failures < 6 ? (failures++, fail('Failed to fetch')) : mockLevelSource.getLevel(req)));
    await s.started(ok('run-1'));
    s.clear();
    await tick();
    expect(s.result.current).toMatchObject({ level: null, blocked: null });
    await pass(15_000);
    expect(failures).toBe(6);
    expect(s.result.current.level).not.toBeNull();
    s.clear();
    await tick();
    expect(s.result.current.summary.sites).toBe(2);
  });

  it('stops asking when the clock runs out', async () => {
    const s = setup('counted');
    s.source.getLevel.mockImplementation(async () => fail('Failed to fetch'));
    await s.started(ok('run-1'));
    await pass(SURVIVAL_LIMIT_MS);
    expect(s.result.current).toMatchObject({ over: true, blocked: null });
    const asked = s.source.getLevel.mock.calls.length;
    await pass(20_000);
    expect(s.source.getLevel).toHaveBeenCalledTimes(asked);
  });

  it('does not leave practice waiting for a first level that never comes', async () => {
    const run = (error: string) => {
      const source = { getLevel: vi.fn(async () => fail(error)) };
      return { source, ...renderHook(() => useSurvivalSession(source, () => 's', 'u1', undefined, 'practice')) };
    };
    const empty = run('no past nights to practise on yet');
    await tick();
    expect(empty.result.current.blocked).toBe('error');
    const offline = run('Failed to fetch');
    await tick();
    expect(offline.result.current.blocked).toBeNull();
    await pass(10_000);
    expect(offline.result.current.blocked).toBe('error');
    expect(offline.source.getLevel).toHaveBeenCalledTimes(2 * FIRST_LEVEL_TRIES);   // the first level and the one after
  });

  it('is asked nothing twice with payments off, as ever', async () => {
    const s = setup('free');
    expect(s.repo.start).not.toHaveBeenCalled();
    await tick();
    await s.started(fail('Failed to fetch'));
    await pass(30_000);
    expect(s.repo.start).toHaveBeenCalledOnce();
    expect(s.result.current).toMatchObject({ blocked: null, recording: 'unsaved' });
  });
});

describe('the mode of a run', () => {
  it('does not change under it', async () => {
    const s = setup('counted');
    await s.started(ok('run-1'));
    s.rerender({ m: 'practice' });
    expect(s.result.current.practice).toBe(false);
  });

  it('is counted once however often React mounts the screen (StrictMode)', async () => {
    const source = { getLevel: vi.fn<typeof mockLevelSource.getLevel>(req => mockLevelSource.getLevel(req)) };
    const repo = { start: vi.fn(async () => ok('run-1')), submit: vi.fn(async () => ok({ sites: 1, perfect: 1, score: 20 })) };
    let n = 0;
    const { result } = renderHook(() => useSurvivalSession(source, () => 'seed-' + ++n, 'u1', repo, 'counted'), { wrapper: StrictMode });
    await tick();
    expect(repo.start).toHaveBeenCalledOnce();
    const lv = result.current.level as Level;
    for (const node of lv.sol) act(() => result.current.dispatch({ type: 'tap', node, lv }));
    await tick();
    expect(repo.submit).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({ recording: 'ranked', summary: { sites: 1 } });
    expect(new Set(source.getLevel.mock.calls.map(([r]) => r.mode === 'survival' && r.runSeed)).size).toBe(1);
  });

  it('asks a signed-out player to sign in when the server does, though it could not say so before', async () => {
    const source = { getLevel: vi.fn(async () => fail('sign in to play a survival run')) };
    const { result } = renderHook(() => useSurvivalSession(source, () => 's', null, undefined, 'free'));
    await tick();
    expect(result.current.blocked).toBe('signIn');
  });
});
