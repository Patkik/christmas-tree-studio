import type { SharedMusicState } from '../types/tree';
import { computeSyncedPlaybackPosition } from '../utils/musicChunks';

class LiveMusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceBound = false;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private objectUrl: string | null = null;
  private currentTrackId: string | null = null;
  private smoothedEnergy = 0;
  private muted = false;
  private onAutoplayBlocked: ((blocked: boolean) => void) | null = null;

  get loadedTrackId(): string | null {
    return this.currentTrackId;
  }

  setAutoplayHandler(handler: ((blocked: boolean) => void) | null): void {
    this.onAutoplayBlocked = handler;
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const el = document.createElement('audio');
      el.loop = true;
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      el.volume = 0.72;
      el.muted = this.muted;
      this.audio = el;
    }
    return this.audio;
  }

  private ensureAnalyser(): void {
    if (this.sourceBound || typeof window === 'undefined') return;
    const el = this.audio;
    if (!el) return;
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    try {
      const ctx = this.audioCtx ?? new AudioCtor();
      this.audioCtx = ctx;
      const src = ctx.createMediaElementSource(el);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      this.analyser = analyser;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.sourceBound = true;
    } catch {
      // Fall back to direct <audio> playback if Web Audio wiring is blocked
    }
  }

  loadBlob(trackId: string, blob: Blob): void {
    const el = this.ensureAudio();
    if (!el) return;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    const url = URL.createObjectURL(blob);
    this.objectUrl = url;
    this.currentTrackId = trackId;
    el.src = url;
    el.load();
    this.ensureAnalyser();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audio) {
      this.audio.muted = muted;
    }
  }

  async sync(state: SharedMusicState, serverNowMs: number): Promise<void> {
    const el = this.audio;
    if (!el || this.currentTrackId !== state.trackId) return;

    const targetSec = computeSyncedPlaybackPosition(state, serverNowMs);
    const applySeek = () => {
      if (Math.abs(el.currentTime - targetSec) > 1.2) {
        try {
          el.currentTime = targetSec;
        } catch {
          // Ignore seek before metadata is loaded
        }
      }
    };

    if (el.readyState >= 1) {
      applySeek();
    } else {
      el.addEventListener('loadedmetadata', applySeek, { once: true });
    }

    if (state.isPlaying) {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => undefined);
      }
      try {
        await el.play();
        this.onAutoplayBlocked?.(false);
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          this.onAutoplayBlocked?.(true);
        }
      }
    } else {
      el.pause();
      this.onAutoplayBlocked?.(false);
    }
  }

  async unlockAndPlay(state: SharedMusicState, serverNowMs: number): Promise<void> {
    this.ensureAnalyser();
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => undefined);
    }
    await this.sync({ ...state, isPlaying: true }, serverNowMs);
  }

  getCurrentTime(): number {
    return this.audio?.currentTime ?? 0;
  }

  /** Returns smoothed low-frequency beat energy in [0, 1] for fairy light pulsing. */
  getEnergy(): number {
    if (!this.audio || this.audio.paused || this.muted || !this.analyser || !this.freqData) {
      this.smoothedEnergy *= 0.88;
      return this.smoothedEnergy;
    }
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    const bins = Math.min(8, this.freqData.length);
    for (let i = 0; i < bins; i++) {
      sum += this.freqData[i];
    }
    const raw = bins > 0 ? sum / (bins * 255) : 0;
    this.smoothedEnergy = this.smoothedEnergy * 0.72 + raw * 0.28;
    return this.smoothedEnergy;
  }

  clear(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.currentTrackId = null;
    this.smoothedEnergy = 0;
    this.onAutoplayBlocked?.(false);
  }

  dispose(): void {
    this.clear();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
      this.analyser = null;
      this.freqData = null;
      this.sourceBound = false;
    }
    this.audio = null;
  }
}

export const liveMusicPlayer = new LiveMusicPlayer();
