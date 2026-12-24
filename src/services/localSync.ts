import {
  MAX_ACTIVITY_ITEMS,
  MAX_ORNAMENTS_PER_ROOM,
  type ActivityLogItem,
  type FireworkBroadcast,
  type SharedOrnament,
} from '../types/tree';
import { validateActivity, validateOrnament } from '../utils/validation';
import type { TreeSyncAdapter } from './syncTypes';

type LocalBusMessage =
  | { type: 'ornaments-updated'; senderId: string; addedId?: string }
  | { type: 'activity-updated'; senderId: string }
  | { type: 'firework'; senderId: string; payload: FireworkBroadcast }
  | { type: 'presence-ping'; senderId: string; ts: number }
  | { type: 'presence-alive'; senderId: string; ts: number }
  | { type: 'presence-leave'; senderId: string };

const PRESENCE_HEARTBEAT_MS = 3000;
const PRESENCE_TTL_MS = 8000;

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

export function createLocalSyncAdapter(roomId: string): TreeSyncAdapter {
  const storageKey = `noelrig:v1:${roomId}:ornaments`;
  const activityKey = `noelrig:v1:${roomId}:activity`;
  const channelName = `noelrig:v1:${roomId}`;
  const clientId = makeClientId();

  const channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null;

  const ornamentListeners = new Set<
    (ornaments: SharedOrnament[], added: SharedOrnament[]) => void
  >();
  const activityListeners = new Set<(items: ActivityLogItem[]) => void>();
  const fireworkListeners = new Set<(fw: FireworkBroadcast) => void>();
  const presenceListeners = new Set<(count: number) => void>();

  const peers = new Map<string, number>();
  peers.set(clientId, Date.now());

  const prunePeers = () => {
    const now = Date.now();
    peers.set(clientId, now);
    for (const [id, lastSeen] of peers.entries()) {
      if (id !== clientId && now - lastSeen > PRESENCE_TTL_MS) {
        peers.delete(id);
      }
    }
  };

  const emitPresence = () => {
    prunePeers();
    const count = Math.max(1, peers.size);
    for (const cb of presenceListeners) cb(count);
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
      case 'firework':
        for (const cb of fireworkListeners) cb(msg.payload);
        break;
      case 'presence-ping':
        peers.set(msg.senderId, Date.now());
        post({ type: 'presence-alive', senderId: clientId, ts: Date.now() });
        emitPresence();
        break;
      case 'presence-alive':
        peers.set(msg.senderId, Date.now());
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

  // Initial ping for fast peer discovery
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
        return; // Idempotent write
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
      post({ type: 'presence-ping', senderId: clientId, ts: Date.now() });
      prunePeers();
      onCount(Math.max(1, peers.size));
      return () => {
        presenceListeners.delete(onCount);
      };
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
