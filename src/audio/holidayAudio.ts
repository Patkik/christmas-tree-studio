import type { FireworkStyle } from '../types/tree';

class HolidayAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) this.ensureContext();
  }

  toggle(): boolean {
    this.setMuted(!this.muted);
    return !this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  playHangChime(pitchMultiplier = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [880, 1046.5, 1318.51, 1567.98];
    const baseFreq = notes[Math.floor(Math.random() * notes.length)] * pitchMultiplier;

    [1, 2.005].forEach((harmonic, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(baseFreq * harmonic, now);

      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.085 : 0.028, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.62);
    });
  }

  playRemoveChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.16);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playRocketLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft filtered air whoosh
    const dur = 0.55;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + dur);
    filter.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.045, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // Subtle rising whistle
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260 + Math.random() * 50, now);
    osc.frequency.exponentialRampToValueAtTime(860 + Math.random() * 180, now + 0.52);
    gain.gain.setValueAtTime(0.022, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  playFireworkBurst(style: FireworkStyle = 'chrysanthemum', size = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const s = Math.min(1.65, Math.max(0.6, size));

    // Warm sub-bass shell thump scaled by shell size (bigger = deeper & punchier)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    const baseSubFreq = (style === 'willow' || style === 'palm' ? 112 : 138) / Math.pow(s, 0.35);
    sub.frequency.setValueAtTime(baseSubFreq, now);
    sub.frequency.exponentialRampToValueAtTime(26 + (1.6 - s) * 8, now + 0.38 * s);
    subGain.gain.setValueAtTime(Math.min(0.28, 0.17 * s), now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42 * s);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.45 * s);

    // Primary bloom roar
    const dur =
      (style === 'willow' || style === 'palm'
        ? 1.5
        : style === 'crossette' || style === 'strobe-peony'
          ? 1.35
          : 1.05) *
      (0.8 + s * 0.25);
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    const crackly = style === 'crossette' || style === 'strobe-peony';
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, style === 'willow' ? 1.4 : 1.85);
      const crackle = crackly && i / len > 0.3 && Math.random() > 0.93 ? 2.5 : 0.65;
      data[i] = (Math.random() * 2 - 1) * env * crackle;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(crackly ? 3400 : 2100 + (1.2 - s) * 400, now);
    lp.frequency.exponentialRampToValueAtTime(320, now + dur);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(Math.min(0.22, 0.13 * s), now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // Delayed delicate crackle pops
    if (crackly || style === 'chrysanthemum' || style === 'star') {
      const pops = style === 'crossette' || style === 'strobe-peony' ? 5 : 2;
      for (let i = 0; i < pops; i++) {
        const t = now + 0.26 + i * 0.08 + Math.random() * 0.09;
        const popLen = Math.floor(ctx.sampleRate * 0.05);
        const popBuf = ctx.createBuffer(1, popLen, ctx.sampleRate);
        const popData = popBuf.getChannelData(0);
        for (let k = 0; k < popLen; k++) {
          popData[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / popLen, 2.2);
        }
        const popSrc = ctx.createBufferSource();
        popSrc.buffer = popBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1800;
        const pGain = ctx.createGain();
        pGain.gain.setValueAtTime(0.055 * Math.min(1.2, s), t);
        pGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        popSrc.connect(hp);
        hp.connect(pGain);
        pGain.connect(ctx.destination);
        popSrc.start(t);
      }
    }
  }
}

export const holidayAudio = new HolidayAudioEngine();
