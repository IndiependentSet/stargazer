/* Seeded names a player can pick from: the same ones for everyone who sees the same seed. Pure. */
import { rngFromSeed } from './rng';

const FIRST = ['The Crooked', 'Little', 'The Long', 'The Sleeping', 'Two', 'The Lost', 'Ada’s', 'The Silver', 'The Restless', 'Old', 'The Northern', 'The Hidden'];
const LAST = ['Kite', 'Heron', 'Ladder', 'Lantern', 'Fox', 'Sail', 'Teapot', 'Harp', 'Lighthouse', 'Comet', 'Anchor', 'Owl', 'Bridge', 'Crown'];

/** `count` different names, the same for everyone with the same seed. With `distinctWords`, no two share either word
    (for a vote, where "Old Fox" against "Little Fox" is hardly a choice); `count` must then stay ≤ 12. */
export function nameIdeasFromSeed(seed: number, count = 3, distinctWords = false): string[] {
  const r = rngFromSeed(seed);
  const out: string[] = [], firsts: string[] = [], lasts: string[] = [];
  while (out.length < count) {
    const first = FIRST[Math.floor(r() * FIRST.length)], last = LAST[Math.floor(r() * LAST.length)];
    const name = first + ' ' + last;
    if (out.includes(name) || (distinctWords && (firsts.includes(first) || lasts.includes(last)))) continue;
    out.push(name); firsts.push(first); lasts.push(last);
  }
  return out;
}
