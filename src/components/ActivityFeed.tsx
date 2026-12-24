import { ChevronDown, ChevronUp, Link2 } from 'lucide-react';
import { useState } from 'react';
import type { ActivityKind, ActivityLogItem } from '../types/tree';
import { formatRelativeTime } from '../utils/validation';

interface ActivityFeedProps {
  items: ActivityLogItem[];
  onFocusOrnament?: (ornamentId: string) => void;
}

function dotColor(kind: ActivityKind): string {
  switch (kind) {
    case 'firework':
      return 'bg-amber-300';
    case 'swarm':
      return 'bg-orange-400 shadow-[0_0_6px_rgba(251,146,60,0.85)]';
    case 'combo':
      return 'bg-amber-200 shadow-[0_0_8px_rgba(253,230,138,0.95)]';
    case 'milestone':
      return 'bg-yellow-300 shadow-[0_0_9px_rgba(253,224,71,0.95)]';
    case 'decorate':
      return 'bg-emerald-400';
    case 'remove':
      return 'bg-rose-400';
    case 'music':
      return 'bg-sky-400 shadow-[0_0_6px_rgba(56,189,248,0.85)]';
  }
}

export function ActivityFeed({ items, onFocusOrnament }: ActivityFeedProps) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const visible = expanded ? items.slice(0, 20) : items.slice(0, 4);

  return (
    <section
      aria-label="Live activity log"
      className="pointer-events-none fixed bottom-20 left-3 z-10 flex w-[min(86vw,328px)] flex-col gap-1.5 lg:bottom-5 lg:left-4"
    >
      {items.length > 4 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="studio-btn pointer-events-auto flex w-fit items-center gap-1 rounded-full border border-white/12 bg-neutral-950/65 px-2.5 py-1 text-[10px] font-medium text-neutral-300 backdrop-blur-md hover:border-white/25 hover:text-white"
          aria-expanded={expanded}
        >
          {expanded ? (
            <>
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
              Collapse ({items.length})
            </>
          ) : (
            <>
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
              Activity ({items.length})
            </>
          )}
        </button>
      )}

      <ul
        className={`flex flex-col gap-1 ${
          expanded
            ? 'pointer-events-auto max-h-60 overflow-y-auto pr-1'
            : 'overflow-hidden'
        }`}
        aria-live="polite"
      >
        {visible.map((item, idx) => {
          const opacityClass = expanded
            ? 'opacity-95'
            : idx === 0
              ? 'opacity-100'
              : idx === 1
                ? 'opacity-85'
                : idx === 2
                  ? 'opacity-65'
                  : 'opacity-45';
          const isFocusable = Boolean(item.ornamentId && onFocusOrnament);
          const isCombo = item.kind === 'combo' && item.comboCount;

          return (
            <li
              key={item.id}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] leading-tight text-neutral-200 shadow-md backdrop-blur-md transition-opacity duration-300 ${
                isCombo
                  ? 'border-amber-300/40 bg-amber-950/55'
                  : 'border-white/10 bg-neutral-950/65'
              } ${opacityClass}`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor(item.kind)}`}
                aria-hidden="true"
              />
              {isFocusable ? (
                <button
                  type="button"
                  onClick={() => onFocusOrnament?.(item.ornamentId!)}
                  className="pointer-events-auto flex min-w-0 flex-1 items-center gap-1.5 text-left hover:text-white"
                  title="Focus camera on this ornament"
                >
                  <span className="truncate">
                    <strong className="font-semibold text-neutral-50">{item.actorName}</strong>{' '}
                    <span className="text-neutral-300">{item.action}</span>
                  </span>
                  <Link2 className="h-3 w-3 shrink-0 text-amber-300/80" aria-hidden="true" />
                </button>
              ) : (
                <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
                  {isCombo && (
                    <span className="shrink-0 rounded-full border border-amber-300/50 bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide text-amber-200">
                      {item.comboCount}x SYNC VOLLEY
                    </span>
                  )}
                  <span className="truncate">
                    <strong className="font-semibold text-neutral-50">{item.actorName}</strong>{' '}
                    <span className="text-neutral-300">{item.action}</span>
                  </span>
                </p>
              )}
              <span className="shrink-0 font-mono text-[9px] tabular-nums text-neutral-400">
                {formatRelativeTime(item.createdAt)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
