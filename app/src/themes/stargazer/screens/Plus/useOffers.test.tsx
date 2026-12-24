import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../../../domain/access';
import type { AppState } from '../../../../game/useAppState';

vi.mock('../../../../services/billing', async original => ({ ...await original<object>(), billing: { available: true } }));
const list = vi.hoisted(() => vi.fn());
vi.mock('../../../../services/repositories/archive', () => ({ getArchiveDays: list }));
const { useOffers } = await import('./useOffers');

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true };
type State = Pick<AppState, 'access' | 'purchase' | 'session'>;
const app = (access: Access | null, status: AppState['access']['status'] = 'known') =>
  ({ access: { status, access }, purchase: { close: vi.fn() }, session: { day: 253 } }) as unknown as State;
function setup(state: State, search = '', route = 'tonight') {
  window.history.replaceState(null, '', '/' + search);
  const go = vi.fn();
  const hook = renderHook(({ s, r }) => useOffers<string>(s, r, 'tonight', go), { initialProps: { s: state, r: route } });
  return { ...hook, go };
}
beforeEach(() => list.mockReset().mockResolvedValue({ ok: true, data: [200, 252] }));
afterEach(() => window.history.replaceState(null, '', '/'));

describe('useOffers', () => {
  it('opens the offer a sign-in came back with, once the server has answered, and clears the address', async () => {
    const h = setup(app(null, 'loading'), '?offer=night-200#access_token=t');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#access_token=t');
    expect(h.go).not.toHaveBeenCalled();
    h.rerender({ s: app(FREE), r: 'tonight' });
    expect(h.go).not.toHaveBeenCalled();   // the archive's nights are still to come
    await act(async () => {});
    expect(h.go).toHaveBeenCalledExactlyOnceWith('offer');
    expect(h.result.current.at).toEqual({ offer: { key: 'plus', why: 'night', day: 200 }, from: 'tonight' });
    h.rerender({ s: app(FREE), r: 'tonight' });
    expect(h.go).toHaveBeenCalledOnce();
  });
  it('offers the archive in general for a night it does not have, or cannot be asked about', async () => {
    const general = { key: 'plus', why: 'archive' };
    for (const night of [201, 253, 99999]) {
      const h = setup(app(FREE), '?offer=night-' + night);
      await act(async () => {});
      expect(h.result.current.at?.offer).toEqual(general);
    }
    list.mockResolvedValue({ ok: false, error: 'offline' });
    const h = setup(app(FREE), '?offer=night-200');
    await act(async () => {});
    expect(h.result.current.at?.offer).toEqual(general);
  });
  it('drops it when nothing is for sale, it is owned, or the player has gone on to play', () => {
    for (const s of [app(PAYMENTS_OFF), app(null, 'unknown'), app({ ...FREE, plus: true, voyage: true })]) expect(setup(s, '?offer=rush').go).not.toHaveBeenCalled();
    const h = setup(app(null, 'loading'), '?offer=rush');
    h.rerender({ s: app(FREE), r: 'sky' });
    h.rerender({ s: app(FREE), r: 'tonight' });
    expect(h.go).not.toHaveBeenCalled();
  });
  it('offers the voyage only on landing at a world still to be bought', () => {
    const h = setup(app(FREE));
    act(() => h.result.current.arrivedAt(0, 'voyage'));
    expect(h.go).not.toHaveBeenCalled();
    act(() => h.result.current.arrivedAt(1, 'voyage'));
    expect(h.go).toHaveBeenCalledWith('offer');
  });
});
