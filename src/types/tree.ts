export type OrnamentType =
  | 'polaroid'
  | 'photo-bauble'
  | 'duck'
  | 'cat'
  | 'rocket'
  | 'disco'
  | 'candy'
  | 'gift'
  | 'bell';

export const ORNAMENT_TYPES: readonly OrnamentType[] = [
  'polaroid',
  'photo-bauble',
  'duck',
  'cat',
  'rocket',
  'disco',
  'candy',
  'gift',
  'bell',
] as const;

export const RANDOM_PROP_TYPES: readonly Exclude<OrnamentType, 'polaroid' | 'photo-bauble'>[] = [
  'duck',
  'cat',
  'rocket',
  'disco',
  'candy',
  'gift',
  'bell',
] as const;

export interface SharedOrnament {
  id: string;
  type: OrnamentType;
  imageDataUrl?: string;
  caption?: string;
  authorName?: string;
  color?: string;
  boneName: string;
  localPosition: [number, number, number];
  normal: [number, number, number];
  scale: number;
  ownerToken: string;
  createdAt: number;
}

export type FireworkStyle =
  | 'chrysanthemum'
  | 'willow'
  | 'saturn'
  | 'crossette'
  | 'heart'
  | 'star'
  | 'spiral'
  | 'palm'
  | 'double-ring'
  | 'strobe-peony'
  | 'merry-christmas';

export const FIREWORK_STYLES: readonly FireworkStyle[] = [
  'chrysanthemum',
  'willow',
  'saturn',
  'crossette',
  'heart',
  'star',
  'spiral',
  'palm',
  'double-ring',
  'strobe-peony',
  'merry-christmas',
] as const;

export const ABSTRACT_FIREWORK_STYLES: readonly Exclude<FireworkStyle, 'merry-christmas'>[] = [
  'chrysanthemum',
  'willow',
  'saturn',
  'crossette',
  'heart',
  'star',
  'spiral',
  'palm',
  'double-ring',
  'strobe-peony',
] as const;

export type FireworkSelection = 'random' | FireworkStyle;

export interface FireworkBroadcast {
  id: string;
  target: [number, number, number];
  style: FireworkStyle;
  paletteIndex: number;
  seed: number;
  senderId: string;
  createdAt: number;
  size?: number;
  isSwarm?: boolean;
  swarmCount?: number;
  isBarrage?: boolean;
  comboCount?: number;
}

export interface ExpandedFireworkSpec {
  target: [number, number, number];
  style: FireworkStyle;
  paletteIndex: number;
  seed: number;
  size: number;
  delaySec: number;
  textLines?: readonly string[];
}

export type ActivityKind =
  | 'firework'
  | 'swarm'
  | 'decorate'
  | 'remove'
  | 'music'
  | 'combo'
  | 'milestone';

export const ACTIVITY_KINDS: readonly ActivityKind[] = [
  'firework',
  'swarm',
  'decorate',
  'remove',
  'music',
  'combo',
  'milestone',
] as const;

export interface ActivityLogItem {
  id: string;
  actorName: string;
  action: string;
  kind: ActivityKind;
  createdAt: number;
  ornamentId?: string;
  comboCount?: number;
}

export interface PresencePeer {
  clientId: string;
  azimuth: number;
  name?: string;
  isSelf: boolean;
}

export interface SharedMusicState {
  trackId: string;
  title: string;
  mimeType: string;
  chunkCount: number;
  sizeBytes: number;
  durationSec: number;
  isPlaying: boolean;
  offsetSec: number;
  anchorMs: number;
  uploadedBy: string;
  ownerToken: string;
  updatedAt: number;
}

export interface PlacementDraft {
  type: OrnamentType | 'surprise';
  imageDataUrl?: string;
  caption?: string;
  authorName?: string;
  color?: string;
}

export interface SpringConfig {
  stiffness: number;
  damping: number;
}

export const DEFAULT_SPRING_CONFIG: SpringConfig = {
  stiffness: 22,
  damping: 3.6,
};

export const MAX_ORNAMENTS_PER_ROOM = 250;
export const MAX_CAPTION_LENGTH = 40;
export const MAX_AUTHOR_LENGTH = 16;
export const MAX_IMAGE_DATA_URL_LENGTH = 220_000;
export const MAX_ACTIVITY_ITEMS = 30;
export const MAX_ACTIVITY_ACTION_LENGTH = 64;

export const MAX_MUSIC_FILE_BYTES = 10 * 1024 * 1024;
export const MUSIC_CHUNK_RAW_BYTES = 480 * 1024;
export const MAX_MUSIC_CHUNKS = 24;
export const MAX_MUSIC_TITLE_LENGTH = 48;

export const ALLOWED_AUDIO_MIME_TYPES: readonly string[] = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
] as const;
