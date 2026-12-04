/* What a Deep Sky week is called: the system, its planets and the Heart's three name ideas. Seeded, so the whole fleet
   reads the same names. */
import { nameIdeasFromSeed } from '../names';
import { pick, ri } from '../rng';
import type { Rng } from '../types';

const STEMS = ['Lyra', 'Vela', 'Draco', 'Carina', 'Cygnus', 'Lupus', 'Ara', 'Pyxis', 'Norma', 'Columba', 'Fornax', 'Hydra',
  'Corvus', 'Musca', 'Pavo', 'Tucana', 'Volans', 'Dorado', 'Cetus', 'Aquila', 'Lacerta', 'Sextans', 'Antlia', 'Caelum'];

const NICKNAMES = ['Cloudwake', 'Lantern', 'Cinder', 'Hollow', 'Tidewater', 'Glasswing', 'Ember', 'Driftmoor', 'Frostline',
  'Halcyon', 'Ashfall', 'Saffron', 'Quill', 'Wren', 'Gale', 'Pale Harbour', 'Rook', 'Thistle', 'Orrery', 'Vesper', 'Cobalt',
  'Moth', 'Sable', 'Twinfall', 'Kettle', 'Larkspur', 'Mirrormere', 'Brass', 'Juniper', 'Stillwater'];

/** "Lyra-482": a constellation and a catalogue number. */
export function systemName(rng: Rng): string {
  return `${pick(rng, STEMS)}-${2 + ri(rng, 998)}`;
}

/** `count` different planet nicknames for one week. */
export function planetNicknames(rng: Rng, count: number): string[] {
  const pool = [...NICKNAMES];
  return Array.from({ length: count }, () => pool.splice(ri(rng, pool.length), 1)[0]);
}

/** The three names the fleet votes on for a week's Heart (its own seed, so they never echo a night's ideas). */
export function heartNameIdeas(week: number): string[] {
  return nameIdeasFromSeed((Math.imul(week + 1, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0, 3, true);
}

/** The planets of a system are lettered b, c, d… as real exoplanets are (a is the star). */
export const PLANET_LETTERS = ['b', 'c', 'd', 'e', 'f', 'g'] as const;
