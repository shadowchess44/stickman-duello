import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { makeInput } from './helpers';

function runSteps(w: World, n: number) {
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('match', () => {
  it('intro then round', () => {
    const w = new World({ mode: 'bot', seed: 1 });
    w.resetMatch();
    expect(w.match.phase).toBe('intro');
    runSteps(w, 60);
    expect(w.match.phase).toBe('round');
  });

  it('timeout resolves by hp', () => {
    const w = new World({ mode: 'pvp', seed: 1 });
    w.resetMatch();
    runSteps(w, 60);
    w.fighters[0].hp = 80;
    w.fighters[1].hp = 50;
    // force time left small
    w.match.timeLeft = 0.01;
    w.step(1 / 60);
    expect(w.match.roundWinner).toBe(1);
  });

  it('golden round after draw', () => {
    const w = new World({ mode: 'pvp', seed: 1 });
    w.resetMatch();
    runSteps(w, 60);
    // draw by both falling
    w.fighters[0].out = true;
    w.fighters[1].out = true;
    w.step(1 / 60);
    expect(w.match.lastRoundDraw).toBe(true);
  });
});
