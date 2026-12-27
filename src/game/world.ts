import { BotController, type Difficulty } from './bot';
import {
  FALL_Y,
  GRAVITY,
  GROUND_ACCEL,
  HEADSHOT_MULT,
  INTRO_TIME,
  PICKUP_RADIUS,
  PLATFORM,
  RAGDOLL,
  ROUND_END_TIME,
  START_POSITIONS,
  WEAPON_DROP_INTERVAL,
  WEAPON_LIFETIME,
} from './config';
import { createFighter, resetFighter, stepFighter, type Fighter } from './fighter';
import { approach, clamp, mulberry32, roundTo } from './math';
import {
  createMatch,
  prepareNextRound,
  registerRoundResult,
  resolveTimeout,
  roundDuration,
  type MatchState,
} from './match';
import { createRagdoll, isRagdollRecovered, ragdollStandX, stepRagdoll, TORSO } from './ragdoll';
import { NEUTRAL_INPUT, type InputState } from './types';
import { DROP_ORDER, inAttackRange, WEAPONS, type WeaponId } from './weapons';

export type GameEventType =
  | 'hit'
  | 'swing'
  | 'windup'
  | 'jump'
  | 'land'
  | 'fall'
  | 'recover'
  | 'pickup'
  | 'crate'
  | 'crateLand'
  | 'expire'
  | 'breakWeapon'
  | 'roundStart'
  | 'roundEnd'
  | 'matchEnd'
  | 'golden';

export interface GameEvent {
  type: GameEventType;
  x?: number;
  y?: number;
  dir?: number;
  value?: number;
  head?: boolean;
  ko?: boolean;
  weapon?: WeaponId;
  /** Olayın ilgili olduğu dövüşçü (vuran ya da düşen) */
  fighter?: 0 | 1;
  /** Kazanan taraf (0 = sol, 1 = sağ, null = berabere) */
  winner?: 0 | 1 | null;
  wins?: [number, number];
  golden?: boolean;
}

export type GameMode = 'bot' | 'pvp';

export interface ItemDrop {
  type: 'sword' | 'hammer';
  x: number;
  /** Kutu düşerken merkez yüksekliği; yere inince 0 (eşya zeminde süzülür) */
  y: number;
  vy: number;
  state: 'crate' | 'item';
  /** Eşyanın kaybolmasına kalan süre (sn) */
  life: number;
}

export interface WorldOptions {
  mode: GameMode;
  difficulty?: Difficulty;
  seed?: number;
}

/**
 * Tüm oyun simülasyonu: dövüşçüler, ragdoll, silah düşüşü, raunt/maç akışı.
 * Render'dan bağımsızdır; sabit 1/60 adımla ilerler ve testlerde doğrudan kullanılır.
 */
export class World {
  readonly mode: GameMode;
  readonly difficulty: Difficulty;
  readonly rng: () => number;
  fighters: [Fighter, Fighter];
  match: MatchState = createMatch();
  bot: BotController | null = null;
  events: GameEvent[] = [];
  item: ItemDrop | null = null;
  dropTimer = WEAPON_DROP_INTERVAL;
  dropCount = 0;

  constructor(opts: WorldOptions) {
    this.mode = opts.mode;
    this.difficulty = opts.difficulty ?? 'normal';
    this.rng = mulberry32(opts.seed ?? 1337);
    this.fighters = [createFighter(0, START_POSITIONS[0], 1), createFighter(1, START_POSITIONS[1], -1)];
    if (this.mode === 'bot') {
      // Bot ayrı bir rastgelelik akışı kullanır ki silah düşüşü etkilenmesin
      const botRng = mulberry32((opts.seed ?? 1337) ^ 0x9e3779b9);
      this.bot = new BotController(this.difficulty, botRng);
    }
  }

  /** Maçı sıfırdan başlatır (menüden gelince / "Tekrar"). */
  resetMatch(): void {
    this.match = createMatch();
    this.events.length = 0;
    this.resetRound();
  }

  /** Tüm olayları döndürür ve kuyruğu boşaltır (render/ses katmanı için). */
  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  private resetRound(): void {
    resetFighter(this.fighters[0], START_POSITIONS[0], 1);
    resetFighter(this.fighters[1], START_POSITIONS[1], -1);
    this.item = null;
    this.dropTimer = WEAPON_DROP_INTERVAL;
    this.dropCount = 0;
    this.bot?.reset();
  }

  /** Sabit adım (dt = 1/60). p2 yalnızca pvp modunda kullanılır. */
  step(dt: number, p1: InputState = NEUTRAL_INPUT, p2: InputState = NEUTRAL_INPUT): void {
    const m = this.match;
    const [f0, f1] = this.fighters;

    if (m.phase === 'intro') {
      this.freezeStep(f0, dt);
      this.freezeStep(f1, dt);
      m.phaseTimer -= dt;
      if (m.phaseTimer <= 0) {
        m.phase = 'round';
        m.timeLeft = roundDuration(m.golden);
        this.events.push({ type: 'roundStart', golden: m.golden });
      }
      return;
    }

    if (m.phase === 'roundEnd') {
      for (const f of this.fighters) {
        if (f.ragdoll) this.stepRagdollOf(f, dt, false);
        else this.freezeStep(f, dt);
      }
      m.phaseTimer -= dt;
      if (m.phaseTimer <= 0) {
        if (m.matchWinner !== null) {
          m.phase = 'matchEnd';
          this.events.push({ type: 'matchEnd', winner: m.matchWinner, wins: [m.wins[0], m.wins[1]] });
        } else {
          prepareNextRound(m);
          this.resetRound();
          this.events.push({ type: m.golden ? 'golden' : 'roundStart', golden: m.golden });
        }
      }
      return;
    }

    if (m.phase === 'matchEnd') {
      for (const f of this.fighters) {
        if (f.ragdoll) this.stepRagdollOf(f, dt, false);
      }
      return;
    }

    // ---------- Aktif raunt ----------
    const inputs: [InputState, InputState] = [
      p1,
      this.bot ? this.bot.update({ me: f1, enemy: f0, item: this.item }, dt, true) : p2,
    ];
    m.timeLeft = Math.max(0, m.timeLeft - dt);

    let hitBy: 0 | 1 | null = null;

    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      const opp = this.fighters[1 - i];
      const idx = i as 0 | 1;

      if (f.out || f.ko) {
        if (f.ragdoll) this.stepRagdollOf(f, dt, false);
        continue;
      }

      if (f.ragdoll) {
        this.stepRagdollOf(f, dt, true);
        continue;
      }

      const res = stepFighter(f, inputs[i], dt, true);

      if (res.jumped) this.events.push({ type: 'jump', x: f.x, y: f.y, fighter: idx });
      if (res.landed) this.events.push({ type: 'land', x: f.x, y: f.y, fighter: idx });
      if (res.weaponExpired) this.events.push({ type: 'breakWeapon', x: f.x, y: f.y, fighter: idx });
      if (res.startedWindup) this.events.push({ type: 'windup', x: f.x, y: f.y, fighter: idx, weapon: f.weapon });

      if (res.struck) {
        this.events.push({ type: 'swing', x: f.x, y: f.y, dir: f.facing, fighter: idx, weapon: f.weapon });
        const canHit =
          !opp.out &&
          !opp.ko &&
          !opp.ragdoll &&
          opp.invuln <= 0 &&
          inAttackRange(f.x, f.y, f.facing, f.weapon, opp.x, opp.y);
        if (canHit) {
          this.applyHit(f, opp, idx);
          hitBy = idx;
        }
      }

      if (res.fell && !f.out) {
        f.out = true;
        this.events.push({ type: 'fall', x: f.x, y: f.y === f.y ? Math.min(f.y, FALL_Y + 0.2) : f.y, fighter: idx });
      }
    }

    // ---------- Raunt bitiş kontrolleri ----------
    const down0 = f0.out || f0.ko;
    const down1 = f1.out || f1.ko;

    if (down0 || down1) {
      const winner: 0 | 1 | null = down0 && down1 ? null : down0 ? 1 : 0;
      this.endRound(winner);
    } else if (m.golden && hitBy !== null) {
      // Altın raunt: ilk temiz vuruşu yapan raundu kazanır
      this.endRound(hitBy);
    } else if (m.timeLeft <= 0) {
      this.endRound(resolveTimeout(f0.hp, f1.hp));
    }

    if (m.phase !== 'round') return;
    this.stepItem(dt);
  }

  /** Ragdoll'dan sonra toparlanma / düşme işlemleri. */
  private stepRagdollOf(f: Fighter, dt: number, allowRecover: boolean): void {
    const r = f.ragdoll;
    if (!r) return;
    f.prevX = f.x;
    f.prevY = f.y;
    stepRagdoll(r, dt, PLATFORM.halfWidth);

    const torso = r.pts[TORSO];
    f.x = torso.x;
    f.y = Math.max(0, torso.y - 1.05);
    f.vx = 0;
    f.vy = 0;

    if (r.fallen) {
      if (!f.out && !f.ko) {
        f.out = true;
        this.events.push({ type: 'fall', x: clamp(torso.x, -9, 9), y: FALL_Y, fighter: f.id as 0 | 1 });
      }
      return;
    }

    if (allowRecover && !f.ko && isRagdollRecovered(r)) {
      const sx = ragdollStandX(r, PLATFORM.halfWidth);
      if (sx !== null) {
        f.ragdoll = null;
        f.x = clamp(sx, -(PLATFORM.halfWidth - 0.35), PLATFORM.halfWidth - 0.35);
        f.y = 0;
        f.vx = 0;
        f.vy = 0;
        f.onGround = true;
        f.phase = 'idle';
        f.windup = 0;
        f.invuln = Math.max(f.invuln, 0.5);
        f.cooldown = Math.max(f.cooldown, 0.1);
        this.events.push({ type: 'recover', x: f.x, y: 0, fighter: f.id as 0 | 1 });
      }
    }
  }

  /** Raunt arası / giriş sırasında dövüşçüyü dondurur (sadece düşme/yerçekimi). */
  private freezeStep(f: Fighter, dt: number): void {
    f.prevX = f.x;
    f.prevY = f.y;
    if (f.invuln > 0) f.invuln = Math.max(0, f.invuln - dt);
    f.vx = approach(f.vx, 0, GROUND_ACCEL * dt);
    f.x += f.vx * dt;
    if (!f.onGround) {
      f.vy -= GRAVITY * dt;
      f.y += f.vy * dt;
    }
    if (Math.abs(f.x) <= PLATFORM.halfWidth && f.y <= PLATFORM.top) {
      f.y = PLATFORM.top;
      f.vy = 0;
      f.onGround = true;
    }
  }

  /** Bir vuruşu uygular: hasar, savrulma, ragdoll. */
  private applyHit(att: Fighter, def: Fighter, attackerIdx: 0 | 1): void {
    const w = WEAPONS[att.weapon];
    // Kafaya vuruş: havadayken (zıplayıp) vurulan darbe ekstra savurur
    const head = !att.onGround && att.y > 0.08;
    const mult = head ? HEADSHOT_MULT : 1;
    const dir = att.facing;

    def.hp = Math.max(0, def.hp - w.damage);
    def.ragdoll = createRagdoll(
      def.x,
      def.y,
      def.facing,
      dir * w.knockback * mult,
      w.knockUp * mult,
      dir * w.spin,
    );
    def.invuln = RAGDOLL.recoverTime + 0.3;
    def.phase = 'idle';
    def.windup = 0;
    def.cooldown = Math.max(def.cooldown, 0.25);
    def.vx = 0;
    def.vy = 0;
    def.hurtFlash = 0.2;
    def.swingAnim = 0;
    def.lastHitDir = dir;
    if (def.hp <= 0) def.ko = true;

    this.events.push({
      type: 'hit',
      x: def.x - dir * 0.1,
      y: def.y + (head ? 1.5 : 1.05),
      dir,
      value: w.damage,
      head,
      ko: def.ko,
      weapon: w.id,
      fighter: (1 - attackerIdx) as 0 | 1,
      winner: attackerIdx,
    });
  }

  private endRound(winner: 0 | 1 | null): void {
    const m = this.match;
    registerRoundResult(m, winner);
    m.phase = 'roundEnd';
    m.phaseTimer = winner === null ? 1.6 : ROUND_END_TIME;
    this.events.push({
      type: 'roundEnd',
      winner,
      wins: [m.wins[0], m.wins[1]],
      golden: m.golden,
    });
  }

  /** Silah kutusu düşüşü, eşya ömrü ve toplama. */
  private stepItem(dt: number): void {
    const half = PLATFORM.halfWidth;

    if (this.item) {
      const it = this.item;
      if (it.state === 'crate') {
        it.vy -= GRAVITY * dt;
        it.y += it.vy * dt;
        if (it.y <= 0.45) {
          it.y = 0;
          it.state = 'item';
          it.life = WEAPON_LIFETIME;
          this.events.push({ type: 'crateLand', x: it.x, y: 0, weapon: it.type });
        }
        return;
      }

      it.life -= dt;
      if (it.life <= 0) {
        this.events.push({ type: 'expire', x: it.x, y: 0, weapon: it.type });
        this.item = null;
        return;
      }

      for (let i = 0; i < 2; i++) {
        const f = this.fighters[i];
        if (f.weapon !== 'punch' || f.ragdoll || f.out || f.ko) continue;
        if (Math.abs(f.x - it.x) <= PICKUP_RADIUS && f.y <= 1.2) {
          f.weapon = it.type;
          f.weaponTimer = WEAPON_LIFETIME;
          this.events.push({ type: 'pickup', x: it.x, y: 1.2, weapon: it.type, fighter: i as 0 | 1 });
          this.item = null;
          break;
        }
      }
      return;
    }

    this.dropTimer -= dt;
    if (this.dropTimer <= 0) {
      this.dropTimer = WEAPON_DROP_INTERVAL;
      const type = DROP_ORDER[this.dropCount % DROP_ORDER.length];
      this.dropCount += 1;
      const span = half - 1.8;
      const x = clamp(roundTo((this.rng() * 2 - 1) * span, 0.5), -span, span);
      this.item = { type, x, y: 9, vy: 0, state: 'crate', life: 0 };
      this.events.push({ type: 'crate', x, y: 9, weapon: type });
    }
  }
}
