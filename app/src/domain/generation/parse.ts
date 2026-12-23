/* Untrusted JSON (a stored or admin-edited schedule) in, a schedule the
   generator can run out — or every reason it can't. Pure. */
import { SITE_COUNT } from '../sites';
import type { Edge, GenOptions, SkyFigure, Stars, Strategy } from '../types';
import type { LevelConstraints } from './constraints';
import { isGadget } from './gadgets';
import { OPTION_LIMITS, STRATEGIES, resolveOptions, type Limit } from './options';
import type { CurveTier, LevelCurve } from './curve';
import type { GenerationSchedule, SiteRule } from './schedule';

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const MAX_RETRIES = 20;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Collects errors under a path prefix while reading fields. */
class Reader {
  readonly errors: string[] = [];
  num(path: string, v: unknown, lim: Limit, int: boolean): number | undefined {
    if (typeof v !== 'number' || !Number.isFinite(v)) { this.errors.push(`${path}: expected a number`); return undefined; }
    if (int && !Number.isInteger(v)) { this.errors.push(`${path}: expected a whole number`); return undefined; }
    if (v < lim.min || v > lim.max) { this.errors.push(`${path}: ${v} is outside ${lim.min}–${lim.max}`); return undefined; }
    return v;
  }
  bool(path: string, v: unknown): boolean | undefined {
    if (typeof v !== 'boolean') { this.errors.push(`${path}: expected true or false`); return undefined; }
    return v;
  }
  stars(path: string, v: unknown): Stars | undefined {
    return this.num(path, v, OPTION_LIMITS.diff, true) as Stars | undefined;
  }
  unknownKeys(path: string, o: Obj, known: readonly string[]) {
    for (const k of Object.keys(o)) if (!known.includes(k)) this.errors.push(`${path}.${k}: unknown setting`);
  }
}

const INT_OPTIONS = ['maxDegree', 'minDegree', 'girth', 'maxOptima', 'minBoundGap', 'attempts', 'repairs', 'budgetMs', 'solverCap'] as const;
const REAL_OPTIONS = ['reach', 'clearance', 'density', 'spread', 'lengthBias', 'clouds', 'bright', 'twins'] as const;
const BOOL_OPTIONS = ['crossings', 'matchStars', 'greedyMustFail', 'clock'] as const;
const OPTION_KEYS = [...INT_OPTIONS, ...REAL_OPTIONS, ...BOOL_OPTIONS, 'strategy', 'menu', 'extraEdges'] as const;

function readOptions(r: Reader, path: string, raw: unknown): Partial<GenOptions> {
  if (!isObj(raw)) { r.errors.push(`${path}: expected an object`); return {}; }
  r.unknownKeys(path, raw, OPTION_KEYS);
  const out: Partial<GenOptions> = {};
  for (const k of INT_OPTIONS) if (k in raw) out[k] = r.num(`${path}.${k}`, raw[k], OPTION_LIMITS[k], true);
  for (const k of REAL_OPTIONS) if (k in raw) out[k] = r.num(`${path}.${k}`, raw[k], OPTION_LIMITS[k], false);
  for (const k of BOOL_OPTIONS) if (k in raw) out[k] = r.bool(`${path}.${k}`, raw[k]);
  if ('extraEdges' in raw) {
    out.extraEdges = raw.extraEdges === null ? null : r.num(`${path}.extraEdges`, raw.extraEdges, OPTION_LIMITS.extraEdges, false);
  }
  if ('strategy' in raw) {
    if (STRATEGIES.includes(raw.strategy as Strategy)) out.strategy = raw.strategy as Strategy;
    else r.errors.push(`${path}.strategy: unknown strategy ${JSON.stringify(raw.strategy)} (expected ${STRATEGIES.join(' or ')})`);
  }
  if ('menu' in raw) out.menu = readMenu(r, `${path}.menu`, raw.menu);
  const full = resolveOptions(out);
  if (full.minDegree > full.maxDegree) r.errors.push(`${path}: minDegree ${full.minDegree} is above maxDegree ${full.maxDegree}`);
  /* drop the fields that failed, so a partial result never smuggles an undefined through */
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

function readMenu(r: Reader, path: string, raw: unknown): string[] | null | undefined {
  if (raw === null) return null;
  if (!Array.isArray(raw) || raw.some(n => typeof n !== 'string')) { r.errors.push(`${path}: expected a list of gadget names`); return undefined; }
  const names = raw as string[];
  const unknown = names.filter(n => !isGadget(n));
  if (unknown.length) r.errors.push(`${path}: unknown gadget ${[...new Set(unknown)].join(', ')}`);
  if (!names.length) r.errors.push(`${path}: the menu is empty, so nothing can be grown`);
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  for (const [n, c] of counts) {
    if (c > OPTION_LIMITS.gadgetWeight.max) r.errors.push(`${path}: ${n} appears ${c} times (at most ${OPTION_LIMITS.gadgetWeight.max})`);
  }
  return names.slice();
}

function readConstraints(r: Reader, path: string, raw: unknown): LevelConstraints | undefined {
  if (!isObj(raw)) { r.errors.push(`${path}: expected an object`); return undefined; }
  r.unknownKeys(path, raw, ['minNodes', 'maxNodes', 'minK', 'maxK', 'hasDegree']);
  const out: LevelConstraints = {};
  if ('minNodes' in raw) out.minNodes = r.num(`${path}.minNodes`, raw.minNodes, OPTION_LIMITS.size, true);
  if ('maxNodes' in raw) out.maxNodes = r.num(`${path}.maxNodes`, raw.maxNodes, OPTION_LIMITS.size, true);
  if ('minK' in raw) out.minK = r.num(`${path}.minK`, raw.minK, { min: 0, max: OPTION_LIMITS.size.max }, true);
  if ('maxK' in raw) out.maxK = r.num(`${path}.maxK`, raw.maxK, { min: 0, max: OPTION_LIMITS.size.max }, true);
  if ('hasDegree' in raw) out.hasDegree = r.num(`${path}.hasDegree`, raw.hasDegree, { min: 1, max: OPTION_LIMITS.maxDegree.max }, true);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

function readSite(r: Reader, path: string, raw: unknown, extraKeys: readonly string[] = []): SiteRule {
  const site: SiteRule = { size: 0, diff: 1, options: {} };
  if (!isObj(raw)) { r.errors.push(`${path}: expected an object`); return site; }
  r.unknownKeys(path, raw, ['size', 'diff', 'options', 'constraints', ...extraKeys]);
  site.size = r.num(`${path}.size`, raw.size, OPTION_LIMITS.size, true) ?? 0;
  site.diff = r.stars(`${path}.diff`, raw.diff) ?? 1;
  site.options = 'options' in raw ? readOptions(r, `${path}.options`, raw.options) : {};
  if ('constraints' in raw && raw.constraints !== undefined) site.constraints = readConstraints(r, `${path}.constraints`, raw.constraints);
  return site;
}

/** Check one option set (e.g. a playground preset) against the limits. */
export function parseOptions(raw: unknown): ParseResult<Partial<GenOptions>> {
  const r = new Reader();
  const value = readOptions(r, 'options', raw);
  return r.errors.length ? { ok: false, errors: r.errors } : { ok: true, value };
}

/** Check a whole schedule. On success the value is a clean copy holding only known fields. */
export function parseSchedule(raw: unknown): ParseResult<GenerationSchedule> {
  const r = new Reader();
  if (!isObj(raw)) return { ok: false, errors: ['schedule: expected an object'] };
  r.unknownKeys('schedule', raw, ['version', 'sites', 'retries', 'fallback']);
  if (raw.version !== 1) r.errors.push(`schedule.version: expected 1, got ${JSON.stringify(raw.version)}`);
  let sites: SiteRule[] = [];
  if (!Array.isArray(raw.sites)) r.errors.push('schedule.sites: expected a list');
  else {
    if (raw.sites.length !== SITE_COUNT) r.errors.push(`schedule.sites: expected ${SITE_COUNT} sites, got ${raw.sites.length}`);
    sites = raw.sites.map((s: unknown, i: number) => readSite(r, `schedule.sites[${i}]`, s));
  }
  const retries = r.num('schedule.retries', raw.retries, { min: 1, max: MAX_RETRIES }, true) ?? 1;
  let fallback: GenerationSchedule['fallback'] = { diff: 1, options: {} };
  if (!isObj(raw.fallback)) r.errors.push('schedule.fallback: expected an object');
  else {
    r.unknownKeys('schedule.fallback', raw.fallback, ['diff', 'options']);
    fallback = {
      diff: r.stars('schedule.fallback.diff', raw.fallback.diff) ?? 1,
      options: 'options' in raw.fallback ? readOptions(r, 'schedule.fallback.options', raw.fallback.options) : {},
    };
  }
  if (r.errors.length) return { ok: false, errors: r.errors };
  return { ok: true, value: { version: 1, sites, retries, fallback } };
}

/** A campaign is a tier per level; the pool tables keep a tier index to two digits (0 to 99). */
const MAX_TIERS = 100;
const MAX_TIER_COUNT = 400;

/** Hand-drawn stars: integer cells, a bounded board. */
const CELL = { min: -1000, max: 1000 };
const MAX_FIGURE_NODES = 200;

function readFigure(r: Reader, path: string, raw: unknown): SkyFigure {
  const fig: SkyFigure = { nodes: [], edges: [] };
  if (!isObj(raw)) { r.errors.push(`${path}: expected an object`); return fig; }
  r.unknownKeys(path, raw, ['nodes', 'edges']);
  if (!Array.isArray(raw.nodes) || raw.nodes.length > MAX_FIGURE_NODES) r.errors.push(`${path}.nodes: expected a list of at most ${MAX_FIGURE_NODES} stars`);
  else fig.nodes = raw.nodes.map((p: unknown, i: number) => {
    if (!isObj(p)) { r.errors.push(`${path}.nodes[${i}]: expected {c, r}`); return { c: 0, r: 0 }; }
    return { c: r.num(`${path}.nodes[${i}].c`, p.c, CELL, true) ?? 0, r: r.num(`${path}.nodes[${i}].r`, p.r, CELL, true) ?? 0 };
  });
  const n = fig.nodes.length;
  if (!Array.isArray(raw.edges)) r.errors.push(`${path}.edges: expected a list`);
  else fig.edges = raw.edges.map((e: unknown, i: number): Edge => {
    if (!Array.isArray(e) || e.length !== 2) { r.errors.push(`${path}.edges[${i}]: expected [a, b]`); return [0, 0]; }
    const lim = { min: 0, max: Math.max(0, n - 1) };
    return [r.num(`${path}.edges[${i}][0]`, e[0], lim, true) ?? 0, r.num(`${path}.edges[${i}][1]`, e[1], lim, true) ?? 0];
  });
  return fig;
}

/** Check one hand-drawn sky's shape (not whether it is a good level: checkFigure says that). */
export function parseFigure(raw: unknown): ParseResult<SkyFigure> {
  const r = new Reader();
  const value = readFigure(r, 'figure', raw);
  return r.errors.length ? { ok: false, errors: r.errors } : { ok: true, value };
}

function readTier(r: Reader, path: string, raw: unknown): CurveTier {
  const rule = readSite(r, path, raw, ['count', 'manual']);
  const count = isObj(raw) ? r.num(`${path}.count`, raw.count, { min: 1, max: MAX_TIER_COUNT }, true) ?? 1 : 1;
  const tier: CurveTier = { count, ...rule };
  if (isObj(raw) && raw.manual !== undefined) {
    if (!Array.isArray(raw.manual) || raw.manual.length > MAX_TIER_COUNT) r.errors.push(`${path}.manual: expected a list of hand-drawn skies`);
    else tier.manual = raw.manual.map((f: unknown, i: number) => readFigure(r, `${path}.manual[${i}]`, f));
  }
  return tier;
}

/** Check a whole curve (the rules a level pool is generated from). On success the value is a clean copy holding only known fields. */
export function parseCurve(raw: unknown): ParseResult<LevelCurve> {
  const r = new Reader();
  if (!isObj(raw)) return { ok: false, errors: ['curve: expected an object'] };
  r.unknownKeys('curve', raw, ['version', 'seed', 'tiers', 'retries', 'fallback']);
  if (raw.version !== 1) r.errors.push(`curve.version: expected 1, got ${JSON.stringify(raw.version)}`);
  const seed = r.num('curve.seed', raw.seed, { min: 0, max: 1_000_000 }, true) ?? 0;
  let tiers: CurveTier[] = [];
  if (!Array.isArray(raw.tiers) || !raw.tiers.length) r.errors.push('curve.tiers: expected a list with at least one tier');
  else {
    if (raw.tiers.length > MAX_TIERS) r.errors.push(`curve.tiers: at most ${MAX_TIERS} tiers, got ${raw.tiers.length}`);
    tiers = raw.tiers.map((t: unknown, i: number) => readTier(r, `curve.tiers[${i}]`, t));
  }
  const retries = r.num('curve.retries', raw.retries, { min: 1, max: MAX_RETRIES }, true) ?? 1;
  let fallback: LevelCurve['fallback'] = { diff: 1, options: {} };
  if (!isObj(raw.fallback)) r.errors.push('curve.fallback: expected an object');
  else {
    r.unknownKeys('curve.fallback', raw.fallback, ['diff', 'options']);
    fallback = {
      diff: r.stars('curve.fallback.diff', raw.fallback.diff) ?? 1,
      options: 'options' in raw.fallback ? readOptions(r, 'curve.fallback.options', raw.fallback.options) : {},
    };
  }
  if (r.errors.length) return { ok: false, errors: r.errors };
  return { ok: true, value: { version: 1, seed, tiers, retries, fallback } };
}
