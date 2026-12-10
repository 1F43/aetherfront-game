// Synthesize battle sounds with Web Audio.

import type { ProjectileKind } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private lastShotTime = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public playUiClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.04);
    gain.gain.setValueAtTime(0.035, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  public playShoot(kind: ProjectileKind) {
    const nowMs = performance.now();
    if (nowMs - this.lastShotTime < 38) return;
    this.lastShotTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    if (kind === 'laser') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(920 * jitter, t);
      osc1.frequency.exponentialRampToValueAtTime(210, t + 0.11);
      osc2.frequency.setValueAtTime(460 * jitter, t);
      osc2.frequency.exponentialRampToValueAtTime(140, t + 0.11);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.115);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + 0.12);
      osc2.stop(t + 0.12);
    } else if (kind === 'sniper') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(85, t + 0.16);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.165);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
      this.triggerNoiseBurst(0.08, 2600, 0.06, 'bandpass');
    } else if (kind === 'shell') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.22);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
      this.triggerNoiseBurst(0.12, 750, 0.08, 'lowpass');
    } else if (kind === 'rocket') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(95, t + 0.19);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
      this.triggerNoiseBurst(0.16, 1400, 0.07, 'bandpass');
    } else if (kind === 'firepot') {
      this.triggerNoiseBurst(0.14, 680 * jitter, 0.065, 'bandpass');
    } else if (kind === 'flame') {
      this.triggerNoiseBurst(0.09, 950 * jitter, 0.055, 'bandpass');
    } else {
      this.triggerNoiseBurst(0.045, 1900 * jitter, 0.045, 'bandpass');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(240 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(90, t + 0.045);
      gain.gain.setValueAtTime(0.025, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.055);
    }
  }

  private triggerNoiseBurst(
    duration: number,
    freq: number,
    volume: number,
    filterType: BiquadFilterType,
  ) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t);
    src.stop(t + duration + 0.01);
  }

  public playThunder(volume = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    rumble.loop = true;
    rumble.playbackRate.value = 0.68;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(390, t);
    filter.frequency.exponentialRampToValueAtTime(75, t + 2.4);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.32 * volume, t + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    rumble.connect(filter).connect(gain).connect(ctx.destination);
    rumble.start(t);
    rumble.stop(t + 2.65);
  }

  public playExplosion(large = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const duration = large ? 0.48 : 0.24;
    this.triggerNoiseBurst(duration, large ? 340 : 520, large ? 0.22 : 0.11, 'lowpass');

    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(large ? 95 : 120, t);
    sub.frequency.exponentialRampToValueAtTime(26, t + duration);
    gain.gain.setValueAtTime(large ? 0.22 : 0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    sub.connect(gain).connect(ctx.destination);
    sub.start(t);
    sub.stop(t + duration + 0.02);
  }

  public playCapture(friendly: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const notes = friendly ? [392, 493.88, 587.33, 783.99] : [330, 293.66, 220];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = friendly ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t + idx * 0.075);
      gain.gain.setValueAtTime(friendly ? 0.075 : 0.05, t + idx * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.075 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.075);
      osc.stop(t + idx * 0.075 + 0.23);
    });
  }

  public playUnitReady() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.065);
      gain.gain.setValueAtTime(0.06, t + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.065 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.065);
      osc.stop(t + i * 0.065 + 0.15);
    });
  }

  public playHijack() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    // The hatch closes just before the engine revs.
    this.triggerNoiseBurst(0.08, 1200, 0.08, 'bandpass');

    [220, 330, 440, 660].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t + 0.04 + i * 0.05);
      gain.gain.setValueAtTime(0.05, t + 0.04 + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04 + i * 0.05 + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + 0.04 + i * 0.05);
      osc.stop(t + 0.04 + i * 0.05 + 0.13);
    });
  }

  public playOrder() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(580, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.045);
    gain.gain.setValueAtTime(0.04, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }
}

export const sound = new SoundEngine();
