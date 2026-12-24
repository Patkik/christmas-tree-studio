import { Check, Shuffle, Sparkles, X } from 'lucide-react';
import type { FireworkSelection, FireworkStyle } from '../types/tree';

interface FireworkPickerPopoverProps {
  selected: FireworkSelection;
  barrageCoolingDown: boolean;
  onSelect: (style: FireworkSelection) => void;
  onLaunchBarrage: () => void;
  onClose: () => void;
}

const STYLE_OPTIONS: ReadonlyArray<{ id: FireworkSelection; label: string }> = [
  { id: 'random', label: 'Random Mix' },
  { id: 'chrysanthemum', label: 'Chrysanthemum' },
  { id: 'willow', label: 'Golden Willow' },
  { id: 'saturn', label: 'Saturn Ring' },
  { id: 'crossette', label: 'Crossette' },
  { id: 'heart', label: 'Heart' },
  { id: 'star', label: '5-Point Star' },
  { id: 'spiral', label: 'Galaxy Spiral' },
  { id: 'palm', label: 'Palm Fronds' },
  { id: 'double-ring', label: 'Double Ring' },
  { id: 'strobe-peony', label: 'Strobe Peony' },
  { id: 'merry-christmas', label: 'Merry Xmas Text' },
];

export function formatFireworkStyleLabel(style: FireworkStyle | 'random'): string {
  return STYLE_OPTIONS.find((s) => s.id === style)?.label ?? style;
}

export function FireworkPickerPopover({
  selected,
  barrageCoolingDown,
  onSelect,
  onLaunchBarrage,
  onClose,
}: FireworkPickerPopoverProps) {
  return (
    <section
      role="dialog"
      aria-label="Select firework type"
      className="studio-popover fixed bottom-[4.75rem] left-1/2 z-30 flex w-[min(92vw,348px)] -translate-x-1/2 flex-col gap-2.5 rounded-2xl p-3 shadow-2xl"
    >
      <div className="flex items-center justify-between px-0.5">
        <span className="text-xs font-medium text-neutral-200">Firework Style</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close firework picker"
          className="studio-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/5 text-neutral-400 hover:bg-white/15 hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Featured Merry Christmas Barrage CTA */}
      <button
        type="button"
        onClick={onLaunchBarrage}
        disabled={barrageCoolingDown}
        className={`studio-btn flex h-10 w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold ${
          barrageCoolingDown
            ? 'cursor-not-allowed border-amber-300/20 bg-amber-400/10 text-amber-200/50'
            : 'border-amber-300/55 bg-gradient-to-r from-rose-500/25 via-amber-400/25 to-emerald-500/25 text-amber-50 hover:border-amber-200/80 hover:from-rose-500/35 hover:via-amber-400/35 hover:to-emerald-500/35'
        }`}
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
        <span>Merry Christmas Barrage</span>
      </button>

      {/* Selectable Firework Shapes Grid */}
      <div className="grid grid-cols-2 gap-1.5">
        {STYLE_OPTIONS.map((opt) => {
          const active = selected === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelect(opt.id)}
              aria-pressed={active}
              className={`studio-btn flex h-8 items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-[11px] font-medium ${
                active
                  ? 'border-amber-300/60 bg-amber-400/18 text-amber-100'
                  : 'border-white/10 bg-white/[0.04] text-neutral-300 hover:border-white/25 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {opt.id === 'random' && (
                  <Shuffle className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
                )}
                <span className="truncate">{opt.label}</span>
              </span>
              {active && <Check className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
