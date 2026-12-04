import { describe, expect, it } from 'vitest';
import { nameIdeasFromSeed } from './names';

describe('nameIdeasFromSeed', () => {
  it('is the same for the same seed, and different names', () => {
    const ideas = nameIdeasFromSeed(42, 3);
    expect(nameIdeasFromSeed(42, 3)).toEqual(ideas);
    expect(new Set(ideas).size).toBe(3);
  });
  it('with distinctWords, no two ideas share a word', () => {
    for (let seed = 0; seed < 200; seed++) {
      const words = nameIdeasFromSeed(seed, 3, true).map(n => { const i = n.lastIndexOf(' '); return [n.slice(0, i), n.slice(i + 1)]; });
      expect(new Set(words.map(w => w[0])).size).toBe(3);
      expect(new Set(words.map(w => w[1])).size).toBe(3);
    }
  });
});
