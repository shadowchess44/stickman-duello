import {
  AIR_ACCEL,
  FALL_Y,
  GRAVITY,
  GROUND_ACCEL,
  JUMP_VELOCITY,
  MAX_HP,
  MOVE_SPEED,
  PLATFORM,
  WEAPON_LIFETIME,
} from './config';
import { approach } from './math';
import type { Ragdoll } from './ragdoll';
import type { InputState } from './types';
import { WEAPONS, type WeaponId } from './weapons';

export type AttackPhase = 'idle' | 'windup';

export interface Fighter {
  id: number;
  x: number;
  y: number;
  /** Önceki sabit adımdaki konum (render interpolasyonu için) */
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  hp: number;
  weapon: WeaponId;
  /** Elindeki silahın kalan ömrü (sn); yumruk için 0 */
  weaponTimer: number;
  /** Sonraki saldırıya kalan süre (sn) */
  cooldown: number;
  phase: AttackPhase;
  /** Hazırlıkta kalan süre (sn) */
  windup: number;
  /** Hazırlık toplam süresi (animasyon oranı için) */
  windupTotal: number;
  /** Vuruş animasyonu sayacı (sn) */
  swingAnim: number;
  /** Dokunulmazlık (sn): ragdoll'dan kalkınca kısa süre vurulamaz */
  invuln: number;
  hurtFlash: number;
  ragdoll: Ragdoll | null;
  /** Platformdan düştü */
  out: boolean;
  /** Canı bitti */
  ko: boolean;
  moving: boolean;
  walkTime: number;
  lastHitDir: number;
}

export interface StepResult {
  struck: boolean;
  startedWindup: boolean;
  jumped: boolean;
  landed: boolean;
  fell: boolean;
  weaponExpired: boolean;
}

const NO_RESULT: StepResult = {
  struck: false,
  startedWindup: false,
  jumped: false,
  landed: false,
  fell: false,
  weaponExpired: false,
};

export function createFighter(id: number, x: number, facing: 1 | -1): Fighter {
  return {
    id,
    x,
    y: 0,
    prevX: x,
    prevY: 0,
    vx: 0,
    vy: 0,
    facing,
    onGround: true,
    hp: MAX_HP,
    weapon: 'punch',
    weaponTimer: 0,
    cooldown: 0,
    phase: 'idle',
    windup: 0,
    windupTotal: 1,
    swingAnim: 0,
    invuln: 0,
    hurtFlash: 0,
    ragdoll: null,
    out: false,
    ko: false,
    moving: false,
    walkTime: 0,
    lastHitDir: 0,
  };
}

export function resetFighter(f: Fighter, x: number, facing: 1 | -1): void {
  f.x = x;
  f.y = 0;
  f.prevX = x;
  f.prevY = 0;
  f.vx = 0;
  f.vy = 0;
  f.facing = facing;
  f.onGround = true;
  f.hp = MAX_HP;
  f.weapon = 'punch';
  f.weaponTimer = 0;
  f.cooldown = 0;
  f.phase = 'idle';
  f.windup = 0;
  f.windupTotal = 1;
  f.swingAnim = 0;
  f.invuln = 0;
  f.hurtFlash = 0;
  f.ragdoll = null;
  f.out = false;
  f.ko = false;
  f.moving = false;
  f.walkTime = 0;
  f.lastHitDir = 0;
}

export function giveWeapon(f: Fighter, weapon: WeaponId, lifetime: number = WEAPON_LIFETIME): void {
  f.weapon = weapon;
  f.weaponTimer = weapon === 'punch' ? 0 : lifetime;
}

/**
 * Dövüşçüyü tek bir sabit adımda (dt) ilerletir: hareket, zıplama,
 * yerçekimi, platform çarpışması ve saldırı zamanlaması.
 * Vuruşun isabet kontrolü çağıran tarafta (World) yapılır.
 */
export function stepFighter(f: Fighter, input: InputState, dt: number, active: boolean): StepResult {
  const res: StepResult = { ...NO_RESULT };
  f.prevX = f.x;
  f.prevY = f.y;

  // ---- Zamanlayıcılar ----
  if (f.invuln > 0) f.invuln = Math.max(0, f.invuln - dt);
  if (f.hurtFlash > 0) f.hurtFlash = Math.max(0, f.hurtFlash - dt);
  if (f.swingAnim > 0) f.swingAnim = Math.max(0, f.swingAnim - dt);
  if (f.cooldown > 0) f.cooldown = Math.max(0, f.cooldown - dt);
  if (f.weapon !== 'punch') {
    f.weaponTimer -= dt;
    if (f.weaponTimer <= 0) {
      f.weaponTimer = 0;
      f.weapon = 'punch';
      f.phase = 'idle';
      f.windup = 0;
      res.weaponExpired = true;
    }
  }

  // ---- Hazırlık (windup): 0.12 sn sonra vuruş gerçekleşir ----
  if (f.phase === 'windup') {
    f.windup -= dt;
    if (f.windup <= 0) {
      f.windup = 0;
      f.phase = 'idle';
      f.swingAnim = 0.28;
      res.struck = true;
    }
  }

  const canAct = active && !f.out && !f.ko;

  // ---- Yatay hareket ----
  const slow = f.phase === 'windup' ? 0.25 : 1;
  const wantVx = canAct ? input.move * MOVE_SPEED * slow : 0;
  f.vx = approach(f.vx, wantVx, (f.onGround ? GROUND_ACCEL : AIR_ACCEL) * dt);

  // Yön: hazırlık sırasında dönülemez, hareket ederken dönülür
  if (canAct && input.move !== 0 && f.phase === 'idle') {
    f.facing = input.move > 0 ? 1 : -1;
  }

  // ---- Zıplama ----
  if (canAct && input.jump && f.onGround && f.phase === 'idle') {
    f.vy = JUMP_VELOCITY;
    f.onGround = false;
    res.jumped = true;
  }

  // ---- Saldırı başlat ----
  if (canAct && input.attack && f.phase === 'idle' && f.cooldown <= 0) {
    const def = WEAPONS[f.weapon];
    f.phase = 'windup';
    f.windup = def.windup;
    f.windupTotal = def.windup;
    f.cooldown = def.cooldown;
    res.startedWindup = true;
  }

  // ---- Yerçekimi ve konum ----
  if (!f.onGround || f.vy !== 0) f.vy -= GRAVITY * dt;
  f.x += f.vx * dt;
  f.y += f.vy * dt;

  // ---- Platform (tek yönlü üst yüzey) ----
  const overPlatform = Math.abs(f.x) <= PLATFORM.halfWidth;
  if (overPlatform && f.y <= PLATFORM.top) {
    if (!f.onGround && f.vy < -4) res.landed = true;
    f.y = PLATFORM.top;
    f.vy = 0;
    f.onGround = true;
  } else {
    f.onGround = false;
  }

  // ---- Düşme ----
  if (f.y < FALL_Y) {
    res.fell = true;
    f.onGround = false;
  }

  // Yürüme animasyonu sayacı
  f.moving = canAct && Math.abs(f.vx) > 0.3 && f.onGround;
  if (f.moving) f.walkTime += dt * Math.min(1.4, Math.abs(f.vx) / MOVE_SPEED + 0.35);

  return res;
}
