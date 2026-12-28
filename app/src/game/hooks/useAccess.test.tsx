import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import type { SyncRefusal } from '../../services/repositories/access';
import { fail, ok, type Result } from '../../services/result';

vi.mock('../../services/repositories/access', () => ({ getAccess: vi.fn(), syncBilling: vi.fn() }));
const { ACCESS_TIMEOUT_MS, REASK_GAP_MS, SYNC_TIMEOUT_MS, useAccess } = await import('./useAccess');

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true };

/* A server whose answers the test releases by hand, in any order. */
function server() {
  const reads: ((r: Result<Access>) => void)[] = [];
  const syncs: ((r: Result<null, SyncRefusal>) => void)[] = [];
  const repo = {
    read: vi.fn(() => new Promise<Result<Access>>(r => { reads.push(r); })),
    sync: vi.fn(() => new Promise<Result<null, SyncRefusal>>(r => { syncs.push(r); })),
  };
  const hook = renderHook(({ id, ready }) => useAccess(id, ready, repo), { initialProps: { id: 'u1' as string | null, ready: true } });
  return { reads, syncs, repo, ...hook };
}
const settle = (f: () => void) => act(async () => { f(); });

afterEach(() => vi.useRealTimers());

describe('useAccess', () => {
  it('waits for the session before it asks', async () => {
    const repo = { read: vi.fn(async () => ok(FREE)), sync: vi.fn() };
    const { result, rerender } = renderHook(({ ready }) => useAccess(null, ready, repo), { initialProps: { ready: false } });
    expect(repo.read).not.toHaveBeenCalled();
    expect(result.current.status).toBe('loading');
    rerender({ ready: true });
    await waitFor(() => expect(result.current).toMatchObject({ status: 'known', access: FREE }));
  });

  it('does not take a failed read for payments off', async () => {
    const s = server();
    await settle(() => s.reads[0](fail('Failed to fetch')));
    expect(s.result.current).toMatchObject({ status: 'unknown', access: null });
  });

  it('goes on without knowing when the server never answers', async () => {
    vi.useFakeTimers();
    const s = server();
    await act(async () => { await vi.advanceTimersByTimeAsync(ACCESS_TIMEOUT_MS); });
    expect(s.result.current.status).toBe('unknown');
  });

  it('takes an answer that comes after it stopped waiting, unless something newer was asked', async () => {
    vi.useFakeTimers();
    const s = server();
    await act(async () => { await vi.advanceTimersByTimeAsync(ACCESS_TIMEOUT_MS + 1000); });
    await settle(() => s.reads[0](ok(FREE)));
    expect(s.result.current).toMatchObject({ status: 'known', access: FREE });

    let read: unknown = 'none';
    await settle(() => { void s.result.current.refresh().then(a => { read = a; }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(ACCESS_TIMEOUT_MS); });
    expect(read).toBeNull();
    await settle(() => { void s.result.current.refresh(); });
    await settle(() => s.reads[2](ok(PLUS)));
    await settle(() => s.reads[1](ok(FREE)));
    expect(s.result.current.access).toEqual(PLUS);
  });

  it('asks again on coming back to the page, not too often, and as soon as the connection is back', async () => {
    vi.useFakeTimers();
    const s = server();
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(s.repo.read).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(REASK_GAP_MS); });
    act(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    expect(s.repo.read).toHaveBeenCalledTimes(2);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(s.repo.read).toHaveBeenCalledTimes(3);
    s.unmount();
    window.dispatchEvent(new Event('online'));
    expect(s.repo.read).toHaveBeenCalledTimes(3);
  });

  it('asks again when the day turns, every day', async () => {
    vi.useFakeTimers({ now: Date.UTC(2027, 0, 1, 23, 59) });
    const s = server();
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(s.repo.read).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(s.repo.read).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(86_400_000); });
    expect(s.repo.read).toHaveBeenCalledTimes(3);
  });

  it('does not wait forever for the shop', async () => {
    vi.useFakeTimers();
    const s = server();
    await settle(() => s.reads[0](ok(FREE)));
    let outcome: unknown;
    await settle(() => { void s.result.current.sync('u1').then(o => { outcome = o; }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(SYNC_TIMEOUT_MS); });
    await settle(() => s.reads[1](ok(PLUS)));
    expect(outcome).toEqual({ synced: false, access: PLUS });
  });

  it('keeps the last answer when asking again fails', async () => {
    const s = server();
    await settle(() => s.reads[0](ok(PLUS)));
    await settle(() => { void s.result.current.refresh(); });
    await settle(() => s.reads[1](fail('offline')));
    expect(s.result.current.access).toEqual(PLUS);
  });

  it('never shows one player’s access to another', async () => {
    const s = server();
    await settle(() => s.reads[0](ok(PLUS)));
    s.rerender({ id: 'u2', ready: true });
    expect(s.result.current).toMatchObject({ status: 'loading', access: null });
    await settle(() => s.reads[1](ok(FREE)));
    expect(s.result.current.access).toEqual(FREE);
  });

  it('drops an answer to the player who has just signed out', async () => {
    const s = server();
    s.rerender({ id: null, ready: true });
    await settle(() => s.reads[0](ok(PLUS)));
    expect(s.result.current).toMatchObject({ status: 'loading', access: null });
  });

  it('lets the newest question win over a slower, older one', async () => {
    const s = server();
    await settle(() => { void s.result.current.refresh(); });
    await settle(() => s.reads[1](ok(PLUS)));
    await settle(() => s.reads[0](ok(FREE)));
    expect(s.result.current.access).toEqual(PLUS);
  });

  it('syncs with the shop, then asks the server again, even when the sync was refused', async () => {
    const s = server();
    await settle(() => s.reads[0](ok(FREE)));
    let outcome: unknown;
    await settle(() => { void s.result.current.sync('u1').then(o => { outcome = o; }); });
    expect(s.repo.read).toHaveBeenCalledTimes(1);
    await settle(() => s.syncs[0](fail('too_many_requests', 'tooOften')));
    await settle(() => s.reads[1](ok(PLUS)));
    expect(outcome).toEqual({ synced: false, refusal: 'tooOften', access: PLUS });
    expect(s.result.current.access).toEqual(PLUS);
  });

  it('syncs nothing for a player who is no longer signed in', async () => {
    const s = server();
    s.rerender({ id: 'u2', ready: true });
    await expect(s.result.current.sync('u1')).resolves.toEqual({ synced: false, access: null });
    expect(s.repo.sync).not.toHaveBeenCalled();
  });
});
