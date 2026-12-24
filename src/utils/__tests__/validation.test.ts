import { describe, expect, it } from 'vitest';
import type { SharedOrnament } from '../../types/tree';
import {
  canRemoveOrnament,
  createSeededRng,
  formatRelativeTime,
  getOrCreateOwnerToken,
  isTapWithinThreshold,
  sanitizeRoomSlug,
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
});
