import { describe, expect, it } from 'vitest';
import { lightable, playStatus, togglePlaced } from './play';

/* a path 0-1-2-3: par 2 */
const lv = { edges: [[0, 1], [1, 2], [2, 3]] as [number, number][], k: 2 };

describe('play', () => {
  it('hires and recalls', () => {
    expect(togglePlaced([], 1)).toEqual([1]);
    expect(togglePlaced([1, 2], 1)).toEqual([2]);
    const twins = { twist: { clouds: [], bright: [], twins: [[0, 3]] as [number, number][] } };
    expect(togglePlaced([1], 3, twins)).toEqual([1, 3, 0]);
    expect(togglePlaced([0, 1, 3], 0, twins)).toEqual([1]);
  });

  it('counts open paths until the board is cleared', () => {
    expect(playStatus(lv, [])).toMatchObject({ used: 0, open: 3, cleared: false });
    expect(playStatus(lv, [1])).toMatchObject({ open: 1, cleared: false });
    expect(playStatus(lv, [1, 2])).toMatchObject({ open: 0, cleared: true, overPar: 0 });
    expect(playStatus(lv, [0, 1, 2])).toMatchObject({ cleared: true, overPar: 1 });
  });
});

describe('play with Deep Sky twists', () => {
  /* 0 - 1 - 2 - 3, star 0 clouded (so 1 must be lit), star 3 bright: the answer is 1 and 2, par 2 */
  const twisted = { ...lv, k: 2, twist: { clouds: [0], bright: [3] } };
  it('counts what the lit stars cost against par', () => {
    expect(playStatus(twisted, [1])).toMatchObject({ used: 1, open: 1, cleared: false });
    expect(playStatus(twisted, [1, 2])).toMatchObject({ used: 2, par: 2, costed: true, cleared: true, overPar: 0 });
    expect(playStatus(twisted, [1, 3])).toMatchObject({ used: 3, cleared: true, overPar: 1 });
    expect(playStatus(lv, [1, 2]).costed).toBe(false);
  });
  it('a clouded star can’t be lit', () => {
    expect(lightable(twisted, 0)).toBe(false);
    expect(lightable(twisted, 2)).toBe(true);
  });
});
