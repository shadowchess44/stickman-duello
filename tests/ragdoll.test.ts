import { describe, it, expect } from 'vitest';
import { createRagdoll, stepRagdoll } from '../src/game/ragdoll';

function run(r: any, n: number) {
  for (let i = 0; i < n; i++) stepRagdoll(r, 1 / 60);
}

describe('ragdoll', () => {
  it('recovers within 1s', () => {
    const r = createRagdoll(0, 0, 1, 5, 4, 3);
    run(r, 60);
    expect(r.fallen).toBe(false);
  });

  it('stops sliding (friction)', () => {
    const r = createRagdoll(0, 0, 1, 6, 0, 0);
    // slide distance over 0.5s
    const x0 = r.pts[1].x;
    run(r, 30);
    const x1 = r.pts[1].x;
    const slide = Math.abs(x1 - x0);
    expect(slide).toBeLessThan(0.08);
  });

  it('falls off platform', () => {
    const r = createRagdoll(5.9, 0, 1, 8, 0, 0);
    run(r, 90);
    expect(r.fallen).toBe(true);
  });
});
