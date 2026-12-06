import { describe, expect, it } from 'vitest';
import { rngFromSeed } from '../rng';
import type { Edge, Level } from '../types';
import { coverCost, isClouded, starWeights } from '../cover';
import { DEFAULT_CURVES, afterClouds, curveRuleErrors, difficulty, generate, parseOptions, solve, twistErrors, twistSky } from '.';
import { checkGameSchedule } from '../generationConfig';
import { DEFAULT_SCHEDULE } from '.';

/* frozen clock, as in determinism.test.ts: budgets never cut a run short */
const gen = (seed: number, size: number, options: Record<string, number>) =>
  generate({ seed, size, diff: size >= 22 ? 3 : 2, options: { clock: false, ...options } });

/* every cover by brute force: the cheapest cost and how many covers have it */
function brute(n: number, edges: Edge[], clouds: number[], weight: number[]) {
  let best = Infinity, count = 0;
  for (let m = 0; m < 1 << n; m++) {
    if (clouds.some(c => m & (1 << c))) continue;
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
      /* clouds that never share a line: stars outside some cover */
      const inSome = solve(g).sol;
      const clouds = g.nodes.map((_, i) => i).filter(i => !inSome.includes(i) && g.r() < 0.4);
      const want = brute(9, g.edges, clouds, weight);
      const got = solve(g, 1e6, { clouds, weight });
      expect(got.k).toBe(want.best);
      expect(got.count).toBe(want.count);
      expect(got.sol.some(v => clouds.includes(v))).toBe(false);
      expect(got.sol.reduce((s, v) => s + weight[v], 0)).toBe(got.k);
    }
  });

  it('is the plain solver, visit for visit, when no twist is given', () => {
    const g = randomGraph(7, 14);
    const plain = solve(g), empty = solve(g, 600000, {}), ones = solve(g, 600000, { clouds: [] });
    expect(empty).toEqual(plain);
    expect(ones).toEqual(plain);
  });

  it('refuses two clouded stars on one line', () => {
    const g = { nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }], edges: [[0, 1]] as Edge[], adj: [[1], [0]] };
    expect(() => solve(g, 1000, { clouds: [0, 1] })).toThrow();
  });
});

describe('twisted skies', () => {
  const check = (lv: Level) => {
    const re = solve(lv, 5_000_000, { clouds: lv.twist!.clouds, weight: starWeights(lv) });
    expect(re.count).toBe(1);
    expect(re.k).toBe(lv.k);
    expect([...re.sol].sort()).toEqual([...lv.sol].sort());
    expect(coverCost(lv, lv.sol)).toBe(lv.k);
  };

  it('with clouds: one answer, no cloud in it, no two clouds on a line', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { level: lv, report } = gen(seed, 16, { clouds: 0.15 });
      expect(report.fallback).toBe(false);
      check(lv!);
      const clouds = lv!.twist!.clouds;
      expect(clouds.length).toBeGreaterThan(0);
      expect(lv!.sol.some(v => isClouded(lv!, v))).toBe(false);
      for (const [u, v] of lv!.edges) expect(clouds.includes(u) && clouds.includes(v)).toBe(false);
      expect(lv!.twist!.bright).toEqual([]);
    }
  });

  it('spends clouds sparingly: each one breaks a tie, and the sky is rated by what they leave', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { level: lv } = gen(seed, 16, { clouds: 0.3 });
      const clouds = lv!.twist!.clouds;
      /* up to 30% allowed, but only as many as the ties need */
      expect(clouds.length).toBeLessThan(Math.round(16 * 0.3));
      /* taking any one cloud away brings back a rival answer */
      for (const c of clouds) {
        const r = solve(lv!, 5_000_000, { clouds: clouds.filter(x => x !== c) });
        expect(r.count).toBeGreaterThan(1);
      }
      expect(lv!.stars).toBe(difficulty(afterClouds(lv!, clouds)));
      expect(lv!.stars).toBeGreaterThanOrEqual(2);
    }
  });

  it('afterClouds takes out the clouded stars and the stars they force', () => {
    /* a path 0-1-2-3-4 with 0 clouded: 1 is forced, 2-3-4 is left */
    const g = { nodes: [0, 1, 2, 3, 4].map(c => ({ c, r: 0 })), adj: [[1], [0, 2], [1, 3], [2, 4], [3]] };
    expect(afterClouds(g, [0])).toEqual({ nodes: [{ c: 2, r: 0 }, { c: 3, r: 0 }, { c: 4, r: 0 }], adj: [[1], [0, 2], [1]] });
    expect(afterClouds(g, [])).toEqual(g);
  });

  it('with bright stars: one answer by cost, and it lights at least one bright star', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { level: lv, report } = gen(seed, 22, { bright: 0.25 });
      expect(report.fallback).toBe(false);
      check(lv!);
      expect(lv!.twist!.clouds).toEqual([]);
      expect(lv!.sol.some(v => lv!.twist!.bright.includes(v))).toBe(true);
    }
  });

  it('with both, up to the game’s biggest sky', () => {
    const { level: lv, report } = gen(3, 40, { clouds: 0.12, bright: 0.2 });
    expect(report.fallback).toBe(false);
    check(lv!);
    expect(lv!.nodes.length).toBeGreaterThanOrEqual(39);
    /* a clouded star is never also bright */
    expect(lv!.twist!.bright.some(v => lv!.twist!.clouds.includes(v))).toBe(false);
  });

  it('is the same sky for the same seed', () => {
    expect(gen(5, 16, { clouds: 0.1, bright: 0.2 }).level).toEqual(gen(5, 16, { clouds: 0.1, bright: 0.2 }).level);
  });

  it('leaves the plain game alone: no twist field without a twist', () => {
    expect(gen(5, 16, {}).level!.twist).toBeUndefined();
  });

  it('twistSky says why it gives up', () => {
    /* a single line: either star covers it, and with no twist asked for, the tie can't be broken */
    const g = { nodes: [{ c: 0, r: 0 }, { c: 1, r: 0 }], edges: [[0, 1]] as Edge[], adj: [[1], [0]] };
    expect(twistSky(g, rngFromSeed(1), { clouds: 0, bright: 0, solverCap: 1000 })).toBe('unresolved');
  });
});

describe('the game refuses twists for now', () => {
  it('in a schedule', () => {
    const schedule = { ...DEFAULT_SCHEDULE, sites: DEFAULT_SCHEDULE.sites.map((s, i) => (i === 2 ? { ...s, options: { ...s.options, clouds: 0.1 } } : s)) };
    const out = checkGameSchedule(JSON.parse(JSON.stringify(schedule)));
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.errors.join(' ')).toMatch(/sites\[2\]\.options\.clouds/);
  });
  it('in a pool', () => {
    const curve = { ...DEFAULT_CURVES.match, fallback: { ...DEFAULT_CURVES.match.fallback, options: { bright: 0.2 } } };
    expect(curveRuleErrors('match', curve).join(' ')).toMatch(/fallback\.options\.bright/);
  });
  it('names each twist turned on', () => {
    expect(twistErrors([{ path: 'x', options: { clouds: 0.1, bright: 0.1 } }])).toHaveLength(2);
    expect(twistErrors([{ path: 'x', options: {} }])).toEqual([]);
  });
  it('but a stored rule may carry them, within limits', () => {
    expect(parseOptions({ clouds: 0.2, bright: 0.3 }).ok).toBe(true);
    expect(parseOptions({ clouds: 0.9 }).ok).toBe(false);
  });
});
