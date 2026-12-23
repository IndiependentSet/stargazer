import { coverCost, coveredEdges, isCleared, isClouded, isFixed, litWith, prelitOf, starCost } from '../../domain/cover';
import { keepBest, scoreRun } from '../../domain/scoring';
import { SITE_COUNT } from '../../domain/sites';
import type { Hint, HintTier, Level, SiteResult } from '../../domain/types';
import { OVER_PAR_ALLOWANCE } from '../constants';
import { consult } from './hints';

/** Something that happened which the outside world should react to (sound, saving, the score card). */
export type GameEvent =
  | { seq: number; kind: 'hired'; node: number; count: number; gained: number }
  | { seq: number; kind: 'cleared'; node: number; count: number; gained: number; run: SiteResult; prevScore: number; consulted: 0 | HintTier }
  | { seq: number; kind: 'recalled'; count: number }
  | { seq: number; kind: 'refused' }
  | { seq: number; kind: 'reset' }
  | { seq: number; kind: 'entered'; idx: number };

export interface GameState {
  /** which site is open */
  idx: number;
  /** nodes with a cat on them, in the order they were hired */
  placed: number[];
  /** best run per site */
  results: (SiteResult | null)[];
  hint: Hint | null;
  /** the highest hint tier asked for on the open site's current attempt (0 = none) */
  consulted: 0 | HintTier;
  msg: string;
  /** keyboard focus */
  focus: number;
  /** true once the keyboard has been used, so the focus ring only shows then */
  kbd: boolean;
  /** the latest thing that happened; `seq` lets a consumer react to each one exactly once */
  event: GameEvent | null;
}

export type GameAction =
  | { type: 'tap'; node: number; lv: Level }
  /** `lv`: the open level, when it may start with stars lit (Deep Sky's warm-up) */
  | { type: 'reset'; lv?: Level | null }
  /** `lv`: the level being opened, likewise */
  | { type: 'go'; idx: number; lv?: Level | null }
  | { type: 'restart'; count: number }
  | { type: 'restore'; results: (SiteResult | null)[] }
  | { type: 'consult'; tier: HintTier; lv: Level }
  | { type: 'focus'; node: number }
  | { type: 'keyboard' }
  | { type: 'notice'; msg: string };

export const REFUSED_MSG = 'PAYROLL SAYS NO — RECALL SOMEONE';
/** a pre-lit star, or any lit star under no take-backs, was tapped */
export const FIXED_MSG = 'THAT ONE STAYS';

export const initialGameState = (count: number = SITE_COUNT): GameState => ({
  idx: 0, placed: [], results: Array(count).fill(null),
  hint: null, consulted: 0, msg: '', focus: 0, kbd: false, event: null,
});

/** what a level starts with lit: its pre-lit stars, or nothing */
const start = (lv: Level | null | undefined): number[] => (lv ? [...prelitOf(lv)] : []);

const nextSeq = (s: GameState) => (s.event ? s.event.seq + 1 : 1);

function tap(s: GameState, lv: Level, node: number): GameState {
  const seq = nextSeq(s);
  const at = s.placed.indexOf(node);

  /* a clouded star can't be lit: the tap does nothing at all */
  if (at < 0 && isClouded(lv, node)) return s;
  /* a pre-lit star, or anything lit with no take-backs, stays */
  if (at >= 0 && isFixed(lv, node)) return { ...s, msg: FIXED_MSG, focus: node, event: { seq, kind: 'refused' } };

  /* a twin star is lit and dimmed with its twin */
  const nodes = litWith(lv, node);

  /* tapping a cat sends it home */
  if (at >= 0) {
    const placed = s.placed.filter(v => !nodes.includes(v));
    return {
      ...s, placed, msg: '', focus: node,
      hint: s.hint && s.hint.kind === 'reveal' ? null : s.hint,
      event: { seq, kind: 'recalled', count: placed.length + 1 },
    };
  }
  if (isCleared(lv, s.placed)) return s;
  /* the budget is a cost: a bright star counts 2, a pair of twins 1 (for a plain level, cost is the count) */
  if (coverCost(lv, s.placed) + starCost(lv, node) > lv.k + OVER_PAR_ALLOWANCE) {
    return { ...s, msg: REFUSED_MSG, focus: node, event: { seq, kind: 'refused' } };
  }

  const before = coveredEdges(lv, s.placed).size;
  const placed = [...s.placed, ...nodes];
  const gained = coveredEdges(lv, placed).size - before;
  const base = { ...s, placed, focus: node, hint: null, msg: '' };

  if (!isCleared(lv, placed)) {
    return { ...base, event: { seq, kind: 'hired', node, count: placed.length, gained } };
  }
  const run = scoreRun(lv, coverCost(lv, placed));
  const prev = s.results[s.idx];
  const results = s.results.slice();
  results[s.idx] = keepBest(prev, run);
  return {
    ...base, results,
    event: { seq, kind: 'cleared', node, count: placed.length, gained, run, prevScore: prev ? prev.score : 0, consulted: s.consulted },
  };
}

export function gameReducer(s: GameState, a: GameAction): GameState {
  switch (a.type) {
    case 'tap':
      return tap(s, a.lv, a.node);
    case 'reset':
      return { ...s, placed: start(a.lv), hint: null, consulted: 0, msg: '', focus: 0, event: { seq: nextSeq(s), kind: 'reset' } };
    case 'go':
      if (!Number.isInteger(a.idx) || a.idx < 0 || a.idx >= s.results.length) return s;
      return { ...s, idx: a.idx, placed: start(a.lv), hint: null, consulted: 0, msg: '', focus: 0, event: { seq: nextSeq(s), kind: 'entered', idx: a.idx } };
    case 'restart':
      /* keeps `seq` climbing so a consumer never mistakes the new run's first event for one it already handled */
      return { ...initialGameState(a.count), event: { seq: nextSeq(s), kind: 'entered', idx: 0 } };
    case 'restore': {
      /* the day's clears read back from the server: merged under whatever was cleared since, and no event, so nothing replays */
      const results = s.results.map((r, i) => {
        const back = a.results[i] ?? null;
        return back ? keepBest(r, back) : r;
      });
      return results.every((r, i) => r === s.results[i]) ? s : { ...s, results };
    }
    case 'consult': {
      const { hint, msg } = consult(a.lv, s.placed, a.tier);
      return { ...s, hint, msg, consulted: Math.max(s.consulted, a.tier) as HintTier };
    }
    case 'focus':
      return { ...s, focus: a.node };
    case 'keyboard':
      return s.kbd ? s : { ...s, kbd: true };
    case 'notice':
      return { ...s, msg: a.msg };
  }
}

export const isLastSite = (idx: number, count: number = SITE_COUNT) => idx >= count - 1;
