/* Deep Sky's twists on a generated sky: some stars clouded (they can't be lit, so every star next to one must be), some
   bright (they cost 2 towards par) and some twins (light one, both shine, for the cost of one). Pure: every
   choice is drawn from the generator's rng, and only when a twist is asked for, so the plain game's levels never move.

   The twists are also how a sky gets its one answer. Neither breaks the best cover found so far: a cloud goes only on
   a star outside it (those never share a line, so clouds never touch), and making such a star bright only makes the
   covers that use it dearer. So when the sky still has two best answers, the star one of the others uses and the best
   doesn't is clouded (while clouds are wanted) or made bright, and the sky is solved again, until one answer is
   left. A sky's plain answers don't have to be unique at all.

   A cloud gives its neighbours away (they must be lit), so clouds are spent sparingly: only to break a tie, never to
   fill a quota, on the tied star with the fewest lines, and up to the `clouds` share at most. What the player still has
   to work out is the sky `afterClouds` leaves, and generate.ts rates a clouded sky by that, not by the whole sky.

   Twins are chosen from the sky's plain best answers, which should be many: pairs that only a few of those answers light
   whole, so that joining them singles one answer out, and other pairs as temptations. They sit far apart (side by side,
   a pair is just one ordinary star). Joined, a pair is one star with both stars' lines (solver.ts `joinTwins`), so
   nothing is given away; the sky is rated joined. If the answer lights every pair or none, "always (never) light the
   twins" would do, and if playing it as a plain sky mostly lands on par the twins decide nothing: both are refused. */
import { pick, ri } from '../rng';
import type { Edge, GenOptions, Level, LevelTwist, Rng } from '../types';
import { resolveOptions } from './options';
import { joinTwins, solve, type SolveResult } from './solver';

type Shape = Pick<Level, 'nodes' | 'edges' | 'adj'>;

export interface TwistRequest {
  /** at most this share of the stars clouded, each one to break a tie (0 = none) */
  clouds: number;
  /** about this share of the stars bright (0 = none) */
  bright: number;
  /** about this share of the stars in twin pairs, MIN_PAIRS to MAX_PAIRS of them (0 = none) */
  twins: number;
  solverCap: number;
}

export interface Twisted {
  twist: LevelTwist;
  /** the twisted sky solved: k is the cost of its one answer */
  result: SolveResult;
}

/** Why a twisted sky was turned down. */
export type TwistMiss = 'blowup' | 'unresolved' | 'dull';

/** What a twisted sky leaves the player to work out, for the star rating: twins joined, then what the clouds give away
    taken out. */
export function leftToSolve(g: Shape, twist: LevelTwist): Pick<Level, 'nodes' | 'adj'> {
  const j = joinTwins(g, twist.twins ?? []);
  return afterClouds(j.g, twist.clouds.map(c => j.at[c]));
}

/** The sky a player still has to work out once the clouds have given their neighbours away: the clouded stars and the
    stars beside them taken out (every line they touch is lit, or can't be). Indices are the remaining stars'. */
export function afterClouds(g: Pick<Level, 'nodes' | 'adj'>, clouds: readonly number[]): Pick<Level, 'nodes' | 'adj'> {
  const gone = new Set(clouds);
  for (const c of clouds) for (const v of g.adj[c]) gone.add(v);
  const keep = g.nodes.map((_, i) => i).filter(i => !gone.has(i));
  const at = new Map(keep.map((v, i) => [v, i]));
  return { nodes: keep.map(v => g.nodes[v]), adj: keep.map(v => g.adj[v].flatMap(u => (at.has(u) ? [at.get(u)!] : []))) };
}

const share = (n: number, f: number) => (f > 0 ? Math.max(1, Math.round(n * f)) : 0);

/** `count` different nodes from `from`, in a seeded order. */
function draw(rng: Rng, from: number[], count: number): number[] {
  const pool = from.slice(), out: number[] = [];
  while (out.length < count && pool.length) out.push(pool.splice(ri(rng, pool.length), 1)[0]);
  return out;
}

/** The stars among `from` with the fewest lines: a cloud there gives the fewest stars away. */
function fewestLines(g: Shape, from: number[]): number[] {
  const least = Math.min(...from.map(v => g.adj[v].length));
  return from.filter(v => g.adj[v].length === least);
}

/** Two pairs at least, so that one can pay and another not; three at most, so they can be told apart. */
export const MIN_PAIRS = 2, MAX_PAIRS = 3;
/** At most this share of the sky's plain best answers (twins ignored) may still land on par. */
export const TWINS_IGNORED = 1 / 3;
/** Twins sit at least this share of the sky's diagonal apart. */
const TWIN_GAP = 0.4;
/** How many sets of pairs are tried on one sky before it is given up. */
const TWIN_TRIES = 6;

/** Which stars become twins, given the sky's plain best answers: one answer is singled out, by pairs it lights whole and
    as few of the others as can be do; the last pair is one it does not light whole. Null when the sky has no such pairs. */
function drawTwins(g: Shape, rng: Rng, req: TwistRequest, answers: number[][], taken: (v: number) => boolean): Edge[] | null {
  const want = Math.min(MAX_PAIRS, Math.max(MIN_PAIRS, Math.round(g.nodes.length * req.twins / 2)));
  const cs = g.nodes.map(p => p.c), rs = g.nodes.map(p => p.r);
  const gap = TWIN_GAP * Math.hypot(Math.max(...cs) - Math.min(...cs), Math.max(...rs) - Math.min(...rs));
  const free = g.nodes.map((_, i) => i).filter(i => g.adj[i].length > 1 && !taken(i));
  const sets = answers.map(a => new Set(a)), target = pick(rng, sets);
  const pairs = free.flatMap(a => free.filter(b => b > a && !g.adj[a].includes(b) && Math.hypot(cs[a] - cs[b], rs[a] - rs[b]) >= gap)
    .map(b => ({ pair: [a, b] as Edge, whole: sets.filter(s => s.has(a) && s.has(b)).length, lit: target.has(a) && target.has(b) })));
  const twins: Edge[] = [];
  for (let i = 0; i < want; i++) {
    const open = pairs.filter(p => p.lit === (i < want - 1) && !twins.flat().some(v => p.pair.includes(v)));
    if (!open.length) return null;
    const least = Math.min(...open.map(p => p.whole));
    twins.push(pick(rng, open.filter(p => p.whole === least)).pair);
  }
  return twins.sort((x, y) => x[0] - y[0]);
}

/** Twist a sky so it has exactly one best answer, or say why it can't. */
export function twistSky(g: Shape, rng: Rng, req: TwistRequest): Twisted | TwistMiss {
  const weight = Array<number>(g.nodes.length).fill(1);
  for (const v of draw(rng, [...weight.keys()], share(weight.length, req.bright))) weight[v] = 2;
  if (!req.twins) return settle(g, rng, req, weight, []);
  let plain: SolveResult;
  try { plain = solve(g, req.solverCap, { weight }); } catch { return 'blowup'; }
  if (plain.count === 1) return 'dull';   // nothing for the twins to decide
  let miss: TwistMiss = 'unresolved';
  for (let i = 0; i < TWIN_TRIES; i++) {
    const twins = drawTwins(g, rng, req, [plain.sol, ...plain.alts], v => weight[v] > 1);
    if (!twins) continue;
    const t = settle(g, rng, req, weight.slice(), twins);
    if (typeof t !== 'string') return t;
    miss = t;
  }
  return miss;
}

/** Break the sky's ties with clouds and bright stars, and check that every twist it was given matters. */
function settle(g: Shape, rng: Rng, req: TwistRequest, weight: number[], twins: Edge[]): Twisted | TwistMiss {
  const n = g.nodes.length;
  const paired = new Set(twins.flat());
  const single = (from: number[]) => (twins.length ? from.filter(v => !paired.has(v)) : from);
  const clouds: number[] = [];
  const cloudCap = share(n, req.clouds);

  const run = (): SolveResult | null => {
    try { return solve(g, req.solverCap, { clouds, weight, twins }); } catch { return null; }
  };
  let r = run();
  if (!r) return 'blowup';

  for (let step = 0; r.count > 1; step++) {
    if (step > n) return 'unresolved';
    const inSol = new Set(r.sol);
    const other = r.alts[0] ?? [];
    const breakers = single(other.filter(v => !inSol.has(v)));
    const cloudable = req.clouds > 0 && clouds.length < cloudCap ? breakers : [];
    const brightable = req.bright > 0 ? breakers.filter(v => weight[v] === 1) : [];
    if (cloudable.length) clouds.push(pick(rng, fewestLines(g, cloudable)));
    else if (brightable.length) weight[pick(rng, brightable)] = 2;
    else return 'unresolved';
    r = run();
    if (!r) return 'blowup';
  }

  /* a clouded star is never lit, so what it would cost means nothing: it is only clouded */
  const bright = weight.flatMap((w, i) => (w === 2 && !clouds.includes(i) ? [i] : []));
  /* a cloud day whose sky needed no cloud is a plain sky */
  if (req.clouds > 0 && !clouds.length) return 'dull';
  /* a bright-star sky whose answer avoids every bright star plays as "never light a bright one" */
  if (req.bright > 0 && !r.sol.some(v => weight[v] === 2)) return 'dull';
  const pays = twins.filter(([a]) => r.sol.includes(a)).length;
  if (twins.length && (pays === 0 || pays === twins.length)) return 'dull';
  if (twins.length) {
    /* the twins have to decide something: solve it as if there were none, and most of those answers must miss par.
       (Never all of them when a single pair pays: then some plain answer always lands on par.) */
    let plain: SolveResult;
    try { plain = solve(g, req.solverCap, { clouds, weight }); } catch { return 'blowup'; }
    const { at } = joinTwins(g, twins);
    const costOf = (cover: number[]) => [...new Map(cover.map(v => [at[v], weight[v]])).values()].reduce((a, b) => a + b, 0);
    const answers = [plain.sol, ...plain.alts];
    if (answers.filter(c => costOf(c) <= r.k).length > answers.length * TWINS_IGNORED) return 'dull';
  }
  return { twist: { clouds: clouds.sort((a, b) => a - b), bright, ...(twins.length ? { twins } : {}) }, result: r };
}

/** Twisted skies are Deep Sky's: a Tonight schedule or a pool rule that asks for one is refused (the playground and
    Deep Sky may). */
export function twistErrors(rules: readonly { path: string; options: Partial<GenOptions> }[]): string[] {
  return rules.flatMap(r => {
    const o = resolveOptions(r.options);
    return (['clouds', 'bright', 'twins'] as const).filter(k => o[k] > 0).map(k => `${r.path}.${k}: Deep Sky twists are only played in Deep Sky`);
  });
}
