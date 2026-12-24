import { Music2 } from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { holidayAudio } from './audio/holidayAudio';
import { liveMusicPlayer } from './audio/liveMusicPlayer';
import { ActivityFeed } from './components/ActivityFeed';
import { BottomDock } from './components/BottomDock';
import { DebugRigPanel } from './components/DebugRigPanel';
import { DecorateTray } from './components/DecorateTray';
import { FireworkPickerPopover } from './components/FireworkPickerPopover';
import { MusicPlayerPill } from './components/MusicPlayerPill';
import { NamePromptModal } from './components/NamePromptModal';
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
import type { SyncStatus } from './services/syncTypes';
import {
  ABSTRACT_FIREWORK_STYLES,
  DEFAULT_SPRING_CONFIG,
  MAX_ACTIVITY_ITEMS,
  MAX_MUSIC_FILE_BYTES,
  RANDOM_PROP_TYPES,
  type ActivityKind,
  type ActivityLogItem,
  type FireworkBroadcast,
  type FireworkSelection,
  type FireworkStyle,
  type OrnamentType,
  type PlacementDraft,
  type PresencePeer,
  type SharedMusicState,
  type SharedOrnament,
  type SpringConfig,
} from './types/tree';
import { ComboVolleyTracker, getMilestoneKey } from './utils/coopAndBookmarks';
import {
  cleanTrackTitle,
  computeSyncedPlaybackPosition,
  decodeChunksToBytes,
  encodeBytesToChunks,
  normalizeAudioMimeType,
  probeAudioDurationSec,
} from './utils/musicChunks';
import {
  canRemoveOrnament,
  getOrCreateOwnerToken,
  sanitizeRoomSlug,
} from './utils/validation';

const SURPRISE_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#38bdf8', '#ec4899', '#a855f7'];
const AUTHOR_STORAGE_KEY = 'noelrig:authorName';
const SWARM_COOLDOWN_MS = 2500;

const ORNAMENT_LABELS: Record<OrnamentType, string> = {
  polaroid: 'Polaroid',
  'photo-bauble': 'Photo Bauble',
  duck: 'Rubber Duck',
  cat: 'Pixel Cat',
  rocket: 'Toy Rocket',
  disco: 'Disco Ball',
  candy: 'Candy Cane',
  gift: 'Gift Box',
  bell: 'Golden Bell',
};

function makeRandomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function readInitialName(): string {
  try {
    return (localStorage.getItem(AUTHOR_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const roomId = useMemo(() => sanitizeRoomSlug(urlParams.get('room')), [urlParams]);
  const isDebug = urlParams.get('debug') === '1';
  const adminKey = import.meta.env.VITE_ADMIN_KEY?.trim() || undefined;
  const ownerToken = useMemo(() => getOrCreateOwnerToken(), []);

  const syncAdapterRef = useRef<ReturnType<typeof createSyncAdapter> | null>(null);
  const [syncMode, setSyncMode] = useState<'firebase' | 'local'>('local');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ state: 'connecting' });

  const [rig, setRig] = useState<RigHandle>(() => buildProceduralRiggedTree());
  const rigRef = useRef<RigHandle>(rig);
  rigRef.current = rig;

  const [ornaments, setOrnaments] = useState<SharedOrnament[]>([]);
  const [activityItems, setActivityItems] = useState<ActivityLogItem[]>([]);
  const [presencePeers, setPresencePeers] = useState<PresencePeer[]>([]);
  const [musicState, setMusicState] = useState<SharedMusicState | null>(null);
  const musicStateRef = useRef<SharedMusicState | null>(null);
  musicStateRef.current = musicState;
  const [musicUploadingTitle, setMusicUploadingTitle] = useState<string | null>(null);
  const [musicUploadProgress, setMusicUploadProgress] = useState(0);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [onlineCount, setOnlineCount] = useState(1);
  const [muted, setMuted] = useState(false);

  const [trayOpen, setTrayOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedFireworkStyle, setSelectedFireworkStyle] =
    useState<FireworkSelection>('random');
  const [placementDraft, setPlacementDraft] = useState<PlacementDraft | null>(null);
  const [aimMode, setAimMode] = useState(false);
  const [selectedOrnamentId, setSelectedOrnamentId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ ornamentId: string; nonce: number } | null>(
    null,
  );
  const [swarmCoolingDown, setSwarmCoolingDown] = useState(false);
  const [comboFlash, setComboFlash] = useState(false);
  const [goldenMinuteActive, setGoldenMinuteActive] = useState(false);

  const [showSkeleton, setShowSkeleton] = useState(false);
  const [springConfig, setSpringConfig] = useState<SpringConfig>(DEFAULT_SPRING_CONFIG);
  const [glbError, setGlbError] = useState<string | null>(null);

  const [authorName, setAuthorName] = useState<string>(() => readInitialName());
  const [hasConfirmedName, setHasConfirmedName] = useState<boolean>(
    () => readInitialName().length > 0,
  );
  const [showNamePrompt, setShowNamePrompt] = useState<boolean>(
    () => readInitialName().length === 0,
  );

  const fireworkQueueRef = useRef<FireworkBroadcast[]>([]);
  const localPlacedIdsRef = useRef<Set<string>>(new Set());
  const swarmCooldownTimerRef = useRef<number | null>(null);
  const comboTrackerRef = useRef<ComboVolleyTracker>(new ComboVolleyTracker(2500));
  const comboFlashTimerRef = useRef<number | null>(null);
  const goldenTimerRef = useRef<number | null>(null);
  const lastMilestoneKeyRef = useRef<string | null>(null);
  const deepLinkAppliedRef = useRef(false);
  const initialFocusId = useMemo(() => urlParams.get('focus')?.trim() || null, [urlParams]);

  const handleAuthorNameChange = useCallback((name: string) => {
    setAuthorName(name);
    try {
      localStorage.setItem(AUTHOR_STORAGE_KEY, name);
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const handleConfirmName = useCallback(
    (name: string) => {
      const clean = name.trim() || 'Guest';
      handleAuthorNameChange(clean);
      setHasConfirmedName(true);
      setShowNamePrompt(false);
    },
    [handleAuthorNameChange],
  );

  const logActivity = useCallback(
    (
      kind: ActivityKind,
      action: string,
      extras?: { ornamentId?: string; comboCount?: number; actorOverride?: string },
    ) => {
      const actor = extras?.actorOverride ?? (authorName.trim() || 'Guest');
      const item: ActivityLogItem = {
        id: makeRandomId('act'),
        actorName: actor,
        action,
        kind,
        createdAt: Date.now(),
        ...(extras?.ornamentId ? { ornamentId: extras.ornamentId } : {}),
        ...(extras?.comboCount !== undefined ? { comboCount: extras.comboCount } : {}),
      };
      setActivityItems((prev) =>
        [item, ...prev.filter((p) => p.id !== item.id)]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, MAX_ACTIVITY_ITEMS),
      );
      void syncAdapterRef.current?.addActivity(item);
    },
    [authorName],
  );

  const handleComboCheck = useCallback(
    (fw: FireworkBroadcast) => {
      if (fw.comboCount || fw.isBarrage) return;
      const combo = comboTrackerRef.current.record(fw);
      if (!combo) return;

      // Trigger subtle screen-edge flash + deterministic upgraded finale burst
      setComboFlash(true);
      if (comboFlashTimerRef.current !== null) {
        window.clearTimeout(comboFlashTimerRef.current);
      }
      comboFlashTimerRef.current = window.setTimeout(() => {
        setComboFlash(false);
        comboFlashTimerRef.current = null;
      }, 650);

      holidayAudio.playComboChime(combo.comboCount);
      fireworkQueueRef.current.push({
        id: makeRandomId('fw_combo'),
        target: combo.target,
        style: 'double-ring',
        paletteIndex: combo.comboCount % FIREWORK_PALETTES.length,
        seed: combo.mergedSeed,
        senderId: 'combo',
        createdAt: Date.now(),
        isSwarm: true,
        swarmCount: Math.min(10, 4 + combo.comboCount * 2),
        comboCount: combo.comboCount,
      });

      const localEntry: ActivityLogItem = {
        id: makeRandomId('act_combo'),
        actorName: 'Co-op',
        action: 'burst ignited!',
        kind: 'combo',
        comboCount: combo.comboCount,
        createdAt: Date.now(),
      };
      setActivityItems((prev) =>
        [localEntry, ...prev].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_ACTIVITY_ITEMS),
      );
    },
    [],
  );

  const triggerGoldenMinute = useCallback(
    (label = 'Golden Minute finale!') => {
      setGoldenMinuteActive(true);
      if (goldenTimerRef.current !== null) {
        window.clearTimeout(goldenTimerRef.current);
      }
      goldenTimerRef.current = window.setTimeout(() => {
        setGoldenMinuteActive(false);
        goldenTimerRef.current = null;
      }, 12_000);

      holidayAudio.playComboChime(3);
      fireworkQueueRef.current.push({
        id: makeRandomId('fw_gm'),
        target: [0, 10.4, -10.2],
        style: 'merry-christmas',
        paletteIndex: 0,
        seed: Math.floor(Date.now() / 60_000) ^ 0x20261225,
        senderId: 'milestone',
        createdAt: Date.now(),
        isBarrage: true,
      });

      const entry: ActivityLogItem = {
        id: makeRandomId('act_gm'),
        actorName: 'Sky',
        action: label,
        kind: 'milestone',
        createdAt: Date.now(),
      };
      setActivityItems((prev) =>
        [entry, ...prev].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_ACTIVITY_ITEMS),
      );
    },
    [],
  );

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

  // Wire live music player autoplay callback & cleanup on unmount
  useEffect(() => {
    liveMusicPlayer.setAutoplayHandler(setAutoplayBlocked);
    return () => {
      liveMusicPlayer.setAutoplayHandler(null);
      liveMusicPlayer.dispose();
    };
  }, []);

  // Dispose active rig and timers on unmount
  useEffect(() => {
    return () => {
      rigRef.current.dispose();
      if (swarmCooldownTimerRef.current !== null) {
        window.clearTimeout(swarmCooldownTimerRef.current);
      }
      if (comboFlashTimerRef.current !== null) {
        window.clearTimeout(comboFlashTimerRef.current);
      }
      if (goldenTimerRef.current !== null) {
        window.clearTimeout(goldenTimerRef.current);
      }
    };
  }, []);

  // Synchronized Milestone Salvo timer (top-of-hour & midnight via skew-corrected server time)
  useEffect(() => {
    const id = window.setInterval(() => {
      const nowMs = syncAdapterRef.current?.getServerNowMs?.() ?? Date.now();
      const milestone = getMilestoneKey(nowMs);
      if (!milestone || lastMilestoneKeyRef.current === milestone.key) return;
      lastMilestoneKeyRef.current = milestone.key;
      triggerGoldenMinute(
        milestone.isMidnight ? 'Midnight Merry Christmas!' : 'Golden Minute finale!',
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [triggerGoldenMinute]);

  // Auto-focus deep-linked ?focus=<ornamentId> once ornaments arrive
  useEffect(() => {
    if (!initialFocusId || deepLinkAppliedRef.current || ornaments.length === 0) return;
    if (!ornaments.some((o) => o.id === initialFocusId)) return;
    deepLinkAppliedRef.current = true;
    setSelectedOrnamentId(initialFocusId);
    setFocusRequest({ ornamentId: initialFocusId, nonce: Date.now() });
  }, [initialFocusId, ornaments]);

  // Push display name updates into presence metadata for Firefly Presence Orbits
  useEffect(() => {
    if (!hasConfirmedName) return;
    syncAdapterRef.current?.updatePresenceMeta?.({ azimuth: 0, name: authorName });
  }, [hasConfirmedName, authorName]);

  const getServerNowMs = useCallback(() => {
    return syncAdapterRef.current?.getServerNowMs?.() ?? Date.now();
  }, []);

  // Create, subscribe, and cleanly dispose sync adapter (React 19 StrictMode safe)
  useEffect(() => {
    let active = true;
    const adapter = createSyncAdapter(roomId);
    syncAdapterRef.current = adapter;
    setSyncMode(adapter.mode);
    setSyncStatus(adapter.mode === 'firebase' ? { state: 'connecting' } : { state: 'connected' });

    const unsubStatus = adapter.subscribeStatus?.((status) => {
      setSyncStatus(status);
    });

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
      handleComboCheck(fw);
    });

    const unsubPresence = adapter.subscribePresence((count) => {
      setOnlineCount(Math.max(1, count));
    });

    const unsubPeers = adapter.subscribePresencePeers?.((peers) => {
      setPresencePeers(peers);
    });

    const unsubActivity = adapter.subscribeActivity((incoming) => {
      setActivityItems((prev) => {
        const merged = new Map<string, ActivityLogItem>();
        for (const item of incoming) merged.set(item.id, item);
        for (const item of prev) {
          if (!merged.has(item.id)) merged.set(item.id, item);
        }
        return Array.from(merged.values())
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, MAX_ACTIVITY_ITEMS);
      });
    });

    const unsubMusic = adapter.subscribeMusic((nextState) => {
      if (!active) return;
      setMusicState(nextState);
      if (!nextState) {
        liveMusicPlayer.clear();
        return;
      }
      const nowMs = adapter.getServerNowMs?.() ?? Date.now();
      if (liveMusicPlayer.loadedTrackId === nextState.trackId) {
        void liveMusicPlayer.sync(nextState, nowMs);
        return;
      }
      void adapter.fetchMusicChunks(nextState.trackId, nextState.chunkCount).then((chunks) => {
        if (!active || !chunks) return;
        if (musicStateRef.current?.trackId !== nextState.trackId) return;
        const bytes = decodeChunksToBytes(chunks);
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: nextState.mimeType });
        liveMusicPlayer.loadBlob(nextState.trackId, blob);
        const latest = musicStateRef.current ?? nextState;
        void liveMusicPlayer.sync(latest, adapter.getServerNowMs?.() ?? Date.now());
      });
    });

    return () => {
      active = false;
      unsubStatus?.();
      unsubOrnaments();
      unsubFireworks();
      unsubPresence();
      unsubPeers?.();
      unsubActivity();
      unsubMusic();
      adapter.dispose?.();
      if (syncAdapterRef.current === adapter) {
        syncAdapterRef.current = null;
      }
    };
  }, [roomId, handleComboCheck]);

  const launchFirework = useCallback(
    (explicitTarget?: [number, number, number]) => {
      const aspect =
        typeof window !== 'undefined' ? window.innerWidth / Math.max(1, window.innerHeight) : 1.6;
      const spreadX = Math.min(14, Math.max(4.8, aspect * 7.2));
      const style: FireworkStyle =
        selectedFireworkStyle === 'random'
          ? ABSTRACT_FIREWORK_STYLES[Math.floor(Math.random() * ABSTRACT_FIREWORK_STYLES.length)]
          : selectedFireworkStyle;
      const target: [number, number, number] = explicitTarget ?? [
        Number((style === 'merry-christmas' ? 0 : (Math.random() - 0.5) * spreadX).toFixed(2)),
        Number((style === 'merry-christmas' ? 10.4 : 8.6 + Math.random() * 2.8).toFixed(2)),
        Number((style === 'merry-christmas' ? -10.2 : -8.2 - Math.random() * 4.5).toFixed(2)),
      ];
      const size = Number(
        (style === 'merry-christmas' ? 1.35 : 0.68 + Math.random() * 0.85).toFixed(2),
      );
      const fw: FireworkBroadcast = {
        id: makeRandomId('fw'),
        target,
        style,
        paletteIndex: Math.floor(Math.random() * FIREWORK_PALETTES.length),
        seed: Math.floor(Math.random() * 0x7fffffff),
        senderId: syncAdapterRef.current?.clientId ?? 'local',
        createdAt: Date.now(),
        size,
      };
      fireworkQueueRef.current.push(fw);
      handleComboCheck(fw);
      void syncAdapterRef.current?.broadcastFirework(fw);
      logActivity(
        'firework',
        style === 'merry-christmas'
          ? 'lit Merry Christmas'
          : explicitTarget
            ? 'aimed a firework'
            : 'used fireworks',
      );
    },
    [selectedFireworkStyle, handleComboCheck, logActivity],
  );

  const launchSwarm = useCallback(() => {
    if (swarmCoolingDown) return;
    const aspect =
      typeof window !== 'undefined' ? window.innerWidth / Math.max(1, window.innerHeight) : 1.6;
    const spreadX = Math.min(13.5, Math.max(6.2, aspect * 7.2));

    const fw: FireworkBroadcast = {
      id: makeRandomId('fw_swarm'),
      target: [spreadX, 13.0, -7.5],
      style: ABSTRACT_FIREWORK_STYLES[Math.floor(Math.random() * ABSTRACT_FIREWORK_STYLES.length)],
      paletteIndex: Math.floor(Math.random() * FIREWORK_PALETTES.length),
      seed: Math.floor(Math.random() * 0x7fffffff),
      senderId: syncAdapterRef.current?.clientId ?? 'local',
      createdAt: Date.now(),
      isSwarm: true,
      swarmCount: 12,
    };

    setSwarmCoolingDown(true);
    if (swarmCooldownTimerRef.current !== null) {
      window.clearTimeout(swarmCooldownTimerRef.current);
    }
    swarmCooldownTimerRef.current = window.setTimeout(() => {
      setSwarmCoolingDown(false);
      swarmCooldownTimerRef.current = null;
    }, SWARM_COOLDOWN_MS);

    fireworkQueueRef.current.push(fw);
    void syncAdapterRef.current?.broadcastFirework(fw);
    logActivity('swarm', 'unleashed a firework swarm');
  }, [swarmCoolingDown, logActivity]);

  const launchMerryChristmasBarrage = useCallback(() => {
    if (swarmCoolingDown) return;
    setPickerOpen(false);
    setSwarmCoolingDown(true);
    if (swarmCooldownTimerRef.current !== null) {
      window.clearTimeout(swarmCooldownTimerRef.current);
    }
    swarmCooldownTimerRef.current = window.setTimeout(() => {
      setSwarmCoolingDown(false);
      swarmCooldownTimerRef.current = null;
    }, SWARM_COOLDOWN_MS);

    const fw: FireworkBroadcast = {
      id: makeRandomId('fw_barrage'),
      target: [0, 10.4, -10.2],
      style: 'merry-christmas',
      paletteIndex: 0,
      seed: Math.floor(Math.random() * 0x7fffffff),
      senderId: syncAdapterRef.current?.clientId ?? 'local',
      createdAt: Date.now(),
      isBarrage: true,
    };

    fireworkQueueRef.current.push(fw);
    holidayAudio.playComboChime(3);
    void syncAdapterRef.current?.broadcastFirework(fw);
    logActivity('swarm', 'launched Merry Xmas barrage');
  }, [swarmCoolingDown, logActivity]);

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
        size: 1.2,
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
        if (showNamePrompt && hasConfirmedName) {
          setShowNamePrompt(false);
          return;
        }
        setPlacementDraft(null);
        setAimMode(false);
        setTrayOpen(false);
        setPickerOpen(false);
        setSelectedOrnamentId(null);
        return;
      }

      if (e.code === 'Space' && !isEditable && !showNamePrompt && !e.repeat) {
        e.preventDefault();
        launchFirework();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [launchFirework, showNamePrompt, hasConfirmedName]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    holidayAudio.setMuted(nextMuted);
    liveMusicPlayer.setMuted(nextMuted);
  }, [muted]);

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

  const handleMusicFile = useCallback(
    async (file: File) => {
      setMusicError(null);
      const mimeType = normalizeAudioMimeType(file.name, file.type);
      if (!mimeType) {
        setMusicError('Unsupported file. Drop MP3, WAV, M4A, OGG, AAC, WebM, or FLAC.');
        return;
      }
      if (file.size <= 0 || file.size > MAX_MUSIC_FILE_BYTES) {
        setMusicError('Audio file must be under 10 MB.');
        return;
      }

      const title = cleanTrackTitle(file.name);
      const trackId = makeRandomId('trk');
      setMusicUploadingTitle(title);
      setMusicUploadProgress(0.05);

      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const chunks = encodeBytesToChunks(bytes);
        const blob = new Blob([buffer], { type: mimeType });
        const durationSec = await probeAudioDurationSec(blob);

        const nowMs = getServerNowMs();
        const nextTrack: SharedMusicState = {
          trackId,
          title,
          mimeType,
          chunkCount: chunks.length,
          sizeBytes: file.size,
          durationSec,
          isPlaying: true,
          offsetSec: 0,
          anchorMs: nowMs,
          uploadedBy: authorName.trim() || 'Guest',
          ownerToken,
          updatedAt: Date.now(),
        };

        // Load locally right away so playback starts instantaneously on uploader's device
        liveMusicPlayer.loadBlob(trackId, blob);
        const prevTrack = musicStateRef.current;
        await syncAdapterRef.current?.uploadMusicTrack(
          nextTrack,
          chunks,
          (fraction) => setMusicUploadProgress(fraction),
          prevTrack,
        );
        setMusicState(nextTrack);
        await liveMusicPlayer.unlockAndPlay(nextTrack, getServerNowMs());
        logActivity('music', `played ${title}`);
      } catch (err) {
        setMusicError(err instanceof Error ? err.message : 'Failed to upload audio track.');
      } finally {
        setMusicUploadingTitle(null);
        setMusicUploadProgress(0);
      }
    },
    [authorName, ownerToken, getServerNowMs, logActivity],
  );

  const handleToggleMusicPlay = useCallback(() => {
    const cur = musicStateRef.current;
    if (!cur) return;
    const nowMs = getServerNowMs();
    const currentPos = computeSyncedPlaybackPosition(cur, nowMs);
    const nextIsPlaying = !cur.isPlaying;
    const nextState: SharedMusicState = {
      ...cur,
      isPlaying: nextIsPlaying,
      offsetSec: currentPos,
      anchorMs: nowMs,
      updatedAt: Date.now(),
    };
    setMusicState(nextState);
    if (nextIsPlaying) {
      void liveMusicPlayer.unlockAndPlay(nextState, nowMs);
    } else {
      void liveMusicPlayer.sync(nextState, nowMs);
    }
    void syncAdapterRef.current?.updateMusicPlayback({
      isPlaying: nextIsPlaying,
      offsetSec: currentPos,
      anchorMs: nowMs,
    });
  }, [getServerNowMs]);

  const handleUnlockAutoplay = useCallback(() => {
    const cur = musicStateRef.current;
    if (!cur) return;
    void liveMusicPlayer.unlockAndPlay(cur, getServerNowMs());
  }, [getServerNowMs]);

  const handleClearMusic = useCallback(() => {
    const prev = musicStateRef.current;
    liveMusicPlayer.clear();
    setMusicState(null);
    setMusicError(null);
    void syncAdapterRef.current?.clearMusicTrack(prev);
  }, []);

  // Global drag-and-drop overlay for audio files (and .glb when debug is enabled)
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files'));

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFile(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFile(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      if (isDebug && /\.(glb|gltf)$/i.test(file.name)) {
        void handleUploadGlb(file);
        return;
      }
      void handleMusicFile(file);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [isDebug, handleUploadGlb, handleMusicFile]);

  const handleToggleDecorate = useCallback(() => {
    if (placementDraft) {
      setPlacementDraft(null);
      return;
    }
    setAimMode(false);
    setPickerOpen(false);
    setSelectedOrnamentId(null);
    setTrayOpen((prev) => !prev);
  }, [placementDraft]);

  const handleTogglePicker = useCallback(() => {
    setTrayOpen(false);
    setPlacementDraft(null);
    setSelectedOrnamentId(null);
    setPickerOpen((prev) => !prev);
  }, []);

  const handleToggleAim = useCallback(() => {
    setTrayOpen(false);
    setPickerOpen(false);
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
        ...(placementDraft.authorName || authorName
          ? { authorName: placementDraft.authorName || authorName }
          : {}),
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
      logActivity('decorate', `hung a ${ORNAMENT_LABELS[resolvedType]}`, {
        ornamentId: ornament.id,
      });
    },
    [placementDraft, authorName, ownerToken, logActivity],
  );

  const handleFocusOrnament = useCallback((ornamentId: string) => {
    setSelectedOrnamentId(ornamentId);
    setFocusRequest({ ornamentId, nonce: Date.now() });
  }, []);

  const handleRemoveOrnament = useCallback(
    (id: string) => {
      const target = ornaments.find((o) => o.id === id);
      setSelectedOrnamentId(null);
      holidayAudio.playRemoveChime();
      void syncAdapterRef.current?.removeOrnament(id);
      logActivity(
        'remove',
        target ? `removed a ${ORNAMENT_LABELS[target.type]}` : 'removed an ornament',
      );
    },
    [ornaments, logActivity],
  );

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

  const promptMode = placementDraft
    ? 'place'
    : aimMode
      ? 'aim'
      : goldenMinuteActive
        ? 'milestone'
        : 'none';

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
          presencePeers={presencePeers}
          placementDraft={placementDraft}
          aimMode={aimMode}
          selectedOrnamentId={selectedOrnamentId}
          focusRequest={focusRequest}
          goldenMinuteActive={goldenMinuteActive}
          showSkeleton={isDebug && showSkeleton}
          springConfig={springConfig}
          fireworkQueueRef={fireworkQueueRef}
          onPlaceOrnament={handlePlaceOrnament}
          onLaunchAtTarget={(target) => launchFirework(target)}
          onSelectOrnament={(orn) => setSelectedOrnamentId(orn ? orn.id : null)}
          onFireworkLaunchAudio={() => holidayAudio.playRocketLaunch()}
          onFireworkBoomAudio={(style, size) => holidayAudio.playFireworkBurst(style, size)}
          onCameraAzimuthChange={(az) =>
            syncAdapterRef.current?.updatePresenceMeta?.({ azimuth: az, name: authorName })
          }
          getMusicEnergy={() => liveMusicPlayer.getEnergy()}
        />
      </Canvas>

      {/* Subtle golden screen-edge flash vignette for Co-op Combo Volleys */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-10 transition-opacity duration-500 ${
          comboFlash ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          boxShadow: 'inset 0 0 90px 18px rgba(251, 191, 36, 0.32)',
        }}
      />

      {/* Hidden file input for live music upload */}
      <input
        ref={musicInputRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac,.webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleMusicFile(file);
        }}
      />

      {/* Ultra-Minimalist Top HUD */}
      <TopHud
        onlineCount={onlineCount}
        ornamentCount={ornaments.length}
        roomId={roomId}
        displayName={hasConfirmedName ? authorName : ''}
        onEditName={() => setShowNamePrompt(true)}
        syncStatus={syncStatus}
        musicPlaying={Boolean(musicState?.isPlaying)}
        onUploadMusicClick={() => musicInputRef.current?.click()}
        muted={muted}
        onToggleMute={handleToggleMute}
        promptMode={promptMode}
        onCancelPrompt={() => {
          setPlacementDraft(null);
          setAimMode(false);
        }}
      />

      {/* Minimal Live Activity Feed */}
      <ActivityFeed items={activityItems} onFocusOrnament={handleFocusOrnament} />

      {/* Live Room Music Pill */}
      <MusicPlayerPill
        musicState={musicState}
        uploadingTitle={musicUploadingTitle}
        uploadProgress={musicUploadProgress}
        error={musicError}
        muted={muted}
        autoplayBlocked={autoplayBlocked}
        getServerNowMs={getServerNowMs}
        onTogglePlay={handleToggleMusicPlay}
        onUnlockAutoplay={handleUnlockAutoplay}
        onReplaceClick={() => musicInputRef.current?.click()}
        onClear={handleClearMusic}
        onDismissError={() => setMusicError(null)}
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

      {/* Compact Firework Picker Popover */}
      {pickerOpen && (
        <FireworkPickerPopover
          selected={selectedFireworkStyle}
          barrageCoolingDown={swarmCoolingDown}
          onSelect={(style) => {
            setSelectedFireworkStyle(style);
            setPickerOpen(false);
          }}
          onLaunchBarrage={launchMerryChristmasBarrage}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {/* Centered Floating Bottom Dock */}
      <BottomDock
        trayOpen={trayOpen}
        pickerOpen={pickerOpen}
        selectedFireworkStyle={selectedFireworkStyle}
        isPlacing={Boolean(placementDraft)}
        isAiming={aimMode}
        swarmCoolingDown={swarmCoolingDown}
        onToggleDecorate={handleToggleDecorate}
        onLaunchFirework={() => launchFirework()}
        onTogglePicker={handleTogglePicker}
        onLaunchSwarm={launchSwarm}
        onToggleAim={handleToggleAim}
      />

      {/* Hidden Developer Rig Inspector (only when ?debug=1) */}
      {isDebug && (
        <DebugRigPanel
          rigName={rig.rigName}
          boneCount={rig.bones.length}
          isCustomGlb={rig.isCustomGlb}
          syncMode={syncMode}
          syncStatus={syncStatus}
          showSkeleton={showSkeleton}
          onToggleSkeleton={() => setShowSkeleton((prev) => !prev)}
          springConfig={springConfig}
          onChangeSpringConfig={setSpringConfig}
          onUploadGlb={handleUploadGlb}
          onResetTree={handleResetTree}
          onPreviewGoldenMinute={() => triggerGoldenMinute('Golden Minute preview!')}
          glbError={glbError}
        />
      )}

      {/* First-Open / Rename Display Name Prompt */}
      {showNamePrompt && (
        <NamePromptModal
          initialName={authorName}
          isRename={hasConfirmedName}
          onConfirm={handleConfirmName}
          onClose={hasConfirmedName ? () => setShowNamePrompt(false) : undefined}
        />
      )}

      {/* Full-Viewport Drag-and-Drop Audio Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/65 p-6 backdrop-blur-sm">
          <div className="studio-popover flex flex-col items-center gap-2 rounded-2xl border-dashed border-amber-300/70 px-8 py-7 text-center shadow-2xl">
            <Music2 className="h-7 w-7 text-amber-300" aria-hidden="true" />
            <p className="text-sm font-semibold text-neutral-50">
              Drop audio to play live for everyone
            </p>
            <p className="text-xs text-neutral-400">
              MP3, WAV, M4A, OGG, AAC, WebM or FLAC · max 10 MB
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
