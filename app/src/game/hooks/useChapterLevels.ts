import { useEffect, useRef, useState } from 'react';
import { chapterSize, type Chapter } from '../../domain/campaign';
import type { Level } from '../../domain/types';
import { levelSource } from '../../services/levels';
import type { LevelSource } from '../../services/levels';
import { logger } from '../../services/logger';
import { isLocked } from '../../services/result';

/** `locked[i]`: the server says level i has to be bought; its level stays null. */
export interface ChapterLevels { levels: (Level | null)[]; locked: boolean[] }
interface Loaded extends ChapterLevels { chapter: number }

const blank = (chapter: Chapter): Loaded => {
  const size = chapterSize(chapter);
  return { chapter: chapter.index, levels: Array(size).fill(null), locked: Array(size).fill(false) };
};
const at = <T,>(list: readonly T[], i: number, v: T): T[] => list.map((x, j) => (j === i ? v : x));

/* Every level of a chapter, `null` until the source has answered for it. Each
   request is its own; an answer that lands after the chapter has changed or
   the screen has gone is dropped. When `paid` turns true (the voyage has been bought) the levels still missing are asked
   for again; the ones already here stay the same objects, so the board under the player doesn't move. */
export function useChapterLevels(chapter: Chapter, source: LevelSource = levelSource, paid = false): ChapterLevels {
  const [loaded, setLoaded] = useState<Loaded>({ chapter: -1, levels: [], locked: [] });

  const here = useRef(new Set<number>());

  useEffect(() => {
    let live = true;
    const size = chapterSize(chapter);
    for (let i = 0; i < size; i++) {
      if (here.current.has(chapter.from + i)) continue;
      source.getLevel({ mode: 'campaign', levelNo: chapter.from + i }).then(r => {
        if (!live) return;
        if (r.ok) here.current.add(chapter.from + i);
        const locked = isLocked(r);
        if (!r.ok && !locked) return logger.error('campaign level ' + (chapter.from + i), r.error);
        setLoaded(prev => {
          const now = prev.chapter === chapter.index ? prev : blank(chapter);
          return r.ok ? { ...now, levels: at(now.levels, i, r.data), locked: at(now.locked, i, false) } : { ...now, locked: at(now.locked, i, true) };
        });
      });
    }
    return () => { live = false; };
  }, [chapter, source, paid]);

  return loaded.chapter === chapter.index ? loaded : blank(chapter);
}
