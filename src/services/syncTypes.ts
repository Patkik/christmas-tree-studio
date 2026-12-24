import type { ActivityLogItem, FireworkBroadcast, SharedOrnament } from '../types/tree';

export type SyncMode = 'firebase' | 'local';

export interface SyncStatus {
  state: 'connected' | 'connecting' | 'error';
  code?: string;
  message?: string;
}

export interface TreeSyncAdapter {
  readonly mode: SyncMode;
  readonly roomId: string;
  readonly clientId: string;
  subscribeOrnaments: (
    onUpdate: (ornaments: SharedOrnament[], added: SharedOrnament[]) => void,
    onError?: (err: Error) => void,
  ) => () => void;
  addOrnament: (ornament: SharedOrnament) => Promise<void>;
  removeOrnament: (ornamentId: string) => Promise<void>;
  subscribeFireworks: (onFirework: (fw: FireworkBroadcast) => void) => () => void;
  broadcastFirework: (fw: FireworkBroadcast) => Promise<void>;
  subscribePresence: (onCount: (count: number) => void) => () => void;
  subscribeActivity: (onUpdate: (items: ActivityLogItem[]) => void) => () => void;
  addActivity: (item: ActivityLogItem) => Promise<void>;
  subscribeStatus?: (onStatus: (status: SyncStatus) => void) => () => void;
  dispose?: () => void;
}
