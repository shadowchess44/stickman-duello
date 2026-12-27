import * as THREE from 'three';
import { Stage, detectQuality } from './Stage';
import { StickmanView } from './StickmanView';
import { WeaponDropView } from './WeaponDropView';
import { Sfx } from './audio';
import { World, type GameMode, type GameEvent } from '../game/world';
import { Difficulty } from '../game/bot';
import { FIXED_DT, PLAYER_COLORS, MAX_HP } from '../game/config';
import { WEAPONS } from '../game/weapons';
import type { InputState } from '../game/types';
import { makeInput } from '../game/types';

export type Screen = 'menu' | 'playing' | 'paused' | 'end';

export class Game {
  readonly canvas: HTMLCanvasElement;
  readonly stage: Stage;
  readonly sfx = new Sfx();
  readonly views: [StickmanView, StickmanView];
  readonly dropView = new WeaponDropView();

  world: World | null = null;
  mode: GameMode = 'bot';
  difficulty: Difficulty = 'normal';

  screen: Screen = 'menu';
  paused = false;

  // Input
  keys = new Set<string>();
  input1: InputState = makeInput();
  input2: InputState = makeInput();
  // edge triggers
  p1JumpEdge = false;
  p1AttackEdge = false;
  p2JumpEdge = false;
  p2AttackEdge = false;
  // touch held
  touchLeft = false;
  touchRight = false;
  touchJump = false;
  touchAttack = false;
  touchJumpEdge = false;
  touchAttackEdge = false;

  // Game flow
  accumulator = 0;
  lastTime = 0;
  raf = 0;
  hitStop = 0;
  slowMo = 0;
  bannerTimer = 0;

  // HUD refs
  hud: HTMLElement;
  menu: HTMLElement;
  pauseEl: HTMLElement;
  end: HTMLElement;
  touch: HTMLElement;
  loading: HTMLElement;
  rotate: HTMLElement;
  timerEl: HTMLElement;
  roundLabel: HTMLElement;
  bannerEl: HTMLElement;
  hp1: HTMLElement;
  hp2: HTMLElement;
  pips1: HTMLElement;
  pips2: HTMLElement;
  p1name: HTMLElement;
  p2name: HTMLElement;
  pauseBtn: HTMLElement;
  dmgLayer: HTMLElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.stage = new Stage(canvas, detectQuality());

    this.views = [
      new StickmanView(0, { color: PLAYER_COLORS.p1, side: 'left' }),
      new StickmanView(1, { color: PLAYER_COLORS.p2, side: 'right' }),
    ];
    this.views[0].group.position.set(0, 0, 0);
    this.views[1].group.position.set(0, 0, 0);
    this.stage.scene.add(this.views[0].group, this.views[1].group);
    this.stage.scene.add(this.dropView.group);

    // HUD refs
    this.hud = document.getElementById('hud')!;
    this.menu = document.getElementById('menu')!;
    this.pauseEl = document.getElementById('pause')!;
    this.end = document.getElementById('end')!;
    this.touch = document.getElementById('touch')!;
    this.loading = document.getElementById('loading')!;
    this.rotate = document.getElementById('rotate')!;
    this.timerEl = document.getElementById('timer')!;
    this.roundLabel = document.getElementById('roundLabel')!;
    this.bannerEl = document.getElementById('banner')!;
    this.hp1 = document.getElementById('hp1')!;
    this.hp2 = document.getElementById('hp2')!;
    this.pips1 = document.getElementById('pips1')!;
    this.pips2 = document.getElementById('pips2')!;
    this.p1name = document.getElementById('p1name')!;
    this.p2name = document.getElementById('p2name')!;
    this.pauseBtn = document.getElementById('pauseBtn')!;
    this.dmgLayer = document.getElementById('dmgLayer')!;

    this.bindInput();
    this.bindUI();

    // hide loading after first frame
    requestAnimationFrame(() => {
      this.loading.classList.add('hidden');
    });
  }

  bindUI(): void {
    document.getElementById('playBtn')!.addEventListener('click', () => {
      this.sfx.click();
      this.sfx.unlock();
      this.startMatch();
    });
    document.getElementById('resumeBtn')!.addEventListener('click', () => {
      this.sfx.click();
      this.resume();
    });
    document.getElementById('pauseMenuBtn')!.addEventListener('click', () => {
      this.sfx.click();
      this.toMenu();
    });
    document.getElementById('againBtn')!.addEventListener('click', () => {
      this.sfx.click();
      this.startMatch();
    });
    document.getElementById('endMenuBtn')!.addEventListener('click', () => {
      this.sfx.click();
      this.toMenu();
    });
    this.pauseBtn.addEventListener('click', () => {
      this.sfx.click();
      if (this.screen === 'playing') this.pause();
    });

    // difficulty
    document.querySelectorAll('#diff button').forEach((b) => {
      b.addEventListener('click', () => {
        this.sfx.click();
        document.querySelectorAll('#diff button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        this.difficulty = (b as HTMLElement).dataset.d as Difficulty;
      });
    });
    // mode
    document.querySelectorAll('#modes button').forEach((b) => {
      b.addEventListener('click', () => {
        this.sfx.click();
        document.querySelectorAll('#modes button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        this.mode = (b as HTMLElement).dataset.mode as GameMode;
      });
    });

    // touch buttons
    const touchMap: Record<string, string> = { left: 'left', right: 'right', jump: 'jump', attack: 'attack' };
    document.querySelectorAll('#touch .tbtn').forEach((b) => {
      const k = (b as HTMLElement).dataset.k!;
      const handler = (e: Event) => {
        e.preventDefault();
        const down = e.type === 'touchstart' || e.type === 'mousedown';
        if (k === 'left') this.touchLeft = down;
        if (k === 'right') this.touchRight = down;
        if (k === 'jump') {
          if (down) {
            this.touchJump = true;
            this.touchJumpEdge = true;
          } else {
            this.touchJump = false;
          }
        }
        if (k === 'attack') {
          if (down) {
            this.touchAttack = true;
            this.touchAttackEdge = true;
          } else {
            this.touchAttack = false;
          }
        }
        b.classList.toggle('down', down);
      };
      b.addEventListener('touchstart', handler, { passive: false });
      b.addEventListener('touchend', handler, { passive: false });
      b.addEventListener('touchcancel', handler, { passive: false });
      b.addEventListener('mousedown', handler);
      b.addEventListener('mouseup', handler);
      b.addEventListener('mouseleave', (e) => {
        if (this.touchLeft || this.touchRight) {
          // release on leave
        }
        handler(e);
      });
    });
  }

  bindInput(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const code = e.code;
      this.keys.add(code);
      if (code === 'Escape') {
        if (this.screen === 'playing') this.pause();
        else if (this.screen === 'paused') this.resume();
      }
      // edges
      if (code === 'KeyW' || code === 'Space') this.p1JumpEdge = true;
      if (code === 'KeyF') this.p1AttackEdge = true;
      if (code === 'ArrowUp' || code === 'Enter') {
        // Enter attack for p2
        if (code === 'Enter') this.p2AttackEdge = true;
        if (code === 'ArrowUp') this.p2JumpEdge = true;
      }
      if (code === 'NumpadEnter') this.p2AttackEdge = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    // orientation
    const checkOrient = () => {
      const mobile = window.matchMedia('(pointer: coarse)').matches;
      const portrait = window.innerHeight > window.innerWidth;
      if (mobile && portrait) this.rotate.classList.remove('hidden');
      else this.rotate.classList.add('hidden');
    };
    window.addEventListener('resize', checkOrient);
    checkOrient();
    // touch visibility
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    if (isMobile) {
      // show touch controls during play
    }
  }

  p1HeldMove(): -1 | 0 | 1 {
    let m = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      // ArrowLeft is p2's left; but in bot mode p1 can use arrows too? Spec: PC p1 uses A/D. Keep A only for p1 to avoid conflict; but allow arrows for p1 in bot mode.
    }
    // P1: A/D
    if (this.keys.has('KeyA')) m -= 1;
    if (this.keys.has('KeyD')) m += 1;
    // touch
    if (this.touchLeft) m -= 1;
    if (this.touchRight) m += 1;
    if (m < -1) m = -1;
    if (m > 1) m = 1;
    return m as -1 | 0 | 1;
  }

  p2HeldMove(): -1 | 0 | 1 {
    let m = 0;
    if (this.keys.has('ArrowLeft')) m -= 1;
    if (this.keys.has('ArrowRight')) m += 1;
    if (m < -1) m = -1;
    if (m > 1) m = 1;
    return m as -1 | 0 | 1;
  }

  readInputs(): void {
    // P1
    const p1move = this.mode === 'bot' ? this.p1HeldMove() : this.p1HeldMove();
    // In bot mode, arrows also control p1? Spec says sol oyuncu A/D. Keep as is.
    const p1jump = this.p1JumpEdge || this.touchJumpEdge;
    const p1attack = this.p1AttackEdge || this.touchAttackEdge;
    this.input1 = makeInput(p1move, p1jump, p1attack);

    if (this.mode === 'pvp') {
      const p2move = this.p2HeldMove();
      const p2jump = this.p2JumpEdge;
      const p2attack = this.p2AttackEdge;
      this.input2 = makeInput(p2move, p2jump, p2attack);
    } else {
      this.input2 = makeInput(0, false, false);
    }

    // reset edges
    this.p1JumpEdge = false;
    this.p1AttackEdge = false;
    this.p2JumpEdge = false;
    this.p2AttackEdge = false;
    this.touchJumpEdge = false;
    this.touchAttackEdge = false;
  }

  startMatch(): void {
    this.world = new World({ mode: this.mode, difficulty: this.difficulty, seed: 1337 });
    this.world.resetMatch();
    this.screen = 'playing';
    this.paused = false;
    this.menu.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.end.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.pauseBtn.style.display = 'block';
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    if (isMobile) this.touch.classList.remove('hidden');
    this.p1name.textContent = '1. OYUNCU';
    this.p2name.textContent = this.mode === 'bot' ? 'BOT' : '2. OYUNCU';
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.loop();
    this.sfx.roundStart();
  }

  toMenu(): void {
    this.stopLoop();
    this.screen = 'menu';
    this.world = null;
    this.hud.classList.add('hidden');
    this.touch.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.end.classList.add('hidden');
    this.menu.classList.remove('hidden');
    this.pauseBtn.style.display = 'none';
  }

  pause(): void {
    if (this.screen !== 'playing') return;
    this.paused = true;
    this.screen = 'paused';
    this.pauseEl.classList.remove('hidden');
  }

  resume(): void {
    if (this.screen !== 'paused') return;
    this.paused = false;
    this.screen = 'playing';
    this.pauseEl.classList.add('hidden');
    this.lastTime = performance.now();
  }

  stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (dt > 0.25) dt = 0.25;
    if (this.paused || this.screen !== 'playing') {
      // still render
      this.renderFrame(1 / 60);
      return;
    }

    // hit stop
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      dt *= 0.05;
    }
    if (this.slowMo > 0) {
      this.slowMo -= dt;
      dt *= 0.35;
    }

    this.readInputs();
    this.accumulator += dt;
    const maxSteps = 5;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < maxSteps) {
      this.accumulator -= FIXED_DT;
      this.stepWorld(FIXED_DT);
      steps++;
    }

    // camera follow
    const w = this.world!;
    const cx = (w.fighters[0].x + w.fighters[1].x) / 2;
    const cy = (w.fighters[0].y + w.fighters[1].y) / 2;
    const dist = Math.abs(w.fighters[0].x - w.fighters[1].x);
    this.stage.setCameraFollow(cx, cy, dist);

    this.renderFrame(FIXED_DT);
  };

  stepWorld(dt: number): void {
    const w = this.world!;
    const prevEvents = w.events.length;
    w.step(dt, this.input1, this.input2);
    const events = w.drainEvents();
    this.handleEvents(events);

    // match end handling
    if (w.match.phase === 'matchEnd' && this.screen === 'playing') {
      // delay then show end screen
      if (!this._endScheduled) {
        this._endScheduled = true;
        const winner = w.match.matchWinner;
        setTimeout(() => {
          this.showEndScreen(winner);
          this._endScheduled = false;
        }, 1400);
      }
    }
  }

  _endScheduled = false;

  handleEvents(events: GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'swing':
          this.sfx.swing(e.weapon as any);
          break;
        case 'windup':
          break;
        case 'jump':
          this.sfx.jump();
          break;
        case 'land':
          this.sfx.land();
          break;
        case 'fall':
          this.sfx.fall();
          if (e.fighter != null) {
            const f = this.world!.fighters[e.fighter];
            this.stage.spawnDust(f.x, -0.1, 0, 14, 0xb0a080);
          }
          break;
        case 'recover':
          this.sfx.recover();
          break;
        case 'pickup':
          this.sfx.pickup();
          if (e.x != null) this.stage.spawnDust(e.x, 0.2, 0, 10, 0xfbbf24);
          break;
        case 'crate':
          this.sfx.crate();
          break;
        case 'crateLand':
          this.sfx.land();
          if (e.x != null) this.stage.spawnDust(e.x, 0.05, 0, 12, 0xb0a080);
          break;
        case 'expire':
          break;
        case 'breakWeapon':
          break;
        case 'hit': {
          const dmg = e.value ?? 0;
          const head = !!e.head;
          this.sfx.hit(dmg, head);
          this.hitStop = 0.08;
          this.slowMo = 0.3;
          const shakePx = head ? 10 : 6;
          this.stage.triggerShake(shakePx);
          if (e.x != null && e.y != null) {
            this.stage.spawnLightning(e.x, e.y, 0, head ? 0xffffff : 0xffe0a0);
            this.stage.spawnDust(e.x, e.y - 0.6, 0, 16, 0xd6c9a8);
          }
          this.showDamage(e.x ?? 0, e.y ?? 1, dmg, head);
          // oof from defender
          setTimeout(() => this.sfx.oof(), 60);
          break;
        }
        case 'roundStart':
          this.sfx.roundStart();
          this.showBanner(e.golden ? 'ALTIN RAUNT' : 'BAŞLA!', e.golden ? 'gold' : '');
          break;
        case 'roundEnd': {
          const winner = e.winner;
          const myWin = winner === 0;
          const draw = winner === null;
          this.sfx.roundEnd(!draw && myWin);
          if (draw) this.showBanner('BERABERE', '');
          else if (winner === 0) this.showBanner('RAUNT KAZANDIN', '');
          else this.showBanner('RAUNT KAYBETTIN', 'red');
          break;
        }
        case 'golden':
          this.sfx.roundStart();
          this.showBanner('ALTIN RAUNT!', 'gold');
          break;
        case 'matchEnd': {
          const winner = e.winner;
          const myWin = winner === 0;
          this.sfx.matchEnd(myWin);
          break;
        }
      }
    }
  }

  showBanner(text: string, cls: string): void {
    this.bannerEl.textContent = text;
    this.bannerEl.className = cls ? cls : '';
    this.bannerEl.classList.add('show');
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      this.bannerEl.classList.remove('show');
    }, 1100);
  }

  showDamage(x: number, y: number, dmg: number, head: boolean): void {
    // world to screen approximate
    const v = new THREE.Vector3(x, y, 0);
    v.project(this.stage.camera);
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = 'dmg' + (dmg >= 80 ? ' big' : '') + (head ? ' head' : '');
    el.textContent = (head ? 'KAFADAN! ' : '') + '-' + dmg;
    el.style.left = sx + 'px';
    el.style.top = sy + 'px';
    this.dmgLayer.appendChild(el);
    const start = performance.now();
    const anim = () => {
      const t = (performance.now() - start) / 1000;
      if (t > 0.9) {
        el.remove();
        return;
      }
      el.style.transform = `translate(-50%, -50%) translateY(${-t * 60}px) scale(${1 + t * 0.3})`;
      el.style.opacity = String(1 - t);
      requestAnimationFrame(anim);
    };
    requestAnimationFrame(anim);
  }

  showEndScreen(winner: 0 | 1 | null): void {
    this.screen = 'end';
    this.hud.classList.add('hidden');
    this.touch.classList.add('hidden');
    this.pauseBtn.style.display = 'none';
    this.end.classList.remove('hidden');
    const title = document.getElementById('endTitle')!;
    const sub = document.getElementById('endSub')!;
    const wins = this.world!.match.wins;
    sub.textContent = `${wins[0]} - ${wins[1]}`;
    if (winner === 0) {
      title.textContent = 'KAZANDIN!';
      title.className = 'win';
    } else if (winner === 1) {
      title.textContent = this.mode === 'bot' ? 'KAYBETTIN' : '2. OYUNCU KAZANDI';
      title.className = 'lose';
    } else {
      title.textContent = 'BERABERE';
      title.className = '';
    }
  }

  renderFrame(dt: number): void {
    const w = this.world;
    if (w) {
      // views update
      const time = performance.now() / 1000;
      this.views[0].update(w.fighters[0], dt, time);
      this.views[1].update(w.fighters[1], dt, time);
      this.dropView.update(w.item, dt, time);

      // HUD
      this.updateHUD(w);
    }
    this.stage.update(dt, performance.now() / 1000);
  }

  updateHUD(w: World): void {
    const f0 = w.fighters[0];
    const f1 = w.fighters[1];
    const m = w.match;

    // HP bars: 3 segments, fill per segment
    const setHp = (el: HTMLElement, hp: number) => {
      const segs = el.querySelectorAll('i');
      const per = MAX_HP / segs.length;
      segs.forEach((seg, i) => {
        const segHp = clamp(hp - i * per, 0, per);
        const pct = (segHp / per) * 100;
        (seg as HTMLElement).style.setProperty('--fill', pct + '%');
      });
      if (hp < 35) el.classList.add('low');
      else el.classList.remove('low');
    };
    setHp(this.hp1, f0.hp);
    setHp(this.hp2, f1.hp);

    // pips
    const setPips = (el: HTMLElement, wins: number) => {
      const bs = el.querySelectorAll('b');
      bs.forEach((b, i) => {
        if (i < wins) b.classList.add('on');
        else b.classList.remove('on');
      });
    };
    setPips(this.pips1, m.wins[0]);
    setPips(this.pips2, m.wins[1]);

    // timer
    const t = Math.ceil(m.timeLeft);
    this.timerEl.textContent = String(t);
    this.timerEl.classList.toggle('golden', m.golden);
    this.timerEl.classList.toggle('urgent', m.phase === 'round' && m.timeLeft <= 10 && !m.golden);

    this.roundLabel.textContent = m.golden ? 'ALTIN RAUNT' : `RAUNT ${m.round}`;
  }
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}
