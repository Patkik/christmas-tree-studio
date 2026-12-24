import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getDatabase,
  onChildAdded,
  onDisconnect,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  serverTimestamp as rtdbServerTimestamp,
  set,
  startAt,
} from 'firebase/database';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query as fsQuery,
  serverTimestamp as fsServerTimestamp,
  setDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  FIREWORK_STYLES,
  MAX_ACTIVITY_ITEMS,
  MAX_ORNAMENTS_PER_ROOM,
  type ActivityLogItem,
  type FireworkBroadcast,
  type PresencePeer,
  type SharedMusicState,
  type SharedOrnament,
} from '../types/tree';
import { validateActivity, validateMusicState, validateOrnament } from '../utils/validation';
import type { SyncStatus, TreeSyncAdapter } from './syncTypes';

interface FirebaseEnvConfig {
  apiKey: string;
  authDomain?: string;
  databaseURL?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

const FIRESTORE_PRESENCE_HEARTBEAT_MS = 30_000;
const FIRESTORE_PRESENCE_TTL_MS = 75_000;
const CHUNK_UPLOAD_CONCURRENCY = 3;

export function readFirebaseEnvConfig(): FirebaseEnvConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (!apiKey || !projectId) return null;

  return {
    apiKey,
    projectId,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL?.trim() || undefined,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || undefined,
  };
}

function getOrInitApp(config: FirebaseEnvConfig): FirebaseApp {
  const existing = getApps().find((a) => a.name === 'noel-rig');
  if (existing) return existing;
  return initializeApp(config, 'noel-rig');
}

function isValidFirework(val: unknown): val is FireworkBroadcast {
  if (!val || typeof val !== 'object') return false;
  const r = val as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.senderId !== 'string') return false;
  if (typeof r.style !== 'string' || !(FIREWORK_STYLES as readonly string[]).includes(r.style)) {
    return false;
  }
  if (!Array.isArray(r.target) || r.target.length !== 3) return false;
  if (!r.target.every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  if (typeof r.paletteIndex !== 'number' || typeof r.seed !== 'number') return false;
  if (typeof r.createdAt !== 'number' || !Number.isFinite(r.createdAt)) return false;
  if (
    r.size !== undefined &&
    (typeof r.size !== 'number' || !Number.isFinite(r.size) || r.size < 0.4 || r.size > 2.0)
  ) {
    return false;
  }
  if (r.isSwarm !== undefined && typeof r.isSwarm !== 'boolean') return false;
  if (r.isBarrage !== undefined && typeof r.isBarrage !== 'boolean') return false;
  if (
    r.swarmCount !== undefined &&
    (typeof r.swarmCount !== 'number' ||
      !Number.isFinite(r.swarmCount) ||
      r.swarmCount < 1 ||
      r.swarmCount > 20)
  ) {
    return false;
  }
  return true;
}

function toTimestampMillis(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return null;
}

export function createFirebaseSyncAdapter(
  roomId: string,
  config: FirebaseEnvConfig,
): TreeSyncAdapter {
  const app = getOrInitApp(config);
  const db = getFirestore(app);
  const rtdb = config.databaseURL ? getDatabase(app) : null;
  const clientId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `c_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  const ornamentsCol = collection(db, 'rooms', roomId, 'ornaments');
  const fireworksCol = collection(db, 'rooms', roomId, 'fireworks');
  const presenceCol = collection(db, 'rooms', roomId, 'presence');
  const activityCol = collection(db, 'rooms', roomId, 'activity');
  const musicCurrentRef = doc(db, 'rooms', roomId, 'music', 'current');

  const seenOrnamentIds = new Set<string>();
  let initialSnapshotDone = false;
  let serverClockOffsetMs = 0;
  let localAzimuth = 0;
  let localName = '';
  let lastMetaWriteMs = 0;
  let lastWrittenAzimuth = 0;
  const peerListeners = new Set<(peers: PresencePeer[]) => void>();
  let latestPeers: PresencePeer[] = [];

  const statusListeners = new Set<(status: SyncStatus) => void>();
  let currentStatus: SyncStatus = { state: 'connecting' };

  const reportStatus = (next: SyncStatus) => {
    currentStatus = next;
    for (const cb of statusListeners) cb(next);
  };

  const reportError = (err: unknown) => {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? 'unknown')
        : 'sync-error';
    const message =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
          ? err
          : 'Cloud sync failed';
    console.error('[NoelRig Sync]', code, message);
    reportStatus({ state: 'error', code, message });
  };

  const deleteTrackChunksBestEffort = (track: SharedMusicState | null | undefined) => {
    if (!track) return;
    for (let i = 0; i < track.chunkCount; i++) {
      deleteDoc(doc(db, 'rooms', roomId, 'musicChunks', `${track.trackId}_${i}`)).catch(
        () => undefined,
      );
    }
  };

  return {
    mode: 'firebase',
    roomId,
    clientId,

    getServerNowMs() {
      return Date.now() + serverClockOffsetMs;
    },

    subscribeStatus(onStatus) {
      statusListeners.add(onStatus);
      onStatus(currentStatus);
      return () => {
        statusListeners.delete(onStatus);
      };
    },

    subscribeOrnaments(onUpdate, onError) {
      const q = fsQuery(ornamentsCol, orderBy('createdAt', 'asc'), limit(MAX_ORNAMENTS_PER_ROOM));
      return onSnapshot(
        q,
        (snapshot) => {
          if (!snapshot.metadata.fromCache) {
            reportStatus({ state: 'connected' });
          }

          const all: SharedOrnament[] = [];
          const added: SharedOrnament[] = [];

          snapshot.forEach((docSnap) => {
            const parsed = validateOrnament(docSnap.data());
            if (!parsed) return;
            all.push(parsed);
            if (initialSnapshotDone && !seenOrnamentIds.has(parsed.id)) {
              added.push(parsed);
            }
            seenOrnamentIds.add(parsed.id);
          });

          initialSnapshotDone = true;
          onUpdate(all, added);
        },
        (err) => {
          reportError(err);
          onError?.(err);
        },
      );
    },

    async addOrnament(ornament) {
      const validated = validateOrnament(ornament);
      if (!validated) throw new Error('Invalid ornament payload');
      const cleanDoc: Record<string, unknown> = {
        id: validated.id,
        type: validated.type,
        boneName: validated.boneName,
        localPosition: validated.localPosition,
        normal: validated.normal,
        scale: validated.scale,
        ownerToken: validated.ownerToken,
        createdAt: validated.createdAt,
      };
      if (validated.imageDataUrl) cleanDoc.imageDataUrl = validated.imageDataUrl;
      if (validated.caption) cleanDoc.caption = validated.caption;
      if (validated.authorName) cleanDoc.authorName = validated.authorName;
      if (validated.color) cleanDoc.color = validated.color;

      try {
        await setDoc(doc(db, 'rooms', roomId, 'ornaments', validated.id), cleanDoc);
      } catch (err) {
        reportError(err);
      }
    },

    async removeOrnament(ornamentId) {
      try {
        await deleteDoc(doc(db, 'rooms', roomId, 'ornaments', ornamentId));
      } catch (err) {
        reportError(err);
      }
    },

    subscribeFireworks(onFirework) {
      const seen = new Set<string>();

      if (rtdb) {
        const sessionStart = Date.now() - 1500;
        const fwRef = query(
          ref(rtdb, `rooms/${roomId}/fireworks`),
          orderByChild('createdAt'),
          startAt(sessionStart),
        );
        return onChildAdded(
          fwRef,
          (snap) => {
            const val = snap.val();
            if (!isValidFirework(val) || seen.has(val.id) || val.senderId === clientId) return;
            seen.add(val.id);
            onFirework(val);
          },
          reportError,
        );
      }

      let initialized = false;
      const fwQuery = fsQuery(fireworksCol, orderBy('createdAt', 'desc'), limit(20));
      return onSnapshot(
        fwQuery,
        (snapshot) => {
          if (!initialized) {
            snapshot.forEach((docSnap) => {
              seen.add(docSnap.id);
              const val = docSnap.data();
              if (val && typeof val.id === 'string') seen.add(val.id);
            });
            initialized = true;
            return;
          }

          snapshot.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const val = change.doc.data();
            if (!isValidFirework(val) || seen.has(val.id) || val.senderId === clientId) return;
            seen.add(val.id);
            onFirework(val);
          });
        },
        reportError,
      );
    },

    async broadcastFirework(fw) {
      try {
        if (rtdb) {
          const listRef = ref(rtdb, `rooms/${roomId}/fireworks`);
          const entryRef = await push(listRef, fw);
          window.setTimeout(() => {
            remove(entryRef).catch(() => undefined);
          }, 6000);
          return;
        }

        const entryRef = doc(db, 'rooms', roomId, 'fireworks', fw.id);
        await setDoc(entryRef, fw);
        window.setTimeout(() => {
          deleteDoc(entryRef).catch(() => undefined);
        }, 6000);
      } catch (err) {
        reportError(err);
      }
    },

    subscribePresence(onCount) {
      if (rtdb) {
        const myRef = ref(rtdb, `rooms/${roomId}/presence/${clientId}`);
        const roomPresenceRef = ref(rtdb, `rooms/${roomId}/presence`);
        const connectedRef = ref(rtdb, '.info/connected');

        const unsubConn = onValue(
          connectedRef,
          (snap) => {
            if (snap.val() === true) {
              onDisconnect(myRef)
                .remove()
                .then(() => set(myRef, { ts: rtdbServerTimestamp() }))
                .catch(reportError);
            }
          },
          reportError,
        );

        const unsubCount = onValue(
          roomPresenceRef,
          (snap) => {
            const val = snap.val() as Record<string, unknown> | null;
            const count = val ? Object.keys(val).length : 1;
            onCount(Math.max(1, count));
          },
          reportError,
        );

        return () => {
          unsubConn();
          unsubCount();
          remove(myRef).catch(() => undefined);
        };
      }

      const myDocRef = doc(db, 'rooms', roomId, 'presence', clientId);
      const writeHeartbeat = () => {
        const payload: Record<string, unknown> = {
          ts: fsServerTimestamp(),
          azimuth: Number(localAzimuth.toFixed(3)),
        };
        if (localName) payload.name = localName.slice(0, 16);
        lastMetaWriteMs = Date.now();
        lastWrittenAzimuth = localAzimuth;
        setDoc(myDocRef, payload).catch(reportError);
      };
      writeHeartbeat();

      const heartbeatTimer = window.setInterval(
        writeHeartbeat,
        FIRESTORE_PRESENCE_HEARTBEAT_MS,
      );

      const handleBeforeUnload = () => {
        deleteDoc(myDocRef).catch(() => undefined);
      };
      window.addEventListener('beforeunload', handleBeforeUnload);

      const unsubSnapshot = onSnapshot(
        presenceCol,
        { includeMetadataChanges: false },
        (snapshot) => {
          let latestServerMs = 0;
          const rawPeers: Array<{ id: string; ms: number | null; azimuth: number; name?: string }> =
            [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as {
              ts?: unknown;
              azimuth?: unknown;
              name?: unknown;
            };
            const ms = toTimestampMillis(data.ts);
            if (docSnap.id === clientId && ms !== null) {
              serverClockOffsetMs = ms - Date.now();
            }
            rawPeers.push({
              id: docSnap.id,
              ms,
              azimuth: typeof data.azimuth === 'number' && Number.isFinite(data.azimuth)
                ? data.azimuth
                : 0,
              name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : undefined,
            });
            if (ms !== null && ms > latestServerMs) latestServerMs = ms;
          });

          const activePeers: PresencePeer[] = [];
          for (const p of rawPeers) {
            if (
              p.ms === null ||
              latestServerMs === 0 ||
              latestServerMs - p.ms < FIRESTORE_PRESENCE_TTL_MS
            ) {
              activePeers.push({
                clientId: p.id,
                azimuth: p.azimuth,
                name: p.name,
                isSelf: p.id === clientId,
              });
            }
          }
          latestPeers = activePeers;
          onCount(Math.max(1, activePeers.length));
          for (const cb of peerListeners) cb(activePeers);
        },
        (err) => {
          reportError(err);
          onCount(1);
        },
      );

      return () => {
        window.clearInterval(heartbeatTimer);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        unsubSnapshot();
        deleteDoc(myDocRef).catch(() => undefined);
      };
    },

    subscribePresencePeers(onPeers) {
      peerListeners.add(onPeers);
      onPeers(latestPeers);
      return () => {
        peerListeners.delete(onPeers);
      };
    },

    updatePresenceMeta(meta) {
      if (Number.isFinite(meta.azimuth)) localAzimuth = meta.azimuth;
      if (meta.name !== undefined) localName = meta.name.trim().slice(0, 16);
      if (rtdb) return;
      const now = Date.now();
      const deltaAz = Math.abs(localAzimuth - lastWrittenAzimuth);
      if (now - lastMetaWriteMs < 4000 || deltaAz < 0.25) return;
      lastMetaWriteMs = now;
      lastWrittenAzimuth = localAzimuth;
      const payload: Record<string, unknown> = {
        ts: fsServerTimestamp(),
        azimuth: Number(localAzimuth.toFixed(3)),
      };
      if (localName) payload.name = localName;
      setDoc(doc(db, 'rooms', roomId, 'presence', clientId), payload).catch(() => undefined);
    },

    subscribeActivity(onUpdate) {
      const q = fsQuery(activityCol, orderBy('createdAt', 'desc'), limit(MAX_ACTIVITY_ITEMS));
      return onSnapshot(
        q,
        (snapshot) => {
          const items: ActivityLogItem[] = [];
          snapshot.forEach((docSnap) => {
            const parsed = validateActivity(docSnap.data());
            if (parsed) items.push(parsed);
          });
          onUpdate(items);
        },
        reportError,
      );
    },

    async addActivity(item) {
      const clean = validateActivity(item);
      if (!clean) return;
      try {
        await setDoc(doc(db, 'rooms', roomId, 'activity', clean.id), clean);
      } catch (err) {
        reportError(err);
      }
    },

    subscribeMusic(onUpdate) {
      return onSnapshot(
        musicCurrentRef,
        (docSnap) => {
          if (!docSnap.exists()) {
            onUpdate(null);
            return;
          }
          const raw = docSnap.data() as Record<string, unknown>;
          const parsed = validateMusicState(raw);
          if (!parsed) {
            onUpdate(null);
            return;
          }
          const serverAnchorMs = toTimestampMillis(raw.anchorServerTs);
          onUpdate({
            ...parsed,
            anchorMs: serverAnchorMs ?? parsed.anchorMs,
          });
        },
        reportError,
      );
    },

    async uploadMusicTrack(state, chunks, onProgress, previousTrack) {
      const clean = validateMusicState(state);
      if (!clean) throw new Error('Invalid music track metadata');

      let completed = 0;
      for (let i = 0; i < chunks.length; i += CHUNK_UPLOAD_CONCURRENCY) {
        const batch = chunks.slice(i, i + CHUNK_UPLOAD_CONCURRENCY);
        await Promise.all(
          batch.map((data, idx) => {
            const chunkIndex = i + idx;
            return setDoc(
              doc(db, 'rooms', roomId, 'musicChunks', `${clean.trackId}_${chunkIndex}`),
              {
                trackId: clean.trackId,
                index: chunkIndex,
                data,
              },
            ).then(() => {
              completed += 1;
              onProgress?.(completed / Math.max(1, chunks.length));
            });
          }),
        );
      }

      await setDoc(musicCurrentRef, {
        ...clean,
        anchorServerTs: fsServerTimestamp(),
      });

      if (previousTrack && previousTrack.trackId !== clean.trackId) {
        deleteTrackChunksBestEffort(previousTrack);
      }
    },

    async fetchMusicChunks(trackId, chunkCount) {
      try {
        const snaps = await Promise.all(
          Array.from({ length: chunkCount }, (_, i) =>
            getDoc(doc(db, 'rooms', roomId, 'musicChunks', `${trackId}_${i}`)),
          ),
        );
        const chunks: string[] = [];
        for (const snap of snaps) {
          if (!snap.exists()) return null;
          const data = snap.data().data;
          if (typeof data !== 'string') return null;
          chunks.push(data);
        }
        return chunks;
      } catch (err) {
        reportError(err);
        return null;
      }
    },

    async updateMusicPlayback(patch) {
      try {
        await setDoc(
          musicCurrentRef,
          {
            isPlaying: patch.isPlaying,
            offsetSec: Math.max(0, patch.offsetSec),
            anchorMs: patch.anchorMs,
            anchorServerTs: fsServerTimestamp(),
            updatedAt: Date.now(),
          },
          { merge: true },
        );
      } catch (err) {
        reportError(err);
      }
    },

    async clearMusicTrack(previousTrack) {
      try {
        await deleteDoc(musicCurrentRef);
        deleteTrackChunksBestEffort(previousTrack);
      } catch (err) {
        reportError(err);
      }
    },
  };
}
