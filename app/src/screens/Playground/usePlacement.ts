import { useState } from 'react';
import type { Level } from '../../domain/types';
import { togglePlaced } from './play';

const NONE: number[] = [];

/** The cats placed while play-testing, shared by both views. Anything placed
    belongs to one generated level: a new `levelKey` starts from an empty board. `level`: only needed when it
    may have twin stars, which light together. */
export function usePlacement(levelKey: string, level?: Level | null) {
  const [state, setState] = useState({ key: levelKey, placed: NONE });
  const placed = state.key === levelKey ? state.placed : NONE;
  return {
    placed,
    toggle: (node: number) => setState(s => ({ key: levelKey, placed: togglePlaced(s.key === levelKey ? s.placed : NONE, node, level ?? {}) })),
    clear: () => setState({ key: levelKey, placed: NONE }),
  };
}
