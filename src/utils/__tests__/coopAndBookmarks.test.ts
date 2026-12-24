import { describe, expect, it } from 'vitest';
import type { FireworkBroadcast } from '../../types/tree';
import {
  buildFocusShareUrl,
  ComboVolleyTracker,
  getMilestoneKey,
} from '../coopAndBookmarks';
import { sampleTextSparkPoints } from '../fireworkText';
import { expandSwarmSpecs, validateActivity } from '../validation';

function makeFw(overrides: Partial<FireworkBroadcast> = {}): FireworkBroadcast {
  return {
    id: `fw_${Math.random().toString(36).slice(2, 8)}`,
    target: [1, 12, -6],
    style: 'chrysanthemum',
    paletteIndex: 0,
    seed: 12345,
    senderId: 'user-a',
    createdAt: 100_000,
    ...overrides,
  };
}

describe('coopAndBookmarks utilities', () => {
  it('detects co-op combo volleys when distinct visitors launch within 2.5s', () => {
    const tracker = new ComboVolleyTracker(2500);

    // Same user firing twice does NOT trigger combo
    expect(tracker.record(makeFw({ senderId: 'user-a', createdAt: 10_000 }))).toBeNull();
    expect(tracker.record(makeFw({ senderId: 'user-a', createdAt: 10_800 }))).toBeNull();

    // Second distinct visitor within 2.5s triggers 2x combo with deterministic seed
    const combo2 = tracker.record(
      makeFw({ senderId: 'user-b', seed: 999, createdAt: 11_500 }),
    );
    expect(combo2).not.toBeNull();
    expect(combo2?.comboCount).toBe(2);

    // Third distinct visitor within window triggers 3x combo
    const combo3 = tracker.record(
      makeFw({ senderId: 'user-c', seed: 555, createdAt: 12_200 }),
    );
    expect(combo3?.comboCount).toBe(3);

    // Launch outside rolling 2.5s window resets cleanly
    expect(tracker.record(makeFw({ senderId: 'user-d', createdAt: 20_000 }))).toBeNull();
  });

  it('builds shareable deep-link focus URLs preserving room and stripping debug/admin', () => {
    const url = buildFocusShareUrl(
      'https://example.com/?room=family-2026&debug=1&admin=secret',
      'orn_abc123',
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('room')).toBe('family-2026');
    expect(parsed.searchParams.get('focus')).toBe('orn_abc123');
    expect(parsed.searchParams.get('debug')).toBeNull();
    expect(parsed.searchParams.get('admin')).toBeNull();
  });

  it('detects top-of-hour and midnight Golden Minute milestones only during :00:00..:00:05', () => {
    const topHour = Date.UTC(2026, 11, 25, 14, 0, 2);
    expect(getMilestoneKey(topHour)).toEqual({
      key: '2026-12-25-14',
      isMidnight: false,
    });

    const midnight = Date.UTC(2026, 11, 25, 0, 0, 1);
    expect(getMilestoneKey(midnight)).toEqual({
      key: '2026-12-25-00',
      isMidnight: true,
    });

    const nonMilestone = Date.UTC(2026, 11, 25, 14, 0, 25);
    expect(getMilestoneKey(nonMilestone)).toBeNull();
  });

  it('samples deterministic spark points for MERRY CHRISTMAS text without canvas', () => {
    const ptsA = sampleTextSparkPoints(['MERRY', 'CHRISTMAS'], 280);
    const ptsB = sampleTextSparkPoints(['MERRY', 'CHRISTMAS'], 280);
    expect(ptsA.length).toBeGreaterThan(60);
    expect(ptsA.length).toBeLessThanOrEqual(280);
    expect(ptsA).toEqual(ptsB);
    expect(ptsA.some((p) => p.lineIndex === 0)).toBe(true);
    expect(ptsA.some((p) => p.lineIndex === 1)).toBe(true);
  });

  it('expands a deterministic 3-act Merry Christmas barrage with central text shell', () => {
    const barrage = makeFw({
      style: 'merry-christmas',
      isBarrage: true,
      seed: 20261225,
    });
    const specsA = expandSwarmSpecs(barrage, 8);
    const specsB = expandSwarmSpecs(barrage, 8);
    expect(specsA).toEqual(specsB);
    expect(specsA.length).toBeGreaterThanOrEqual(10);
    const textShell = specsA.find((s) => s.style === 'merry-christmas');
    expect(textShell).toBeDefined();
    expect(textShell?.textLines).toEqual(['MERRY', 'CHRISTMAS']);
  });

  it('validates activity entries with optional ornamentId and comboCount', () => {
    const comboItem = validateActivity({
      id: 'act_c1',
      actorName: 'Co-op',
      action: 'triggered a volley',
      kind: 'combo',
      comboCount: 3,
      createdAt: 1_700_000_000_000,
    });
    expect(comboItem?.comboCount).toBe(3);

    const ornItem = validateActivity({
      id: 'act_o1',
      actorName: 'kristine',
      action: 'hung a Rubber Duck',
      kind: 'decorate',
      ornamentId: 'orn_12345',
      createdAt: 1_700_000_000_000,
    });
    expect(ornItem?.ornamentId).toBe('orn_12345');
  });
});
