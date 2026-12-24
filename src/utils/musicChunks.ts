import {
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_MUSIC_TITLE_LENGTH,
  MUSIC_CHUNK_RAW_BYTES,
  type SharedMusicState,
} from '../types/tree';

const EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  wav: 'audio/wav',
  flac: 'audio/flac',
};

export function cleanTrackTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return 'Untitled Track';
  return spaced.slice(0, MAX_MUSIC_TITLE_LENGTH).trim() || 'Untitled Track';
}

export function normalizeAudioMimeType(fileName: string, reportedMime: string): string | null {
  const mime = reportedMime.trim().toLowerCase();
  if ((ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(mime)) {
    return mime === 'audio/mp3'
      ? 'audio/mpeg'
      : mime === 'audio/x-m4a'
        ? 'audio/mp4'
        : mime === 'audio/x-wav'
          ? 'audio/wav'
          : mime;
  }

  const extMatch = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  return EXTENSION_MIME_MAP[ext] ?? null;
}

function bytesToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeBytesToChunks(
  bytes: Uint8Array,
  chunkSizeBytes = MUSIC_CHUNK_RAW_BYTES,
): string[] {
  if (bytes.byteLength === 0) return [];
  const step = Math.max(1, Math.floor(chunkSizeBytes));
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += step) {
    chunks.push(bytesToBase64(bytes.subarray(offset, offset + step)));
  }
  return chunks;
}

export function decodeChunksToBytes(chunks: readonly string[]): Uint8Array {
  const decoded = chunks.map((c) => base64ToBytes(c));
  const total = decoded.reduce((sum, arr) => sum + arr.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of decoded) {
    out.set(arr, offset);
    offset += arr.byteLength;
  }
  return out;
}

export function computeSyncedPlaybackPosition(
  state: SharedMusicState,
  nowMs: number,
): number {
  const baseOffset = Math.max(0, state.offsetSec);
  const elapsed = state.isPlaying ? Math.max(0, (nowMs - state.anchorMs) / 1000) : 0;
  const raw = baseOffset + elapsed;
  if (state.durationSec > 0 && Number.isFinite(state.durationSec)) {
    return raw % state.durationSec;
  }
  return raw;
}

export async function probeAudioDurationSec(blob: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return 0;
  }
  const objectUrl = URL.createObjectURL(blob);
  const audio = document.createElement('audio');
  audio.preload = 'metadata';

  try {
    return await new Promise<number>((resolve) => {
      let settled = false;
      const finish = (val: number) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        audio.onloadedmetadata = null;
        audio.onerror = null;
        resolve(Number.isFinite(val) && val > 0 ? Number(val.toFixed(2)) : 0);
      };
      const timer = window.setTimeout(() => finish(0), 2500);
      audio.onloadedmetadata = () => finish(audio.duration);
      audio.onerror = () => finish(0);
      audio.src = objectUrl;
    });
  } finally {
    audio.removeAttribute('src');
    URL.revokeObjectURL(objectUrl);
  }
}
