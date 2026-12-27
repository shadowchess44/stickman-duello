/** Web Audio ile sentezlenmiş ses efektleri. */

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private unlocked = false;
  private muted = false;

  unlock(): void {
    if (this.unlocked) return;
    try {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx() as AudioContext;
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.55;
      this.master = master;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 12;
      comp.ratio.value = 3;
      this.compressor = comp;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.unlocked = true;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'square', gain = 0.18, slide = 0, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.now() + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private noise(dur: number, gain = 0.16, filterFreq = 1200, delay = 0): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.now() + delay;
    const buf = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // ---- Efektler ----
  swing(weapon: 'punch' | 'sword' | 'hammer'): void {
    const freq = weapon === 'hammer' ? 180 : weapon === 'sword' ? 320 : 260;
    this.noise(weapon === 'hammer' ? 0.16 : 0.1, 0.12, weapon === 'hammer' ? 900 : 1600);
    this.tone(freq, 0.08, 'triangle', 0.06, -80);
  }

  hit(damage: number, head: boolean): void {
    this.noise(0.09, 0.22, head ? 2200 : 1400);
    this.tone(head ? 880 : 520, 0.06, 'square', 0.16, -260);
    this.tone(120, 0.12, 'sawtooth', 0.12, -60, 0.01);
  }

  oof(): void {
    this.tone(260, 0.18, 'sawtooth', 0.14, -140);
    this.noise(0.12, 0.08, 600);
  }

  fall(): void {
    this.noise(0.35, 0.22, 320);
    this.tone(90, 0.25, 'sawtooth', 0.18, -60);
  }

  land(): void {
    this.noise(0.08, 0.12, 700);
  }

  pickup(): void {
    this.tone(660, 0.06, 'square', 0.12);
    this.tone(990, 0.08, 'square', 0.1, 0, 0.06);
  }

  crate(): void {
    this.noise(0.14, 0.14, 500);
    this.tone(220, 0.1, 'triangle', 0.1, -40);
  }

  jump(): void {
    this.tone(440, 0.07, 'triangle', 0.08, 180);
  }

  recover(): void {
    this.tone(330, 0.06, 'triangle', 0.06, 120);
  }

  roundStart(): void {
    this.tone(523, 0.08, 'square', 0.12);
    this.tone(659, 0.08, 'square', 0.12, 0, 0.09);
    this.tone(784, 0.12, 'square', 0.14, 0, 0.18);
  }

  roundEnd(win: boolean): void {
    if (win) {
      this.tone(523, 0.1, 'square', 0.14);
      this.tone(659, 0.1, 'square', 0.14, 0, 0.1);
      this.tone(784, 0.16, 'square', 0.16, 0, 0.2);
    } else {
      this.tone(330, 0.12, 'sawtooth', 0.14);
      this.tone(220, 0.18, 'sawtooth', 0.14, 0, 0.12);
    }
  }

  matchEnd(win: boolean): void {
    if (win) {
      this.tone(523, 0.1, 'square', 0.15);
      this.tone(659, 0.1, 'square', 0.15, 0, 0.1);
      this.tone(784, 0.1, 'square', 0.15, 0, 0.2);
      this.tone(1047, 0.22, 'square', 0.18, 0, 0.3);
    } else {
      this.tone(262, 0.14, 'sawtooth', 0.16);
      this.tone(196, 0.18, 'sawtooth', 0.16, 0, 0.14);
      this.tone(147, 0.24, 'sawtooth', 0.16, 0, 0.32);
    }
  }

  click(): void {
    this.tone(800, 0.04, 'square', 0.08);
  }
}
