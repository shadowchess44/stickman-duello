import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { makeInput } from './helpers';

function runSteps(w: World, n: number, p1: any = { move: 0, jump: false, attack: false }, p2: any = { move: 0, jump: false, attack: false }) {
  for (let i = 0; i < n; i++) w.step(1 / 60, p1, p2);
}

describe('combat', () => {
  it('punch damages opponent in range', () => {
    const w = new World({ mode: 'pvp', seed: 2 });
    w.resetMatch();
    // skip intro
    runSteps(w, 60);
    const f0 = w.fighters[0];
    const f1 = w.fighters[1];
    // move p1 close to p2
    f0.x = f1.x - 1.0;
    f0.facing = 1;
    const hpBefore = f1.hp;
    // attack
    w.step(1 / 60, makeInput(0, false, true), makeInput(0, false, false));
    // windup 0.12 -> need ~8 steps
    runSteps(w, 10, makeInput(0, false, false), makeInput(0, false, false));
    expect(f1.hp).toBeLessThan(hpBefore);
  });

  it('out of range no hit', () => {
    const w = new World({ mode: 'pvp', seed: 2 });
    w.resetMatch();
    runSteps(w, 60);
    const f0 = w.fighters[0];
    const f1 = w.fighters[1];
    f0.x = -5;
    f1.x = 5;
    const hpBefore = f1.hp;
    w.step(1 / 60, makeInput(0, false, true), makeInput(0, false, false));
    runSteps(w, 10);
    expect(f1.hp).toBe(hpBefore);
  });
});
