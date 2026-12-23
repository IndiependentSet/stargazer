import { useEffect, useReducer, useState } from 'react';
import { Button } from '../../themes/stargazer/kit/Button';
import { cx } from '../../themes/stargazer/kit/cx';
import { useWindowKey } from '../../hooks/useWindowKey';
import { ParamsPanel } from './ParamsPanel';
import { GenerateButton } from './GenerateButton';
import { generateStatus } from './generateStatus';
import { Info } from './Info';
import { OptimaStepper } from './OptimaStepper';
import { decodeParams, encodeParams, paramsReducer, toGenOptions } from './params';
import { lightable, playStatus } from './play';
import { PlayBar } from './PlayBar';
import { PlayPreview } from './PlayPreview';
import { SchematicView, type LabelMode } from './SchematicView';
import { StatsPanel } from './StatsPanel';
import { useGenerator } from './useGenerator';
import { usePlacement } from './usePlacement';
import { VarietyPanel } from './VarietyPanel';
import { RecipeBar } from '../Recipes/RecipeBar';
import { FigureStatus } from '../SkyEditor/FigureStatus';
import { useFigureCheck } from '../SkyEditor/useFigureCheck';
import { figureOf } from '../../domain/nights';
import { DrawStage } from './DrawStage';
import { readDrawing, withDrawing, type Source } from './drawHash';
import { useRecipes } from '../Recipes/useRecipes';
import styles from './Playground.module.css';

type View = 'schematic' | 'sky';
/* UI-only randomness: picking the next seed, never inside generation */
const randomSeed = () => Math.floor(Math.random() * 1e6);

/** Bend the level generator's rules and see what comes out. Admin-only, unless the playground is opened to anyone
    (then `recipes` is off: they live in the database). */
export function PlaygroundScreen({ recipes: withRecipes = true }: { recipes?: boolean } = {}) {
  const [params, dispatch] = useReducer(paramsReducer, undefined, () => decodeParams(window.location.hash));
  /* generate a sky from the settings, or draw one by hand */
  const [drawing, setDrawing] = useState(() => readDrawing(window.location.hash));
  const source = drawing.source;
  const setSource = (s: Source) => setDrawing(d => ({ ...d, source: s }));
  const check = useFigureCheck(drawing.figure);
  const [view, setView] = useState<View>('schematic');
  const [showSol, setShowSol] = useState(false);
  const [showAlt, setShowAlt] = useState(true);
  /* which other optimum is marked; tied to the outcome it was picked on, so a new level starts at the first */
  const [altPick, setAltPick] = useState({ key: '', idx: 0 });
  const [labels, setLabels] = useState<LabelMode>('degree');
  const { generate, running, stale, outcome, error, wallMs, outcomeKey } = useGenerator(params);
  const recipes = useRecipes(withRecipes);
  /* asking for a new seed or a swept one is asking to see it, so those run at once; every other edit waits for Generate */
  const showSeed = (patch: { seed: number; clock?: boolean }) => {
    dispatch({ type: 'set', patch });
    generate({ ...params, ...patch });
  };
  const reroll = () => showSeed({ seed: randomSeed() });

  /* the hash is the permalink: settings survive a reload and can be pasted */
  useEffect(() => {
    window.history.replaceState(null, '', '#' + withDrawing(encodeParams(params), drawing.source, drawing.figure));
  }, [params, drawing]);
  useWindowKey(e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (source === 'draw') return;   // the editor has its own keys
    if (e.key === 'r') reroll();
    if (e.key === 's') setShowSol(s => !s);
    if (e.key === 'g' && !running) generate();
  });

  const level = outcome?.level ?? null;
  /* play-testing works in both views; "solution" shows the answer instead */
  const play = usePlacement(outcomeKey, level);
  const shown = level && showSol ? level.sol : play.placed;
  const onTapNode = showSol || !level ? undefined : (node: number) => { if (lightable(level, node)) play.toggle(node); };
  const alts = outcome?.alts ?? [];
  const altIdx = altPick.key === outcomeKey ? Math.min(altPick.idx, Math.max(0, alts.length - 1)) : 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>Generator playground</h1>
        <span className={styles.modes} role="group" aria-label="where the sky comes from">
          <Button size="xs" kind={source === 'generate' ? 'primary' : 'soft'} aria-pressed={source === 'generate'} onClick={() => setSource('generate')}>Generate</Button>
          <Button size="xs" kind={source === 'draw' ? 'primary' : 'soft'} aria-pressed={source === 'draw'} onClick={() => setSource('draw')}>Draw by hand</Button>
        </span>
        {source === 'generate'
          ? <span className={styles.hint}><kbd>g</kbd> generate · <kbd>r</kbd> new seed · <kbd>s</kbd> solution</span>
          : <span className={styles.hint}><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> tools · <kbd>z</kbd> undo · <kbd>Esc</kbd> stop a line</span>}
        {source === 'generate' && <span className={cx(styles.status, (running || stale) && styles.busy)}>{generateStatus(running, stale, error)}</span>}
      </header>
      {source === 'draw' ? (
        <div className={styles.layout}>
          <div className={styles.side}>
            <div className={styles.panel}>
              <h3>Hand-drawn sky</h3>
              <p className={styles.muted}>Stars sit on grid cells; any line goes. A sky the game can play needs exactly one best answer.</p>
              <FigureStatus check={check} />
            </div>
          </div>
          <main className={styles.main}>
            <DrawStage figure={drawing.figure} onChange={figure => setDrawing({ source: 'draw', figure })} check={check}
              startFrom={level ? figureOf(level) : null} />
          </main>
        </div>
      ) : <div className={styles.layout}>
        <div className={styles.side}>
          {withRecipes && <RecipeBar options={toGenOptions(params)} recipes={recipes} range={null} onApply={shape => dispatch({ type: 'shape', shape })} />}
          <ParamsPanel p={params} dispatch={dispatch} onReroll={reroll} />
        </div>
        <main className={styles.main}>
          <div className={styles.toolbar}>
            <GenerateButton running={running} stale={stale} onGenerate={() => generate()} />
            <Button size="xs" kind={view === 'schematic' ? 'primary' : 'soft'} onClick={() => setView('schematic')}>Schematic</Button>
            <Button size="xs" kind={view === 'sky' ? 'primary' : 'soft'} onClick={() => setView('sky')}>Sky</Button>
            <Button size="xs" kind="mint" onClick={reroll} title="random seed (r)">🎲 Seed {params.seed}</Button>
            <span className={styles.toggle}><label><input type="checkbox" checked={showSol} onChange={e => setShowSol(e.target.checked)} /> solution</label><Info k="solution" /></span>
            {view === 'schematic' && <>
              <OptimaStepper on={showAlt} onToggle={setShowAlt} idx={altIdx} kept={alts.length}
                others={Math.max(0, (outcome?.report.optima ?? 1) - 1)} onStep={idx => setAltPick({ key: outcomeKey, idx })} />
              <span className={styles.toggle}><select value={labels} onChange={e => setLabels(e.target.value as LabelMode)} aria-label="node labels">
                <option value="degree">label: degree</option>
                <option value="index">label: index</option>
                <option value="none">no labels</option>
              </select><Info k="labels" /></span>
            </>}
            {level && <Button size="xs" kind="outline" title="copy the level as JSON"
              onClick={() => navigator.clipboard?.writeText(JSON.stringify(level))}>Copy JSON</Button>}
          </div>
          <div className={cx(styles.stage, (running || stale) && styles.stale)}>
            {error && <p className={styles.warn}>{error}</p>}
            {level && view === 'schematic' && outcome && (
              <SchematicView level={level} alt={showAlt ? alts[altIdx] ?? null : null} crossings={outcome.crossings}
                placed={shown} dimRest={showSol} labels={labels} onTapNode={onTapNode} />
            )}
            {level && view === 'sky' && <PlayPreview key={outcomeKey} level={level} placed={shown} onTapNode={onTapNode} />}
            {!level && !running && !error && <p className={styles.warn}>No level satisfied these rules. See the rejection counts.</p>}
            {level && <PlayBar status={playStatus(level, shown)} showSol={showSol} onClear={play.clear} />}
          </div>
          {/* the clock goes off too: a sweep's seeds are reproducible, so loading one shows that exact level */}
          <VarietyPanel params={params} onLoadSeed={seed => showSeed({ seed, clock: false })}
            onLoadParams={patch => dispatch({ type: 'set', patch })} />
        </main>
        {outcome && <StatsPanel outcome={outcome} wallMs={wallMs} />}
      </div>}
    </div>
  );
}
