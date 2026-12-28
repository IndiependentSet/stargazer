import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF, type Access } from '../../../../domain/access';
import { useAccess } from '../../../../game/hooks/useAccess';
import { UNLOCK_WAITS_MS, usePurchase } from '../../../../game/hooks/usePurchase';
import type { BillingFailure, BillingResult, BillingService, Plans } from '../../../../services/billing';
import type { SyncRefusal } from '../../../../services/repositories/access';
import { fail, ok, type Result } from '../../../../services/result';
import type { Offer } from './offers';

const shop = vi.hoisted(() => ({ available: true, loadPlans: vi.fn(), purchase: vi.fn(), manageUrl: vi.fn() }));
vi.mock('../../../../services/billing', async original => ({ ...await original<object>(), billing: shop as BillingService }));
vi.mock('../../../../services/repositories/archive', () => ({ getArchiveDays: async () => ({ ok: true, data: [1, 2] }) }));

const pool = vi.hoisted(() => vi.fn(() => 'published'));
vi.mock('../../../../game/hooks/usePoolPublished', () => ({ usePoolPublished: pool }));

const { useShop } = await import('./useShop');
const { OfferScreen } = await import('./OfferScreen');

const FREE: Access = { ...PAYMENTS_OFF, paymentsOn: true, voyageFreeUntil: 10 };
const money = (id: 'monthly' | 'yearly' | 'voyage', units: number) => ({ id, price: `€${units}.00`, amountMicros: units * 1_000_000, currency: 'EUR', trial: null });
const plans: Plans = { monthly: money('monthly', 4), yearly: money('yearly', 24), voyage: money('voyage', 7) };

let server: Access;
let afterSync: Access;
let syncFails: Result<null, SyncRefusal> | null;
let pay: (r: BillingResult<null>) => void;
const repo = { read: async () => ok(server), sync: async () => { if (syncFails) return syncFails; server = afterSync; return ok(null); } };
const ensure = async () => ok(null);
const onDone = vi.fn(), onBack = vi.fn();

function Page({ userId, offer }: { userId: string | null; offer: Offer }) {
  const access = useAccess(userId, true, repo);
  const s = useShop(access);
  const purchase = usePurchase(access, userId, null, undefined, ensure);
  return <>{!s.canOffer(offer.key) && <i>no offer</i>}<OfferScreen offer={offer} auth={{ ready: true, userId }} access={access} purchase={purchase} days={s.archiveDays} onBack={onBack} onDone={onDone} /></>;
}
const NIGHT: Offer = { key: 'plus', why: 'night', day: 200 }, VOYAGE: Offer = { key: 'voyage', why: 'arrived' };

beforeEach(() => {
  vi.useFakeTimers();
  server = FREE; afterSync = FREE; syncFails = null;
  onDone.mockReset(); onBack.mockReset();
  shop.loadPlans.mockReset().mockImplementation(async () => ok(plans));
  shop.purchase.mockReset().mockImplementation(() => new Promise(r => { pay = r; }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const press = async (name: string | RegExp) => { act(() => screen.getByRole('button', { name }).click()); await tick(); };
const settle = async (r: BillingResult<null>) => { await act(async () => { pay(r); await vi.advanceTimersByTimeAsync(0); }); };
const refuse = (why: BillingFailure) => settle(fail(why, why));
async function at(offer: Offer, userId: string | null = 'u1') { const page = render(<Page userId={userId} offer={offer} />); await tick(); return page; }

describe('OfferScreen', () => {
  it('signs a visitor in, carries on with the same offer, sells it and unlocks it', async () => {
    const page = await at(NIGHT, null);
    expect(shop.loadPlans).not.toHaveBeenCalled();
    await press(/Sign in to see/);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    page.rerender(<Page userId="u1" offer={NIGHT} />);
    await tick();
    expect(screen.getByRole('radio', { name: /Yearly · €24.00/ })).toBeChecked();
    expect(screen.getByText('Save 50%')).toBeInTheDocument();
    act(() => screen.getByRole('radio', { name: /Monthly/ }).click());
    await press('Get Stargazer+');
    expect(shop.purchase).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', planId: 'monthly' }));
    afterSync = { ...FREE, plus: true, voyage: true };
    await settle(ok(null));
    expect(screen.getByRole('heading', { name: 'Welcome to Stargazer+' })).toHaveFocus();
    await press(/^Open /);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('keeps the offer after a closed checkout, and says a failed one opened nothing', async () => {
    await at(NIGHT);
    await press('Get Stargazer+');
    await refuse('cancelled');
    expect(screen.getByText(/haven’t bought anything/)).toBeInTheDocument();
    await press('Get Stargazer+');
    await refuse('failed');
    expect(screen.getByRole('alert')).toHaveTextContent('nothing has opened');
    expect(screen.queryByText(/went through/)).toBeNull();
    await press('Get Stargazer+');
    await refuse('declined');
    expect(screen.getByRole('alert')).toHaveTextContent('was declined');
    await press('Not now');
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('lets a checkout that never answers be left, without saying it was paid, and sells again only once told to', async () => {
    await at(NIGHT);
    await press('Get Stargazer+');
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
    await press('Check how it ended');
    expect(screen.getByRole('heading', { name: 'Checking' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText(/went through/)).toBeNull();
    await tick(UNLOCK_WAITS_MS.reduce((a, b) => a + b, 0));
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    await press('Back to the plans');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('opens at once when an earlier payment arrives meanwhile, and buys nothing', async () => {
    await at(NIGHT);
    afterSync = { ...FREE, plus: true, voyage: true };
    await press('Get Stargazer+');
    expect(shop.purchase).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'This is already open to you' })).toBeInTheDocument();
  });

  it('never says it is open before the server does, and can be told to check again', async () => {
    await at(VOYAGE);
    await press('Unlock the voyage · €7.00');
    await settle(ok(null));
    expect(screen.getByRole('heading', { name: 'Unlocking' })).toBeInTheDocument();
    await tick(UNLOCK_WAITS_MS.reduce((a, b) => a + b, 0));
    expect(screen.queryByText(/is yours/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Unlock the voyage|Back to the plans/ })).toBeNull();
    afterSync = { ...FREE, voyage: true, voyageSource: 'revenuecat' };
    await press('Check again');
    expect(screen.getByRole('heading', { name: 'The whole voyage is yours' })).toBeInTheDocument();
  });

  it('never says a checkout it could not check was unpaid, and opens none when the shop has been asked too often', async () => {
    vi.stubEnv('VITE_SUPPORT_URL', 'https://a.example/help');
    await at(NIGHT);
    await press('Get Stargazer+');
    syncFails = fail('offline');
    await refuse('cancelled');
    expect(screen.getByRole('alert')).toHaveTextContent('couldn’t check whether that was paid');
    expect(screen.queryByText(/haven’t bought/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Get help with a payment' })).toHaveAttribute('href', 'https://a.example/help');
    syncFails = fail('too_many_requests', 'tooOften');
    await press('Get Stargazer+');
    expect(screen.getByRole('alert')).toHaveTextContent('Try again in a few minutes');
    expect(shop.purchase).toHaveBeenCalledOnce();
  });

  it('says how to get help with a payment that never arrives, when there is a way', async () => {
    vi.stubEnv('VITE_SUPPORT_URL', 'https://a.example/help');
    await at(VOYAGE);
    await press('Unlock the voyage · €7.00');
    await settle(ok(null));
    expect(screen.queryByRole('link')).toBeNull();
    await tick(UNLOCK_WAITS_MS.reduce((a, b) => a + b, 0));
    expect(screen.getByRole('link', { name: 'Get help with a payment' })).toHaveAttribute('href', 'https://a.example/help');
  });

  it('says so when the shop lacks the plan, and sells no voyage before there are skies to fly to', async () => {
    shop.loadPlans.mockImplementation(async () => ok({ voyage: plans.voyage }));
    const page = await at(NIGHT);
    expect(screen.getByText(/Stargazer\+ isn’t for sale right now/)).toBeInTheDocument();
    page.unmount();
    shop.loadPlans.mockImplementation(async () => ok({ yearly: plans.yearly }));
    const voyage = await at(VOYAGE);
    expect(screen.getByText(/isn’t for sale on its own/)).toBeInTheDocument();
    voyage.unmount();
    shop.loadPlans.mockImplementation(async () => ok(plans));
    pool.mockReturnValue('empty');
    await at(VOYAGE);
    expect(screen.queryByRole('button', { name: /Unlock the voyage/ })).toBeNull();
    pool.mockReturnValue('published');
  });

  it('offers Stargazer+ from the voyage, and Back returns to it', async () => {
    await at(VOYAGE);
    await press(/Or get everything/);
    expect(screen.getByRole('heading', { name: 'Stargazer+' })).toBeInTheDocument();
    await press('Back');
    expect(screen.getByRole('heading', { name: 'Mercury is waiting' })).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('makes no offer with payments off, or in a build with nothing to sell with', async () => {
    server = PAYMENTS_OFF;
    const page = await at(NIGHT);
    expect(screen.getByText('no offer')).toBeInTheDocument();
    expect(shop.loadPlans).not.toHaveBeenCalled();
    page.unmount();
    server = FREE; shop.available = false;
    await at(NIGHT);
    expect(screen.getByText('no offer')).toBeInTheDocument();
    shop.available = true;
  });
});
