import { Bone, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { SyncMode, SyncStatus } from '../services/syncTypes';
import type { SpringConfig } from '../types/tree';

interface DebugRigPanelProps {
  rigName: string;
  boneCount: number;
  isCustomGlb: boolean;
  syncMode: SyncMode;
  syncStatus: SyncStatus;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  springConfig: SpringConfig;
  onChangeSpringConfig: (next: SpringConfig) => void;
  onUploadGlb: (file: File) => void;
  onResetTree: () => void;
  onPreviewGoldenMinute?: () => void;
  glbError: string | null;
}

export function DebugRigPanel({
  rigName,
  boneCount,
  isCustomGlb,
  syncMode,
  syncStatus,
  showSkeleton,
  onToggleSkeleton,
  springConfig,
  onChangeSpringConfig,
  onUploadGlb,
  onResetTree,
  onPreviewGoldenMinute,
  glbError,
}: DebugRigPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onUploadGlb(file);
  };

  return (
    <aside
      aria-label="Developer rig inspector"
      className="studio-popover fixed right-3 top-16 z-30 flex w-72 flex-col gap-3 rounded-2xl p-3.5 text-xs text-neutral-200 shadow-2xl sm:right-4"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-amber-300">
          Rig Inspector
        </span>
        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-neutral-300">
          {syncMode === 'firebase' ? 'Firebase' : 'Local'}
        </span>
      </div>

      {syncStatus.state === 'error' && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-2 text-[11px] leading-snug text-rose-200">
          <div className="font-mono text-[10px] font-semibold uppercase text-rose-300">
            {syncStatus.code || 'sync-error'}
          </div>
          <div className="mt-0.5 break-words text-rose-100/90">{syncStatus.message}</div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
        <div className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5">
          <div className="text-[10px] text-neutral-500">RIG</div>
          <div className="truncate text-neutral-100">{rigName}</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5">
          <div className="text-[10px] text-neutral-500">BONES</div>
          <div className="tabular-nums text-emerald-300">{boneCount}</div>
        </div>
      </div>

      {/* Drag-and-drop .GLB hot swap */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`studio-btn flex flex-col items-center gap-1 rounded-xl border border-dashed px-3 py-3 text-center ${
          dragOver
            ? 'border-amber-300 bg-amber-400/10 text-amber-100'
            : 'border-white/25 bg-white/5 text-neutral-300 hover:border-white/45 hover:bg-white/10'
        }`}
      >
        <Upload className="h-4 w-4" aria-hidden="true" />
        <span className="text-[11px] font-medium">Drop .GLB / .GLTF or click</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {glbError && <p className="text-[11px] text-rose-300">{glbError}</p>}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleSkeleton}
          aria-pressed={showSkeleton}
          className={`studio-btn flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border text-[11px] font-medium ${
            showSkeleton
              ? 'border-amber-300/60 bg-amber-400/20 text-amber-200'
              : 'border-white/15 bg-white/5 text-neutral-300 hover:bg-white/10'
          }`}
        >
          <Bone className="h-3.5 w-3.5" aria-hidden="true" />
          Skeleton: {showSkeleton ? 'ON' : 'OFF'}
        </button>

        {isCustomGlb && (
          <button
            type="button"
            onClick={onResetTree}
            className="studio-btn flex h-8 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[11px] text-neutral-300 hover:bg-white/10 hover:text-white"
            title="Restore procedural rigged tree"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        )}
      </div>

      {/* Spring Stiffness / Damping Sliders */}
      <div className="flex flex-col gap-2 border-t border-white/10 pt-2.5">
        <label className="flex flex-col gap-1">
          <div className="flex justify-between font-mono text-[11px]">
            <span className="text-neutral-400">Stiffness (k)</span>
            <span className="tabular-nums text-neutral-100">{springConfig.stiffness.toFixed(0)}</span>
          </div>
          <input
            type="range"
            min={6}
            max={60}
            step={1}
            value={springConfig.stiffness}
            onChange={(e) =>
              onChangeSpringConfig({ ...springConfig, stiffness: Number(e.target.value) })
            }
            className="accent-amber-300"
          />
        </label>

        <label className="flex flex-col gap-1">
          <div className="flex justify-between font-mono text-[11px]">
            <span className="text-neutral-400">Damping (c)</span>
            <span className="tabular-nums text-neutral-100">{springConfig.damping.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={1}
            max={12}
            step={0.2}
            value={springConfig.damping}
            onChange={(e) =>
              onChangeSpringConfig({ ...springConfig, damping: Number(e.target.value) })
            }
            className="accent-amber-300"
          />
        </label>

        {onPreviewGoldenMinute && (
          <button
            type="button"
            onClick={onPreviewGoldenMinute}
            className="studio-btn mt-1 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-400/15 text-[11px] font-medium text-amber-200 hover:bg-amber-400/25"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Preview Golden Minute
          </button>
        )}
      </div>
    </aside>
  );
}
