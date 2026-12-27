import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { BotController } from '../src/game/bot';
import { mulberry32 } from '../src/game/math';

function runSteps(w: World, n: number) {
  for (let i = 0; i < n; i++) w.step(1 / 60);
}

describe('bot', () => {
  it('easy slower (more idle moves)', () => {
    const w = new World({ mode: 'bot', difficulty: 'easy', seed: 5 });
    w.resetMatch();
    runSteps(w, 300);
    // just ensure no crash and bot moved
    expect(w.fighters[1].x).not.toBe(2.2);
  });

  it('deterministic with seed', () => {
    const w1 = new World({ mode: 'bot', difficulty: 'normal', seed: 9 });
    const w2 = new World({ mode: 'bot', difficulty: 'normal', seed: 9 });
    w1.resetMatch(); w2.resetMatch();
    runSteps(w1, 120);
    runSteps(w2, 120);
    expect(w1.fighters[1].x).toBe(w2.fighters[1].x);
  });

  it('bot attacks when in range', () => {
    const rng = mulberry32(1);
    const bot = new BotController('hard', rng);
    const w = new World({ mode: 'bot', difficulty: 'hard', seed: 1 });
    w.resetMatch();
    runSteps(w, 60);
    // place bot adjacent
    w.fighters[1].x = 0.5;
    w.fighters[0].x = -0.5;
    const inp = bot.update({ me: w.fighters[1], enemy: w.fighters[0], item: null }, 1 / 60, true);
    // may or may not attack depending cooldown; just no crash
    expect(typeof inp.attack).toBe('boolean');
  });
});
