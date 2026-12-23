import { memo, useId, useState } from 'react';
import { twinOf } from '../../../domain/cover';
import type { Level } from '../../../domain/types';
import { cx } from '../kit/cx';
import { Loupe } from './Loupe';
import { isTight, pickStar, pxPerUnit, reachOf } from './loupe';
import { CORE_R, HALO_R, skyOf, type Box } from './sky';
import { useLoupe } from './useLoupe';
import styles from './SkyBoard.module.css';

/** A small cloud, about 32 units across, centred on a star (Deep Sky: a clouded star can't be lit). */
export const CLOUD_PATH = 'M-16 7 C-19 7 -19 -1 -13 -1 C-13 -8 -4 -10 -1 -5 C2 -12 13 -10 12 -2 C18 -2 19 7 14 7 Z';
/** how much bigger a bright star (Deep Sky: costs 2) is drawn */
const BRIGHT = 1.35;

/** A four-point star, 15 units from tip to centre. */
export const STAR_PATH = 'M0 -15 C1.6 -4 4 -1.6 15 0 C4 1.6 1.6 4 0 15 C-1.6 4 -4 1.6 -15 0 C-4 -1.6 -1.6 -4 0 -15 Z';

/** Twins: which pair each star is in (0, 1, 2), and the arc that joins a pair, bowed off the straight line so it never
    reads as one of the sky's lines. */
function twinArc(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const bow = 0.16;
  return `M${a.x} ${a.y}Q${(a.x + b.x) / 2 + (b.y - a.y) * bow} ${(a.y + b.y) / 2 - (b.x - a.x) * bow} ${b.x} ${b.y}`;
}
const TWIN_CLASS = [styles.twin0, styles.twin1, styles.twin2];

interface Props {
  level: Level;
  placed: number[];
  /** Sweep: the dark lines march in mint */
  sweep: boolean;
  /** Count: the marked dark lines (indices into the level's edges), none when Count is off */
  counted?: number[] | null;
  /** Spot: the star the telescope rings, if any */
  ring: number | null;
  /** keyboard focus, drawn only once the keyboard has been used */
  focus: number | null;
  onTapStar: (node: number) => void;
  /** the board's size on screen: the sky turns and its stars grow to fit it (none: drawn as a preview is) */
  box?: Box | null;
}

/** The puzzle as a patch of night sky: tap a star to light it, and every line touching it glows. On a touch screen,
    when the stars are too close to tap easily, press and hold for the loupe: lifting lights the star ringed in it. */
export const SkyBoard = memo(function SkyBoard({ level, placed, sweep, counted = null, ring, focus, onTapStar, box }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const glowId = 'sg-glow' + uid, artId = 'sg-art' + uid;
  const sky = skyOf(level, placed, { box, tight: true });
  const clouded = new Set(level.twist?.clouds), bright = new Set(level.twist?.bright), prelit = new Set(level.twist?.prelit);
  const twins = level.twist?.twins ?? [];
  const pairOf = new Map(twins.flatMap((p, n) => p.map(i => [i, n] as const)));
  /* a clouded star can't be lit: its taps (and the loupe's) go nowhere */
  const tap = (i: number) => { if (!clouded.has(i)) onTapStar(i); };
  const at = (i: number | null) => (i == null ? null : sky.stars[i]);
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const ppu = box ? pxPerUnit(sky.viewBox, box) : 0;
  const reach = reachOf(sky.hit);
  const { open, handlers } = useLoupe(svg, !!box && isTight(sky.hit, ppu), box ? `${box.w}x${box.h}` : '', t => {
    const star = pickStar(sky.stars, t.world, reach);
    if (star != null) tap(star);
  });
  const pick = open && at(pickStar(sky.stars, open.world, reach));
  const s = sky.scale;
  const dark = sky.lines.filter(l => !l.lit);
  const lit = sky.lines.filter(l => l.lit);
  const marked = counted ? new Set(counted) : null;
  const ringAt = at(ring), focusAt = at(focus);
  return (
    <>
    <svg ref={setSvg} className={styles.sky} viewBox={sky.viewBox} preserveAspectRatio="xMidYMid meet" role="group" aria-label="Sky" {...handlers}>
      <defs>
        <radialGradient id={glowId}>
          <stop offset="0" className={styles.glowCore} />
          <stop offset=".4" className={styles.glowMid} />
          <stop offset="1" className={styles.glowEdge} />
        </radialGradient>
      </defs>
      <g id={artId}>
      {twins.map(([a, b], n) => (
        <path key={'w' + n} className={cx(styles.twinArc, TWIN_CLASS[n])} d={twinArc(sky.stars[a], sky.stars[b])}
          strokeWidth={1.5 * s} strokeDasharray={`${4 * s} ${7 * s}`} data-twins={n} />
      ))}
      {dark.map(l => (
        <line key={l.i} className={styles.lineDark} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}
          strokeWidth={2.5 * s} strokeDasharray={`${2 * s} ${9 * s}`} />
      ))}
      {sweep && dark.map(l => (
        <line key={'h' + l.i} className={styles.lineHot} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={3.5 * s} />
      ))}
      {marked && dark.filter(l => marked.has(l.i)).map(l => {
        /* a solid line with a tick across its middle: one star still to light on each, none shared */
        const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1) || 1;
        const tx = (-(l.y2 - l.y1) / len) * 7 * s, ty = ((l.x2 - l.x1) / len) * 7 * s;
        const mx = (l.x1 + l.x2) / 2, my = (l.y1 + l.y2) / 2;
        return (
          <g key={'c' + l.i} className={styles.counted} data-counted={l.i}>
            <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={4 * s} />
            <line x1={mx - tx} y1={my - ty} x2={mx + tx} y2={my + ty} strokeWidth={3 * s} />
          </g>
        );
      })}
      {lit.map(l => (
        <g key={l.i}>
          <line className={styles.lineGlow} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={10 * s} />
          <line className={styles.lineLit} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={3.5 * s} />
        </g>
      ))}
      {ringAt && <circle className={styles.ring} cx={ringAt.x} cy={ringAt.y} r={24 * s} strokeWidth={3 * s} />}
      {focusAt && <circle className={styles.focus} cx={focusAt.x} cy={focusAt.y} r={22 * s} strokeWidth={2 * s} />}
      {sky.stars.map(n => {
        const size = n.size * (bright.has(n.i) ? BRIGHT : 1);
        if (clouded.has(n.i)) return (
          <g key={n.i} data-clouded={n.i}>
            <circle cx={n.x} cy={n.y} r={CORE_R * s * size * 0.6} className={styles.dim} />
            <path d={CLOUD_PATH} transform={`translate(${n.x} ${n.y}) scale(${s * size})`} className={styles.cloud} />
          </g>
        );
        const ring = bright.has(n.i) && (
          <circle cx={n.x} cy={n.y} r={(HALO_R + 4) * s * size} className={styles.brightRing} strokeWidth={2 * s} data-bright={n.i} />
        );
        /* twins: a ring in the pair's colour with one, two or three moons on it, so colour is never the only sign */
        const pair = pairOf.get(n.i), rr = (HALO_R + 6) * s * size;
        const twin = pair != null && (
          <g className={TWIN_CLASS[pair]} data-twin={pair}>
            <circle cx={n.x} cy={n.y} r={rr} className={styles.twinRing} strokeWidth={2.5 * s} />
            {Array.from({ length: pair + 1 }, (_, m) => {
              const t = -Math.PI / 4 + (m - pair / 2) * 0.6;
              return <circle key={m} cx={n.x + Math.cos(t) * rr} cy={n.y + Math.sin(t) * rr} r={4 * s} className={styles.twinMoon} />;
            })}
          </g>
        );
        return n.lit ? (
          <g key={n.i} className={styles.litStar}>
            <circle cx={n.x} cy={n.y} r={40 * s * size / n.size} fill={`url(#${glowId})`} />
            <path d={STAR_PATH} transform={`translate(${n.x} ${n.y}) scale(${s * size})`} className={styles.starShape} />
            {ring}
            {twin}
            {prelit.has(n.i) && <circle cx={n.x} cy={n.y} r={(HALO_R + 2) * s * size} className={styles.prelitRing} strokeWidth={1.5 * s} strokeDasharray={`${3 * s} ${3 * s}`} data-prelit={n.i} />}
          </g>
        ) : (
          <g key={n.i}>
            <circle cx={n.x} cy={n.y} r={HALO_R * s * size} className={styles.halo} />
            <circle cx={n.x} cy={n.y} r={CORE_R * s * size} className={styles.dim} />
            {ring}
            {twin}
          </g>
        );
      })}
      </g>
      {sky.stars.map(n => (
        <circle key={'t' + n.i} className={styles.hit} cx={n.x} cy={n.y} r={sky.hit}
          role="button" tabIndex={-1} aria-pressed={n.lit} aria-disabled={clouded.has(n.i) || undefined}
          aria-label={(clouded.has(n.i) ? 'Clouded star ' : prelit.has(n.i) ? 'Pre-lit star ' : bright.has(n.i) ? 'Bright star ' : pairOf.has(n.i) ? 'Twin star ' : 'Star ') + (n.i + 1)
            + (pairOf.has(n.i) ? `, twin of star ${twinOf(level, n.i)! + 1}` : '')} onClick={() => tap(n.i)} />
      ))}
    </svg>
    {open && box && <Loupe artId={artId} touch={open} pick={pick || null} scale={s} ppu={ppu} board={box} />}
    </>
  );
});
