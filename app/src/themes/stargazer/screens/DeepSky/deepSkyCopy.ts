/* Deep Sky's words: the twists, the stars, the days. */
import type { DeepSkyStop, DeepSkyWeek, StarKind, Twist } from '../../../../domain/deepSky';

export const TWIST_COPY: Record<Twist, { name: string; line: string }> = {
  bright: { name: 'Bright stars', line: 'A bright star counts 2 towards par.' },
  twins: { name: 'Twin stars', line: 'Twins wear the same ring: light one and both shine, for the cost of one.' },
  noUndo: { name: 'No take-backs', line: 'A lit star stays lit.' },
};

export const STAR_COPY: Record<StarKind, string> = {
  redDwarf: 'Red dwarf', orangeDwarf: 'Orange dwarf', yellowSun: 'Yellow sun', blueGiant: 'Blue giant', binary: 'Binary star',
};

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** placeholder planets until Deep Sky has art of its own: the voyage's worlds in turn, the moon for the Heart */
const ARTS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'neptune'] as const;
export const stopArt = (stop: Pick<DeepSkyStop, 'weekday' | 'kind'>): string => (stop.kind === 'heart' ? 'moon' : ARTS[stop.weekday % ARTS.length]);

/** "Bright stars + No take-backs" */
export const twistNames = (twists: readonly Twist[]): string => twists.map(t => TWIST_COPY[t].name).join(' + ');

/** "Mon · Lyra-482 b “Cloudwake”" */
export const stopTitle = (stop: DeepSkyStop): string =>
  `${WEEKDAYS[stop.weekday]} · ${stop.name}${stop.nickname ? ` “${stop.nickname}”` : ''}`;

/** "Bright stars · 4 skies, 8–14 stars" */
export const stopDetail = (stop: DeepSkyStop): string =>
  `${twistNames(stop.twists)} · ${stop.skies === 1 ? 'one sky' : `${stop.skies} skies`}, ${starsText(stop)}`;

/** "12–16 stars" */
export const starsText = ({ stars: { min, max }, skies }: Pick<DeepSkyStop, 'stars' | 'skies'>): string =>
  min === max || skies === 1 ? `${max} stars` : `${min}–${max} stars`;

/** The week's twists for its legend, the headline first: the one that runs through the week, not the only one. */
export const weekTwists = (plan: Pick<DeepSkyWeek, 'headline' | 'stops'>): Twist[] =>
  [...new Set([plan.headline, ...plan.stops.flatMap(s => s.twists)])];
