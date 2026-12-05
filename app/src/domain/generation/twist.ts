/* Deep Sky's twists on a generated sky: some stars clouded (they can't be lit, so every star next to one must be) and
   some bright (they cost 2 towards par). Pure: every choice is drawn from the generator's rng, and only when a twist
   is asked for, so the plain game's levels never move.

   The twists are also how a sky gets its one answer. Neither breaks the best cover found so far: a cloud goes only on
   a star outside it (those never share a line, so clouds never touch), and making such a star bright only makes the
   covers that use it dearer. So when the sky still has two best answers, the star one of the others uses and the best
   doesn't is clouded (while clouds are wanted) or made bright, and the sky is solved again, until one answer is
   left. A sky's plain answers don't have to be unique at all. */
import { pick, ri } from '../rng';
import type { GenOptions, Level, LevelTwist, Rng } from '../types';
import { resolveOptions } from './options';
import { solve, type SolveResult } from './solver';

type Shape = Pick<Level, 'nodes' | 'edges' | 'adj'>;

export interface TwistRequest {
  /** about this share of the stars clouded (0 = none) */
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

const share = (n: number, f: number) => (f > 0 ? Math.max(1, Math.round(n * f)) : 0);

/** `count` different nodes from `from`, in a seeded order. */
function draw(rng: Rng, from: number[], count: number): number[] {
  const pool = from.slice(), out: number[] = [];
  while (out.length < count && pool.length) out.push(pool.splice(ri(rng, pool.length), 1)[0]);
  return out;
}

/** Twist a sky so it has exactly one best answer, or say why it can't. */
export function twistSky(g: Shape, rng: Rng, req: TwistRequest): Twisted | TwistMiss {
  const n = g.nodes.length;
  const weight = Array<number>(n).fill(1);
  for (const v of draw(rng, [...Array(n).keys()], share(n, req.bright))) weight[v] = 2;
  const clouds: number[] = [];
  const cloudsWanted = share(n, req.clouds);
  /* a few more clouds than asked for may go on to break ties; beyond that, ties are broken with bright stars */
  const cloudCap = cloudsWanted + Math.ceil(n * 0.1);

  const run = (): SolveResult | null => {
    try { return solve(g, req.solverCap, { clouds, weight }); } catch { return null; }
  };
  let r = run();
  if (!r) return 'blowup';

  /* the clouds asked for: first on stars the other best answers use (each one breaks a tie), then anywhere else
     outside the answer */
  if (cloudsWanted) {
    const inSol = new Set(r.sol);
    const tied = [...new Set(r.alts.flat())].filter(v => !inSol.has(v));
    const rest = [...Array(n).keys()].filter(v => !inSol.has(v) && !tied.includes(v));
    clouds.push(...draw(rng, tied, cloudsWanted));
    clouds.push(...draw(rng, rest, cloudsWanted - clouds.length));
    r = run();
    if (!r) return 'blowup';
  }

  for (let step = 0; r.count > 1; step++) {
    if (step > n) return 'unresolved';
    const inSol = new Set(r.sol);
    const other = r.alts[0] ?? [];
    const breakers = other.filter(v => !inSol.has(v));
    const cloudable = req.clouds > 0 && clouds.length < cloudCap ? breakers : [];
    const brightable = req.bright > 0 ? breakers.filter(v => weight[v] === 1) : [];
    if (cloudable.length) clouds.push(pick(rng, cloudable));
    else if (brightable.length) weight[pick(rng, brightable)] = 2;
    else return 'unresolved';
    r = run();
    if (!r) return 'blowup';
  }

  /* a clouded star is never lit, so what it would cost means nothing: it is only clouded */
  const bright = weight.flatMap((w, i) => (w === 2 && !clouds.includes(i) ? [i] : []));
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
