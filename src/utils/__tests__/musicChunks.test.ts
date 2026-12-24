import { describe, expect, it } from 'vitest';
import {
  cleanTrackTitle,
  computeSyncedPlaybackPosition,
  decodeChunksToBytes,
  encodeBytesToChunks,
  normalizeAudioMimeType,
} from '../musicChunks';
import type { SharedMusicState } from '../../types/tree';

describe('musicChunks utilities', () => {
  it('cleans track titles, strips extensions, and enforces max length', () => {
    expect(cleanTrackTitle('jingle_bells-remix.mp3')).toBe('jingle bells remix');
    expect(cleanTrackTitle('   .wav')).toBe('Untitled Track');
    expect(cleanTrackTitle(`${'a'.repeat(80)}.mp3`).length).toBeLessThanOrEqual(48);
  });

  it('normalizes valid audio MIME types or infers from extension, rejecting non-audio', () => {
    expect(normalizeAudioMimeType('song.mp3', 'audio/mpeg')).toBe('audio/mpeg');
    expect(normalizeAudioMimeType('song.m4a', '')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('song.wav', 'application/octet-stream')).toBe('audio/wav');
    expect(normalizeAudioMimeType('song.ogg', '')).toBe('audio/ogg');
    expect(normalizeAudioMimeType('song.flac', '')).toBe('audio/flac');
    expect(normalizeAudioMimeType('malware.exe', 'application/octet-stream')).toBeNull();
    expect(normalizeAudioMimeType('photo.png', 'image/png')).toBeNull();
    expect(normalizeAudioMimeType('tree.glb', '')).toBeNull();
  });

  it('round-trips arbitrary bytes cleanly across multiple base64 chunks', () => {
    const raw = new Uint8Array(257 * 3);
    for (let i = 0; i < raw.length; i++) {
      raw[i] = (i * 37 + 13) & 0xff;
    }
    const chunks = encodeBytesToChunks(raw, 200);
    expect(chunks.length).toBeGreaterThan(1);
    const decoded = decodeChunksToBytes(chunks);
    expect(Array.from(decoded)).toEqual(Array.from(raw));
  });

  it('computes synced playback position when paused, playing, and looping', () => {
    const base: SharedMusicState = {
      trackId: 'trk_1',
      title: 'Test Song',
      mimeType: 'audio/mpeg',
      chunkCount: 1,
      sizeBytes: 1024,
      durationSec: 100,
      isPlaying: false,
      offsetSec: 25,
      anchorMs: 10_000,
      uploadedBy: 'Pat',
      ownerToken: 'owner-123456',
      updatedAt: 10_000,
    };
    expect(computeSyncedPlaybackPosition(base, 50_000)).toBe(25);
    expect(
      computeSyncedPlaybackPosition({ ...base, isPlaying: true }, 25_000),
    ).toBeCloseTo(40);
    expect(
      computeSyncedPlaybackPosition({ ...base, isPlaying: true }, 125_000),
    ).toBeCloseTo(40);
    expect(
      computeSyncedPlaybackPosition({ ...base, isPlaying: true, durationSec: 0 }, 15_000),
    ).toBeCloseTo(30);
  });
});
