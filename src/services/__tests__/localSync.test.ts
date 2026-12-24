import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalSyncAdapter } from '../localSync';
import type { ActivityLogItem, FireworkBroadcast, SharedOrnament } from '../../types/tree';

class FakeBroadcastChannel {
  static channels = new Map<string, Set<FakeBroadcastChannel>>();
  name: string;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  listeners = new Set<(ev: MessageEvent) => void>();

  constructor(name: string) {
    this.name = name;
    const set = FakeBroadcastChannel.channels.get(name) ?? new Set();
    set.add(this);
    FakeBroadcastChannel.channels.set(name, set);
  }

  postMessage(data: unknown) {
    const set = FakeBroadcastChannel.channels.get(this.name);
    if (!set) return;
    for (const peer of set) {
      if (peer === this) continue;
      const ev = { data } as MessageEvent;
      peer.onmessage?.(ev);
      for (const cb of peer.listeners) cb(ev);
    }
  }

  addEventListener(type: string, cb: (ev: MessageEvent) => void) {
    if (type === 'message') this.listeners.add(cb);
  }

  removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
    if (type === 'message') this.listeners.delete(cb);
  }

  close() {
    FakeBroadcastChannel.channels.get(this.name)?.delete(this);
  }
}

const sampleOrnament: SharedOrnament = {
  id: 'orn-sync-1',
  type: 'bell',
  boneName: 'Branch_T2_1',
  localPosition: [0.4, -0.1, 0.2],
  normal: [0, 0, 1],
  scale: 1,
  ownerToken: 'owner-sync-1234',
  createdAt: Date.now(),
};

describe('localSync adapter', () => {
  beforeEach(() => {
    localStorage.clear();
    FakeBroadcastChannel.channels.clear();
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
  });

  it('persists ornaments idempotently and syncs additions/removals across tabs', async () => {
    const tabA = createLocalSyncAdapter('test-room');
    const tabB = createLocalSyncAdapter('test-room');

    let latestA: SharedOrnament[] = [];
    let latestB: SharedOrnament[] = [];
    const unsubA = tabA.subscribeOrnaments((list) => {
      latestA = list;
    });
    const unsubB = tabB.subscribeOrnaments((list) => {
      latestB = list;
    });

    await tabA.addOrnament(sampleOrnament);
    await tabA.addOrnament(sampleOrnament); // idempotent duplicate
    expect(latestA).toHaveLength(1);
    expect(latestB).toHaveLength(1);
    expect(latestB[0].id).toBe(sampleOrnament.id);

    await tabB.removeOrnament(sampleOrnament.id);
    expect(latestA).toHaveLength(0);
    expect(latestB).toHaveLength(0);

    unsubA();
    unsubB();
    tabA.dispose?.();
    tabB.dispose?.();
  });

  it('broadcasts live fireworks and tracks multi-tab presence', async () => {
    const tabA = createLocalSyncAdapter('fw-room');
    const tabB = createLocalSyncAdapter('fw-room');

    const received: FireworkBroadcast[] = [];
    let countA = 0;
    let countB = 0;

    const u1 = tabB.subscribeFireworks((fw) => received.push(fw));
    const u2 = tabA.subscribePresence((c) => {
      countA = c;
    });
    const u3 = tabB.subscribePresence((c) => {
      countB = c;
    });

    const fw: FireworkBroadcast = {
      id: 'fw-1',
      target: [2, 12, -5],
      style: 'chrysanthemum',
      paletteIndex: 0,
      seed: 12345,
      senderId: 'tab-a',
      createdAt: Date.now(),
    };
    await tabA.broadcastFirework(fw);

    expect(received).toHaveLength(1);
    expect(received[0].id).toBe('fw-1');
    expect(countA).toBeGreaterThanOrEqual(2);
    expect(countB).toBeGreaterThanOrEqual(2);

    u1();
    u2();
    u3();
    tabA.dispose?.();
    tabB.dispose?.();
  });

  it('persists and syncs activity log entries idempotently across tabs', async () => {
    const tabA = createLocalSyncAdapter('act-room');
    const tabB = createLocalSyncAdapter('act-room');

    let itemsA: ActivityLogItem[] = [];
    let itemsB: ActivityLogItem[] = [];
    const uA = tabA.subscribeActivity((list) => {
      itemsA = list;
    });
    const uB = tabB.subscribeActivity((list) => {
      itemsB = list;
    });

    const entry: ActivityLogItem = {
      id: 'act-sync-1',
      actorName: 'kristine',
      action: 'used fireworks',
      kind: 'firework',
      createdAt: Date.now(),
    };
    await tabA.addActivity(entry);
    await tabA.addActivity(entry); // idempotent duplicate

    expect(itemsA).toHaveLength(1);
    expect(itemsB).toHaveLength(1);
    expect(itemsB[0].actorName).toBe('kristine');
    expect(itemsB[0].action).toBe('used fireworks');

    uA();
    uB();
    tabA.dispose?.();
    tabB.dispose?.();
  });
});
