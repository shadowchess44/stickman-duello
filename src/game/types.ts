/** Ortak tipler. */

export interface InputState {
  /** -1 sol, 0 dur, 1 sağ */
  move: -1 | 0 | 1;
  /** Bu adımda zıplama basıldı mı (kenar tetiklemeli) */
  jump: boolean;
  /** Bu adımda vurma basıldı mı (kenar tetiklemeli) */
  attack: boolean;
}

export const NEUTRAL_INPUT: InputState = { move: 0, jump: false, attack: false };

export function makeInput(move: number = 0, jump = false, attack = false): InputState {
  return { move: move < 0 ? -1 : move > 0 ? 1 : 0, jump, attack };
}
