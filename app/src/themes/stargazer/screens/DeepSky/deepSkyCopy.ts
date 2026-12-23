/* Deep Sky's words: the twists, the stars, the days. */
import type { DeepSkyStop, DeepSkyWeek, StarKind, Twist } from '../../../../domain/deepSky';

export const TWIST_COPY: Record<Twist, { name: string; line: string }> = {
  clouds: { name: 'Clouds', line: 'Clouded stars can’t be lit: light the stars beside them.' },
  bright: { name: 'Bright stars', line: 'A bright star counts 2 towards par.' },
  twins: { name: 'Twin stars', line: 'Twins wear the same ring: light one and both shine, for the cost of one.' },
  rover: { name: 'The rover’s route', line: 'The lit stars must join up into one route.' },
  noUndo: { name: 'No take-backs', line: 'A lit star stays lit.' },
  prelit: { name: 'Warm-up', line: 'Some stars start lit.' },
};

export const STAR_COPY: Record<StarKind, string> = {
  redDwarf: 'Red dwarf', orangeDwarf: 'Orange dwarf', yellowSun: 'Yellow sun', blueGiant: 'Blue giant', binary: 'Binary star',
};

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** placeholder planets until Deep Sky has art of its own: the voyage's worlds in turn, the moon for the Heart */
const ARTS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'neptune'] as const;
export const stopArt = (stop: Pick<DeepSkyStop, 'weekday' | 'kind'>): string => (stop.kind === 'heart' ? 'moon' : ARTS[stop.weekday % ARTS.length]);

/** "Clouds + No take-backs" */
export const twistNames = (twists: readonly Twist[]): string => twists.map(t => TWIST_COPY[t].name).join(' + ');

/** "Mon · Lyra-482 b “Cloudwake”" */
export const stopTitle = (stop: DeepSkyStop): string =>
  `${WEEKDAYS[stop.weekday]} · ${stop.name}${stop.nickname ? ` “${stop.nickname}”` : ''}`;

/** "Clouds + Warm-up · 4 skies, 8–14 stars" */
export const stopDetail = (stop: DeepSkyStop): string => {
  const { min, max } = stop.stars;
  const size = min === max || stop.skies === 1 ? `${max} stars` : `${min}–${max} stars`;
  return `${twistNames(stop.twists)} · ${stop.skies === 1 ? 'one sky' : `${stop.skies} skies`}, ${size}`;
};

/** "Mon, Thu, Sat and Sun" */
const listOf = (items: readonly string[]): string =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** What a week holds, said plainly: the headline is the twist that runs through it, not the only one. `days` are the
    days it is in; `also` names every other twist the week brings (the warm-up aside, which is Monday's own). */
export function weekSummary(plan: Pick<DeepSkyWeek, 'headline' | 'stops'>): { headline: string; line: string; days: string; also: string } {
  const days = plan.stops.filter(s => s.twists.includes(plan.headline)).map(s => WEEKDAYS[s.weekday]);
  const others = [...new Set(plan.stops.flatMap(s => s.twists))].filter(t => t !== plan.headline && t !== 'prelit');
  return {
    headline: TWIST_COPY[plan.headline].name, line: TWIST_COPY[plan.headline].line,
    days: listOf(days), also: listOf(others.map(t => TWIST_COPY[t].name.toLowerCase())),
  };
}
