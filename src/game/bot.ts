import { PLATFORM } from './config';
import { clamp } from './math';
import type { Fighter } from './fighter';
import { makeInput, type InputState } from './types';
import { WEAPONS } from './weapons';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface BotProfile {
  /** Kararlar arası tepki süresi (sn). Kolay: 0.9 sn */
  reaction: number;
  /** Aynı kararda saldırıyı ıskalama / boşa savurma olasılığı */
  missChance: number;
  /** Hareket hızı çarpanı (0..1) */
  speedMul: number;
  /** Platform kenarından kaç metre uzakta durmaya başlar */
  edgeMargin: number;
  /** Rakip hazırlık yaparken zıplayıp kaçma olasılığı */
  jumpDodge: number;
  /** Yerdeki silaha yönelme olasılığı */
  itemSense: number;
}

export const BOT_PROFILES: Record<Difficulty, BotProfile> = {
  easy: { reaction: 0.9, missChance: 0.3, speedMul: 0.72, edgeMargin: 0.3, jumpDodge: 0, itemSense: 0.3 },
  normal: { reaction: 0.4, missChance: 0.1, speedMul: 0.9, edgeMargin: 0.9, jumpDodge: 0.25, itemSense: 0.8 },
  hard: { reaction: 0.12, missChance: 0, speedMul: 1.0, edgeMargin: 1.4, jumpDodge: 0.6, itemSense: 1 },
};

export interface BotWorldView {
  me: Fighter;
  enemy: Fighter;
  item: { x: number; state: 'crate' | 'item' } | null;
}

export interface BotDecision {
  move: -1 | 0 | 1;
  attack: boolean;
  jump: boolean;
}

/**
 * Bot beyni: her `reaction` saniyede bir karar verir (saldırı, zıplama, hedef).
 * Yürüme her adımda hedefe göre düzeltilir: menzile varınca durur, kenardan döner.
 * Deterministik çalışması için rastgelelik dışarıdan (rng) verilir.
 */
export class BotController {
  readonly profile: BotProfile;
  private timer = 0;
  private move: -1 | 0 | 1 = 0;
  private targetX = 0;

  constructor(
    public readonly difficulty: Difficulty,
    private readonly rng: () => number,
  ) {
    this.profile = BOT_PROFILES[difficulty];
  }

  reset(): void {
    this.timer = 0;
    this.move = 0;
    this.targetX = 0;
  }

  /** Her sabit adımda çağrılır. */
  update(view: BotWorldView, dt: number, roundActive: boolean): InputState {
    const me = view.me;
    if (!roundActive) {
      this.move = 0;
      return makeInput(0, false, false);
    }

    this.timer -= dt;
    let attack = false;
    let jump = false;
    if (this.timer <= 0) {
      this.timer = this.profile.reaction;
      const d = this.decide(view);
      this.move = d.move;
      attack = d.attack;
      jump = d.jump;
    }

    // ---- Her adımda geçerli güvenlik ve varış düzeltmeleri ----
    if (me.out || me.ko || me.ragdoll) {
      this.move = 0;
      attack = false;
      jump = false;
    } else {
      const half = PLATFORM.halfWidth;
      const limit = half - Math.max(this.profile.edgeMargin, 0.35);
      if (me.x > limit) {
        // Kenara çok yakın: tepki beklemeden merkeze dön
        this.move = -1;
        this.targetX = me.x - 1.5;
      } else if (me.x < -limit) {
        this.move = 1;
        this.targetX = me.x + 1.5;
      } else if (this.move !== 0) {
        // Hedef konuma ulaşınca dur (rakip/kenar dışına yürüyüp taşma)
        const remaining = (this.targetX - me.x) * this.move;
        if (remaining <= 0.06) this.move = 0;
      }
    }

    return makeInput(this.move, jump, attack);
  }

  /** Tek karar üretir ve yürünecek hedefi (targetX) belirler. */
  decide(view: BotWorldView): BotDecision {
    const { me, enemy, item } = view;
    const P = this.profile;
    const half = PLATFORM.halfWidth;
    this.targetX = me.x;

    if (me.out || me.ko || me.ragdoll) return { move: 0, attack: false, jump: false };

    const centerDir: -1 | 0 | 1 = me.x > 0.2 ? -1 : me.x < -0.2 ? 1 : 0;
    if (enemy.out || enemy.ko) {
      this.targetX = 0;
      return { move: centerDir, attack: false, jump: false };
    }

    const w = WEAPONS[me.weapon];
    const dxE = enemy.x - me.x;
    const dirE: -1 | 1 = dxE >= 0 ? 1 : -1;
    const distE = Math.abs(dxE);
    // Kenardan güvenli uzaklık: hedef noktalar platform içinde kalır
    const lim = half - Math.max(P.edgeMargin, 0.5);

    // Rakip yerdeyse (toparlanıyor): platformun iç tarafında, biraz uzakta bekle
    if (enemy.ragdoll || enemy.invuln > 0) {
      const spot = clamp(enemy.x - dirE * 1.8, -(half - 1.3), half - 1.3);
      this.targetX = spot;
      const move = targetXMove(me.x, spot);
      return { move: this.slow(move), attack: false, jump: false };
    }

    let move: -1 | 0 | 1 = 0;
    let attack = false;
    let jump = false;

    // 1) Kenar güvenliği: sınırı geçtiyse merkeze dön
    const limit = half - P.edgeMargin;
    let edgeMove: -1 | 0 | 1 = 0;
    if (me.x > limit) edgeMove = -1;
    else if (me.x < -limit) edgeMove = 1;

    // 2) Yerdeki silaha ilgi
    const wantsItem = !!item && item.state === 'item' && me.weapon === 'punch' && this.rng() < P.itemSense;
    const itemDist = item ? Math.abs(item.x - me.x) : 99;

    if (wantsItem && item && (distE > w.range || itemDist < 0.5)) {
      this.targetX = clamp(item.x, -lim, lim);
      move = targetXMove(me.x, this.targetX);
    } else {
      // 3) Rakibe yaklaş ya da menzilde bekle
      const want = w.range * 0.9;
      if (distE > want + 0.05) {
        this.targetX = clamp(enemy.x - dirE * want, -lim, lim);
        move = targetXMove(me.x, this.targetX);
        if (move === 0) move = dirE;
      } else {
        move = 0;
      }
    }

    // 4) Saldırı zamanlaması
    // Zor bot rakibin hızını tahmin eder; Kolay hiç tahmin etmez.
    const lookahead = w.windup + (this.difficulty === 'hard' ? 0.05 : 0.02);
    const enemyVx = this.difficulty === 'easy' ? 0 : enemy.vx * (this.difficulty === 'hard' ? 1 : 0.4);
    const predX = enemy.x + enemyVx * lookahead;
    const predDist = Math.abs(predX - me.x);
    const sameLevel = Math.abs(enemy.y - me.y) <= 1.05;
    const ready = me.cooldown <= 0.02 && me.phase === 'idle';
    const facingOk = me.facing === dirE || move === dirE || distE < 0.15;

    if (predDist <= w.range - 0.03 && sameLevel && ready && facingOk) {
      // Menzilde: bazen ıskalar (Kolay'da sık)
      if (this.rng() >= P.missChance) attack = true;
    } else if (distE <= w.range * 1.5 && sameLevel && ready && facingOk) {
      // Menzil dışına boşa savurma
      if (this.rng() < P.missChance * 0.5) {
        attack = true;
        if (move === 0) move = dirE;
      }
    }

    // 5) Rakip hazırlık yaparken zıplayıp kaçma
    if (
      enemy.phase === 'windup' &&
      P.jumpDodge > 0 &&
      me.onGround &&
      distE < WEAPONS[enemy.weapon].range + 0.25 &&
      this.rng() < P.jumpDodge
    ) {
      jump = true;
    }

    // 6) Kenar güvenliği hareketi en öncelikli
    if (edgeMove !== 0) {
      move = edgeMove;
      this.targetX = clamp(me.x + edgeMove * 2.0, -(half - 1.2), half - 1.2);
    } else {
      move = this.slow(move);
    }

    return { move, attack, jump };
  }

  /** Yavaş botlar ara sıra durur; ortalama hız speedMul olur. */
  private slow(move: -1 | 0 | 1): -1 | 0 | 1 {
    if (move !== 0 && this.profile.speedMul < 1 && this.rng() > this.profile.speedMul) return 0;
    return move;
  }
}

function targetXMove(x: number, targetX: number): -1 | 0 | 1 {
  if (targetX > x + 0.08) return 1;
  if (targetX < x - 0.08) return -1;
  return 0;
}
