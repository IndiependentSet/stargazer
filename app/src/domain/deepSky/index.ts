/* Deep Sky: a new star system every week, a planet a day, the Heart on Sunday. The week's plan (week.ts)
   and what to build for each stop (levels.ts). */
export { TWISTS, TWIST_IDS, READY_TWISTS, isMain, mainsPair, combines, starCap, type Twist, type TwistInfo, type TwistKind } from './twists';
export { heartNameIdeas, PLANET_LETTERS } from './names';
export {
  DAY_SHAPES, HEART_TWISTS, MIN_STARS, STAR_KINDS, planWeek, planWeeks, previewWeek, signature,
  type DeepSkyStop, type DeepSkyWeek, type PlanOptions, type StarKind, type StarRange,
} from './week';
export { PRELIT_SHARE, SKY_TRIES, TWIST_SHARE, skyRequest, skySeed, skySizes, withStopRules } from './levels';
