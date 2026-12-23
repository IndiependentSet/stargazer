import { describe, expect, it } from 'vitest';
import { scoreRun } from '../../domain/scoring';
import type { Hint, HintTier, Level } from '../../domain/types';
import { gameReducer, initialGameState, isLastSite, REFUSED_MSG, type GameState } from './gameReducer';

/* a path 0-1-2-3: the unique optimal cover is {1, 2}, so par is 2 */
const lv: Level = {
  nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }, { c: 2, r: 0 }, { c: 3, r: 0 }],
  edges: [[0, 1], [1, 2], [2, 3]], adj: [[1], [0, 2], [1, 3], [2]], k: 2, sol: [1, 2], stars: 2,
};
const tap = (s: GameState, node: number) => gameReducer(s, { type: 'tap', node, lv });
const run = (...nodes: number[]) => nodes.reduce(tap, initialGameState());

describe('tapping a pad', () => {
  it('hires a cat and reports how many paths it took out', () => {
    const s = run(1);
    expect(s.placed).toEqual([1]);
    expect(s.focus).toBe(1);
    expect(s.event).toMatchObject({ kind: 'hired', node: 1, count: 1, gained: 2 });
  });

  it('recalls a cat that is already there', () => {
    const s = tap(run(1, 0), 0);
    expect(s.placed).toEqual([1]);
    expect(s.event).toMatchObject({ kind: 'recalled', count: 2 });
  });

  it('clears the site on budget and scores it', () => {
    const s = run(1, 2);
    expect(s.event).toMatchObject({ kind: 'cleared', count: 2, run: { status: 'perfect', score: 20, grade: 'S' } });
    expect(s.results[0]).toMatchObject({ score: 20 });
  });

  it('refuses a cat beyond one over par', () => {
    /* three separate paths but a (made-up) par of 1: the second cat is the
       one allowed over par, a third is refused while the site is still open */
    const apart: Level = {
      nodes: Array.from({ length: 6 }, (_, c) => ({ c, r: 0 })),
      edges: [[0, 1], [2, 3], [4, 5]], adj: [[1], [0], [3], [2], [5], [4]], k: 1, sol: [0, 2, 4], stars: 1,
    };
    const hire = (s: GameState, node: number) => gameReducer(s, { type: 'tap', node, lv: apart });
    const two = hire(hire(initialGameState(), 0), 2);
    expect(two.placed).toEqual([0, 2]);
    const refused = hire(two, 1);                 // pad 1 only re-covers path 0-1: still open, so no
    expect(refused.placed).toEqual([0, 2]);
    expect(refused.msg).toBe(REFUSED_MSG);
    expect(refused.event?.kind).toBe('refused');
  });

  it('ignores taps once the site is cleared', () => {
    const done = run(1, 2);
    expect(tap(done, 0)).toBe(done);
  });

  it('keeps the best result across replays', () => {
    const good = run(1, 2);
    const replay = gameReducer(good, { type: 'reset' });
    const worse = [0, 1, 2].reduce(tap, replay);       // three cats: over par, lower score
    expect(worse.results[0]?.score).toBe(20);
    expect(worse.event).toMatchObject({ kind: 'cleared', prevScore: 20 });
  });

  it('drops a revealed hint when its cat is recalled, but keeps other hints', () => {
    const revealed: Hint = { kind: 'reveal', node: 2 };
    const proof: Hint = { kind: 'proof', edges: [0] };
    expect(tap({ ...run(1), hint: revealed }, 1).hint).toBeNull();
    expect(tap({ ...run(1), hint: proof }, 1).hint).toEqual(proof);
  });

  it('numbers its events so consumers can react once each', () => {
    const a = run(1), b = tap(a, 2);
    expect(b.event!.seq).toBe(a.event!.seq + 1);
  });
});

describe('other actions', () => {
  it('reset recalls everyone', () => {
    const s = gameReducer(run(1), { type: 'reset' });
    expect(s).toMatchObject({ placed: [], hint: null, msg: '', focus: 0 });
    expect(s.event?.kind).toBe('reset');
  });
  it('go opens another site and clears the board, but only for real sites', () => {
    const s = gameReducer(run(1), { type: 'go', idx: 3 });
    expect(s).toMatchObject({ idx: 3, placed: [] });
    expect(gameReducer(s, { type: 'go', idx: 7 })).toBe(s);
    expect(gameReducer(s, { type: 'go', idx: -1 })).toBe(s);
  });
  it('consult sets a hint and a message', () => {
    const s = gameReducer(initialGameState(), { type: 'consult', tier: 2, lv });
    expect(s.hint).toMatchObject({ kind: 'proof' });
    expect(s.msg).toContain('CATS MINIMUM');
  });
  it('keyboard only flips once', () => {
    const a = gameReducer(initialGameState(), { type: 'keyboard' });
    expect(a.kbd).toBe(true);
    expect(gameReducer(a, { type: 'keyboard' })).toBe(a);
  });
});

describe('a set of any size', () => {
  it('starts with one empty result per level', () => {
    expect(initialGameState(1).results).toEqual([null]);
    expect(initialGameState(12).results).toHaveLength(12);
  });

  it('go is limited by the set, not by the seven daily sites', () => {
    const one = initialGameState(1);
    expect(gameReducer(one, { type: 'go', idx: 1 })).toBe(one);
    const twelve = initialGameState(12);
    expect(gameReducer(twelve, { type: 'go', idx: 11 })).toMatchObject({ idx: 11 });
    expect(gameReducer(twelve, { type: 'go', idx: 12 })).toBe(twelve);
  });

  it('knows the last level of a set', () => {
    expect(isLastSite(6)).toBe(true);
    expect(isLastSite(5)).toBe(false);
    expect(isLastSite(0, 1)).toBe(true);
    expect(isLastSite(11, 12)).toBe(true);
    expect(isLastSite(10, 12)).toBe(false);
  });

  it('restart goes back to a fresh set but keeps the event numbering climbing', () => {
    const played = run(1, 2);
    const seq = played.event!.seq;
    const again = gameReducer(played, { type: 'restart', count: 1 });
    expect(again).toMatchObject({ idx: 0, placed: [], results: [null], consulted: 0, hint: null });
    expect(again.event).toMatchObject({ kind: 'entered', idx: 0, seq: seq + 1 });
  });
});

describe('consulted', () => {
  const consult = (s: GameState, tier: HintTier) => gameReducer(s, { type: 'consult', tier, lv });

  it('remembers the highest tier asked for', () => {
    expect(initialGameState().consulted).toBe(0);
    const s = consult(consult(consult(initialGameState(), 2), 1), 3);
    expect(s.consulted).toBe(3);
    expect(consult(consult(initialGameState(), 2), 1).consulted).toBe(2);
  });

  it('survives hiring and recalling within the same attempt', () => {
    expect(tap(consult(initialGameState(), 3), 0).consulted).toBe(3);
  });

  it('is cleared by reset and by go', () => {
    const asked = consult(initialGameState(), 2);
    expect(gameReducer(asked, { type: 'reset' }).consulted).toBe(0);
    expect(gameReducer(asked, { type: 'go', idx: 1 }).consulted).toBe(0);
  });

  it('is reported with the clear', () => {
    const s = [1, 2].reduce(tap, consult(initialGameState(), 3));
    expect(s.event).toMatchObject({ kind: 'cleared', consulted: 3 });
    expect([1, 2].reduce(tap, initialGameState()).event).toMatchObject({ kind: 'cleared', consulted: 0 });
  });
});

describe('restore', () => {
  const back = scoreRun({ stars: 2, k: 3 }, 3);
  it('fills the sites the server remembers, without an event or moving the open site', () => {
    const s0 = { ...initialGameState(3), idx: 1 };
    const s = gameReducer(s0, { type: 'restore', results: [back, null, null] });
    expect(s.results[0]).toBe(back);
    expect(s.idx).toBe(1);
    expect(s.event).toBe(s0.event);
  });
  it('keeps a better result already on the board', () => {
    const better = scoreRun({ stars: 3, k: 3 }, 3);
    const s0 = { ...initialGameState(3), results: [better, null, null] };
    expect(gameReducer(s0, { type: 'restore', results: [back, null, null] }).results[0]).toBe(better);
  });
  it('returns the same state when nothing changes', () => {
    const s0 = initialGameState(3);
    expect(gameReducer(s0, { type: 'restore', results: [null, null, null] })).toBe(s0);
  });
});

describe('Deep Sky twists', () => {
  /* the path 0-1-2-3 again, with star 0 clouded and star 2 bright: the only cover avoiding 0 is {1, 2} or {1, 3};
     {1, 3} costs 2, {1, 2} costs 3, so par is 2 */
  const twisted: Level = { ...lv, k: 2, sol: [1, 3], twist: { clouds: [0], bright: [2] } };
  const tw = (s: GameState, node: number, level: Level = twisted) => gameReducer(s, { type: 'tap', node, lv: level });

  it('ignores a tap on a clouded star', () => {
    const s0 = initialGameState();
    expect(tw(s0, 0)).toBe(s0);
  });

  it('lights and dims twins together, for the cost of one', () => {
    /* the path 0-1-2-3 with 0 and 2 twins: that pair lights every line */
    const twin: Level = { ...lv, k: 1, sol: [0, 2], twist: { clouds: [], bright: [], twins: [[0, 2]] } };
    const lit = gameReducer(initialGameState(1), { type: 'tap', node: 2, lv: twin });
    expect([...lit.placed].sort()).toEqual([0, 2]);
    expect(lit.event).toMatchObject({ kind: 'cleared', run: { status: 'perfect', used: 1 } });
    expect(gameReducer(lit, { type: 'tap', node: 0, lv: twin }).placed).toEqual([]);
  });

  it('scores a clear by cost: a bright star counts 2', () => {
    expect(tw(tw(initialGameState(), 1), 3).event).toMatchObject({ kind: 'cleared', run: { status: 'perfect', used: 2 } });
    expect(tw(tw(initialGameState(), 1), 2).event).toMatchObject({ kind: 'cleared', run: { status: 'over', used: 3 } });
  });

  it('refuses a star whose cost would go past the allowance over par', () => {
    const apart: Level = {
      nodes: Array.from({ length: 6 }, (_, c) => ({ c, r: 0 })),
      edges: [[0, 1], [2, 3], [4, 5]], adj: [[1], [0], [3], [2], [5], [4]], k: 2, sol: [0, 2, 4], stars: 1,
      twist: { clouds: [], bright: [3] },
    };
    const s = tw(tw(initialGameState(), 0, apart), 2, apart);
    expect(tw(s, 3, apart).event).toMatchObject({ kind: 'refused' });   // 2 + 2 > 2 + 1
  });

  it('keeps a pre-lit star lit, and starts a sky with it', () => {
    const warm: Level = { ...lv, twist: { clouds: [], bright: [], prelit: [1] } };
    const s = gameReducer(initialGameState(), { type: 'go', idx: 1, lv: warm });
    expect(s.placed).toEqual([1]);
    const tapped = tw(s, 1, warm);
    expect(tapped.placed).toEqual([1]);
    expect(tapped.event).toMatchObject({ kind: 'refused' });
    expect(gameReducer(tw(s, 0, warm), { type: 'reset', lv: warm }).placed).toEqual([1]);
  });

  it('allows no take-backs, though Dim all starts over', () => {
    const strict: Level = { ...lv, twist: { clouds: [], bright: [], noUndo: true } };
    const s = tw(initialGameState(), 0, strict);
    expect(tw(s, 0, strict).placed).toEqual([0]);
    expect(gameReducer(s, { type: 'reset', lv: strict }).placed).toEqual([]);
  });
});
