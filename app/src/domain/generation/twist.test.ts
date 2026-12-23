import { describe, expect, it } from 'vitest';
import { rngFromSeed } from '../rng';
import type { Edge, Level } from '../types';
import { coverCost, isCleared, litWith, starWeights } from '../cover';
import { DEFAULT_CURVES, MAX_PAIRS, TWINS_IGNORED, curveRuleErrors, difficulty, generate, joinTwins, leftToSolve, parseOptions, solve, twistErrors, twistSky } from '.';
import { checkGameSchedule } from '../generationConfig';
import { DEFAULT_SCHEDULE } from '.';

/* frozen clock, as in determinism.test.ts: budgets never cut a run short */
const gen = (seed: number, size: number, options: Record<string, number>) =>
  generate({ seed, size, diff: size >= 22 ? 3 : 2, options: { clock: false, ...options } });

/* every cover by brute force: the cheapest cost and how many covers have it */
function brute(n: number, edges: Edge[], weight: number[]) {
  let best = Infinity, count = 0;
  for (let m = 0; m < 1 << n; m++) {
    if (!edges.every(([u, v]) => m & (1 << u) || m & (1 << v))) continue;
    let cost = 0;
    for (let i = 0; i < n; i++) if (m & (1 << i)) cost += weight[i];
    if (cost < best) { best = cost; count = 1; } else if (cost === best) count++;
  }
  return { best, count };
}

function randomGraph(seed: number, n: number) {
  const r = rngFromSeed(seed), edges: Edge[] = [];
  for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) if (r() < 0.3) edges.push([u, v]);
  const adj = Array.from({ length: n }, () => [] as number[]);
  for (const [u, v] of edges) { adj[u].push(v); adj[v].push(u); }
  const nodes = Array.from({ length: n }, (_, i) => ({ c: i, r: 0 }));
  return { nodes, edges, adj, r };
}

describe('solve with twists', () => {
  it('agrees with brute force on cost and on how many cheapest covers there are', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const g = randomGraph(seed, 9);
      if (!g.edges.length) continue;
      const weight = g.nodes.map(() => (g.r() < 0.35 ? 2 : 1));
      const want = brute(9, g.edges, weight);
      const got = solve(g, 1e6, { weight });
      expect(got.k).toBe(want.best);
      expect(got.count).toBe(want.count);
      expect(got.sol.reduce((s, v) => s + weight[v], 0)).toBe(got.k);
    }
  });

  it('is the plain solver, visit for visit, when no twist is given', () => {
    const g = randomGraph(7, 14);
    const plain = solve(g), empty = solve(g, 600000, {}), none = solve(g, 600000, { twins: [] });
    expect(empty).toEqual(plain);
    expect(none).toEqual(plain);
  });

});

describe('twisted skies', () => {
  const check = (lv: Level) => {
    const re = solve(lv, 5_000_000, { twins: lv.twist!.twins, weight: starWeights(lv) });
    expect(re.count).toBe(1);
    expect(re.k).toBe(lv.k);
    expect([...re.sol].sort()).toEqual([...lv.sol].sort());
    expect(coverCost(lv, lv.sol)).toBe(lv.k);
  };

  it('with twins: far apart, one answer, some pairs pay and some don’t, and ignoring them mostly misses par', () => {
    for (const size of [9, 14, 24]) for (let seed = 1; seed <= 4; seed++) {
      const { level, report } = generate({ seed, size, diff: size >= 12 ? 2 : 1, options: { clock: false, twins: 0.2 } });
      const lv = level!, twins = lv.twist!.twins!;
      expect(report.fallback).toBe(false);
      expect(twins.length).toBeGreaterThan(1);
      expect(twins.length).toBeLessThanOrEqual(MAX_PAIRS);
      expect(new Set(twins.flat()).size).toBe(twins.length * 2);
      const again = solve(lv, 5_000_000, { twins });
      expect([again.count, again.k, again.sol]).toEqual([1, lv.k, lv.sol]);
      expect(coverCost(lv, lv.sol)).toBe(lv.k);
      expect(isCleared(lv, lv.sol)).toBe(true);
      for (const [a, b] of twins) {
        expect(lv.adj[a]).not.toContain(b);
        expect(lv.sol.includes(a)).toBe(lv.sol.includes(b));
      }
      const pays = twins.filter(([a]) => lv.sol.includes(a)).length;
      expect(pays).toBeGreaterThan(0);
      expect(pays).toBeLessThan(twins.length);
      const plain = solve(lv, 5_000_000);
      const answers = [plain.sol, ...plain.alts];
      const atPar = answers.filter(c => coverCost(lv, new Set(c.flatMap(v => litWith(lv, v)))) <= lv.k);
      expect(atPar.length).toBeLessThanOrEqual(answers.length * TWINS_IGNORED);
      expect(lv.stars).toBe(difficulty(leftToSolve(lv, lv.twist!)));
    }
  });

  it('mixes twins with bright stars, never on the same star', () => {
    const { level: lv } = gen(2, 18, { twins: 0.2, bright: 0.2 });
    const { twins, bright } = lv!.twist!;
    check(lv!);
    expect(bright.length).toBeGreaterThan(0);
    expect(twins!.flat().some(v => bright.includes(v))).toBe(false);
  });

  it('joinTwins makes one star of a pair, with both stars’ lines', () => {
    /* the path 0-1-2-3-4 with 0 and 4 twins: a square 0-1-2-3 */
    const g = { nodes: [0, 1, 2, 3, 4].map(c => ({ c, r: 0 })), edges: [[0, 1], [1, 2], [2, 3], [3, 4]] as Edge[], adj: [[1], [0, 2], [1, 3], [2, 4], [3]] };
    const j = joinTwins(g, [[0, 4]]);
    expect(j.at).toEqual([0, 1, 2, 3, 0]);
    expect(j.from).toEqual([[0, 4], [1], [2], [3]]);
    expect(j.g.adj).toEqual([[1, 3], [0, 2], [1, 3], [2, 0]]);
    expect(j.g.edges).toHaveLength(4);
    expect(() => solve(g, 1000, { twins: [[0, 1]] })).toThrow();
  });

  it('with bright stars: one answer by cost, and it lights at least one bright star', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { level: lv, report } = gen(seed, 22, { bright: 0.25 });
      expect(report.fallback).toBe(false);
      check(lv!);
      expect(lv!.sol.some(v => lv!.twist!.bright.includes(v))).toBe(true);
    }
  });

  it('with both, up to the game’s biggest sky', () => {
    const { level: lv, report } = gen(3, 40, { twins: 0.2, bright: 0.25 });
    expect(report.fallback).toBe(false);
    check(lv!);
    expect(lv!.nodes.length).toBeGreaterThanOrEqual(39);
  });

  it('is the same sky for the same seed', () => {
    expect(gen(5, 16, { twins: 0.2, bright: 0.2 }).level).toEqual(gen(5, 16, { twins: 0.2, bright: 0.2 }).level);
  });

  it('leaves the plain game alone: no twist field without a twist', () => {
    expect(gen(5, 16, {}).level!.twist).toBeUndefined();
  });

  it('twistSky says why it gives up', () => {
    /* a single line: either star covers it, and with no twist asked for, the tie can't be broken */
    const g = { nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }], edges: [[0, 1]] as Edge[], adj: [[1], [0]] };
    expect(twistSky(g, rngFromSeed(1), { bright: 0, twins: 0, solverCap: 1000 })).toBe('unresolved');
  });
});

describe('the game refuses twists for now', () => {
  it('in a schedule', () => {
    const schedule = { ...DEFAULT_SCHEDULE, sites: DEFAULT_SCHEDULE.sites.map((s, i) => (i === 2 ? { ...s, options: { ...s.options, twins: 0.1 } } : s)) };
    const out = checkGameSchedule(JSON.parse(JSON.stringify(schedule)));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.errors.join(' ')).toMatch(/sites\[2\]\.options\.twins/);
  });
  it('in a pool', () => {
    const curve = { ...DEFAULT_CURVES.match, fallback: { ...DEFAULT_CURVES.match.fallback, options: { bright: 0.2 } } };
    expect(curveRuleErrors('match', curve).join(' ')).toMatch(/fallback\.options\.bright/);
  });
  it('names each twist turned on', () => {
    expect(twistErrors([{ path: 'x', options: { twins: 0.1, bright: 0.1 } }])).toHaveLength(2);
    expect(twistErrors([{ path: 'x', options: {} }])).toEqual([]);
  });
  it('but a stored rule may carry them, within limits', () => {
    expect(parseOptions({ twins: 0.2, bright: 0.3 }).ok).toBe(true);
    expect(parseOptions({ twins: 0.9 }).ok).toBe(false);
  });
});
