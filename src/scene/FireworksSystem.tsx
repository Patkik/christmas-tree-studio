import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type {
  ExpandedFireworkSpec,
  FireworkBroadcast,
  FireworkStyle,
} from '../types/tree';
import { sampleTextSparkPoints } from '../utils/fireworkText';
import { createSeededRng, expandSwarmSpecs } from '../utils/validation';
import { getGlowSpriteTexture } from './ornamentAssets';

/** 8 curated winter pyrotechnic palettes: [primary, secondary, coreSpark] */
export const FIREWORK_PALETTES: readonly [number, number, number][] = [
  [0xfbbf24, 0xfef3c7, 0xffffff], // Champagne Gold
  [0xfb7185, 0xfda4af, 0xfff1f2], // Crimson Ember
  [0x7dd3fc, 0xe0f2fe, 0xffffff], // Glacier Silver & Ice
  [0xc084fc, 0xf472b6, 0xfdf4ff], // Aurora Violet & Rose
  [0x34d399, 0xfde68a, 0xffffff], // Emerald Mint & Gold
  [0xfb923c, 0xfde047, 0xfffbeb], // Tangerine Sunset
  [0xf9a8d4, 0x93c5fd, 0xffffff], // Rose Quartz & Pearl
  [0x22d3ee, 0x818cf8, 0xe0f2fe], // Frost Cyan & Indigo
];

const LIGHT_POOL_SIZE = 4;
const MAX_ACTIVE_BURSTS = 22;

interface ActiveRocket {
  start: THREE.Vector3;
  target: THREE.Vector3;
  control: THREE.Vector3;
  progress: number;
  duration: number;
  wobbleAmp: number;
  wobbleFreq: number;
  style: FireworkStyle;
  palette: [number, number, number];
  seed: number;
  size: number;
  textLines?: readonly string[];
  head: THREE.Sprite;
  trail: THREE.Line;
  trailPositions: Float32Array;
  trailCount: number;
}

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  baseColor: THREE.Color;
  endColor: THREE.Color;
  sparklePhase: number;
  splitDone: boolean;
  isSecondary: boolean;
  isStrobe: boolean;
}

interface ActiveBurst {
  style: FireworkStyle;
  palette: [number, number, number];
  particles: BurstParticle[];
  age: number;
  maxAge: number;
  gravity: number;
  drag: number;
  size: number;
  streaks: THREE.LineSegments;
  tips: THREE.Points;
  coreFlash: THREE.Sprite;
  lightSlot: number;
  lightBaseIntensity: number;
  rng: () => number;
}

interface FireworksSystemProps {
  queueRef: React.MutableRefObject<FireworkBroadcast[]>;
  onLaunch?: (style: FireworkStyle) => void;
  onDetonate?: (origin: THREE.Vector3, style: FireworkStyle, size: number) => void;
}

export function FireworksSystem({ queueRef, onLaunch, onDetonate }: FireworksSystemProps) {
  const { scene, camera } = useThree();
  const glowTex = useMemo(() => getGlowSpriteTexture(), []);

  const scheduledRef = useRef<ExpandedFireworkSpec[]>([]);
  const rocketsRef = useRef<ActiveRocket[]>([]);
  const burstsRef = useRef<ActiveBurst[]>([]);
  const lightRefs = useRef<(THREE.PointLight | null)[]>([null, null, null, null]);
  const lightOwnersRef = useRef<number[]>([-1, -1, -1, -1]);
  const nextBurstIdRef = useRef(1);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const whiteColor = useMemo(() => new THREE.Color(0xffffff), []);

  useEffect(() => {
    const scheduled = scheduledRef.current;
    const rockets = rocketsRef.current;
    const bursts = burstsRef.current;
    return () => {
      scheduled.length = 0;
      for (const r of rockets) {
        scene.remove(r.head, r.trail);
        r.head.material.dispose();
        r.trail.geometry.dispose();
        (r.trail.material as THREE.Material).dispose();
      }
      rockets.length = 0;

      for (const b of bursts) {
        scene.remove(b.streaks, b.tips, b.coreFlash);
        b.streaks.geometry.dispose();
        (b.streaks.material as THREE.Material).dispose();
        b.tips.geometry.dispose();
        (b.tips.material as THREE.Material).dispose();
        b.coreFlash.material.dispose();
      }
      bursts.length = 0;
    };
  }, [scene]);

  const spawnRocket = (spec: ExpandedFireworkSpec) => {
    const rng = createSeededRng(spec.seed);
    const size = THREE.MathUtils.clamp(spec.size, 0.6, 1.7);
    const target = new THREE.Vector3(
      THREE.MathUtils.clamp(spec.target[0], -20, 20),
      THREE.MathUtils.clamp(spec.target[1], 7, 22),
      THREE.MathUtils.clamp(spec.target[2], -20, 8),
    );
    const start = new THREE.Vector3(
      target.x * 0.58 + (rng() - 0.5) * 3.8,
      0.3,
      target.z * 0.72 + (rng() - 0.5) * 2.4,
    );
    const control = new THREE.Vector3(
      (start.x + target.x) * 0.5 + (rng() - 0.5) * 3.4,
      (start.y + target.y) * (0.52 + rng() * 0.14),
      (start.z + target.z) * 0.5 + (rng() - 0.5) * 1.8,
    );

    const palette = FIREWORK_PALETTES[Math.abs(spec.paletteIndex) % FIREWORK_PALETTES.length];

    const headMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xfffbeb,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const head = new THREE.Sprite(headMat);
    const headSize = 0.48 + size * 0.22;
    head.scale.set(headSize, headSize, 1);
    head.position.copy(start);
    scene.add(head);

    const trailCount = 20;
    const trailPositions = new Float32Array(trailCount * 3);
    const trailColors = new Float32Array(trailCount * 3);
    const emberCol = new THREE.Color(palette[0]);
    const hotCol = new THREE.Color(0xfffbeb);
    for (let i = 0; i < trailCount; i++) {
      trailPositions[i * 3] = start.x;
      trailPositions[i * 3 + 1] = start.y;
      trailPositions[i * 3 + 2] = start.z;
      const f = Math.pow(1 - i / (trailCount - 1), 1.65);
      const c = i < 3 ? hotCol : emberCol;
      trailColors[i * 3] = c.r * f;
      trailColors[i * 3 + 1] = c.g * f;
      trailColors[i * 3 + 2] = c.b * f;
    }

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColors, 3));
    const trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const trail = new THREE.Line(trailGeo, trailMat);
    scene.add(trail);

    onLaunch?.(spec.style);

    rocketsRef.current.push({
      start,
      target,
      control,
      progress: 0,
      duration: 0.54 + rng() * 0.36,
      wobbleAmp: rng() > 0.45 ? 0.08 + rng() * 0.14 : 0,
      wobbleFreq: 14 + rng() * 10,
      style: spec.style,
      palette,
      seed: spec.seed,
      size,
      textLines: spec.textLines,
      head,
      trail,
      trailPositions,
      trailCount,
    });
  };

  const disposeBurst = (b: ActiveBurst) => {
    scene.remove(b.streaks, b.tips, b.coreFlash);
    b.streaks.geometry.dispose();
    (b.streaks.material as THREE.Material).dispose();
    b.tips.geometry.dispose();
    (b.tips.material as THREE.Material).dispose();
    b.coreFlash.material.dispose();

    const slot = b.lightSlot % LIGHT_POOL_SIZE;
    if (lightOwnersRef.current[slot] === b.lightSlot) {
      lightOwnersRef.current[slot] = -1;
      const pLight = lightRefs.current[slot];
      if (pLight) pLight.intensity = 0;
    }
  };

  const detonate = (rocket: ActiveRocket) => {
    const rng = createSeededRng(rocket.seed ^ 0x9e3779b9);
    const { target: origin, style, palette, size } = rocket;

    // Recycle oldest burst if cap reached to protect integrated GPUs
    if (burstsRef.current.length >= MAX_ACTIVE_BURSTS) {
      const oldest = burstsRef.current.shift();
      if (oldest) disposeBurst(oldest);
    }

    const cPrimary = new THREE.Color(palette[0]);
    const cSecondary = new THREE.Color(palette[1]);
    const cCore = new THREE.Color(palette[2]);

    const tiltQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((rng() - 0.5) * 0.52, (rng() - 0.5) * 0.72, (rng() - 0.5) * 0.38),
    );
    const altTiltQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(Math.PI * 0.42 + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.7, Math.PI * 0.25),
    );

    const densityScale = THREE.MathUtils.clamp(0.8 + size * 0.28, 0.85, 1.25);
    const baseCounts: Record<FireworkStyle, number> = {
      chrysanthemum: 148,
      willow: 132,
      saturn: 152,
      crossette: 84,
      heart: 112,
      star: 128,
      spiral: 132,
      palm: 112,
      'double-ring': 128,
      'strobe-peony': 142,
      'merry-christmas': 280,
    };
    const isTextShell = style === 'merry-christmas';
    const textPoints = isTextShell
      ? sampleTextSparkPoints(rocket.textLines ?? ['MERRY', 'CHRISTMAS'], 280)
      : [];
    const primaryCount = isTextShell
      ? Math.max(1, textPoints.length)
      : Math.round(baseCounts[style] * densityScale);
    const maxParticles = style === 'crossette' ? primaryCount * 3 : primaryCount;
    const particles: BurstParticle[] = [];

    // Face text greeting squarely toward viewer's current camera angle so it's always readable
    const camAngle = Math.atan2(camera.position.x - origin.x, camera.position.z - origin.z);
    const camFacingQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      camAngle,
    );

    const goldLine = new THREE.Color(0xfde68a);
    const crimsonLine = new THREE.Color(0xfb7185);
    const emeraldGlow = new THREE.Color(0x6ee7b7);

    for (let i = 0; i < primaryCount; i++) {
      const vel = new THREE.Vector3();
      let col = i % 3 === 0 ? cSecondary : cPrimary;
      let endCol = i % 2 === 0 ? cSecondary : cPrimary;
      let isStrobe = style === 'strobe-peony';

      switch (style) {
        case 'merry-christmas': {
          const tp = textPoints[i];
          vel.set(tp.x * 8.2 * size, tp.y * 5.6 * size, (rng() - 0.5) * 0.35);
          vel.applyQuaternion(camFacingQuat);
          col = tp.lineIndex === 0 ? goldLine : i % 3 === 0 ? emeraldGlow : crimsonLine;
          endCol = tp.lineIndex === 0 ? cCore : goldLine;
          isStrobe = i % 3 === 0;
          break;
        }

        case 'saturn': {
          if (i < primaryCount * 0.52) {
            const u = rng();
            const v = rng();
            const theta = u * Math.PI * 2;
            const phi = Math.acos(2 * v - 1);
            const spd = (3.1 + rng() * 2.1) * size;
            vel.set(
              spd * Math.sin(phi) * Math.cos(theta),
              spd * Math.cos(phi),
              spd * Math.sin(phi) * Math.sin(theta),
            );
            col = cCore;
            endCol = cSecondary;
          } else {
            const ringIdx = i - Math.floor(primaryCount * 0.52);
            const ringTotal = primaryCount - Math.floor(primaryCount * 0.52);
            const a = (ringIdx / ringTotal) * Math.PI * 2;
            const spd = (8.3 + (rng() - 0.5) * 0.9) * size;
            vel.set(Math.cos(a) * spd, (rng() - 0.5) * 0.55, Math.sin(a) * spd);
            vel.applyQuaternion(tiltQuat);
            col = cPrimary;
            endCol = cSecondary;
          }
          break;
        }

        case 'heart': {
          const t = (i / primaryCount) * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hy =
            13 * Math.cos(t) -
            5 * Math.cos(2 * t) -
            2 * Math.cos(3 * t) -
            Math.cos(4 * t);
          const scale = (0.44 + rng() * 0.05) * size;
          vel.set(hx * scale, hy * scale, (rng() - 0.5) * 1.1 * size);
          vel.applyQuaternion(tiltQuat);
          col = i % 3 === 0 ? cCore : cPrimary;
          endCol = cSecondary;
          break;
        }

        case 'star': {
          if (i < primaryCount * 0.22) {
            // Sparkling center core
            const u = rng();
            const v = rng();
            const theta = u * Math.PI * 2;
            const phi = Math.acos(2 * v - 1);
            const spd = (2.2 + rng() * 1.8) * size;
            vel.set(
              spd * Math.sin(phi) * Math.cos(theta),
              spd * Math.cos(phi),
              spd * Math.sin(phi) * Math.sin(theta),
            );
            col = cCore;
            endCol = cPrimary;
            isStrobe = true;
          } else {
            // Crisp 5-point star outline
            const edgeIdx = i - Math.floor(primaryCount * 0.22);
            const edgeTotal = primaryCount - Math.floor(primaryCount * 0.22);
            const segCount = 10;
            const segPos = (edgeIdx / edgeTotal) * segCount;
            const seg = Math.floor(segPos);
            const frac = segPos - seg;
            const a0 = (seg / segCount) * Math.PI * 2 - Math.PI / 2;
            const a1 = ((seg + 1) / segCount) * Math.PI * 2 - Math.PI / 2;
            const r0 = seg % 2 === 0 ? 8.8 : 3.9;
            const r1 = (seg + 1) % 2 === 0 ? 8.8 : 3.9;
            const x = (Math.cos(a0) * r0 * (1 - frac) + Math.cos(a1) * r1 * frac) * size;
            const y = (Math.sin(a0) * r0 * (1 - frac) + Math.sin(a1) * r1 * frac) * size;
            vel.set(x, y, (rng() - 0.5) * 0.9 * size);
            vel.applyQuaternion(tiltQuat);
            col = seg % 2 === 0 ? cPrimary : cSecondary;
            endCol = cCore;
          }
          break;
        }

        case 'spiral': {
          const arms = 3;
          const arm = i % arms;
          const armFrac = Math.floor(i / arms) / Math.max(1, primaryCount / arms);
          const angle = armFrac * Math.PI * 3.4 + (arm / arms) * Math.PI * 2;
          const spd = (1.8 + armFrac * 7.8) * size;
          vel.set(
            Math.cos(angle) * spd,
            Math.sin(angle) * spd,
            (armFrac - 0.5) * 2.2 * size + (rng() - 0.5) * 0.6,
          );
          vel.applyQuaternion(tiltQuat);
          col = arm % 3 === 0 ? cPrimary : arm % 3 === 1 ? cSecondary : cCore;
          endCol = cSecondary;
          break;
        }

        case 'palm': {
          const fronds = 7;
          if (i < primaryCount * 0.16) {
            // Core palm trunk crackle
            const spd = (2.0 + rng() * 1.9) * size;
            const theta = rng() * Math.PI * 2;
            const phi = Math.acos(2 * rng() - 1);
            vel.set(
              spd * Math.sin(phi) * Math.cos(theta),
              spd * Math.cos(phi),
              spd * Math.sin(phi) * Math.sin(theta),
            );
            col = cCore;
            endCol = cPrimary;
            isStrobe = true;
          } else {
            const frondIdx = i % fronds;
            const fAngle = (frondIdx / fronds) * Math.PI * 2 + (rng() - 0.5) * 0.16;
            const elev = 0.25 + (frondIdx % 2) * 0.35 + (rng() - 0.5) * 0.18;
            const spd = (4.8 + rng() * 4.9) * size;
            vel.set(
              Math.cos(fAngle) * Math.cos(elev) * spd,
              Math.sin(elev) * spd + 1.8 * size,
              Math.sin(fAngle) * Math.cos(elev) * spd,
            );
            col = cPrimary;
            endCol = cSecondary;
          }
          break;
        }

        case 'double-ring': {
          const half = Math.floor(primaryCount * 0.5);
          const isSecond = i >= half;
          const idx = isSecond ? i - half : i;
          const total = isSecond ? primaryCount - half : half;
          const a = (idx / total) * Math.PI * 2;
          const spd = (isSecond ? 6.8 : 8.8) * size;
          vel.set(Math.cos(a) * spd, Math.sin(a) * spd, (rng() - 0.5) * 0.45);
          vel.applyQuaternion(isSecond ? altTiltQuat : tiltQuat);
          col = isSecond ? cSecondary : cPrimary;
          endCol = cCore;
          break;
        }

        case 'willow': {
          const u = rng();
          const v = rng();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const spd = (4.1 + rng() * 4.4) * size;
          vel.set(
            spd * Math.sin(phi) * Math.cos(theta),
            spd * Math.cos(phi) * 0.92 + 1.2 * size,
            spd * Math.sin(phi) * Math.sin(theta),
          );
          col = i % 4 === 0 ? cCore : cPrimary;
          endCol = cPrimary;
          break;
        }

        case 'crossette': {
          const u = rng();
          const v = rng();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const spd = (5.4 + rng() * 3.6) * size;
          vel.set(
            spd * Math.sin(phi) * Math.cos(theta),
            spd * Math.cos(phi),
            spd * Math.sin(phi) * Math.sin(theta),
          );
          col = i % 2 === 0 ? cPrimary : cSecondary;
          endCol = cCore;
          break;
        }

        case 'strobe-peony': {
          const u = rng();
          const v = rng();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const spd = (4.6 + rng() * 4.6) * size;
          vel.set(
            spd * Math.sin(phi) * Math.cos(theta),
            spd * Math.cos(phi),
            spd * Math.sin(phi) * Math.sin(theta),
          );
          col = i % 2 === 0 ? cCore : cPrimary;
          endCol = cSecondary;
          isStrobe = true;
          break;
        }

        case 'chrysanthemum':
        default: {
          const layer = i < primaryCount * 0.28 ? 0.54 : 1.0;
          const u = rng();
          const v = rng();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const spd = (5.8 + rng() * 3.2) * layer * size;
          vel.set(
            spd * Math.sin(phi) * Math.cos(theta),
            spd * Math.cos(phi),
            spd * Math.sin(phi) * Math.sin(theta),
          );
          col = layer < 1 ? cCore : i % 3 === 0 ? cSecondary : cPrimary;
          endCol = cSecondary;
          break;
        }
      }

      particles.push({
        pos: origin.clone(),
        vel,
        baseColor: col.clone(),
        endColor: endCol.clone(),
        sparklePhase: rng() * Math.PI * 2,
        splitDone: false,
        isSecondary: false,
        isStrobe,
      });
    }

    const streakPositions = new Float32Array(maxParticles * 2 * 3);
    const streakColors = new Float32Array(maxParticles * 2 * 3);
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
    streakGeo.setAttribute('color', new THREE.BufferAttribute(streakColors, 3));
    streakGeo.setDrawRange(0, primaryCount * 2);
    const streakMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const streaks = new THREE.LineSegments(streakGeo, streakMat);
    scene.add(streaks);

    const tipPositions = new Float32Array(maxParticles * 3);
    const tipColors = new Float32Array(maxParticles * 3);
    const tipGeo = new THREE.BufferGeometry();
    tipGeo.setAttribute('position', new THREE.BufferAttribute(tipPositions, 3));
    tipGeo.setAttribute('color', new THREE.BufferAttribute(tipColors, 3));
    tipGeo.setDrawRange(0, primaryCount);
    const tipMat = new THREE.PointsMaterial({
      size: (style === 'willow' || style === 'palm' ? 0.4 : 0.46) * (0.82 + size * 0.25),
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tips = new THREE.Points(tipGeo, tipMat);
    scene.add(tips);

    const flashMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreFlash = new THREE.Sprite(flashMat);
    coreFlash.position.copy(origin);
    coreFlash.scale.set(1.2 * size, 1.2 * size, 1);
    scene.add(coreFlash);

    // Persistent pooled dynamic PointLight (zero shader recompiles!)
    const lightSlot = nextBurstIdRef.current % LIGHT_POOL_SIZE;
    const burstId = nextBurstIdRef.current++;
    lightOwnersRef.current[lightSlot] = burstId;
    const pLight = lightRefs.current[lightSlot];
    const lightBaseIntensity = (style === 'willow' ? 20 : 25) * (0.75 + size * 0.35);
    if (pLight) {
      pLight.color.setHex(palette[0]);
      pLight.position.copy(origin);
      pLight.intensity = lightBaseIntensity;
    }

    onDetonate?.(origin.clone(), style, size);

    burstsRef.current.push({
      style,
      palette,
      particles,
      age: 0,
      maxAge:
        style === 'merry-christmas'
          ? 3.1
          : style === 'willow' || style === 'palm'
            ? 2.65
            : style === 'crossette' || style === 'strobe-peony'
              ? 2.2
              : 1.9,
      gravity: style === 'merry-christmas' ? 0.38 : style === 'willow' || style === 'palm' ? 4.5 : 3.0,
      drag: style === 'merry-christmas' ? 0.935 : style === 'willow' || style === 'palm' ? 0.967 : 0.954,
      size,
      streaks,
      tips,
      coreFlash,
      lightSlot: burstId,
      lightBaseIntensity,
      rng,
    });
  };

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = state.clock.elapsedTime;

    // Expand queued broadcasts into scheduled rockets
    if (queueRef.current.length > 0) {
      const pending = queueRef.current.splice(0, queueRef.current.length);
      for (const fw of pending) {
        const specs = expandSwarmSpecs(fw, FIREWORK_PALETTES.length);
        for (const spec of specs) {
          if (spec.delaySec <= 0) {
            spawnRocket(spec);
          } else {
            scheduledRef.current.push(spec);
          }
        }
      }
    }

    // Countdown delayed swarm shells in frame loop (no setTimeout drift)
    const scheduled = scheduledRef.current;
    for (let i = scheduled.length - 1; i >= 0; i--) {
      scheduled[i].delaySec -= dt;
      if (scheduled[i].delaySec <= 0) {
        const [ready] = scheduled.splice(i, 1);
        spawnRocket(ready);
      }
    }

    // Step ascending mortar rockets
    const rockets = rocketsRef.current;
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.progress += dt / r.duration;
      const t = Math.min(1, r.progress);
      const ease = 1 - Math.pow(1 - t, 1.95);
      const inv = 1 - ease;
      const wobble = r.wobbleAmp * Math.sin(t * r.wobbleFreq) * (1 - t);
      tempPos.set(
        inv * inv * r.start.x + 2 * inv * ease * r.control.x + ease * ease * r.target.x + wobble,
        inv * inv * r.start.y + 2 * inv * ease * r.control.y + ease * ease * r.target.y,
        inv * inv * r.start.z + 2 * inv * ease * r.control.z + ease * ease * r.target.z,
      );
      r.head.position.copy(tempPos);

      const arr = r.trailPositions;
      for (let k = (r.trailCount - 1) * 3; k >= 3; k -= 3) {
        arr[k] = arr[k - 3];
        arr[k + 1] = arr[k - 2];
        arr[k + 2] = arr[k - 1];
      }
      arr[0] = tempPos.x;
      arr[1] = tempPos.y;
      arr[2] = tempPos.z;
      (r.trail.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      if (r.progress >= 1) {
        scene.remove(r.head, r.trail);
        r.head.material.dispose();
        r.trail.geometry.dispose();
        (r.trail.material as THREE.Material).dispose();
        detonate(r);
        rockets.splice(i, 1);
      }
    }

    // Step detonated bursts
    const bursts = burstsRef.current;
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dt;
      const life = Math.min(1, b.age / b.maxAge);
      const dragPow = Math.pow(b.drag, dt * 60);

      if (life < 0.16) {
        const flashT = life / 0.16;
        const s = (1.3 + flashT * 4.6) * b.size;
        b.coreFlash.scale.set(s, s, 1);
        b.coreFlash.material.opacity = (1 - flashT) * 0.85;
      } else {
        b.coreFlash.visible = false;
      }

      // Crossette secondary glitter pops
      if (b.style === 'crossette' && life > 0.36 && life < 0.56) {
        const currentCount = b.particles.length;
        const maxCount = b.tips.geometry.attributes.position.count;
        for (let p = 0; p < currentCount; p++) {
          const pt = b.particles[p];
          if (!pt.isSecondary && !pt.splitDone && b.particles.length + 2 <= maxCount) {
            pt.splitDone = true;
            for (let k = 0; k < 2; k++) {
              const splitVel = new THREE.Vector3(
                (b.rng() - 0.5) * 4.2 * b.size,
                (b.rng() - 0.5) * 4.2 * b.size,
                (b.rng() - 0.5) * 4.2 * b.size,
              ).addScaledVector(pt.vel, 0.34);
              b.particles.push({
                pos: pt.pos.clone(),
                vel: splitVel,
                baseColor: new THREE.Color(k === 0 ? 0xffffff : b.palette[1]),
                endColor: new THREE.Color(b.palette[0]),
                sparklePhase: b.rng() * Math.PI * 2,
                splitDone: true,
                isSecondary: true,
                isStrobe: true,
              });
            }
          }
        }
      }

      const sPosAttr = b.streaks.geometry.attributes.position as THREE.BufferAttribute;
      const sColAttr = b.streaks.geometry.attributes.color as THREE.BufferAttribute;
      const tPosAttr = b.tips.geometry.attributes.position as THREE.BufferAttribute;
      const tColAttr = b.tips.geometry.attributes.color as THREE.BufferAttribute;

      const sPos = sPosAttr.array as Float32Array;
      const sCol = sColAttr.array as Float32Array;
      const tPos = tPosAttr.array as Float32Array;
      const tCol = tColAttr.array as Float32Array;

      const streakTailFactor =
        b.style === 'merry-christmas'
          ? 0.045
          : (b.style === 'willow' || b.style === 'palm' ? 0.25 : 0.145) * Math.min(1.25, b.size);
      const baseAlpha = Math.max(0, 1 - Math.pow(life, 1.48));
      const hotMix = Math.max(0, 1 - life * 3.8);

      const count = b.particles.length;
      for (let p = 0; p < count; p++) {
        const pt = b.particles[p];
        pt.vel.multiplyScalar(dragPow);
        pt.vel.y -= b.gravity * dt;
        pt.pos.addScaledVector(pt.vel, dt);

        const tailX = pt.pos.x - pt.vel.x * streakTailFactor;
        const tailY = pt.pos.y - pt.vel.y * streakTailFactor;
        const tailZ = pt.pos.z - pt.vel.z * streakTailFactor;

        const shimmer = pt.isStrobe && life > 0.35
          ? Math.sin(elapsed * 34 + pt.sparklePhase) > 0.05
            ? 1.15
            : 0.18
          : life > 0.58 || pt.isSecondary
            ? 0.55 + 0.45 * Math.sin(elapsed * 28 + pt.sparklePhase)
            : 1.0;
        const brightness = baseAlpha * shimmer;

        const morphedR = pt.baseColor.r + (pt.endColor.r - pt.baseColor.r) * life;
        const morphedG = pt.baseColor.g + (pt.endColor.g - pt.baseColor.g) * life;
        const morphedB = pt.baseColor.b + (pt.endColor.b - pt.baseColor.b) * life;

        const hr = (morphedR + (whiteColor.r - morphedR) * hotMix) * brightness;
        const hg = (morphedG + (whiteColor.g - morphedG) * hotMix) * brightness;
        const hb = (morphedB + (whiteColor.b - morphedB) * hotMix) * brightness;

        const si = p * 6;
        sPos[si] = pt.pos.x;
        sPos[si + 1] = pt.pos.y;
        sPos[si + 2] = pt.pos.z;
        sCol[si] = hr;
        sCol[si + 1] = hg;
        sCol[si + 2] = hb;

        sPos[si + 3] = tailX;
        sPos[si + 4] = tailY;
        sPos[si + 5] = tailZ;
        sCol[si + 3] = morphedR * brightness * 0.08;
        sCol[si + 4] = morphedG * brightness * 0.08;
        sCol[si + 5] = morphedB * brightness * 0.08;

        const ti = p * 3;
        tPos[ti] = pt.pos.x;
        tPos[ti + 1] = pt.pos.y;
        tPos[ti + 2] = pt.pos.z;
        tCol[ti] = hr;
        tCol[ti + 1] = hg;
        tCol[ti + 2] = hb;
      }

      b.streaks.geometry.setDrawRange(0, count * 2);
      b.tips.geometry.setDrawRange(0, count);
      sPosAttr.needsUpdate = true;
      sColAttr.needsUpdate = true;
      tPosAttr.needsUpdate = true;
      tColAttr.needsUpdate = true;

      const slot = b.lightSlot % LIGHT_POOL_SIZE;
      if (lightOwnersRef.current[slot] === b.lightSlot) {
        const pLight = lightRefs.current[slot];
        if (pLight) {
          pLight.intensity = Math.max(0, b.lightBaseIntensity * Math.pow(1 - life, 2.7));
        }
      }

      if (b.age >= b.maxAge) {
        disposeBurst(b);
        bursts.splice(i, 1);
      }
    }
  });

  return (
    <group>
      {[0, 1, 2, 3].map((slot) => (
        <pointLight
          key={slot}
          ref={(el) => {
            lightRefs.current[slot] = el;
          }}
          intensity={0}
          distance={46}
          decay={1.4}
        />
      ))}
    </group>
  );
}
