import {
  ABSTRACT_FIREWORK_STYLES,
  ACTIVITY_KINDS,
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_ACTIVITY_ACTION_LENGTH,
  MAX_AUTHOR_LENGTH,
  MAX_CAPTION_LENGTH,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_MUSIC_CHUNKS,
  MAX_MUSIC_FILE_BYTES,
  MAX_MUSIC_TITLE_LENGTH,
  ORNAMENT_TYPES,
  type ActivityKind,
  type ActivityLogItem,
  type ExpandedFireworkSpec,
  type FireworkBroadcast,
  type OrnamentType,
  type SharedMusicState,
  type SharedOrnament,
} from '../types/tree';

const OWNER_TOKEN_STORAGE_KEY = 'noelrig:ownerToken';
const DATA_URL_IMAGE_RE = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeRoomSlug(raw: string | null): string {
  if (!raw) return 'global-tree';
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return normalized || 'global-tree';
}

function isFiniteTuple3(val: unknown): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

export function validateOrnament(raw: unknown): SharedOrnament | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== 'string' || r.id.trim().length === 0 || r.id.length > 128) return null;
  if (typeof r.type !== 'string' || !(ORNAMENT_TYPES as readonly string[]).includes(r.type)) {
    return null;
  }
  if (typeof r.boneName !== 'string' || r.boneName.trim().length === 0 || r.boneName.length > 80) {
    return null;
  }
  if (!isFiniteTuple3(r.localPosition) || !isFiniteTuple3(r.normal)) return null;
  if (typeof r.scale !== 'number' || !Number.isFinite(r.scale) || r.scale < 0.25 || r.scale > 2.5) {
    return null;
  }
  if (
    typeof r.ownerToken !== 'string' ||
    r.ownerToken.trim().length < 8 ||
    r.ownerToken.length > 128
  ) {
    return null;
  }
  if (typeof r.createdAt !== 'number' || !Number.isFinite(r.createdAt) || r.createdAt < 0) {
    return null;
  }

  let caption: string | undefined;
  if (r.caption !== undefined) {
    if (typeof r.caption !== 'string') return null;
    const trimmed = r.caption.trim();
    if (trimmed.length > MAX_CAPTION_LENGTH) return null;
    if (trimmed.length > 0) caption = trimmed;
  }

  let authorName: string | undefined;
  if (r.authorName !== undefined) {
    if (typeof r.authorName !== 'string') return null;
    const trimmed = r.authorName.trim();
    if (trimmed.length > MAX_AUTHOR_LENGTH) return null;
    if (trimmed.length > 0) authorName = trimmed;
  }

  let imageDataUrl: string | undefined;
  if (r.imageDataUrl !== undefined) {
    if (
      typeof r.imageDataUrl !== 'string' ||
      r.imageDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH ||
      !DATA_URL_IMAGE_RE.test(r.imageDataUrl)
    ) {
      return null;
    }
    imageDataUrl = r.imageDataUrl;
  }

  let color: string | undefined;
  if (r.color !== undefined) {
    if (typeof r.color !== 'string' || !HEX_COLOR_RE.test(r.color)) return null;
    color = r.color;
  }

  return {
    id: r.id.trim(),
    type: r.type as OrnamentType,
    boneName: r.boneName.trim(),
    localPosition: [r.localPosition[0], r.localPosition[1], r.localPosition[2]],
    normal: [r.normal[0], r.normal[1], r.normal[2]],
    scale: r.scale,
    ownerToken: r.ownerToken.trim(),
    createdAt: r.createdAt,
    ...(imageDataUrl ? { imageDataUrl } : {}),
    ...(caption ? { caption } : {}),
    ...(authorName ? { authorName } : {}),
    ...(color ? { color } : {}),
  };
}

export function isTapWithinThreshold(
  start: { x: number; y: number },
  end: { x: number; y: number },
  maxPx = 6,
): boolean {
  return Math.hypot(end.x - start.x, end.y - start.y) < maxPx;
}

export function canRemoveOrnament(
  ornament: SharedOrnament,
  localOwnerToken: string,
  urlSearch: string,
  configuredAdminKey?: string,
): boolean {
  if (ornament.ownerToken === localOwnerToken) return true;
  const params = new URLSearchParams(urlSearch);
  const adminParam = params.get('admin');
  if (!adminParam) return false;
  if (configuredAdminKey) {
    return adminParam === configuredAdminKey;
  }
  return adminParam === 'true';
}

/** Deterministic Mulberry32 PRNG returning numbers in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatRelativeTime(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function validateActivity(raw: unknown): ActivityLogItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== 'string' || r.id.trim().length === 0 || r.id.length > 128) return null;
  if (typeof r.actorName !== 'string') return null;
  const actorName = r.actorName.trim();
  if (actorName.length === 0 || actorName.length > MAX_AUTHOR_LENGTH) return null;
  if (typeof r.action !== 'string') return null;
  const action = r.action.trim();
  if (action.length === 0 || action.length > MAX_ACTIVITY_ACTION_LENGTH) return null;
  if (typeof r.kind !== 'string' || !(ACTIVITY_KINDS as readonly string[]).includes(r.kind)) {
    return null;
  }
  if (typeof r.createdAt !== 'number' || !Number.isFinite(r.createdAt) || r.createdAt < 0) {
    return null;
  }

  let ornamentId: string | undefined;
  if (r.ornamentId !== undefined) {
    if (typeof r.ornamentId !== 'string') return null;
    const trimmed = r.ornamentId.trim();
    if (trimmed.length === 0 || trimmed.length > 128) return null;
    ornamentId = trimmed;
  }

  let comboCount: number | undefined;
  if (r.comboCount !== undefined) {
    if (
      typeof r.comboCount !== 'number' ||
      !Number.isInteger(r.comboCount) ||
      r.comboCount < 2 ||
      r.comboCount > 20
    ) {
      return null;
    }
    comboCount = r.comboCount;
  }

  return {
    id: r.id.trim(),
    actorName,
    action,
    kind: r.kind as ActivityKind,
    createdAt: r.createdAt,
    ...(ornamentId ? { ornamentId } : {}),
    ...(comboCount !== undefined ? { comboCount } : {}),
  };
}

function clampNumber(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function expandSwarmSpecs(
  fw: FireworkBroadcast,
  paletteCount = 8,
): ExpandedFireworkSpec[] {
  const safePaletteCount = Math.max(1, paletteCount);

  if (fw.isBarrage) {
    const rng = createSeededRng(fw.seed);
    const specs: ExpandedFireworkSpec[] = [];

    // Act 1: 4 flanking festive rockets left & right (framed cleanly inside default camera)
    const flanks: Array<[number, number, number, ExpandedFireworkSpec['style'], number]> = [
      [-8.6, 8.8, -8.8, 'star', 1],
      [8.6, 8.9, -8.8, 'palm', 4],
      [-5.4, 10.2, -9.8, 'chrysanthemum', 0],
      [5.4, 10.3, -9.8, 'double-ring', 1],
    ];
    flanks.forEach(([x, y, z, style, pal], idx) => {
      specs.push({
        target: [x + (rng() - 0.5) * 0.8, y + (rng() - 0.5) * 0.5, z],
        style,
        paletteIndex: pal % safePaletteCount,
        seed: (fw.seed ^ Math.imul(idx + 11, 0x85ebca6b)) >>> 0,
        size: Number((0.88 + rng() * 0.26).toFixed(2)),
        delaySec: Number((idx * 0.12 + rng() * 0.05).toFixed(3)),
      });
    });

    // Act 2: Central grand "MERRY CHRISTMAS" text-burst shell framed squarely above the star
    specs.push({
      target: [0, 10.4, -10.2],
      style: 'merry-christmas',
      paletteIndex: 0,
      seed: (fw.seed ^ 0xc2b2ae35) >>> 0,
      size: 1.38,
      delaySec: 0.48,
      textLines: ['MERRY', 'CHRISTMAS'],
    });

    // Act 3: 6 cascading willow, heart, saturn & strobe finale shells framing the greeting
    const finaleStyles: ExpandedFireworkSpec['style'][] = [
      'willow',
      'strobe-peony',
      'heart',
      'saturn',
      'willow',
      'star',
    ];
    for (let i = 0; i < finaleStyles.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 4.2 + Math.floor(i / 2) * 2.8 + (rng() - 0.5) * 0.8;
      specs.push({
        target: [
          Number(clampNumber(side * spread, -13.0, 13.0).toFixed(2)),
          Number((8.6 + rng() * 3.0).toFixed(2)),
          Number((-8.8 - rng() * 3.6).toFixed(2)),
        ],
        style: finaleStyles[i],
        paletteIndex: [0, 1, 4, 2, 0, 5][i] % safePaletteCount,
        seed: (fw.seed ^ Math.imul(i + 37, 0x9e3779b1)) >>> 0,
        size: Number((0.95 + rng() * 0.36).toFixed(2)),
        delaySec: Number((1.05 + i * 0.14 + rng() * 0.07).toFixed(3)),
      });
    }

    return specs.sort((a, b) => a.delaySec - b.delaySec);
  }

  if (!fw.isSwarm) {
    if (fw.style === 'merry-christmas') {
      return [
        {
          target: [fw.target[0], Math.min(11.4, Math.max(9.6, fw.target[1])), Math.min(-9.2, fw.target[2])],
          style: 'merry-christmas',
          paletteIndex: Math.abs(fw.paletteIndex) % safePaletteCount,
          seed: fw.seed,
          size: clampNumber(fw.size ?? 1.32, 1.15, 1.55),
          delaySec: 0,
          textLines: ['MERRY', 'CHRISTMAS'],
        },
      ];
    }
    return [
      {
        target: [fw.target[0], fw.target[1], fw.target[2]],
        style: fw.style,
        paletteIndex: Math.abs(fw.paletteIndex) % safePaletteCount,
        seed: fw.seed,
        size: clampNumber(fw.size ?? 1, 0.6, 1.7),
        delaySec: 0,
      },
    ];
  }

  const rng = createSeededRng(fw.seed);
  const count = Math.round(clampNumber(fw.swarmCount ?? 12, 2, 16));
  const climaxCount = Math.min(3, Math.max(2, Math.floor(count * 0.25)));
  const waveCount = count - climaxCount;
  const spreadX = Math.max(
    6.5,
    Math.min(14, Math.abs(fw.target[0]) > 4 ? Math.abs(fw.target[0]) : 11.5),
  );

  // Shuffle abstract shapes deterministically so normal swarms showcase rich variety
  const styleOrder = [...ABSTRACT_FIREWORK_STYLES];
  for (let i = styleOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [styleOrder[i], styleOrder[j]] = [styleOrder[j], styleOrder[i]];
  }

  const specs: ExpandedFireworkSpec[] = [];
  for (let i = 0; i < count; i++) {
    const isClimax = i >= waveCount;
    let x: number;
    let y: number;
    let z: number;
    let delaySec: number;
    let size: number;

    if (!isClimax) {
      const frac = waveCount > 1 ? i / (waveCount - 1) : 0.5;
      const sweep = (frac * 2 - 1) * spreadX * (0.72 + rng() * 0.28);
      x = sweep + (rng() - 0.5) * 2.4;
      y = 9.2 + rng() * 6.8;
      z = -4.2 - rng() * 8.2;
      delaySec = frac * 1.15 + rng() * 0.18;
      size = 0.65 + rng() * 0.68;
    } else {
      const cIdx = i - waveCount;
      const offset = (cIdx - (climaxCount - 1) * 0.5) * 4.2;
      x = offset + (rng() - 0.5) * 1.6;
      y = 13.8 + rng() * 3.8;
      z = -5.8 - rng() * 4.8;
      delaySec = 1.25 + cIdx * 0.2 + rng() * 0.12;
      size = 1.38 + rng() * 0.27;
    }

    specs.push({
      target: [
        Number(clampNumber(x, -18, 18).toFixed(2)),
        Number(clampNumber(y, 8, 20.5).toFixed(2)),
        Number(clampNumber(z, -16, -2.5).toFixed(2)),
      ],
      style: styleOrder[i % styleOrder.length],
      paletteIndex: (Math.abs(fw.paletteIndex) + i + Math.floor(rng() * 3)) % safePaletteCount,
      seed: (fw.seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0,
      size: Number(clampNumber(size, 0.65, 1.65).toFixed(2)),
      delaySec: Number(Math.max(0, delaySec).toFixed(3)),
    });
  }

  return specs.sort((a, b) => a.delaySec - b.delaySec);
}

export function validateMusicState(raw: unknown): SharedMusicState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.trackId !== 'string' || r.trackId.trim().length === 0 || r.trackId.length > 80) {
    return null;
  }
  if (typeof r.title !== 'string') return null;
  const title = r.title.trim();
  if (title.length === 0 || title.length > MAX_MUSIC_TITLE_LENGTH) return null;
  if (
    typeof r.mimeType !== 'string' ||
    !(ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(r.mimeType)
  ) {
    return null;
  }
  if (
    typeof r.chunkCount !== 'number' ||
    !Number.isInteger(r.chunkCount) ||
    r.chunkCount < 1 ||
    r.chunkCount > MAX_MUSIC_CHUNKS
  ) {
    return null;
  }
  if (
    typeof r.sizeBytes !== 'number' ||
    !Number.isFinite(r.sizeBytes) ||
    r.sizeBytes <= 0 ||
    r.sizeBytes > MAX_MUSIC_FILE_BYTES
  ) {
    return null;
  }
  if (typeof r.durationSec !== 'number' || !Number.isFinite(r.durationSec) || r.durationSec < 0) {
    return null;
  }
  if (typeof r.isPlaying !== 'boolean') return null;
  if (typeof r.offsetSec !== 'number' || !Number.isFinite(r.offsetSec) || r.offsetSec < 0) {
    return null;
  }
  if (typeof r.anchorMs !== 'number' || !Number.isFinite(r.anchorMs) || r.anchorMs < 0) {
    return null;
  }
  if (typeof r.uploadedBy !== 'string') return null;
  const uploadedBy = r.uploadedBy.trim();
  if (uploadedBy.length === 0 || uploadedBy.length > MAX_AUTHOR_LENGTH) return null;
  if (
    typeof r.ownerToken !== 'string' ||
    r.ownerToken.trim().length < 8 ||
    r.ownerToken.length > 128
  ) {
    return null;
  }
  if (typeof r.updatedAt !== 'number' || !Number.isFinite(r.updatedAt) || r.updatedAt < 0) {
    return null;
  }

  return {
    trackId: r.trackId.trim(),
    title,
    mimeType: r.mimeType,
    chunkCount: r.chunkCount,
    sizeBytes: r.sizeBytes,
    durationSec: r.durationSec,
    isPlaying: r.isPlaying,
    offsetSec: r.offsetSec,
    anchorMs: r.anchorMs,
    uploadedBy,
    ownerToken: r.ownerToken.trim(),
    updatedAt: r.updatedAt,
  };
}

export function getOrCreateOwnerToken(): string {
  try {
    const existing = localStorage.getItem(OWNER_TOKEN_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `own_${crypto.randomUUID()}`
        : `own_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(OWNER_TOKEN_STORAGE_KEY, created);
    return created;
  } catch {
    return `own_mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
