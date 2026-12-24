import { Canvas } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { holidayAudio } from './audio/holidayAudio';
import { BottomDock } from './components/BottomDock';
import { DebugRigPanel } from './components/DebugRigPanel';
import { DecorateTray } from './components/DecorateTray';
import { OrnamentInspectorCard } from './components/OrnamentInspectorCard';
import { TopHud } from './components/TopHud';
import { ChristmasTreeScene } from './scene/ChristmasTreeScene';
import { FIREWORK_PALETTES } from './scene/FireworksSystem';
import {
  applyOrnamentBounce,
  buildProceduralRiggedTree,
  type RigHandle,
} from './scene/rigEngine';
import { parseUploadedGlb, tryLoadDefaultGlb } from './scene/treeLoader';
import { createSyncAdapter } from './services/createSyncAdapter';
import {
  DEFAULT_SPRING_CONFIG,
  FIREWORK_STYLES,
  RANDOM_PROP_TYPES,
  type FireworkBroadcast,
  type FireworkStyle,
  type OrnamentType,
  type PlacementDraft,
  type SharedOrnament,
  type SpringConfig,
} from './types/tree';
import {
  canRemoveOrnament,
  getOrCreateOwnerToken,
  sanitizeRoomSlug,
} from './utils/validation';

const SURPRISE_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#38bdf8', '#ec4899', '#a855f7'];
const AUTHOR_STORAGE_KEY = 'noelrig:authorName';

function makeRandomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const roomId = useMemo(() => sanitizeRoomSlug(urlParams.get('room')), [urlParams]);
  const isDebug = urlParams.get('debug') === '1';
  const adminKey = import.meta.env.VITE_ADMIN_KEY?.trim() || undefined;
  const ownerToken = useMemo(() => getOrCreateOwnerToken(), []);

  const syncAdapterRef = useRef<ReturnType<typeof createSyncAdapter> | null>(null);
  const [syncMode, setSyncMode] = useState<'firebase' | 'local'>('local');

  const [rig, setRig] = useState<RigHandle>(() => buildProceduralRiggedTree());
  const rigRef = useRef<RigHandle>(rig);
  rigRef.current = rig;

  const [ornaments, setOrnaments] = useState<SharedOrnament[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [muted, setMuted] = useState(false);

  const [trayOpen, setTrayOpen] = useState(false);
  const [placementDraft, setPlacementDraft] = useState<PlacementDraft | null>(null);
  const [aimMode, setAimMode] = useState(false);
  const [selectedOrnamentId, setSelectedOrnamentId] = useState<string | null>(null);

  const [showSkeleton, setShowSkeleton] = useState(false);
  const [springConfig, setSpringConfig] = useState<SpringConfig>(DEFAULT_SPRING_CONFIG);
  const [glbError, setGlbError] = useState<string | null>(null);

  const [authorName, setAuthorName] = useState(() => {
    try {
      return localStorage.getItem(AUTHOR_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const fireworkQueueRef = useRef<FireworkBroadcast[]>([]);
  const localPlacedIdsRef = useRef<Set<string>>(new Set());

  const handleAuthorNameChange = useCallback((name: string) => {
    setAuthorName(name);
    try {
      localStorage.setItem(AUTHOR_STORAGE_KEY, name);
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  // Attempt to swap in /models/christmas_tree.glb if present
  useEffect(() => {
    let cancelled = false;
    void tryLoadDefaultGlb().then((loaded) => {
      if (cancelled || !loaded) return;
      setRig((prev) => {
        prev.dispose();
        return loaded;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Dispose active rig on unmount
  useEffect(() => {
    return () => {
      rigRef.current.dispose();
    };
  }, []);

  // Create, subscribe, and cleanly dispose sync adapter (React 19 StrictMode safe)
  useEffect(() => {
    const adapter = createSyncAdapter(roomId);
    syncAdapterRef.current = adapter;
    setSyncMode(adapter.mode);

    const unsubOrnaments = adapter.subscribeOrnaments((list, added) => {
      setOrnaments(list);
      for (const orn of added) {
        if (!localPlacedIdsRef.current.has(orn.id)) {
          applyOrnamentBounce(rigRef.current, orn.boneName, 0.95);
          holidayAudio.playHangChime(0.95 + Math.random() * 0.25);
        }
      }
    });

    const unsubFireworks = adapter.subscribeFireworks((fw) => {
      fireworkQueueRef.current.push(fw);
    });

    const unsubPresence = adapter.subscribePresence((count) => {
      setOnlineCount(Math.max(1, count));
    });

    return () => {
      unsubOrnaments();
      unsubFireworks();
      unsubPresence();
      adapter.dispose?.();
      if (syncAdapterRef.current === adapter) {
        syncAdapterRef.current = null;
      }
    };
  }, [roomId]);

  const launchFirework = useCallback((explicitTarget?: [number, number, number]) => {
    const aspect = typeof window !== 'undefined' ? window.innerWidth / Math.max(1, window.innerHeight) : 1.6;
    const spreadX = Math.min(14, Math.max(4.8, aspect * 7.2));
    const target: [number, number, number] = explicitTarget ?? [
      Number(((Math.random() - 0.5) * spreadX).toFixed(2)),
      Number((10.5 + Math.random() * 6.0).toFixed(2)),
      Number((-4.5 - Math.random() * 8.5).toFixed(2)),
    ];
    const style: FireworkStyle =
      FIREWORK_STYLES[Math.floor(Math.random() * FIREWORK_STYLES.length)];
    const fw: FireworkBroadcast = {
      id: makeRandomId('fw'),
      target,
      style,
      paletteIndex: Math.floor(Math.random() * FIREWORK_PALETTES.length),
      seed: Math.floor(Math.random() * 0x7fffffff),
      senderId: syncAdapterRef.current?.clientId ?? 'local',
      createdAt: Date.now(),
    };
    // Trigger locally immediately for zero perceived latency
    fireworkQueueRef.current.push(fw);
    void syncAdapterRef.current?.broadcastFirework(fw);
  }, []);

  // Welcome firework once on initial load
  useEffect(() => {
    const t = window.setTimeout(() => {
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const introX = Math.min(4.2, Math.max(1.8, aspect * 2.4));
      fireworkQueueRef.current.push({
        id: makeRandomId('fw_intro'),
        target: [introX, 13.2, -6.5],
        style: 'willow',
        paletteIndex: 0,
        seed: 20261225,
        senderId: syncAdapterRef.current?.clientId ?? 'intro',
        createdAt: Date.now(),
      });
    }, 650);
    return () => window.clearTimeout(t);
  }, []);

  // Keyboard shortcuts: Space launches firework, Esc cancels active mode/overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.code === 'Escape') {
        setPlacementDraft(null);
        setAimMode(false);
        setTrayOpen(false);
        setSelectedOrnamentId(null);
        return;
      }

      if (e.code === 'Space' && !isEditable && !e.repeat) {
        e.preventDefault();
        launchFirework();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [launchFirework]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    holidayAudio.setMuted(nextMuted);
  }, [muted]);

  const handleToggleDecorate = useCallback(() => {
    if (placementDraft) {
      setPlacementDraft(null);
      return;
    }
    setAimMode(false);
    setSelectedOrnamentId(null);
    setTrayOpen((prev) => !prev);
  }, [placementDraft]);

  const handleToggleAim = useCallback(() => {
    setTrayOpen(false);
    setPlacementDraft(null);
    setSelectedOrnamentId(null);
    setAimMode((prev) => !prev);
  }, []);

  const handleSelectDraft = useCallback((draft: PlacementDraft) => {
    setTrayOpen(false);
    setAimMode(false);
    setSelectedOrnamentId(null);
    setPlacementDraft(draft);
  }, []);

  const handlePlaceOrnament = useCallback(
    (hit: {
      boneName: string;
      localPosition: [number, number, number];
      normal: [number, number, number];
    }) => {
      if (!placementDraft) return;

      const resolvedType: OrnamentType =
        placementDraft.type === 'surprise'
          ? RANDOM_PROP_TYPES[Math.floor(Math.random() * RANDOM_PROP_TYPES.length)]
          : placementDraft.type;

      const resolvedColor =
        placementDraft.type === 'surprise'
          ? SURPRISE_COLORS[Math.floor(Math.random() * SURPRISE_COLORS.length)]
          : placementDraft.color;

      const ornament: SharedOrnament = {
        id: makeRandomId('orn'),
        type: resolvedType,
        ...(placementDraft.imageDataUrl ? { imageDataUrl: placementDraft.imageDataUrl } : {}),
        ...(placementDraft.caption ? { caption: placementDraft.caption } : {}),
        ...(placementDraft.authorName ? { authorName: placementDraft.authorName } : {}),
        ...(resolvedColor ? { color: resolvedColor } : {}),
        boneName: hit.boneName,
        localPosition: hit.localPosition,
        normal: hit.normal,
        scale: 1,
        ownerToken,
        createdAt: Date.now(),
      };

      localPlacedIdsRef.current.add(ornament.id);
      holidayAudio.playHangChime(0.92 + Math.random() * 0.28);
      setPlacementDraft(null);
      void syncAdapterRef.current?.addOrnament(ornament);
    },
    [placementDraft, ownerToken],
  );

  const handleRemoveOrnament = useCallback(
    (id: string) => {
      setSelectedOrnamentId(null);
      holidayAudio.playRemoveChime();
      void syncAdapterRef.current?.removeOrnament(id);
    },
    [],
  );

  const handleUploadGlb = useCallback(async (file: File) => {
    setGlbError(null);
    try {
      const nextRig = await parseUploadedGlb(file);
      setRig((prev) => {
        prev.dispose();
        return nextRig;
      });
    } catch (err) {
      setGlbError(err instanceof Error ? err.message : 'Failed to parse .GLB file.');
    }
  }, []);

  const handleResetTree = useCallback(() => {
    setGlbError(null);
    const procedural = buildProceduralRiggedTree();
    setRig((prev) => {
      prev.dispose();
      return procedural;
    });
  }, []);

  const selectedOrnament = useMemo(
    () => ornaments.find((o) => o.id === selectedOrnamentId) ?? null,
    [ornaments, selectedOrnamentId],
  );

  const promptMode = placementDraft ? 'place' : aimMode ? 'aim' : 'none';

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#050811]">
      {/* Full-Bleed 3D Viewport */}
      <Canvas
        dpr={[1, 1.75]}
        shadows
        camera={{ position: [0, 6.2, 14.8], fov: 45, near: 0.1, far: 220 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <ChristmasTreeScene
          rig={rig}
          ornaments={ornaments}
          placementDraft={placementDraft}
          aimMode={aimMode}
          selectedOrnamentId={selectedOrnamentId}
          showSkeleton={isDebug && showSkeleton}
          springConfig={springConfig}
          fireworkQueueRef={fireworkQueueRef}
          onPlaceOrnament={handlePlaceOrnament}
          onLaunchAtTarget={(target) => launchFirework(target)}
          onSelectOrnament={(orn) => setSelectedOrnamentId(orn ? orn.id : null)}
          onFireworkLaunchAudio={() => holidayAudio.playRocketLaunch()}
          onFireworkBoomAudio={(style) => holidayAudio.playFireworkBurst(style)}
        />
      </Canvas>

      {/* Ultra-Minimalist Top HUD */}
      <TopHud
        onlineCount={onlineCount}
        ornamentCount={ornaments.length}
        roomId={roomId}
        muted={muted}
        onToggleMute={handleToggleMute}
        promptMode={promptMode}
        onCancelPrompt={() => {
          setPlacementDraft(null);
          setAimMode(false);
        }}
      />

      {/* Ornament Inspection Card */}
      {selectedOrnament && (
        <OrnamentInspectorCard
          ornament={selectedOrnament}
          canRemove={canRemoveOrnament(
            selectedOrnament,
            ownerToken,
            window.location.search,
            adminKey,
          )}
          onRemove={handleRemoveOrnament}
          onClose={() => setSelectedOrnamentId(null)}
        />
      )}

      {/* Compact Decorate Popover Tray */}
      {trayOpen && (
        <DecorateTray
          onSelectDraft={handleSelectDraft}
          onClose={() => setTrayOpen(false)}
          defaultAuthorName={authorName}
          onAuthorNameChange={handleAuthorNameChange}
        />
      )}

      {/* Centered Floating Bottom Dock (2 primary actions) */}
      <BottomDock
        trayOpen={trayOpen}
        isPlacing={Boolean(placementDraft)}
        isAiming={aimMode}
        onToggleDecorate={handleToggleDecorate}
        onLaunchFirework={() => launchFirework()}
        onToggleAim={handleToggleAim}
      />

      {/* Hidden Developer Rig Inspector (only when ?debug=1) */}
      {isDebug && (
        <DebugRigPanel
          rigName={rig.rigName}
          boneCount={rig.bones.length}
          isCustomGlb={rig.isCustomGlb}
          syncMode={syncMode}
          showSkeleton={showSkeleton}
          onToggleSkeleton={() => setShowSkeleton((prev) => !prev)}
          springConfig={springConfig}
          onChangeSpringConfig={setSpringConfig}
          onUploadGlb={handleUploadGlb}
          onResetTree={handleResetTree}
          glbError={glbError}
        />
      )}
    </main>
  );
}

export default App;
