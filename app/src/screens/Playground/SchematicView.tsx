import { useMemo } from 'react';
import type { Level } from '../../domain/types';
import { cx } from '../../themes/stargazer/kit/cx';
import styles from './Playground.module.css';

export type LabelMode = 'index' | 'degree' | 'none';
const U = 48;           // px per lattice step
const PAD = 0.8;        // lattice steps of margin

/** The bare graph: nodes, edges, crossings and the optimal cover(s), no art.
    `placed` (gold nodes, green covered edges) is either the player's cats or,
    with `dimRest`, the solution shown with everything else muted. */
export function SchematicView({ level, alt, crossings, placed, dimRest, labels, onTapNode }: {
  /** another optimal cover to mark against level.sol, or null for none */
  level: Level; alt: number[] | null; crossings: [number, number][];
  placed: number[]; dimRest: boolean; labels: LabelMode;
  onTapNode?: (node: number) => void;
}) {
  const view = useMemo(() => {
    const cs = level.nodes.map(n => n.c), rs = level.nodes.map(n => n.r);
    const x0 = Math.min(...cs) - PAD, y0 = Math.min(...rs) - PAD;
    return { x0, y0, w: Math.max(...cs) - x0 + PAD, h: Math.max(...rs) - y0 + PAD };
  }, [level]);
  const crossed = useMemo(() => new Set(crossings.flat()), [crossings]);
  const sol = useMemo(() => new Set(level.sol), [level]);
  const clouds = useMemo(() => new Set(level.twist?.clouds), [level]);
  const bright = useMemo(() => new Set(level.twist?.bright), [level]);
  const twin = useMemo(() => new Map(level.twist?.twins?.flatMap((p, n) => p.map(i => [i, 'ABC'[n]] as const))), [level]);
  const cats = useMemo(() => new Set(placed), [placed]);
  const altSet = useMemo(() => new Set(alt ?? []), [alt]);
  const P = (i: number) => ({ x: level.nodes[i].c * U, y: level.nodes[i].r * U });

  return (
    <svg className={cx(styles.schematic, onTapNode && styles.playable)} viewBox={`${view.x0 * U} ${view.y0 * U} ${view.w * U} ${view.h * U}`}
      role="img" aria-label="graph schematic">
      {level.edges.map(([a, b], i) => {
        const A = P(a), B = P(b);
        const covered = cats.has(a) || cats.has(b);
        return <line key={i} x1={A.x} y1={A.y} x2={B.x} y2={B.y}
          className={cx(styles.edge, crossed.has(i) && styles.crossed, covered && styles.covered)} />;
      })}
      {level.nodes.map((_, i) => {
        const { x, y } = P(i);
        const hired = cats.has(i), inAlt = altSet.has(i) && !sol.has(i);
        return (
          <g key={i} onClick={onTapNode && (() => onTapNode(i))}>
            {/* a bigger, invisible target: nodes are small on a phone */}
            {onTapNode && <circle cx={x} cy={y} r={U * 0.48} className={styles.hit} />}
            {/* Deep Sky: a bright star (costs 2) wears a second ring; a clouded one (can't be lit) is hatched out */}
            {bright.has(i) && <circle cx={x} cy={y} r={U * 0.4} className={styles.bright} />}
            <circle cx={x} cy={y} r={U * 0.3}
              className={cx(styles.node, hired && styles.inSol, dimRest && !hired && styles.outSol, clouds.has(i) && styles.clouded)} />
            {inAlt && <circle cx={x} cy={y} r={U * 0.4} className={styles.inAlt} />}
            {alt && sol.has(i) && !altSet.has(i) && <circle cx={x} cy={y} r={U * 0.4} className={styles.notAlt} />}
            {labels !== 'none' && (
              <text x={x} y={y} className={styles.nodeLabel}>{clouds.has(i) ? '☁' : twin.has(i) ? twin.get(i) : labels === 'index' ? i : level.adj[i].length}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
