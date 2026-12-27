import { FALL_Y, RAGDOLL, PLATFORM, FIXED_DT } from './config';

/**
 * 2D ragdoll: 8 parça (kafa, gövde, 2 kol, 2 bacak, 2 ayak) + eklem.
 * Verlet benzeri sabit adım (1/60 sn) çözücü.
 */
export const HEAD = 0;
export const TORSO = 1;
export const ARM_L = 2;
export const ARM_R = 3;
export const LEG_L = 4;
export const LEG_R = 5;
export const FOOT_L = 6;
export const FOOT_R = 7;
export const PART_COUNT = 8;

export interface RagdollPoint {
  x: number;
  y: number;
  /** Önceki adımdaki konum (Verlet hızı için) */
  px: number;
  py: number;
}

export interface RagdollConstraint {
  a: number;
  b: number;
  /** Dinlenme uzunluğu (m) */
  rest: number;
  /** 0..1 arası sertlik */
  stiff: number;
}

export interface Ragdoll {
  pts: RagdollPoint[];
  constraints: RagdollConstraint[];
  /** Toparlanmaya kalan süre (sn) */
  recoverTimer: number;
  age: number;
  /** Toparlanma anında gövde zemine değiyor mu */
  grounded: boolean;
  /** Platformdan düşüp geçersiz oldu mu */
  fallen: boolean;
}

/** Ayakta duruş pozundan (x, y = ayak tabanı) parça ofsetleri. */
const REST_OFFSETS: Array<[number, number]> = [
  [0, 1.6], // kafa
  [0, 1.05], // gövde
  [-0.42, 0.78], // sol kol (el)
  [0.42, 0.78], // sağ kol (el)
  [-0.22, 0.5], // sol bacak (diz)
  [0.22, 0.5], // sağ bacak (diz)
  [-0.25, 0.0], // sol ayak
  [0.25, 0.0], // sağ ayak
];

function dist(a: RagdollPoint, b: RagdollPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const REST = REST_OFFSETS.map(([dx, dy]) => ({ x: dx, y: dy }));
const REST_LENGTHS: Array<[number, number, number]> = [
  [HEAD, TORSO, 1],
  [ARM_L, TORSO, 1],
  [ARM_R, TORSO, 1],
  [LEG_L, TORSO, 1],
  [LEG_R, TORSO, 1],
  [FOOT_L, LEG_L, 1],
  [FOOT_R, LEG_R, 1],
  [HEAD, LEG_L, 0.75],
  [HEAD, LEG_R, 0.75],
  [LEG_L, LEG_R, 0.75],
  [ARM_L, ARM_R, 0.7],
  [HEAD, ARM_L, 0.75],
  [HEAD, ARM_R, 0.75],
  [TORSO, FOOT_L, 0.7],
  [TORSO, FOOT_R, 0.7],
];

/**
 * Ayakta duran dövüşçünün pozundan ragdoll üretir ve hız uygular.
 * @param spin rad/s (pozitif = saatin tersi)
 */
export function createRagdoll(
  x: number,
  y: number,
  facing: number,
  vx: number,
  vy: number,
  spin: number,
  dt: number = FIXED_DT,
): Ragdoll {
  const pts: RagdollPoint[] = [];
  for (let i = 0; i < PART_COUNT; i++) {
    const ox = REST[i].x * facing;
    const oy = REST[i].y;
    const pxx = x + ox;
    const pyy = y + oy;
    // Dönmeden gelen hız: v = vx - spin * r.y , vy + spin * r.x
    const pvx = vx - spin * oy;
    const pvy = vy + spin * ox;
    pts.push({ x: pxx, y: pyy, px: pxx - pvx * dt, py: pyy - pvy * dt });
  }
  const constraints: RagdollConstraint[] = REST_LENGTHS.map(([a, b, stiff]) => ({
    a,
    b,
    rest: Math.hypot(REST[a].x - REST[b].x, REST[a].y - REST[b].y),
    stiff,
  }));
  return { pts, constraints, recoverTimer: RAGDOLL.recoverTime, age: 0, grounded: false, fallen: false };
}

/**
 * Ragdoll'u tek bir sabit adım (dt = 1/60) ilerletir.
 * Yerçekimi 22 m/s², zemin sürtünmesi 0.85, az esneme.
 */
export function stepRagdoll(r: Ragdoll, dt: number, halfWidth: number = PLATFORM.halfWidth): void {
  if (r.fallen) return;
  r.age += dt;
  const g = RAGDOLL.gravity;
  const damping = RAGDOLL.damping;
  const friction = RAGDOLL.friction;
  const top = PLATFORM.top;
  const dt2 = dt * dt;
  let contact = false;

  // 1) Verlet entegrasyonu
  for (let i = 0; i < PART_COUNT; i++) {
    const p = r.pts[i];
    const vx = (p.x - p.px) * damping;
    const vy = (p.y - p.py) * damping;
    p.px = p.x;
    p.py = p.y;
    const nx = p.x + vx;
    let ny = p.y + vy - g * dt2;

    // Platform üst yüzeyi (AABB): sadece üstten gelen parçalar tutunur
    const overPlatform = nx >= -halfWidth && nx <= halfWidth;
    if (overPlatform && ny <= top && p.y >= top - 0.02 && ny > top - RAGDOLL.halfThickness) {
      ny = top;
      contact = true;
    }
    p.x = nx;
    p.y = ny;
  }

  // 2) Eklem kısıtları (gevşek mesafe + sert mesafe)
  for (let it = 0; it < RAGDOLL.iterations; it++) {
    for (let c = 0; c < r.constraints.length; c++) {
      const k = r.constraints[c];
      const a = r.pts[k.a];
      const b = r.pts[k.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1e-6;
      // Gerekli toplam düzeltme (hedef - mevcut)
      const corr = (d - k.rest) * k.stiff;
      const ux = dx / d;
      const uy = dy / d;
      // gövde daha ağır: düzeltmenin çoğu hafif parçaya gider
      const wa = k.a === TORSO ? 0.35 : 0.5;
      const wb = k.b === TORSO ? 0.65 : 0.5;
      const wsum = wa + wb;
      a.x += ux * corr * (wa / wsum);
      a.y += uy * corr * (wa / wsum);
      b.x -= ux * corr * (wb / wsum);
      b.y -= uy * corr * (wb / wsum);
    }
    // 3) Zemin düzeltmesi (kısıt sonrası tekrar oturt)
    for (let i = 0; i < PART_COUNT; i++) {
      const p = r.pts[i];
      if (p.x >= -halfWidth && p.x <= halfWidth && p.y < top && p.y > top - RAGDOLL.halfThickness && p.py >= top - 0.02) {
        p.y = top;
      }
    }
  }

  // 4) Zemine değen ragdoll'un tamamına sürtünme uygula (yoksa gövde
  //    uzuvların üzerinde sonsuza kadar kayar). Toparlanma kontrolü de burada.
  r.recoverTimer -= dt;
  const torso = r.pts[TORSO];
  r.grounded = top - 0.2 <= torso.y && torso.y <= top + 0.8 && Math.abs(torso.x) <= halfWidth;
  if (contact || r.grounded) {
    for (let i = 0; i < PART_COUNT; i++) {
      const p = r.pts[i];
      const vx = p.x - p.px;
      p.px = p.x - vx * friction;
    }
  }
  if (torso.y < FALL_Y || Math.abs(torso.x) > halfWidth + 4) {
    r.fallen = true;
  }
}

/** Ragdoll'un gövdesinden ayakta duracağı x'i hesaplar. */
export function ragdollStandX(r: Ragdoll, halfWidth: number = PLATFORM.halfWidth): number | null {
  const torso = r.pts[TORSO];
  if (r.fallen) return null;
  if (Math.abs(torso.x) > halfWidth - 0.05) return null;
  // Yerde yatarken gövde ~0.5 m yükseklikte durur; havadaysa kalkamaz
  if (torso.y > 0.8) return null;
  return torso.x;
}

/** Sonraki adımda ayakta durmaya hazır mı? */
export function isRagdollRecovered(r: Ragdoll): boolean {
  return !r.fallen && r.recoverTimer <= 0;
}

/** İki nokta arası mesafe (test/teşhis için). */
export function constraintLength(r: Ragdoll, index: number): number {
  const k = r.constraints[index];
  return dist(r.pts[k.a], r.pts[k.b]);
}
