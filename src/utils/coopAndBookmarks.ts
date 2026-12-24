import type { FireworkBroadcast } from '../types/tree';

export interface ComboVolleyEvent {
  comboCount: number;
  mergedSeed: number;
  target: [number, number, number];
}

interface RecentLaunch {
  senderId: string;
  seed: number;
  target: [number, number, number];
  ts: number;
}

/**
 * Tracks recent firework launches across distinct visitors within a rolling window.
 * When 2+ different visitors launch within `windowMs`, emits a deterministic co-op
 * combo volley with an XOR-merged seed so every client renders the exact same upgrade.
 */
export class ComboVolleyTracker {
  private readonly windowMs: number;
  private recent: RecentLaunch[] = [];
  private lastReportedCount = 1;

  constructor(windowMs = 2500) {
    this.windowMs = windowMs;
  }

  record(fw: FireworkBroadcast): ComboVolleyEvent | null {
    const now = fw.createdAt;
    this.recent = this.recent.filter((entry) => now - entry.ts <= this.windowMs && now >= entry.ts - this.windowMs);

    const uniqueBefore = new Set(this.recent.map((e) => e.senderId));
    if (uniqueBefore.size < 2) {
      this.lastReportedCount = 1;
    }

    this.recent.push({
      senderId: fw.senderId,
      seed: fw.seed,
      target: fw.target,
      ts: now,
    });

    const uniqueSenders = new Map<string, RecentLaunch>();
    for (const item of this.recent) {
      uniqueSenders.set(item.senderId, item);
    }

    const comboCount = uniqueSenders.size;
    if (comboCount < 2 || comboCount <= this.lastReportedCount) {
      return null;
    }

    this.lastReportedCount = comboCount;
    let mergedSeed = 0x5f3759df;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    for (const launch of uniqueSenders.values()) {
      mergedSeed = (mergedSeed ^ Math.imul(launch.seed, 0x9e3779b1)) >>> 0;
      sumX += launch.target[0];
      sumY += launch.target[1];
      sumZ += launch.target[2];
    }

    return {
      comboCount,
      mergedSeed,
      target: [
        Number((sumX / comboCount).toFixed(2)),
        Number(Math.min(18.5, Math.max(12.2, sumY / comboCount + 1.8)).toFixed(2)),
        Number((sumZ / comboCount).toFixed(2)),
      ],
    };
  }
}

export function buildFocusShareUrl(currentHref: string, ornamentId: string): string {
  const url = new URL(currentHref);
  url.searchParams.set('focus', ornamentId);
  url.searchParams.delete('debug');
  url.searchParams.delete('admin');
  return url.toString();
}

export function getMilestoneKey(
  serverNowMs: number,
): { key: string; isMidnight: boolean } | null {
  const d = new Date(serverNowMs);
  if (d.getUTCMinutes() !== 0 || d.getUTCSeconds() > 5) {
    return null;
  }
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}-${dd}-${hh}`,
    isMidnight: d.getUTCHours() === 0,
  };
}
