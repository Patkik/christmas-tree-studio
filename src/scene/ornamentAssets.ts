import * as THREE from 'three';
import type { OrnamentType } from '../types/tree';

export interface PropCatalogItem {
  type: Exclude<OrnamentType, 'polaroid' | 'photo-bauble'>;
  label: string;
  defaultColor: string;
}

export const PROP_CATALOG: readonly PropCatalogItem[] = [
  { type: 'duck', label: 'Rubber Duck', defaultColor: '#facc15' },
  { type: 'cat', label: 'Pixel Cat', defaultColor: '#f97316' },
  { type: 'rocket', label: 'Toy Rocket', defaultColor: '#ef4444' },
  { type: 'disco', label: 'Disco Ball', defaultColor: '#e2e8f0' },
  { type: 'candy', label: 'Candy Cane', defaultColor: '#ef4444' },
  { type: 'gift', label: 'Gift Box', defaultColor: '#3b82f6' },
  { type: 'bell', label: 'Golden Bell', defaultColor: '#fbbf24' },
] as const;

export const ACCENT_SWATCHES = [
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#38bdf8',
  '#ec4899',
] as const;

let cachedGlowTex: THREE.CanvasTexture | null = null;

export function getGlowSpriteTexture(): THREE.CanvasTexture {
  if (cachedGlowTex) return cachedGlowTex;
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 255, 255, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1);
    fallback.needsUpdate = true;
    cachedGlowTex = fallback as unknown as THREE.CanvasTexture;
    return cachedGlowTex;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cachedGlowTex = tex;
  return tex;
}

export interface SharedOrnamentAssets {
  geometries: {
    hookThread: THREE.CylinderGeometry;
    metalCap: THREE.CylinderGeometry;
    polaroidFrame: THREE.BoxGeometry;
    polaroidPhoto: THREE.PlaneGeometry;
    polaroidClip: THREE.BoxGeometry;
    baubleSphere: THREE.SphereGeometry;
    baubleDisc: THREE.CircleGeometry;
    baubleRing: THREE.TorusGeometry;
    duckTorso: THREE.SphereGeometry;
    duckHead: THREE.SphereGeometry;
    duckBeak: THREE.ConeGeometry;
    duckTail: THREE.ConeGeometry;
    duckEye: THREE.SphereGeometry;
    catHead: THREE.BoxGeometry;
    catEar: THREE.ConeGeometry;
    catEye: THREE.BoxGeometry;
    catSnout: THREE.BoxGeometry;
    catNose: THREE.BoxGeometry;
    rocketHull: THREE.CylinderGeometry;
    rocketCone: THREE.ConeGeometry;
    rocketPorthole: THREE.SphereGeometry;
    rocketFin: THREE.BoxGeometry;
    discoBall: THREE.IcosahedronGeometry;
    candySeg: THREE.CylinderGeometry;
    candyArch: THREE.TorusGeometry;
    giftBox: THREE.BoxGeometry;
    giftRibA: THREE.BoxGeometry;
    giftRibB: THREE.BoxGeometry;
    bellDome: THREE.CylinderGeometry;
    bellClapper: THREE.SphereGeometry;
  };
  materials: {
    goldMetal: THREE.MeshStandardMaterial;
    goldDark: THREE.MeshStandardMaterial;
    string: THREE.MeshBasicMaterial;
    polaroidPaper: THREE.MeshStandardMaterial;
    duckYellow: THREE.MeshStandardMaterial;
    duckBeak: THREE.MeshStandardMaterial;
    darkEye: THREE.MeshBasicMaterial;
    whiteMatte: THREE.MeshStandardMaterial;
    pinkNose: THREE.MeshBasicMaterial;
    rocketHull: THREE.MeshStandardMaterial;
    rocketGlass: THREE.MeshStandardMaterial;
    discoMirror: THREE.MeshPhysicalMaterial;
    candyRed: THREE.MeshStandardMaterial;
    candyWhite: THREE.MeshStandardMaterial;
    ghostShell: THREE.MeshStandardMaterial;
  };
}

let cachedAssets: SharedOrnamentAssets | null = null;

export function getSharedOrnamentAssets(): SharedOrnamentAssets {
  if (cachedAssets) return cachedAssets;
  cachedAssets = {
    geometries: {
      hookThread: new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6),
      metalCap: new THREE.CylinderGeometry(0.052, 0.064, 0.06, 12),
      polaroidFrame: new THREE.BoxGeometry(0.68, 0.84, 0.042),
      polaroidPhoto: new THREE.PlaneGeometry(0.56, 0.56),
      polaroidClip: new THREE.BoxGeometry(0.15, 0.08, 0.075),
      baubleSphere: new THREE.SphereGeometry(0.32, 22, 22),
      baubleDisc: new THREE.CircleGeometry(0.23, 24),
      baubleRing: new THREE.TorusGeometry(0.232, 0.02, 8, 24),
      duckTorso: new THREE.SphereGeometry(0.23, 14, 14),
      duckHead: new THREE.SphereGeometry(0.155, 14, 14),
      duckBeak: new THREE.ConeGeometry(0.068, 0.14, 10),
      duckTail: new THREE.ConeGeometry(0.085, 0.16, 8),
      duckEye: new THREE.SphereGeometry(0.025, 8, 8),
      catHead: new THREE.BoxGeometry(0.38, 0.32, 0.34),
      catEar: new THREE.ConeGeometry(0.08, 0.15, 4),
      catEye: new THREE.BoxGeometry(0.05, 0.05, 0.03),
      catSnout: new THREE.BoxGeometry(0.14, 0.09, 0.06),
      catNose: new THREE.BoxGeometry(0.05, 0.035, 0.03),
      rocketHull: new THREE.CylinderGeometry(0.125, 0.148, 0.44, 16),
      rocketCone: new THREE.ConeGeometry(0.125, 0.22, 16),
      rocketPorthole: new THREE.SphereGeometry(0.062, 12, 12),
      rocketFin: new THREE.BoxGeometry(0.038, 0.18, 0.14),
      discoBall: new THREE.IcosahedronGeometry(0.28, 2),
      candySeg: new THREE.CylinderGeometry(0.052, 0.052, 0.078, 10),
      candyArch: new THREE.TorusGeometry(0.108, 0.052, 10, 16, Math.PI),
      giftBox: new THREE.BoxGeometry(0.4, 0.4, 0.4),
      giftRibA: new THREE.BoxGeometry(0.42, 0.42, 0.085),
      giftRibB: new THREE.BoxGeometry(0.085, 0.42, 0.42),
      bellDome: new THREE.CylinderGeometry(0.095, 0.235, 0.34, 18),
      bellClapper: new THREE.SphereGeometry(0.068, 10, 10),
    },
    materials: {
      goldMetal: new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        roughness: 0.24,
        metalness: 0.9,
      }),
      goldDark: new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.18,
        metalness: 0.95,
      }),
      string: new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }),
      polaroidPaper: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.48,
        metalness: 0.02,
      }),
      duckYellow: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 }),
      duckBeak: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.36 }),
      darkEye: new THREE.MeshBasicMaterial({ color: 0x0f172a }),
      whiteMatte: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }),
      pinkNose: new THREE.MeshBasicMaterial({ color: 0xf472b6 }),
      rocketHull: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.25,
        metalness: 0.3,
      }),
      rocketGlass: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.55,
        roughness: 0.15,
      }),
      discoMirror: new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0,
        roughness: 0.07,
        metalness: 0.96,
        flatShading: true,
        clearcoat: 1.0,
      }),
      candyRed: new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.28 }),
      candyWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 }),
      ghostShell: new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
      }),
    },
  };
  return cachedAssets;
}

interface CacheEntry {
  texture: THREE.Texture;
  refs: number;
}

const textureCache = new Map<string, CacheEntry>();

export function acquireOrnamentTexture(
  cacheKey: string,
  dataUrl: string,
  onReady?: (texture: THREE.Texture) => void,
): THREE.Texture {
  const existing = textureCache.get(cacheKey);
  if (existing) {
    existing.refs += 1;
    onReady?.(existing.texture);
    return existing.texture;
  }

  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(cacheKey, { texture, refs: 1 });

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const entry = textureCache.get(cacheKey);
    if (!entry || entry.texture !== texture) return;
    texture.image = img;
    texture.needsUpdate = true;
    onReady?.(texture);
  };
  img.src = dataUrl;

  return texture;
}

export function releaseOrnamentTexture(cacheKey: string): void {
  const entry = textureCache.get(cacheKey);
  if (!entry) return;
  entry.refs -= 1;
  if (entry.refs <= 0) {
    entry.texture.dispose();
    textureCache.delete(cacheKey);
  }
}
