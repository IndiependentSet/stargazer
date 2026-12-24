import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../domain/access';
import { fail, ok, type Result } from '../../services/result';

vi.mock('../../services/repositories/access', () => ({ getAccess: vi.fn(), syncBilling: vi.fn() }));
const { ACCESS_TIMEOUT_MS, useAccess } = await import('./useAccess');

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
const PLUS: Access = { ...FREE, plus: true, voyage: true };

/* A server whose answers the test releases by hand, in any order. */
function server() {
  const reads: ((r: Result<Access>) => void)[] = [];
  const syncs: ((r: Result<null>) => void)[] = [];
  const repo = {
    read: vi.fn(() => new Promise<Result<Access>>(r => { reads.push(r); })),
    sync: vi.fn(() => new Promise<Result<null>>(r => { syncs.push(r); })),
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
    await settle(() => s.syncs[0](fail('too_many_requests')));
    await settle(() => s.reads[1](ok(PLUS)));
    expect(outcome).toEqual({ synced: false, access: PLUS });
    expect(s.result.current.access).toEqual(PLUS);
  });

  it('syncs nothing for a player who is no longer signed in', async () => {
    const s = server();
    s.rerender({ id: 'u2', ready: true });
    await expect(s.result.current.sync('u1')).resolves.toEqual({ synced: false, access: null });
    expect(s.repo.sync).not.toHaveBeenCalled();
  });
});
