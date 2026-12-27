/** Oyunun tüm ayar sabitleri (SPEC: STICKMAN-DUEL-SPEC.md). */

export const FIXED_DT = 1 / 60;

export const PLATFORM = {
  halfWidth: 6,
  top: 0,
  thickness: 0.55,
} as const;

export const GRAVITY = 22;

export const MAX_HP = 100;
export const ROUND_TIME = 60;
export const GOLDEN_TIME = 20;
export const ROUNDS_TO_WIN = 3;
export const MAX_ROUNDS = 5;

export const MOVE_SPEED = 5.2;
export const JUMP_VELOCITY = 8.6;
export const GROUND_ACCEL = 60;
export const AIR_ACCEL = 32;

/** Vuruş öncesi kısa hazırlık (saniye). Bu sırada karakter sarı yanar. */
export const WINDUP_TIME = 0.12;
/** Zıplayıp havadayken vurursan kafaya vurmuş olursun: ekstra savrulma. */
export const HEADSHOT_MULT = 1.4;

export const HITSTOP_TIME = 0.08;
export const SLOWMO_TIME = 0.3;
export const SLOWMO_SCALE = 0.25;

/** Platform üst yüzeyinden bu kadar aşağı düşen kaybeder. */
export const FALL_Y = -2.6;

export const RAGDOLL = {
  gravity: 22,
  friction: 0.85,
  recoverTime: 0.9,
  iterations: 8,
  damping: 0.995,
  halfThickness: 0.7,
} as const;

export const WEAPON_DROP_INTERVAL = 12;
export const WEAPON_LIFETIME = 6;
export const PICKUP_RADIUS = 0.85;

export const INTRO_TIME = 0.9;
export const ROUND_END_TIME = 1.9;

export const START_POSITIONS: [number, number] = [-1.5, 1.5];

export const PLAYER_COLORS = {
  p1: 0x22d3ee,
  p2: 0xf43f5e,
  body: 0x2a2e33,
} as const;
