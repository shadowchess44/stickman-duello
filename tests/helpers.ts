import { World } from '../src/game/world';
import type { InputState } from '../src/game/types';
import { makeInput } from '../src/game/types';

export function makeWorld(seed = 1, mode: 'bot' | 'pvp' = 'bot', diff: any = 'normal') {
  return new World({ mode, difficulty: diff, seed });
}

export { makeInput };
export type { InputState };
