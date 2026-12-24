import {
  MAX_ACTIVITY_ITEMS,
  MAX_ORNAMENTS_PER_ROOM,
  type ActivityLogItem,
  type FireworkBroadcast,
  type PresencePeer,
  type SharedMusicState,
  type SharedOrnament,
} from '../types/tree';
import { validateActivity, validateMusicState, validateOrnament } from '../utils/validation';
import type { TreeSyncAdapter } from './syncTypes';

type LocalBusMessage =
  | { type: 'ornaments-updated'; senderId: string; addedId?: string }
  | { type: 'activity-updated'; senderId: string }
  | { type: 'music-updated'; senderId: string; chunks?: string[]; trackId?: string }
  | { type: 'music-request-chunks'; senderId: string; trackId: string }
  | { type: 'music-chunks-reply'; senderId: string; trackId: string; chunks: string[] }
  | { type: 'music-cleared'; senderId: string; trackId?: string }
  | { type: 'firework'; senderId: string; payload: FireworkBroadcast }
  | { type: 'presence-ping'; senderId: string; ts: number; azimuth?: number; name?: string }
  | { type: 'presence-alive'; senderId: string; ts: number; azimuth?: number; name?: string }
  | { type: 'presence-leave'; senderId: string };

const PRESENCE_HEARTBEAT_MS = 3000;
const PRESENCE_TTL_MS = 8000;

// In-memory chunk pool keeps large audio buffers out of the 5MB localStorage quota
const memoryChunks = new Map<string, string[]>();

function makeClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function readStoredOrnaments(storageKey: string): SharedOrnament[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SharedOrnament[] = [];
    for (const item of parsed) {
      const clean = validateOrnament(item);
      if (clean) valid.push(clean);
    }
    return valid.sort((a, b) => a.createdAt - b.createdAt).slice(-MAX_ORNAMENTS_PER_ROOM);
  } catch {
    return [];
  }
}

function writeStoredOrnaments(storageKey: string, list: SharedOrnament[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(list.slice(-MAX_ORNAMENTS_PER_ROOM)));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

function readStoredActivity(storageKey: string): ActivityLogItem[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: ActivityLogItem[] = [];
    for (const item of parsed) {
      const clean = validateActivity(item);
      if (clean) valid.push(clean);
    }
    return valid.sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_ACTIVITY_ITEMS);
  } catch {
    return [];
  }
}

function writeStoredActivity(storageKey: string, list: ActivityLogItem[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(list.slice(0, MAX_ACTIVITY_ITEMS)));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

function readStoredMusic(storageKey: string): SharedMusicState | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    return validateMusicState(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeStoredMusic(storageKey: string, state: SharedMusicState | null): void {
  try {
    if (!state) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function createLocalSyncAdapter(roomId: string): TreeSyncAdapter {
  const storageKey = `noelrig:v1:${roomId}:ornaments`;
  const activityKey = `noelrig:v1:${roomId}:activity`;
  const musicKey = `noelrig:v1:${roomId}:music`;
  const channelName = `noelrig:v1:${roomId}`;
  const clientId = makeClientId();

  const channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null;

  const ornamentListeners = new Set<
    (ornaments: SharedOrnament[], added: SharedOrnament[]) => void
  >();
  const activityListeners = new Set<(items: ActivityLogItem[]) => void>();
  const musicListeners = new Set<(state: SharedMusicState | null) => void>();
  const fireworkListeners = new Set<(fw: FireworkBroadcast) => void>();
  const presenceListeners = new Set<(count: number) => void>();
  const peerListeners = new Set<(peers: PresencePeer[]) => void>();
  const chunkWaiters = new Map<string, Array<(chunks: string[] | null) => void>>();

  interface PeerRecord {
    ts: number;
    azimuth: number;
    name?: string;
  }
  const peers = new Map<string, PeerRecord>();
  peers.set(clientId, { ts: Date.now(), azimuth: 0 });

  const prunePeers = () => {
    const now = Date.now();
    const self = peers.get(clientId) ?? { ts: now, azimuth: 0 };
    peers.set(clientId, { ...self, ts: now });
    for (const [id, rec] of peers.entries()) {
      if (id !== clientId && now - rec.ts > PRESENCE_TTL_MS) {
        peers.delete(id);
      }
    }
  };

  const toPeerList = (): PresencePeer[] =>
    Array.from(peers.entries()).map(([id, rec]) => ({
      clientId: id,
      azimuth: rec.azimuth,
      name: rec.name,
      isSelf: id === clientId,
    }));

  const emitPresence = () => {
    prunePeers();
    const count = Math.max(1, peers.size);
    for (const cb of presenceListeners) cb(count);
    const list = toPeerList();
    for (const cb of peerListeners) cb(list);
  };

  const emitOrnaments = (addedId?: string) => {
    const list = readStoredOrnaments(storageKey);
    const added = addedId ? list.filter((o) => o.id === addedId) : [];
    for (const cb of ornamentListeners) cb(list, added);
  };

  const emitActivity = () => {
    const list = readStoredActivity(activityKey);
    for (const cb of activityListeners) cb(list);
  };

  const emitMusic = () => {
    const state = readStoredMusic(musicKey);
    for (const cb of musicListeners) cb(state);
  };

  const post = (msg: LocalBusMessage) => {
    try {
      channel?.postMessage(msg);
    } catch {
      // Ignore closed channel
    }
  };

  const handleMessage = (ev: MessageEvent) => {
    const msg = ev.data as LocalBusMessage | undefined;
    if (!msg || typeof msg !== 'object' || msg.senderId === clientId) return;

    switch (msg.type) {
      case 'ornaments-updated':
        emitOrnaments(msg.addedId);
        break;
      case 'activity-updated':
        emitActivity();
        break;
      case 'music-updated':
        if (msg.trackId && msg.chunks) {
          memoryChunks.set(`${roomId}:${msg.trackId}`, msg.chunks);
        }
        emitMusic();
        break;
      case 'music-request-chunks': {
        const stored = memoryChunks.get(`${roomId}:${msg.trackId}`);
        if (stored) {
          post({
            type: 'music-chunks-reply',
            senderId: clientId,
            trackId: msg.trackId,
            chunks: stored,
          });
        }
        break;
      }
      case 'music-chunks-reply': {
        memoryChunks.set(`${roomId}:${msg.trackId}`, msg.chunks);
        const waiters = chunkWaiters.get(msg.trackId);
        if (waiters) {
          chunkWaiters.delete(msg.trackId);
          for (const resolve of waiters) resolve(msg.chunks);
        }
        break;
      }
      case 'music-cleared':
        if (msg.trackId) memoryChunks.delete(`${roomId}:${msg.trackId}`);
        emitMusic();
        break;
      case 'firework':
        for (const cb of fireworkListeners) cb(msg.payload);
        break;
      case 'presence-ping': {
        peers.set(msg.senderId, {
          ts: Date.now(),
          azimuth: typeof msg.azimuth === 'number' ? msg.azimuth : 0,
          name: msg.name,
        });
        const self = peers.get(clientId);
        post({
          type: 'presence-alive',
          senderId: clientId,
          ts: Date.now(),
          azimuth: self?.azimuth ?? 0,
          name: self?.name,
        });
        emitPresence();
        break;
      }
      case 'presence-alive':
        peers.set(msg.senderId, {
          ts: Date.now(),
          azimuth: typeof msg.azimuth === 'number' ? msg.azimuth : 0,
          name: msg.name,
        });
        emitPresence();
        break;
      case 'presence-leave':
        peers.delete(msg.senderId);
        emitPresence();
        break;
    }
  };

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === storageKey) {
      emitOrnaments();
    } else if (ev.key === activityKey) {
      emitActivity();
    } else if (ev.key === musicKey) {
      emitMusic();
    }
  };

  channel?.addEventListener('message', handleMessage);
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  const heartbeatTimer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          post({ type: 'presence-ping', senderId: clientId, ts: Date.now() });
          emitPresence();
        }, PRESENCE_HEARTBEAT_MS)
      : undefined;

  const handleBeforeUnload = () => {
    post({ type: 'presence-leave', senderId: clientId });
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload);
  }

  post({ type: 'presence-ping', senderId: clientId, ts: Date.now() });

  return {
    mode: 'local',
    roomId,
    clientId,

    subscribeOrnaments(onUpdate) {
      ornamentListeners.add(onUpdate);
      onUpdate(readStoredOrnaments(storageKey), []);
      return () => {
        ornamentListeners.delete(onUpdate);
      };
    },

    async addOrnament(ornament) {
      const clean = validateOrnament(ornament);
      if (!clean) throw new Error('Invalid ornament payload');
      const current = readStoredOrnaments(storageKey);
      if (current.some((o) => o.id === clean.id)) {
        return;
      }
      const next = [...current, clean].slice(-MAX_ORNAMENTS_PER_ROOM);
      writeStoredOrnaments(storageKey, next);
      emitOrnaments(clean.id);
      post({ type: 'ornaments-updated', senderId: clientId, addedId: clean.id });
    },

    async removeOrnament(ornamentId) {
      const current = readStoredOrnaments(storageKey);
      const next = current.filter((o) => o.id !== ornamentId);
      if (next.length === current.length) return;
      writeStoredOrnaments(storageKey, next);
      emitOrnaments();
      post({ type: 'ornaments-updated', senderId: clientId });
    },

    subscribeFireworks(onFirework) {
      fireworkListeners.add(onFirework);
      return () => {
        fireworkListeners.delete(onFirework);
      };
    },

    async broadcastFirework(fw) {
      post({ type: 'firework', senderId: clientId, payload: fw });
    },

    subscribePresence(onCount) {
      presenceListeners.add(onCount);
      const self = peers.get(clientId);
      post({
        type: 'presence-ping',
        senderId: clientId,
        ts: Date.now(),
        azimuth: self?.azimuth ?? 0,
        name: self?.name,
      });
      prunePeers();
      onCount(Math.max(1, peers.size));
      return () => {
        presenceListeners.delete(onCount);
      };
    },

    subscribePresencePeers(onPeers) {
      peerListeners.add(onPeers);
      prunePeers();
      onPeers(toPeerList());
      return () => {
        peerListeners.delete(onPeers);
      };
    },

    updatePresenceMeta(meta) {
      const self = peers.get(clientId) ?? { ts: Date.now(), azimuth: 0 };
      const next: PeerRecord = {
        ts: Date.now(),
        azimuth: Number.isFinite(meta.azimuth) ? meta.azimuth : self.azimuth,
        name: meta.name ?? self.name,
      };
      peers.set(clientId, next);
      post({
        type: 'presence-alive',
        senderId: clientId,
        ts: next.ts,
        azimuth: next.azimuth,
        name: next.name,
      });
    },

    subscribeActivity(onUpdate) {
      activityListeners.add(onUpdate);
      onUpdate(readStoredActivity(activityKey));
      return () => {
        activityListeners.delete(onUpdate);
      };
    },

    async addActivity(item) {
      const clean = validateActivity(item);
      if (!clean) return;
      const current = readStoredActivity(activityKey);
      if (current.some((a) => a.id === clean.id)) return;
      const next = [clean, ...current]
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_ACTIVITY_ITEMS);
      writeStoredActivity(activityKey, next);
      emitActivity();
      post({ type: 'activity-updated', senderId: clientId });
    },

    subscribeMusic(onUpdate) {
      musicListeners.add(onUpdate);
      onUpdate(readStoredMusic(musicKey));
      return () => {
        musicListeners.delete(onUpdate);
      };
    },

    async uploadMusicTrack(state, chunks, onProgress, previousTrack) {
      const clean = validateMusicState(state);
      if (!clean) throw new Error('Invalid music track metadata');
      if (previousTrack) memoryChunks.delete(`${roomId}:${previousTrack.trackId}`);
      memoryChunks.set(`${roomId}:${clean.trackId}`, [...chunks]);
      onProgress?.(1);
      writeStoredMusic(musicKey, clean);
      emitMusic();
      post({
        type: 'music-updated',
        senderId: clientId,
        trackId: clean.trackId,
        chunks: [...chunks],
      });
    },

    async fetchMusicChunks(trackId, chunkCount) {
      const local = memoryChunks.get(`${roomId}:${trackId}`);
      if (local && local.length === chunkCount) return local;
      if (!channel) return null;

      return await new Promise<string[] | null>((resolve) => {
        const list = chunkWaiters.get(trackId) ?? [];
        const timer = window.setTimeout(() => {
          const cur = chunkWaiters.get(trackId);
          if (cur) {
            chunkWaiters.set(
              trackId,
              cur.filter((fn) => fn !== wrapped),
            );
          }
          resolve(null);
        }, 1200);
        const wrapped = (chunks: string[] | null) => {
          window.clearTimeout(timer);
          resolve(chunks && chunks.length === chunkCount ? chunks : null);
        };
        list.push(wrapped);
        chunkWaiters.set(trackId, list);
        post({ type: 'music-request-chunks', senderId: clientId, trackId });
      });
    },

    async updateMusicPlayback(patch) {
      const current = readStoredMusic(musicKey);
      if (!current) return;
      const next: SharedMusicState = {
        ...current,
        isPlaying: patch.isPlaying,
        offsetSec: Math.max(0, patch.offsetSec),
        anchorMs: patch.anchorMs,
        updatedAt: Date.now(),
      };
      writeStoredMusic(musicKey, next);
      emitMusic();
      post({ type: 'music-updated', senderId: clientId });
    },

    async clearMusicTrack(previousTrack) {
      if (previousTrack) memoryChunks.delete(`${roomId}:${previousTrack.trackId}`);
      writeStoredMusic(musicKey, null);
      emitMusic();
      post({ type: 'music-cleared', senderId: clientId, trackId: previousTrack?.trackId });
    },

    dispose() {
      post({ type: 'presence-leave', senderId: clientId });
      if (heartbeatTimer !== undefined && typeof window !== 'undefined') {
        window.clearInterval(heartbeatTimer);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener('beforeunload', handleBeforeUnload);
      }
      channel?.removeEventListener('message', handleMessage);
      channel?.close();
    },
  };
}
