import { describe, expect, it } from 'vitest';
import type { Plans } from '../../services/billing';
import { IDLE, purchaseReducer, type PurchaseAction, type PurchaseState } from './purchaseReducer';

const plans: Plans = { monthly: { id: 'monthly', price: '€3.00', amountMicros: 3_000_000, currency: 'EUR', trial: null } };
const run = (...actions: PurchaseAction[]) => actions.reduce<PurchaseState>(purchaseReducer, IDLE);
const buying: PurchaseAction[] = [{ type: 'open' }, { type: 'loaded', plans }, { type: 'buy', planId: 'monthly' }];

describe('purchaseReducer', () => {
  it('goes from the offer to the server’s yes', () => {
    expect(run({ type: 'open' })).toEqual({ step: 'loading' });
    expect(run(...buying)).toEqual({ step: 'buying', plans, planId: 'monthly' });
    expect(run(...buying, { type: 'paid' })).toEqual({ step: 'unlocking', plans, planId: 'monthly', cause: 'paid', stalled: false });
    expect(run(...buying, { type: 'paid' }, { type: 'unlocked', planId: 'monthly' })).toEqual({ step: 'done', planId: 'monthly' });
  });
  it('is never done without having paid', () => {
    expect(run(...buying, { type: 'unlocked', planId: 'monthly' }).step).toBe('buying');
    expect(run({ type: 'unlocked', planId: 'monthly' })).toBe(IDLE);
  });
  it('comes back with the plans after a cancelled or failed payment, ready to try again', () => {
    expect(run(...buying, { type: 'notPaid', failure: 'cancelled' })).toEqual({ step: 'cancelled', plans, planId: 'monthly' });
    const failed = run(...buying, { type: 'notPaid', failure: 'failed' });
    expect(failed).toEqual({ step: 'failed', plans, failure: 'failed' });
    expect(purchaseReducer(failed, { type: 'buy', planId: 'monthly' }).step).toBe('buying');
  });
  it('waits for the server when the shop says it is owned already, or not settled yet', () => {
    for (const cause of ['alreadyOwned', 'pending'] as const) {
      expect(run(...buying, { type: 'notPaid', failure: cause })).toMatchObject({ step: 'unlocking', cause });
    }
  });
  it('does not start over, or go away, while money is on its way', () => {
    expect(run(...buying, { type: 'open' }).step).toBe('buying');
    expect(run(...buying, { type: 'close' }).step).toBe('buying');
    expect(run(...buying, { type: 'paid' }, { type: 'open' }).step).toBe('unlocking');
  });
  it('sells nothing that is not on sale', () => {
    expect(run({ type: 'open' }, { type: 'loaded', plans }, { type: 'buy', planId: 'voyage' }).step).toBe('ready');
    expect(run({ type: 'open' }, { type: 'notLoaded', failure: 'unavailable' })).toEqual({ step: 'failed', plans: null, failure: 'unavailable' });
  });
  it('stalls, and can be asked again', () => {
    const stalled = run(...buying, { type: 'paid' }, { type: 'stalled' });
    expect(stalled).toMatchObject({ step: 'unlocking', stalled: true });
    expect(purchaseReducer(stalled, { type: 'checkAgain' })).toMatchObject({ step: 'unlocking', stalled: false });
  });
});
