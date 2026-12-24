import { createFirebaseSyncAdapter, readFirebaseEnvConfig } from './firebaseSync';
import { createLocalSyncAdapter } from './localSync';
import type { TreeSyncAdapter } from './syncTypes';

export function createSyncAdapter(roomId: string): TreeSyncAdapter {
  const firebaseConfig = readFirebaseEnvConfig();
  if (firebaseConfig) {
    return createFirebaseSyncAdapter(roomId, firebaseConfig);
  }
  return createLocalSyncAdapter(roomId);
}
