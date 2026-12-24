import { Check, Music2, Share2, User, Volume2, VolumeX, X } from 'lucide-react';
import { useState } from 'react';
import type { SyncStatus } from '../services/syncTypes';

interface TopHudProps {
  onlineCount: number;
  ornamentCount: number;
  roomId: string;
  displayName: string;
  onEditName: () => void;
  syncStatus: SyncStatus;
  musicPlaying: boolean;
  onUploadMusicClick: () => void;
  muted: boolean;
  onToggleMute: () => void;
  promptMode: 'none' | 'place' | 'aim' | 'milestone';
  onCancelPrompt: () => void;
}

export function TopHud({
  onlineCount,
  ornamentCount,
  roomId,
  displayName,
  onEditName,
  syncStatus,
  musicPlaying,
  onUploadMusicClick,
  muted,
  onToggleMute,
  promptMode,
  onCancelPrompt,
}: TopHudProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for non-HTTPS or restricted clipboard contexts
      const input = document.createElement('input');
      input.value = window.location.href;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-4">
      {/* Top-Left Live Presence & Ornament Count Pill */}
      <div className="studio-surface pointer-events-auto flex h-10 items-center gap-2.5 rounded-full px-3.5 text-xs font-medium text-neutral-100 shadow-lg">
        <span
          className="flex items-center gap-2"
          aria-live="polite"
          title={
            syncStatus.state === 'error'
              ? syncStatus.message || 'Cloud sync unavailable'
              : syncStatus.state === 'connecting'
                ? 'Connecting to shared room...'
                : 'Live sync connected'
          }
        >
          <span
            className={`h-2 w-2 rounded-full ${
              syncStatus.state === 'error'
                ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]'
                : syncStatus.state === 'connecting'
                  ? 'animate-pulse bg-neutral-400'
                  : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
            }`}
            aria-hidden="true"
          />
          <span className="tabular-nums">
            {syncStatus.state === 'error'
              ? 'Sync offline'
              : `${Math.max(1, onlineCount)} online`}
          </span>
        </span>
        <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
        <span className="tabular-nums text-neutral-300">
          {ornamentCount} {ornamentCount === 1 ? 'ornament' : 'ornaments'}
        </span>
        {displayName && (
          <>
            <span className="hidden h-3.5 w-px bg-white/15 sm:block" aria-hidden="true" />
            <button
              type="button"
              onClick={onEditName}
              className="studio-btn hidden max-w-[116px] items-center gap-1 rounded-full border border-transparent px-1.5 py-0.5 text-neutral-300 hover:border-white/20 hover:bg-white/10 hover:text-white sm:flex"
              title="Change display name"
              aria-label={`Change display name (${displayName})`}
            >
              <User className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
              <span className="truncate">{displayName}</span>
            </button>
          </>
        )}
        {roomId !== 'global-tree' && (
          <>
            <span className="hidden h-3.5 w-px bg-white/15 sm:block" aria-hidden="true" />
            <span className="hidden font-mono text-[11px] text-amber-300/90 sm:inline">
              {roomId}
            </span>
          </>
        )}
      </div>

      {/* Slim Contextual Placement / Aim Prompt */}
      {promptMode !== 'none' && (
        <div
          role="status"
          aria-live="polite"
          className="studio-surface pointer-events-auto fixed left-1/2 top-16 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-medium text-neutral-100 shadow-xl sm:top-4"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              promptMode === 'place'
                ? 'bg-amber-300'
                : promptMode === 'milestone'
                  ? 'bg-yellow-300 shadow-[0_0_8px_rgba(253,224,71,0.9)]'
                  : 'bg-sky-300'
            }`}
            aria-hidden="true"
          />
          <span>
            {promptMode === 'place'
              ? 'Tap any branch to hang • Esc to cancel'
              : promptMode === 'milestone'
                ? 'Golden Minute Finale'
                : 'Tap anywhere in the sky to launch • Esc to cancel'}
          </span>
          {promptMode !== 'milestone' && (
            <button
              type="button"
              onClick={onCancelPrompt}
              className="studio-btn -mr-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15 hover:text-white"
              aria-label="Cancel mode"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Top-Right Minimal Icon Pills */}
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onUploadMusicClick}
          className={`studio-surface studio-btn flex h-10 w-10 items-center justify-center rounded-full hover:border-white/30 hover:bg-white/10 hover:text-white ${
            musicPlaying ? 'border-amber-300/45 text-amber-200' : 'text-neutral-200'
          }`}
          aria-label="Drop or upload live music"
          title="Drop or upload an audio file to play live"
        >
          <Music2 className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="studio-surface studio-btn flex h-10 w-10 items-center justify-center rounded-full text-neutral-200 hover:border-white/30 hover:bg-white/10 hover:text-white"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          title={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? (
            <VolumeX className="h-4 w-4 text-neutral-400" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="studio-surface studio-btn flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-neutral-200 hover:border-white/30 hover:bg-white/10 hover:text-white"
          aria-label="Share room link"
          title="Copy link to share this tree"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <Share2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}
