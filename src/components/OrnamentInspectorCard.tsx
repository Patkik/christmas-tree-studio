import {
  Bell,
  CandyCane,
  Cat,
  Check,
  Disc3,
  Gift,
  Image as ImageIcon,
  Link2,
  Rocket,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { OrnamentType, SharedOrnament } from '../types/tree';
import { buildFocusShareUrl } from '../utils/coopAndBookmarks';
import { formatRelativeTime } from '../utils/validation';

interface OrnamentInspectorCardProps {
  ornament: SharedOrnament;
  canRemove: boolean;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const LABELS: Record<OrnamentType, string> = {
  polaroid: 'Polaroid Frame',
  'photo-bauble': 'Photo Bauble',
  duck: 'Rubber Duck',
  cat: 'Pixel Cat',
  rocket: 'Toy Rocket',
  disco: 'Disco Ball',
  candy: 'Candy Cane',
  gift: 'Gift Box',
  bell: 'Golden Bell',
};

function OrnamentIcon({ type }: { type: OrnamentType }) {
  const cls = 'h-5 w-5 text-neutral-200';
  switch (type) {
    case 'polaroid':
    case 'photo-bauble':
      return <ImageIcon className={cls} aria-hidden="true" />;
    case 'cat':
      return <Cat className={cls} aria-hidden="true" />;
    case 'rocket':
      return <Rocket className={cls} aria-hidden="true" />;
    case 'disco':
      return <Disc3 className={cls} aria-hidden="true" />;
    case 'candy':
      return <CandyCane className={cls} aria-hidden="true" />;
    case 'gift':
      return <Gift className={cls} aria-hidden="true" />;
    case 'bell':
      return <Bell className={cls} aria-hidden="true" />;
    case 'duck':
    default:
      return <Shuffle className={cls} aria-hidden="true" />;
  }
}

export function OrnamentInspectorCard({
  ornament,
  canRemove,
  onRemove,
  onClose,
}: OrnamentInspectorCardProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const isPhoto = Boolean(ornament.imageDataUrl);
  const relTime = formatRelativeTime(ornament.createdAt);

  const handleCopyDeepLink = async () => {
    const link = buildFocusShareUrl(window.location.href, ornament.id);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const input = document.createElement('input');
      input.value = link;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <aside
      role="dialog"
      aria-label={ornament.caption || LABELS[ornament.type]}
      className="studio-popover fixed left-1/2 top-20 z-30 w-[min(90vw,300px)] -translate-x-1/2 overflow-hidden rounded-2xl shadow-2xl sm:left-4 sm:top-18 sm:translate-x-0"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
        <span className="text-xs font-medium text-neutral-300">{LABELS[ornament.type]}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspection card"
          className="studio-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15 hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {isPhoto ? (
        <div className="bg-black/40 p-3">
          <img
            src={ornament.imageDataUrl}
            alt={ornament.caption || LABELS[ornament.type]}
            className={`aspect-square w-full object-cover border border-white/10 ${
              ornament.type === 'photo-bauble' ? 'rounded-full' : 'rounded-lg'
            }`}
          />
        </div>
      ) : (
        <div className="flex items-center gap-3 px-3.5 pt-3.5">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5"
            style={ornament.color ? { borderColor: `${ornament.color}66` } : undefined}
          >
            <OrnamentIcon type={ornament.type} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-neutral-50">
              {ornament.caption || LABELS[ornament.type]}
            </p>
            <p className="font-mono text-[11px] text-neutral-400">{ornament.boneName}</p>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2.5 p-3.5">
        {isPhoto && ornament.caption && (
          <p className="text-sm font-medium leading-snug text-neutral-50">{ornament.caption}</p>
        )}

        <div className="flex items-center justify-between text-xs text-neutral-400">
          <span className="truncate">
            {ornament.authorName ? `by ${ornament.authorName}` : 'Anonymous'}
          </span>
          <span className="shrink-0 tabular-nums">{relTime}</span>
        </div>

        <div className="mt-0.5 flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyDeepLink}
            className="studio-btn flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-neutral-200 hover:border-white/30 hover:bg-white/10 hover:text-white"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Link
              </>
            )}
          </button>

          {canRemove && (
            <button
              type="button"
              onClick={() => onRemove(ornament.id)}
              className="studio-btn flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 text-xs font-medium text-rose-200 hover:bg-rose-500/25 hover:text-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Remove
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
