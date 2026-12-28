/* Deep Sky's twists: the rule changes a planet's skies can carry. Data and small lookups only; the planner (week.ts)
   reads it. Any two main twists may share a sky. */

export type Twist = 'bright' | 'twins' | 'noUndo';

/** main: a rule of its own, a planet can be about it. modifier: only ever on top of a main twist. */
export type TwistKind = 'main' | 'modifier';

export const TWISTS: Readonly<Record<Twist, TwistKind>> = {
  /* a bright star costs 2 towards par: a weighted cover */
  bright: 'main',
  /* two stars far apart that light together, for the cost of one */
  twins: 'main',
  /* no take-backs: a lit star can't be dimmed again */
  noUndo: 'modifier',
};

export const TWIST_IDS = Object.keys(TWISTS) as Twist[];

export const isMain = (t: Twist) => TWISTS[t] === 'main';
