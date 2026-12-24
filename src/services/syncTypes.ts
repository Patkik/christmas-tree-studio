import type {
  ActivityLogItem,
  FireworkBroadcast,
  SharedMusicState,
  SharedOrnament,
} from '../types/tree';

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
  subscribeMusic: (onUpdate: (state: SharedMusicState | null) => void) => () => void;
  uploadMusicTrack: (
    state: SharedMusicState,
    chunks: string[],
    onProgress?: (fraction: number) => void,
    previousTrack?: SharedMusicState | null,
  ) => Promise<void>;
  fetchMusicChunks: (trackId: string, chunkCount: number) => Promise<string[] | null>;
  updateMusicPlayback: (patch: {
    isPlaying: boolean;
    offsetSec: number;
    anchorMs: number;
  }) => Promise<void>;
  clearMusicTrack: (previousTrack?: SharedMusicState | null) => Promise<void>;
  getServerNowMs?: () => number;
  subscribeStatus?: (onStatus: (status: SyncStatus) => void) => () => void;
  dispose?: () => void;
}
