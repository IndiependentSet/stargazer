import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BillingService } from '../../services/billing';
import { fail, ok } from '../../services/result';
import { useMembership } from './useMembership';

const setup = (url: Awaited<ReturnType<BillingService['manageUrl']>>) => {
  const sync = vi.fn(async () => ({ synced: true, access: null }));
  const shop = { available: true, loadPlans: vi.fn(), purchase: vi.fn(), manageUrl: vi.fn(async () => url) } as unknown as BillingService;
  const open = vi.fn();
  const { result } = renderHook(() => useMembership({ sync }, 'u1', shop, open));
  return { result, sync, shop, open };
};

describe('useMembership', () => {
  it('asks the shop nothing until told to, then opens its page', async () => {
    const { result, shop, open } = setup(ok('https://shop.example/me'));
    expect(shop.manageUrl).not.toHaveBeenCalled();
    await act(async () => result.current.manage());
    expect(open).toHaveBeenCalledWith('https://shop.example/me');
    expect(result.current).toMatchObject({ busy: null, manageProblem: null });
  });
  it('tells having no subscription from not reaching the shop', async () => {
    const none = setup(ok(null));
    await act(async () => none.result.current.manage());
    expect(none.result.current.manageProblem).toBe('none');
    const down = setup(fail('offline', 'failed'));
    await act(async () => down.result.current.manage());
    expect(down.result.current.manageProblem).toBe('failed');
    expect(down.open).not.toHaveBeenCalled();
  });
  it('restores for the player on the page', async () => {
    const { result, sync } = setup(ok(null));
    await act(async () => result.current.restore());
    expect(sync).toHaveBeenCalledWith('u1');
    expect(result.current.restored).toEqual({ synced: true, access: null });
  });
});
