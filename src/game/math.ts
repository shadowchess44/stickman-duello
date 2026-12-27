/** Küçük matematik yardımcıları (saf, test edilebilir). */

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Kare hızından bağımsız yumuşatma (damping). */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Değeri en fazla `maxDelta` kadar hedefe yaklaştırır. */
export const approach = (value: number, target: number, maxDelta: number): number => {
  if (value < target) return Math.min(value + maxDelta, target);
  if (value > target) return Math.max(value - maxDelta, target);
  return target;
};

export const sign = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** Tekrarlanabilir sözde rastgele sayı üreteci (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const roundTo = (v: number, step: number): number => Math.round(v / step) * step;
