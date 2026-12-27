import { WINDUP_TIME } from './config';

export type WeaponId = 'punch' | 'sword' | 'hammer';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  /** Vuruş başına hasar */
  damage: number;
  /** Menzil (m), karakter merkezleri arası yatay mesafe */
  range: number;
  /** İki saldırı başlangıcı arası en az süre (sn) */
  cooldown: number;
  /** Vuruş öncesi hazırlık (sn) */
  windup: number;
  /** Yatay savurma hızı (m/s) */
  knockback: number;
  /** Dikey savurma hızı (m/s) */
  knockUp: number;
  /** Ragdoll'a verilen dönme (rad/s) */
  spin: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  punch: {
    id: 'punch',
    name: 'Yumruk',
    damage: 35,
    range: 1.2,
    cooldown: 0.45,
    windup: WINDUP_TIME,
    knockback: 9,
    knockUp: 5.6,
    spin: 4,
  },
  sword: {
    id: 'sword',
    name: 'Kılıç',
    damage: 55,
    range: 1.9,
    cooldown: 0.55,
    windup: WINDUP_TIME,
    knockback: 11,
    knockUp: 6.4,
    spin: 6,
  },
  hammer: {
    id: 'hammer',
    name: 'Balyoz',
    damage: 100,
    range: 1.5,
    cooldown: 0.9,
    windup: WINDUP_TIME,
    knockback: 19,
    knockUp: 10.5,
    spin: 10,
  },
};

/** Havadan düşen kutu silahı: sırayla Kılıç, Balyoz. */
export const DROP_ORDER: Array<'sword' | 'hammer'> = ['sword', 'hammer'];

/**
 * Menzil testi: saldıran `facing` yönüne bakar, hedef önünde ve
 * `range` içinde mi? Dikey fark en fazla 1.25 m olabilir.
 */
export function inAttackRange(
  attackerX: number,
  attackerY: number,
  facing: number,
  weapon: WeaponId,
  targetX: number,
  targetY: number,
): boolean {
  const dx = (targetX - attackerX) * facing;
  if (dx < 0) return false;
  if (dx > WEAPONS[weapon].range) return false;
  return Math.abs(targetY - attackerY) <= 1.25;
}
