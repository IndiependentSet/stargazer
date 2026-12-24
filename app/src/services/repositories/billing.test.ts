import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYMENTS_OFF } from '../../domain/access';
import { BASE_MAPS } from '../levels/fixtures/baseMaps';

/* The Supabase calls these repositories make: rpc(fn, args), functions.invoke(name) and one `from` read. */
let responses: Record<string, { data?: unknown; error?: unknown }> = {};
const calls: unknown[][] = [];
const answer = (name: string) => Promise.resolve({ data: null, error: null, ...responses[name] });
function table(name: string) {
  const q: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => answer(name).then(resolve) };
  for (const m of ['select', 'eq', 'gte', 'lte', 'maybeSingle', 'insert', 'update']) q[m] = (...args: unknown[]) => { calls.push([name, m, ...args]); return q; };
  return q;
}
const logged = vi.fn();
vi.mock('../logger', () => ({ logger: { error: (...a: unknown[]) => logged(...a) } }));
vi.mock('../supabase/client', () => ({
  supabase: {
    rpc: (fn: string, args?: unknown) => { calls.push([fn, args]); return answer(fn); },
    functions: { invoke: (fn: string, opts?: unknown) => { calls.push([fn, opts]); return answer(fn); } },
    from: table,
  },
  APP_BASE_URL: 'http://localhost',
}));

const { getAccess, syncBilling } = await import('./access');
const { getArchiveClears, getArchiveDays, getArchiveWeek, recordArchiveClear } = await import('./archive');
const { ensureProfile } = await import('./profiles');
const { isLocked } = await import('../result');
const { isNoRunsLeft, startSurvivalRun } = await import('./survival');

const missing = { error: { code: 'PGRST202', message: 'not in the schema cache' } };
const needsPlus = { error: { code: 'PT402', message: 'needs plus: past nights' } };
const offline = { error: { code: '', message: 'Failed to fetch' } };

beforeEach(() => { responses = {}; calls.length = 0; logged.mockClear(); });

describe('getAccess', () => {
  it('reads what the server says', async () => {
    responses.my_access = { data: { payments_on: true, voyage: true, voyage_source: 'gift' } };
    expect(await getAccess()).toMatchObject({ ok: true, data: { paymentsOn: true, plus: false, voyageSource: 'gift' } });
  });
  it('is payments off while the function is not there, and a failure when it cannot be asked', async () => {
    responses.my_access = missing;
    expect(await getAccess()).toEqual({ ok: true, data: PAYMENTS_OFF });
    responses.my_access = offline;
    expect(await getAccess()).toEqual({ ok: false, error: 'Failed to fetch' });
    responses.my_access = { data: 'nonsense' };
    expect((await getAccess()).ok).toBe(false);
  });
});

describe('syncBilling', () => {
  it('posts with no body, and needs a clear yes', async () => {
    responses['billing-sync'] = { data: { ok: true } };
    expect(await syncBilling()).toEqual({ ok: true, data: null });
    expect(calls).toEqual([['billing-sync', { method: 'POST' }]]);
    responses['billing-sync'] = { data: { ok: false } };
    expect((await syncBilling()).ok).toBe(false);
    responses['billing-sync'] = { error: { message: 'non-2xx' } };
    expect(await syncBilling()).toEqual({ ok: false, error: 'non-2xx' });
  });
});

describe('a sync the server refuses', () => {
  const refused = (status: number, error: string) => ({ error: { message: 'non-2xx', context: new Response(JSON.stringify({ ok: false, error }), { status }) } });
  it('says why, from the body of the reply', async () => {
    const said = async (status: number, code: string) => { responses['billing-sync'] = refused(status, code); return syncBilling(); };
    expect(await said(401, 'signed_out')).toEqual({ ok: false, error: 'signed_out', reason: 'signedOut' });
    expect(await said(409, 'no_profile')).toMatchObject({ reason: 'noProfile' });
    expect(await said(429, 'too_many_requests')).toMatchObject({ reason: 'tooOften' });
    expect(await said(503, 'try_again')).toMatchObject({ reason: 'tryLater' });
    expect(await said(500, 'not_configured')).toEqual({ ok: false, error: 'non-2xx' });
    responses['billing-sync'] = { error: { message: 'relay', context: new Response('<html>', { status: 502 }) } };
    expect(await syncBilling()).toEqual({ ok: false, error: 'relay' });
  });
});

describe('ensureProfile', () => {
  it('says whether there is a profile now', async () => {
    const user = { id: 'u1', email: 'a@example.com' };
    responses.profiles = { data: { id: 'u1' } };
    expect(await ensureProfile(user)).toEqual({ ok: true, data: null });
    responses.profiles = { data: null };
    expect(await ensureProfile(user)).toEqual({ ok: true, data: null });
    expect(calls.map(c => c[1])).toContain('insert');
    responses.profiles = offline;
    expect(await ensureProfile(user)).toEqual({ ok: false, error: 'Failed to fetch' });
    expect((await ensureProfile(null)).ok).toBe(false);
  });
});

describe('the archive', () => {
  const week = BASE_MAPS.length >= 7 ? BASE_MAPS.slice(0, 7) : Array(7).fill(BASE_MAPS[0]);
  it('lists its nights, none while the function is not there', async () => {
    responses.archive_days = { data: [9, 8, 'x'] };
    expect(await getArchiveDays()).toEqual({ ok: true, data: [9, 8] });
    responses.archive_days = missing;
    expect(await getArchiveDays()).toEqual({ ok: true, data: [] });
  });
  it('hands over a whole, valid week only', async () => {
    responses.archive_week = { data: week };
    expect(await getArchiveWeek(9)).toEqual({ ok: true, data: week });
    expect(calls).toEqual([['archive_week', { p_day: 9 }]]);
    responses.archive_week = { data: week.slice(1) };
    expect((await getArchiveWeek(9)).ok).toBe(false);
    responses.archive_week = { data: [...week.slice(1), { nodes: [] }] };
    expect((await getArchiveWeek(9)).ok).toBe(false);
  });
  it('tells a night to buy from a real error, and does not log it as one', async () => {
    responses.archive_week = needsPlus;
    expect(isLocked(await getArchiveWeek(9))).toBe(true);
    expect(logged).not.toHaveBeenCalled();
    responses.archive_week = offline;
    expect(isLocked(await getArchiveWeek(9))).toBe(false);
    expect(logged).toHaveBeenCalledOnce();
  });
  it('sends the stars lit, never a score', async () => {
    expect(await recordArchiveClear(9, 2, [4, 1])).toEqual({ ok: true, data: null });
    expect(calls).toEqual([['record_archive_clear', { p_day: 9, p_idx: 2, p_nodes: [4, 1] }]]);
  });
  it('reads the player’s own clears, and asks nothing for a signed-out one', async () => {
    responses.archive_clears = { data: [{ day_number: 9, site_index: 2, cats_used: 4, par: 4, stars: 1 }] };
    expect(await getArchiveClears(null, 1, 9)).toEqual({ ok: true, data: [] });
    expect(calls).toHaveLength(0);
    expect(await getArchiveClears('u1', 1, 9)).toEqual({ ok: true, data: [{ day: 9, site: 2, used: 4, par: 4, stars: 1 }] });
    expect(calls).toContainEqual(['archive_clears', 'eq', 'user_id', 'u1']);
  });
});

describe('the Rush limit', () => {
  it('is not something to buy', async () => {
    responses.start_survival_run = { error: { code: 'P0001', message: 'no counted runs left today' } };
    const r = await startSurvivalRun('s');
    expect(isLocked(r)).toBe(false);
    expect(!r.ok && isNoRunsLeft(r.error)).toBe(true);
  });
});
