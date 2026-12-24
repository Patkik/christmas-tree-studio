import type { FireworkStyle } from '../types/tree';

const PENTATONIC_SCALE_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

class HolidayAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private pentatonicStep = 0;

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

  /** Soft 2-operator FM bell quantized to a 5-note C-major pentatonic scale. */
  playHangChime(pitchMultiplier = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noteHz =
      PENTATONIC_SCALE_HZ[this.pentatonicStep % PENTATONIC_SCALE_HZ.length] * pitchMultiplier;
    this.pentatonicStep = (this.pentatonicStep + 1) % PENTATONIC_SCALE_HZ.length;

    const carrier = ctx.createOscillator();
    const modulator = ctx.createOscillator();
    const modGain = ctx.createGain();
    const amp = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(noteHz, now);

    modulator.type = 'sine';
    modulator.frequency.setValueAtTime(noteHz * 2.005, now);

    modGain.gain.setValueAtTime(noteHz * 0.65, now);
    modGain.gain.exponentialRampToValueAtTime(0.5, now + 0.36);

    amp.gain.setValueAtTime(0.0008, now);
    amp.gain.exponentialRampToValueAtTime(0.088, now + 0.014);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    modulator.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(amp);
    amp.connect(ctx.destination);

    carrier.start(now);
    modulator.start(now);
    carrier.stop(now + 0.75);
    modulator.stop(now + 0.75);
  }

  /** Consonant rising pentatonic chord arpeggio for Co-op Combo Volleys & Milestones. */
  playComboChime(comboCount = 2): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = comboCount >= 3 ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 783.99, 1046.5];

    notes.forEach((hz, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(0.0008, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.88);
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
