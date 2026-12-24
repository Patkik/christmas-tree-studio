import { describe, expect, it } from 'vitest';
import {
  FIREWORK_STYLES,
  type ActivityLogItem,
  type FireworkBroadcast,
  type SharedMusicState,
  type SharedOrnament,
} from '../../types/tree';
import {
  canRemoveOrnament,
  createSeededRng,
  expandSwarmSpecs,
  formatRelativeTime,
  getOrCreateOwnerToken,
  isTapWithinThreshold,
  sanitizeRoomSlug,
  validateActivity,
  validateMusicState,
  validateOrnament,
} from '../validation';

const validOrnament: SharedOrnament = {
  id: 'orn-123',
  type: 'duck',
  boneName: 'Branch_T1_1',
  localPosition: [0.5, 0.1, -0.3],
  normal: [0, 0, 1],
  scale: 1,
  ownerToken: 'owner-abcdef12',
  createdAt: 1_700_000_000_000,
};

describe('validation utilities', () => {
  it('sanitizes room slugs and falls back to global-tree', () => {
    expect(sanitizeRoomSlug(null)).toBe('global-tree');
    expect(sanitizeRoomSlug('')).toBe('global-tree');
    expect(sanitizeRoomSlug('!!!')).toBe('global-tree');
    expect(sanitizeRoomSlug('  Holiday_Party 2026! ')).toBe('holiday-party-2026');
    expect(sanitizeRoomSlug('a'.repeat(60)).length).toBe(40);
  });

  it('validates ornaments and rejects invalid or dangerous payloads', () => {
    expect(validateOrnament(null)).toBeNull();
    expect(validateOrnament({ ...validOrnament, type: 'evil' })).toBeNull();
    expect(validateOrnament({ ...validOrnament, localPosition: [NaN, 0, 0] })).toBeNull();
    expect(validateOrnament({ ...validOrnament, scale: 99 })).toBeNull();
    expect(
      validateOrnament({
        ...validOrnament,
        type: 'polaroid',
        imageDataUrl: 'javascript:alert(1)',
      }),
    ).toBeNull();
    expect(
      validateOrnament({
        ...validOrnament,
        type: 'polaroid',
        imageDataUrl: `data:image/webp;base64,${'A'.repeat(220_001)}`,
      }),
    ).toBeNull();

    const parsed = validateOrnament({
      ...validOrnament,
      type: 'polaroid',
      imageDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
      caption: '  Merry Christmas!  ',
      authorName: '  Pat  ',
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.caption).toBe('Merry Christmas!');
    expect(parsed?.authorName).toBe('Pat');
  });

  it('rejects captions and author names that exceed max lengths', () => {
    expect(
      validateOrnament({ ...validOrnament, caption: 'x'.repeat(41) }),
    ).toBeNull();
    expect(
      validateOrnament({ ...validOrnament, authorName: 'y'.repeat(17) }),
    ).toBeNull();
  });

  it('enforces strict < 6px tap threshold', () => {
    expect(isTapWithinThreshold({ x: 100, y: 100 }, { x: 105, y: 100 })).toBe(true);
    expect(isTapWithinThreshold({ x: 100, y: 100 }, { x: 106, y: 100 })).toBe(false);
    expect(isTapWithinThreshold({ x: 0, y: 0 }, { x: 4, y: 5 })).toBe(false);
  });

  it('gates ornament removal to ownerToken or matching admin flag', () => {
    expect(canRemoveOrnament(validOrnament, 'owner-abcdef12', '')).toBe(true);
    expect(canRemoveOrnament(validOrnament, 'other-token-99', '')).toBe(false);
    expect(canRemoveOrnament(validOrnament, 'other-token-99', '?admin=true')).toBe(true);
    expect(canRemoveOrnament(validOrnament, 'other-token-99', '?admin=true', 'secret123')).toBe(
      false,
    );
    expect(
      canRemoveOrnament(validOrnament, 'other-token-99', '?admin=secret123', 'secret123'),
    ).toBe(true);
  });

  it('produces deterministic seeded PRNG sequences in [0, 1)', () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const seqA = [a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
    seqA.forEach((n) => {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    });
  });

  it('formats relative timestamps concisely', () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeTime(now - 5_000, now)).toBe('Just now');
    expect(formatRelativeTime(now - 3 * 60_000, now)).toBe('3m ago');
    expect(formatRelativeTime(now - 2 * 3_600_000, now)).toBe('2h ago');
    expect(formatRelativeTime(now - 4 * 86_400_000, now)).toBe('4d ago');
  });

  it('persists ownerToken in localStorage', () => {
    localStorage.clear();
    const first = getOrCreateOwnerToken();
    const second = getOrCreateOwnerToken();
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(second).toBe(first);
  });

  it('validates activity log items and rejects invalid or overlong fields', () => {
    const valid: ActivityLogItem = {
      id: 'act-1',
      actorName: 'kristine',
      action: 'used fireworks',
      kind: 'firework',
      createdAt: 1_700_000_000_000,
    };
    expect(validateActivity(valid)).toEqual(valid);
    expect(validateActivity(null)).toBeNull();
    expect(validateActivity({ ...valid, kind: 'unknown' })).toBeNull();
    expect(validateActivity({ ...valid, actorName: 'a'.repeat(17) })).toBeNull();
    expect(validateActivity({ ...valid, action: 'x'.repeat(65) })).toBeNull();
    expect(validateActivity({ ...valid, createdAt: Number.NaN })).toBeNull();
  });

  it('expands single fireworks and deterministic multi-shape swarms', () => {
    const single: FireworkBroadcast = {
      id: 'fw-s',
      target: [2, 12, -6],
      style: 'heart',
      paletteIndex: 2,
      seed: 99,
      senderId: 'u1',
      createdAt: 1_700_000_000_000,
      size: 1.35,
    };
    const expandedSingle = expandSwarmSpecs(single, 8);
    expect(expandedSingle).toHaveLength(1);
    expect(expandedSingle[0].delaySec).toBe(0);
    expect(expandedSingle[0].size).toBeCloseTo(1.35);
    expect(expandedSingle[0].style).toBe('heart');

    const swarm: FireworkBroadcast = {
      ...single,
      id: 'fw-sw',
      isSwarm: true,
      swarmCount: 12,
      seed: 20261224,
    };
    const runA = expandSwarmSpecs(swarm, 8);
    const runB = expandSwarmSpecs(swarm, 8);
    expect(runA).toEqual(runB);
    expect(runA).toHaveLength(12);
    expect(new Set(runA.map((s) => s.style)).size).toBeGreaterThanOrEqual(4);
    for (const s of runA) {
      expect(FIREWORK_STYLES).toContain(s.style);
      expect(s.size).toBeGreaterThanOrEqual(0.65);
      expect(s.size).toBeLessThanOrEqual(1.65);
      expect(s.delaySec).toBeGreaterThanOrEqual(0);
    }
    // Final climax shells are staggered later than the first wave
    expect(runA[runA.length - 1].delaySec).toBeGreaterThan(runA[0].delaySec);
  });

  it('validates shared music state and rejects bad mime, oversize, or invalid chunkCount', () => {
    const valid: SharedMusicState = {
      trackId: 'trk_abc123',
      title: 'Silent Night',
      mimeType: 'audio/mpeg',
      chunkCount: 3,
      sizeBytes: 1_200_000,
      durationSec: 185,
      isPlaying: true,
      offsetSec: 12,
      anchorMs: 1_700_000_000_000,
      uploadedBy: 'Kristine',
      ownerToken: 'owner-abcdef12',
      updatedAt: 1_700_000_000_000,
    };
    expect(validateMusicState(valid)).toEqual(valid);
    expect(validateMusicState(null)).toBeNull();
    expect(validateMusicState({ ...valid, mimeType: 'text/html' })).toBeNull();
    expect(validateMusicState({ ...valid, chunkCount: 0 })).toBeNull();
    expect(validateMusicState({ ...valid, chunkCount: 25 })).toBeNull();
    expect(validateMusicState({ ...valid, sizeBytes: 11 * 1024 * 1024 })).toBeNull();
    expect(validateMusicState({ ...valid, title: 'x'.repeat(49) })).toBeNull();
  });
});
