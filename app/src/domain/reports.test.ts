import { describe, expect, it } from 'vitest';
import { groupReports, messageText, needsDetails, settledReports, type PlayerMessage, type Report } from './reports';

const report = (id: number, patch: Partial<Report> = {}): Report => ({
  id, player_id: 'p', what: 'picture', reason: 'abusive', details: '', handle: 'rude', handle_now: 'rude', picture: 'data:a', still_there: true,
  reporter: 'ann', status: 'open', note: '', created_at: '2027-01-01T00:00:00Z', decided_at: null, ...patch,
});
const message = (patch: Partial<PlayerMessage>): PlayerMessage => ({
  id: 1, mine: false, what: 'picture', handle: 'rude', reason: 'abusive', status: 'removed', note: '', decided_at: '', seen: false, ...patch,
});

describe('reports', () => {
  it('puts the open reports of one thing together, and keeps different things apart', () => {
    const groups = groupReports([report(1), report(2, { reporter: 'bob' }), report(3, { picture: 'data:b' }), report(4, { what: 'handle', picture: null }), report(5, { status: 'kept' })]);
    expect(groups.map(g => g.map(r => r.id))).toEqual([[1, 2], [3], [4]]);
  });
  it('lists a decision once, however many reports it settled', () => {
    const done = { status: 'removed', decided_at: '2027-01-02' } as const;
    expect(settledReports([report(1, done), report(2, done), report(3)]).map(r => r.id)).toEqual([1]);
  });
  it('asks for an explanation when the reason says too little', () => {
    expect(needsDetails('illegal')).toBe(true);
    expect(needsDetails('abusive')).toBe(false);
  });
  it('tells each side what happened', () => {
    expect(messageText(message({ mine: true })).title).toBe('Your picture was removed');
    expect(messageText(message({ mine: true, what: 'handle' })).title).toContain('@rude');
    const bodies = (['removed', 'kept', 'gone'] as const).map(status => messageText(message({ status })).body);
    expect(new Set(bodies).size).toBe(3);
  });
});
