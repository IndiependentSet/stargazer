/* A year (or any run) of Deep Sky weeks as the planner would make them: each week's system, star, the twists of each
 * day and how many different weeks turned up.
 *
 *   npx tsx tools/preview-deep-sky.ts [--from <week>] [--weeks 52] [--twists clouds,bright,noUndo,prelit]
 *
 * --from defaults to the current week; --twists defaults to the ones the game can build (READY_TWISTS).
 * Read-only. Not type-checked by `npm run check` (it lives outside src/); keep it small.
 */
import { dayNumber, weekNumber } from '../src/domain/calendar';
import { planWeeks, READY_TWISTS, signature, type Twist } from '../src/domain/deepSky';

const arg = (name: string) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const from = Number(arg('--from') ?? weekNumber(dayNumber()));
const count = Number(arg('--weeks') ?? 52);
const twists = (arg('--twists')?.split(',') as Twist[] | undefined) ?? [...READY_TWISTS];

const weeks = planWeeks(from, count, { twists });
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
for (const w of weeks) {
  console.log(`\nWeek ${w.week} (day ${w.firstDay}) · ${w.system} · ${w.star} · Heart ideas: ${w.heartNames.join(' / ')}`);
  for (const s of w.stops)
    console.log(`  ${DAYS[s.weekday]}  ${s.name.padEnd(22)} ${(s.nickname ?? '').padEnd(13)} ${s.twists.join(' + ').padEnd(28)} ${s.skies} × ${s.stars.min}–${s.stars.max}${s.free ? '  (free)' : ''}`);
}
const sigs = new Set(weeks.map(signature));
const heads = weeks.map(w => w.headline);
const repeatsHead = heads.filter((h, i) => i > 0 && h === heads[i - 1]).length;
console.log(`\n${weeks.length} weeks, ${sigs.size} different twist plans, ${new Set(weeks.map(w => w.system)).size} system names, headline repeated ${repeatsHead}×`);
