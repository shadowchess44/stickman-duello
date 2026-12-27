import { GOLDEN_TIME, INTRO_TIME, ROUNDS_TO_WIN, ROUND_TIME } from './config';

export type MatchPhase = 'intro' | 'round' | 'roundEnd' | 'matchEnd';

export interface MatchState {
  phase: MatchPhase;
  /** 1'den başlayan raunt numarası */
  round: number;
  golden: boolean;
  timeLeft: number;
  /** [oyuncu1, oyuncu2] kazanılan raunt sayısı */
  wins: [number, number];
  roundWinner: 0 | 1 | null;
  matchWinner: 0 | 1 | null;
  phaseTimer: number;
  /** Son raunt berabere bitti mi (sonraki raunt altın raunt olur) */
  lastRoundDraw: boolean;
}

export function createMatch(): MatchState {
  return {
    phase: 'intro',
    round: 1,
    golden: false,
    timeLeft: ROUND_TIME,
    wins: [0, 0],
    roundWinner: null,
    matchWinner: null,
    phaseTimer: INTRO_TIME,
    lastRoundDraw: false,
  };
}

export function roundDuration(golden: boolean): number {
  return golden ? GOLDEN_TIME : ROUND_TIME;
}

/** Süre bitince daha çok canı olan raundu alır; eşitse berabere. */
export function resolveTimeout(hpA: number, hpB: number): 0 | 1 | null {
  if (hpA > hpB) return 0;
  if (hpB > hpA) return 1;
  return null;
}

/** Raunt sonucunu işler: puan, beraberlik ve maç galibi. */
export function registerRoundResult(m: MatchState, winner: 0 | 1 | null): void {
  m.roundWinner = winner;
  if (winner === null) {
    m.lastRoundDraw = true;
    return;
  }
  m.lastRoundDraw = false;
  m.wins[winner] += 1;
  if (m.wins[winner] >= ROUNDS_TO_WIN) m.matchWinner = winner;
}

/** Bir sonraki raundu hazırlar. Beraberlikten sonra altın raunt (20 sn) gelir. */
export function prepareNextRound(m: MatchState): void {
  m.round += 1;
  m.golden = m.lastRoundDraw;
  m.timeLeft = roundDuration(m.golden);
  m.roundWinner = null;
  m.lastRoundDraw = false;
  m.phase = 'intro';
  m.phaseTimer = INTRO_TIME;
}
