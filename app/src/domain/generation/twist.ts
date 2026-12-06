/* Deep Sky's twists on a generated sky: some stars clouded (they can't be lit, so every star next to one must be) and
   some bright (they cost 2 towards par). Pure: every choice is drawn from the generator's rng, and only when a twist
   is asked for, so the plain game's levels never move.

   The twists are also how a sky gets its one answer. Neither breaks the best cover found so far: a cloud goes only on
   a star outside it (those never share a line, so clouds never touch), and making such a star bright only makes the
   covers that use it dearer. So when the sky still has two best answers, the star one of the others uses and the best
   doesn't is clouded (while clouds are wanted) or made bright, and the sky is solved again, until one answer is
   left. A sky's plain answers don't have to be unique at all.

   A cloud gives its neighbours away (they must be lit), so clouds are spent sparingly: only to break a tie, never to
   fill a quota, on the tied star with the fewest lines, and up to the `clouds` share at most. What the player still has
   to work out is the sky `afterClouds` leaves, and generate.ts rates a clouded sky by that, not by the whole sky. */
import { pick, ri } from '../rng';
import type { GenOptions, Level, LevelTwist, Rng } from '../types';
import { resolveOptions } from './options';
import { solve, type SolveResult } from './solver';

type Shape = Pick<Level, 'nodes' | 'edges' | 'adj'>;

export interface TwistRequest {
  /** at most this share of the stars clouded, each one to break a tie (0 = none) */
  clouds: number;
  /** about this share of the stars bright (0 = none) */
  bright: number;
  solverCap: number;
}

export interface Twisted {
  twist: LevelTwist;
  /** the twisted sky solved: k is the cost of its one answer */
  result: SolveResult;
}

/** Why a twisted sky was turned down. */
export type TwistMiss = 'blowup' | 'unresolved' | 'dull';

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

/** Twist a sky so it has exactly one best answer, or say why it can't. */
export function twistSky(g: Shape, rng: Rng, req: TwistRequest): Twisted | TwistMiss {
  const n = g.nodes.length;
  const weight = Array<number>(n).fill(1);
  for (const v of draw(rng, [...Array(n).keys()], share(n, req.bright))) weight[v] = 2;
  const clouds: number[] = [];
  const cloudCap = share(n, req.clouds);

  const run = (): SolveResult | null => {
    try { return solve(g, req.solverCap, { clouds, weight }); } catch { return null; }
  };
  let r = run();
  if (!r) return 'blowup';

  for (let step = 0; r.count > 1; step++) {
    if (step > n) return 'unresolved';
    const inSol = new Set(r.sol);
    const other = r.alts[0] ?? [];
    const breakers = other.filter(v => !inSol.has(v));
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
  return { twist: { clouds: clouds.sort((a, b) => a - b), bright }, result: r };
}

/** Twisted skies are Deep Sky's: a Tonight schedule or a pool rule that asks for one is refused (the playground and
    Deep Sky may). */
export function twistErrors(rules: readonly { path: string; options: Partial<GenOptions> }[]): string[] {
  return rules.flatMap(r => {
    const o = resolveOptions(r.options);
    return (['clouds', 'bright'] as const).filter(k => o[k] > 0).map(k => `${r.path}.${k}: Deep Sky twists are only played in Deep Sky`);
  });
}
