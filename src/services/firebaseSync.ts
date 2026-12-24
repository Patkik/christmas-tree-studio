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
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query as fsQuery,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  FIREWORK_STYLES,
  MAX_ACTIVITY_ITEMS,
  MAX_ORNAMENTS_PER_ROOM,
  type ActivityLogItem,
  type FireworkBroadcast,
  type SharedOrnament,
} from '../types/tree';
import { validateActivity, validateOrnament } from '../utils/validation';
import type { TreeSyncAdapter } from './syncTypes';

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
  if (r.size !== undefined && (typeof r.size !== 'number' || !Number.isFinite(r.size) || r.size < 0.4 || r.size > 2.0)) {
    return false;
  }
  if (r.isSwarm !== undefined && typeof r.isSwarm !== 'boolean') return false;
  if (
    r.swarmCount !== undefined &&
    (typeof r.swarmCount !== 'number' || !Number.isFinite(r.swarmCount) || r.swarmCount < 1 || r.swarmCount > 20)
  ) {
    return false;
  }
  return true;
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

  const seenOrnamentIds = new Set<string>();
  let initialSnapshotDone = false;

  return {
    mode: 'firebase',
    roomId,
    clientId,

    subscribeOrnaments(onUpdate, onError) {
      const q = fsQuery(ornamentsCol, orderBy('createdAt', 'asc'), limit(MAX_ORNAMENTS_PER_ROOM));
      return onSnapshot(
        q,
        (snapshot) => {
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
          onError?.(err);
        },
      );
    },

    async addOrnament(ornament) {
      const validated = validateOrnament(ornament);
      if (!validated) throw new Error('Invalid ornament payload');
      // Strip undefined optional fields for Firestore compatibility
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

      await setDoc(doc(db, 'rooms', roomId, 'ornaments', validated.id), cleanDoc);
    },

    async removeOrnament(ornamentId) {
      await deleteDoc(doc(db, 'rooms', roomId, 'ornaments', ornamentId));
    },

    subscribeFireworks(onFirework) {
      const sessionStart = Date.now() - 1500;
      const seen = new Set<string>();

      if (rtdb) {
        const fwRef = query(
          ref(rtdb, `rooms/${roomId}/fireworks`),
          orderByChild('createdAt'),
          startAt(sessionStart),
        );
        return onChildAdded(fwRef, (snap) => {
          const val = snap.val();
          if (!isValidFirework(val) || seen.has(val.id) || val.senderId === clientId) return;
          seen.add(val.id);
          onFirework(val);
        });
      }

      const fwQuery = fsQuery(
        fireworksCol,
        where('createdAt', '>=', sessionStart),
        orderBy('createdAt', 'asc'),
        limit(25),
      );
      return onSnapshot(
        fwQuery,
        (snapshot) => {
          snapshot.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const val = change.doc.data();
            if (!isValidFirework(val) || seen.has(val.id) || val.senderId === clientId) return;
            seen.add(val.id);
            onFirework(val);
          });
        },
        () => undefined,
      );
    },

    async broadcastFirework(fw) {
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
    },

    subscribePresence(onCount) {
      if (rtdb) {
        const myRef = ref(rtdb, `rooms/${roomId}/presence/${clientId}`);
        const roomPresenceRef = ref(rtdb, `rooms/${roomId}/presence`);
        const connectedRef = ref(rtdb, '.info/connected');

        const unsubConn = onValue(connectedRef, (snap) => {
          if (snap.val() === true) {
            onDisconnect(myRef)
              .remove()
              .then(() => set(myRef, { ts: rtdbServerTimestamp() }))
              .catch(() => undefined);
          }
        });

        const unsubCount = onValue(roomPresenceRef, (snap) => {
          const val = snap.val() as Record<string, unknown> | null;
          const count = val ? Object.keys(val).length : 1;
          onCount(Math.max(1, count));
        });

        return () => {
          unsubConn();
          unsubCount();
          remove(myRef).catch(() => undefined);
        };
      }

      const myDocRef = doc(db, 'rooms', roomId, 'presence', clientId);
      const writeHeartbeat = () => {
        setDoc(myDocRef, { ts: Date.now() }).catch(() => undefined);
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
        (snapshot) => {
          const now = Date.now();
          let activeCount = 0;
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as { ts?: unknown };
            if (typeof data.ts === 'number' && now - data.ts < FIRESTORE_PRESENCE_TTL_MS) {
              activeCount += 1;
            }
          });
          onCount(Math.max(1, activeCount));
        },
        () => {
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
        () => undefined,
      );
    },

    async addActivity(item) {
      const clean = validateActivity(item);
      if (!clean) return;
      await setDoc(doc(db, 'rooms', roomId, 'activity', clean.id), clean);
    },
  };
}
