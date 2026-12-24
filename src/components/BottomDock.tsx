import { Crosshair, Plus, Sparkles, Zap } from 'lucide-react';

interface BottomDockProps {
  trayOpen: boolean;
  isPlacing: boolean;
  isAiming: boolean;
  swarmCoolingDown: boolean;
  onToggleDecorate: () => void;
  onLaunchFirework: () => void;
  onLaunchSwarm: () => void;
  onToggleAim: () => void;
}

export function BottomDock({
  trayOpen,
  isPlacing,
  isAiming,
  swarmCoolingDown,
  onToggleDecorate,
  onLaunchFirework,
  onLaunchSwarm,
  onToggleAim,
}: BottomDockProps) {
  const decorateActive = trayOpen || isPlacing;

  return (
    <nav
      aria-label="Primary actions"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto flex items-center gap-2">
        {/* Action 1: + Decorate */}
        <button
          type="button"
          onClick={onToggleDecorate}
          aria-expanded={trayOpen}
          className={`studio-btn flex h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium shadow-xl backdrop-blur-md sm:gap-2 sm:px-5 ${
            decorateActive
              ? 'border-white/40 bg-neutral-100 text-neutral-950'
              : 'border-white/15 bg-neutral-950/75 text-neutral-50 hover:border-white/30 hover:bg-neutral-900/85'
          }`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Decorate</span>
        </button>

        {/* Action 2: Firework split pill (Launch | Swarm | Aim) */}
        <div className="studio-surface flex h-11 items-center overflow-hidden rounded-full shadow-xl">
          <button
            type="button"
            onClick={onLaunchFirework}
            className="studio-btn flex h-full items-center gap-1.5 pl-3.5 pr-3 text-sm font-medium text-neutral-50 hover:bg-white/10 sm:gap-2 sm:pl-4 sm:pr-3.5"
          >
            <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span>Firework</span>
            <kbd
              className="hidden rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-neutral-300 sm:inline-block"
              aria-hidden="true"
            >
              Space
            </kbd>
          </button>

          <span className="h-5 w-px bg-white/15" aria-hidden="true" />

          <button
            type="button"
            onClick={onLaunchSwarm}
            disabled={swarmCoolingDown}
            title="Launch a full firework swarm"
            aria-label="Launch firework swarm"
            className={`studio-btn flex h-full items-center gap-1.5 px-3 text-sm font-medium sm:px-3.5 ${
              swarmCoolingDown
                ? 'cursor-not-allowed bg-amber-400/10 text-amber-200/50'
                : 'text-amber-200 hover:bg-amber-400/15 hover:text-amber-100'
            }`}
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Swarm</span>
          </button>

          <span className="h-5 w-px bg-white/15" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleAim}
            aria-pressed={isAiming}
            aria-label={isAiming ? 'Exit sky aim mode' : 'Aim firework in sky'}
            title={isAiming ? 'Exit aim mode' : 'Aim in sky'}
            className={`studio-btn flex h-full w-10 items-center justify-center sm:w-11 ${
              isAiming
                ? 'bg-amber-400/20 text-amber-200'
                : 'text-neutral-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  );
}
