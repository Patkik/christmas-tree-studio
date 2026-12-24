import { Music2, Pause, Play, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SharedMusicState } from '../types/tree';
import { computeSyncedPlaybackPosition } from '../utils/musicChunks';

interface MusicPlayerPillProps {
  musicState: SharedMusicState | null;
  uploadingTitle: string | null;
  uploadProgress: number;
  error: string | null;
  muted: boolean;
  autoplayBlocked: boolean;
  getServerNowMs: () => number;
  onTogglePlay: () => void;
  onUnlockAutoplay: () => void;
  onReplaceClick: () => void;
  onClear: () => void;
  onDismissError: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function MusicPlayerPill({
  musicState,
  uploadingTitle,
  uploadProgress,
  error,
  muted,
  autoplayBlocked,
  getServerNowMs,
  onTogglePlay,
  onUnlockAutoplay,
  onReplaceClick,
  onClear,
  onDismissError,
}: MusicPlayerPillProps) {
  const [positionSec, setPositionSec] = useState(0);

  useEffect(() => {
    if (!musicState) {
      setPositionSec(0);
      return;
    }
    const tick = () => {
      setPositionSec(computeSyncedPlaybackPosition(musicState, getServerNowMs()));
    };
    tick();
    if (!musicState.isPlaying) return;
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [musicState, getServerNowMs]);

  if (!uploadingTitle && !error && !musicState) return null;

  const progressPct =
    musicState && musicState.durationSec > 0
      ? Math.min(100, (positionSec / musicState.durationSec) * 100)
      : 0;

  return (
    <aside
      aria-label="Live room music"
      className="studio-surface fixed bottom-20 right-3 z-10 flex w-[min(84vw,284px)] flex-col gap-2 rounded-2xl p-2.5 text-xs text-neutral-100 shadow-xl sm:bottom-5 sm:right-4"
    >
      {uploadingTitle ? (
        <div className="flex flex-col gap-1.5 px-1">
          <div className="flex items-center gap-2">
            <Music2 className="h-3.5 w-3.5 shrink-0 animate-pulse text-amber-300" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
              Uploading {uploadingTitle}…
            </span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-amber-200">
              {Math.round(uploadProgress * 100)}%
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-amber-300 transition-[width] duration-150"
              style={{ width: `${Math.max(4, Math.round(uploadProgress * 100))}%` }}
            />
          </div>
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 px-1">
          <p className="min-w-0 flex-1 text-[11px] text-rose-200">{error}</p>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss music error"
            className="studio-btn flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      ) : musicState ? (
        <>
          <div className="flex items-center gap-2.5">
            {/* Equalizer / Music badge */}
            <div
              className="flex h-8 w-8 shrink-0 items-end justify-center gap-0.5 rounded-lg border border-white/12 bg-white/5 p-2"
              aria-hidden="true"
            >
              {[0, 0.16, 0.32].map((delay, i) => (
                <span
                  key={i}
                  className={`w-0.5 rounded-full bg-amber-300 ${
                    musicState.isPlaying && !muted ? 'eq-bar h-full' : 'h-1.5 opacity-60'
                  }`}
                  style={{ animationDelay: `${delay}s` }}
                />
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold text-neutral-50">
                {musicState.title}
              </p>
              <div className="flex items-center gap-1.5 text-[10px] text-neutral-400">
                <span className="truncate">by {musicState.uploadedBy}</span>
                {musicState.durationSec > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {formatClock(positionSec)} / {formatClock(musicState.durationSec)}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={musicState.isPlaying ? 'Pause room music' : 'Play room music'}
                title={musicState.isPlaying ? 'Pause for everyone' : 'Play for everyone'}
                className="studio-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/10 text-neutral-50 hover:bg-white/20"
              >
                {musicState.isPlaying ? (
                  <Pause className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Play className="h-3 w-3 translate-x-[0.5px]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onReplaceClick}
                aria-label="Replace music track"
                title="Drop or upload a different track"
                className="studio-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/5 text-neutral-300 hover:bg-white/15 hover:text-white"
              >
                <Upload className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onClear}
                aria-label="Stop and clear music"
                title="Clear room track"
                className="studio-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/12 bg-white/5 text-neutral-400 hover:bg-rose-500/20 hover:text-rose-200"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          {autoplayBlocked && musicState.isPlaying ? (
            <button
              type="button"
              onClick={onUnlockAutoplay}
              className="studio-btn h-7 w-full rounded-lg border border-amber-300/45 bg-amber-400/15 text-[11px] font-medium text-amber-100 hover:bg-amber-400/25"
            >
              Tap to listen live
            </button>
          ) : (
            <div className="h-0.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-amber-300/90 transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </>
      ) : null}
    </aside>
  );
}
