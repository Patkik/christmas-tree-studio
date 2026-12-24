import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { FireworkBroadcast, FireworkStyle } from '../types/tree';
import { createSeededRng } from '../utils/validation';
import { getGlowSpriteTexture } from './ornamentAssets';

/** Curated winter pyrotechnic palettes: [primary, secondary, coreSpark] */
export const FIREWORK_PALETTES: readonly [number, number, number][] = [
  [0xfbbf24, 0xfef3c7, 0xffffff], // Champagne Gold
  [0xfb7185, 0xfda4af, 0xfff1f2], // Crimson Ember
  [0x7dd3fc, 0xe0f2fe, 0xffffff], // Glacier Silver & Ice
  [0xc084fc, 0xf472b6, 0xfdf4ff], // Aurora Violet & Rose
  [0x34d399, 0xfde68a, 0xffffff], // Emerald & Gold
];

const LIGHT_POOL_SIZE = 3;
const MAX_ACTIVE_BURSTS = 8;

interface ActiveRocket {
  start: THREE.Vector3;
  target: THREE.Vector3;
  control: THREE.Vector3;
  progress: number;
  duration: number;
  style: FireworkStyle;
  palette: [number, number, number];
  seed: number;
  head: THREE.Sprite;
  trail: THREE.Line;
  trailPositions: Float32Array;
  trailCount: number;
}

interface BurstParticle {
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  baseColor: THREE.Color;
  sparklePhase: number;
  splitDone: boolean;
  isSecondary: boolean;
}

interface ActiveBurst {
  origin: THREE.Vector3;
  style: FireworkStyle;
  palette: [number, number, number];
  particles: BurstParticle[];
  age: number;
  maxAge: number;
  gravity: number;
  drag: number;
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
  onDetonate?: (origin: THREE.Vector3, style: FireworkStyle) => void;
}

export function FireworksSystem({ queueRef, onLaunch, onDetonate }: FireworksSystemProps) {
  const { scene } = useThree();
  const glowTex = useMemo(() => getGlowSpriteTexture(), []);

  const rocketsRef = useRef<ActiveRocket[]>([]);
  const burstsRef = useRef<ActiveBurst[]>([]);
  const lightRefs = useRef<(THREE.PointLight | null)[]>([null, null, null]);
  const lightOwnersRef = useRef<number[]>([-1, -1, -1]);
  const nextBurstIdRef = useRef(1);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const whiteColor = useMemo(() => new THREE.Color(0xffffff), []);

  useEffect(() => {
    const rockets = rocketsRef.current;
    const bursts = burstsRef.current;
    return () => {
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

  const spawnRocket = (fw: FireworkBroadcast) => {
    const rng = createSeededRng(fw.seed);
    const target = new THREE.Vector3(
      THREE.MathUtils.clamp(fw.target[0], -20, 20),
      THREE.MathUtils.clamp(fw.target[1], 7, 22),
      THREE.MathUtils.clamp(fw.target[2], -20, 8),
    );
    const start = new THREE.Vector3(
      target.x * 0.6 + (rng() - 0.5) * 3.0,
      0.3,
      target.z * 0.75 + (rng() - 0.5) * 2.0,
    );
    const control = new THREE.Vector3(
      (start.x + target.x) * 0.5 + (rng() - 0.5) * 2.4,
      (start.y + target.y) * 0.58,
      (start.z + target.z) * 0.5 + (rng() - 0.5) * 1.4,
    );

    const palette = FIREWORK_PALETTES[Math.abs(fw.paletteIndex) % FIREWORK_PALETTES.length];

    const headMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xfffbeb,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const head = new THREE.Sprite(headMat);
    head.scale.set(0.62, 0.62, 1);
    head.position.copy(start);
    scene.add(head);

    const trailCount = 22;
    const trailPositions = new Float32Array(trailCount * 3);
    const trailColors = new Float32Array(trailCount * 3);
    const emberCol = new THREE.Color(palette[0]);
    const hotCol = new THREE.Color(0xfffbeb);
    for (let i = 0; i < trailCount; i++) {
      trailPositions[i * 3] = start.x;
      trailPositions[i * 3 + 1] = start.y;
      trailPositions[i * 3 + 2] = start.z;
      const f = Math.pow(1 - i / (trailCount - 1), 1.6);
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

    onLaunch?.(fw.style);

    rocketsRef.current.push({
      start,
      target,
      control,
      progress: 0,
      duration: 0.68 + rng() * 0.2,
      style: fw.style,
      palette,
      seed: fw.seed,
      head,
      trail,
      trailPositions,
      trailCount,
    });
  };

  const detonate = (rocket: ActiveRocket) => {
    const rng = createSeededRng(rocket.seed ^ 0x9e3779b9);
    const { target: origin, style, palette } = rocket;

    // Recycle oldest burst if cap reached to protect integrated GPUs
    if (burstsRef.current.length >= MAX_ACTIVE_BURSTS) {
      const oldest = burstsRef.current.shift();
      if (oldest) disposeBurst(oldest);
    }

    const primaryCount =
      style === 'willow' ? 140 : style === 'saturn' ? 160 : style === 'crossette' ? 96 : 150;
    const maxParticles = style === 'crossette' ? primaryCount + 96 : primaryCount;
    const particles: BurstParticle[] = [];

    const cPrimary = new THREE.Color(palette[0]);
    const cSecondary = new THREE.Color(palette[1]);
    const cCore = new THREE.Color(palette[2]);

    const tiltQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler((rng() - 0.5) * 0.55, (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.35),
    );

    for (let i = 0; i < primaryCount; i++) {
      const vel = new THREE.Vector3();
      let col = i % 3 === 0 ? cSecondary : cPrimary;

      if (style === 'saturn') {
        if (i < primaryCount * 0.55) {
          // Inner glowing sphere
          const u = rng();
          const v = rng();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const spd = 3.2 + rng() * 2.2;
          vel.set(
            spd * Math.sin(phi) * Math.cos(theta),
            spd * Math.cos(phi),
            spd * Math.sin(phi) * Math.sin(theta),
          );
          col = cCore;
        } else {
          // Tilted outer ring
          const ringIdx = i - Math.floor(primaryCount * 0.55);
          const ringTotal = primaryCount - Math.floor(primaryCount * 0.55);
          const a = (ringIdx / ringTotal) * Math.PI * 2;
          const spd = 8.4 + (rng() - 0.5) * 0.9;
          vel.set(Math.cos(a) * spd, (rng() - 0.5) * 0.55, Math.sin(a) * spd);
          vel.applyQuaternion(tiltQuat);
          col = cPrimary;
        }
      } else if (style === 'willow') {
        const u = rng();
        const v = rng();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const spd = 4.0 + rng() * 4.6;
        vel.set(
          spd * Math.sin(phi) * Math.cos(theta),
          spd * Math.cos(phi) * 0.92 + 1.0,
          spd * Math.sin(phi) * Math.sin(theta),
        );
        col = i % 4 === 0 ? cCore : cPrimary;
      } else if (style === 'crossette') {
        const u = rng();
        const v = rng();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const spd = 5.4 + rng() * 3.8;
        vel.set(
          spd * Math.sin(phi) * Math.cos(theta),
          spd * Math.cos(phi),
          spd * Math.sin(phi) * Math.sin(theta),
        );
        col = i % 2 === 0 ? cPrimary : cSecondary;
      } else {
        // Chrysanthemum: layered concentric shell with crisp white core
        const layer = i < primaryCount * 0.28 ? 0.52 : 1.0;
        const u = rng();
        const v = rng();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const spd = (5.8 + rng() * 3.2) * layer;
        vel.set(
          spd * Math.sin(phi) * Math.cos(theta),
          spd * Math.cos(phi),
          spd * Math.sin(phi) * Math.sin(theta),
        );
        col = layer < 1 ? cCore : i % 3 === 0 ? cSecondary : cPrimary;
      }

      particles.push({
        pos: origin.clone(),
        prevPos: origin.clone(),
        vel,
        baseColor: col.clone(),
        sparklePhase: rng() * Math.PI * 2,
        splitDone: false,
        isSecondary: false,
      });
    }

    // Allocate line segment geometry for velocity-aligned comet streaks (2 vertices per particle)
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

    // Glowing spark tips aligned to particle heads
    const tipPositions = new Float32Array(maxParticles * 3);
    const tipColors = new Float32Array(maxParticles * 3);
    const tipGeo = new THREE.BufferGeometry();
    tipGeo.setAttribute('position', new THREE.BufferAttribute(tipPositions, 3));
    tipGeo.setAttribute('color', new THREE.BufferAttribute(tipColors, 3));
    tipGeo.setDrawRange(0, primaryCount);
    const tipMat = new THREE.PointsMaterial({
      size: style === 'willow' ? 0.42 : 0.48,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tips = new THREE.Points(tipGeo, tipMat);
    scene.add(tips);

    // Expanding warm ignition core flash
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
    coreFlash.scale.set(1.2, 1.2, 1);
    scene.add(coreFlash);

    // Claim a persistent pooled dynamic PointLight (zero shader recompiles!)
    const lightSlot = nextBurstIdRef.current % LIGHT_POOL_SIZE;
    const burstId = nextBurstIdRef.current++;
    lightOwnersRef.current[lightSlot] = burstId;
    const pLight = lightRefs.current[lightSlot];
    const lightBaseIntensity = style === 'willow' ? 22 : 26;
    if (pLight) {
      pLight.color.setHex(palette[0]);
      pLight.position.copy(origin);
      pLight.intensity = lightBaseIntensity;
    }

    onDetonate?.(origin.clone(), style);

    burstsRef.current.push({
      origin: origin.clone(),
      style,
      palette,
      particles,
      age: 0,
      maxAge: style === 'willow' ? 2.65 : style === 'crossette' ? 2.15 : 1.9,
      gravity: style === 'willow' ? 4.4 : 3.2,
      drag: style === 'willow' ? 0.968 : 0.955,
      streaks,
      tips,
      coreFlash,
      lightSlot: burstId,
      lightBaseIntensity,
      rng,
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

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = state.clock.elapsedTime;

    // Drain queued broadcasts
    if (queueRef.current.length > 0) {
      const pending = queueRef.current.splice(0, queueRef.current.length);
      for (const fw of pending) {
        spawnRocket(fw);
      }
    }

    // Step ascending mortar rockets
    const rockets = rocketsRef.current;
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.progress += dt / r.duration;
      const t = Math.min(1, r.progress);
      // Smooth deceleration near apex
      const ease = 1 - Math.pow(1 - t, 1.95);
      const inv = 1 - ease;
      tempPos.set(
        inv * inv * r.start.x + 2 * inv * ease * r.control.x + ease * ease * r.target.x,
        inv * inv * r.start.y + 2 * inv * ease * r.control.y + ease * ease * r.target.y,
        inv * inv * r.start.z + 2 * inv * ease * r.control.z + ease * ease * r.target.z,
      );
      r.head.position.copy(tempPos);

      // Shift trail positions back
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

      // Ignition flash blooms briefly then vanishes
      if (life < 0.16) {
        const flashT = life / 0.16;
        const s = 1.4 + flashT * 4.8;
        b.coreFlash.scale.set(s, s, 1);
        b.coreFlash.material.opacity = (1 - flashT) * 0.85;
      } else {
        b.coreFlash.visible = false;
      }

      // Crossette secondary glitter pops around 40%..55% life
      if (b.style === 'crossette' && life > 0.36 && life < 0.56) {
        const currentCount = b.particles.length;
        const maxCount = b.tips.geometry.attributes.position.count;
        for (let p = 0; p < currentCount; p++) {
          const pt = b.particles[p];
          if (!pt.isSecondary && !pt.splitDone && b.particles.length + 2 <= maxCount) {
            pt.splitDone = true;
            for (let k = 0; k < 2; k++) {
              const splitVel = new THREE.Vector3(
                (b.rng() - 0.5) * 4.2,
                (b.rng() - 0.5) * 4.2,
                (b.rng() - 0.5) * 4.2,
              ).addScaledVector(pt.vel, 0.35);
              b.particles.push({
                pos: pt.pos.clone(),
                prevPos: pt.pos.clone(),
                vel: splitVel,
                baseColor: new THREE.Color(k === 0 ? 0xffffff : b.palette[1]),
                sparklePhase: b.rng() * Math.PI * 2,
                splitDone: true,
                isSecondary: true,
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

      const streakTailFactor = b.style === 'willow' ? 0.24 : 0.14;
      const baseAlpha = Math.max(0, 1 - Math.pow(life, 1.48));
      const hotMix = Math.max(0, 1 - life * 3.8);

      const count = b.particles.length;
      for (let p = 0; p < count; p++) {
        const pt = b.particles[p];
        pt.prevPos.copy(pt.pos);
        pt.vel.multiplyScalar(dragPow);
        pt.vel.y -= b.gravity * dt;
        pt.pos.addScaledVector(pt.vel, dt);

        // Velocity-aligned comet streak extending behind particle
        const tailX = pt.pos.x - pt.vel.x * streakTailFactor;
        const tailY = pt.pos.y - pt.vel.y * streakTailFactor;
        const tailZ = pt.pos.z - pt.vel.z * streakTailFactor;

        const shimmer =
          life > 0.58 || pt.isSecondary
            ? 0.55 + 0.45 * Math.sin(elapsed * 28 + pt.sparklePhase)
            : 1.0;
        const brightness = baseAlpha * shimmer;

        const hr = (pt.baseColor.r + (whiteColor.r - pt.baseColor.r) * hotMix) * brightness;
        const hg = (pt.baseColor.g + (whiteColor.g - pt.baseColor.g) * hotMix) * brightness;
        const hb = (pt.baseColor.b + (whiteColor.b - pt.baseColor.b) * hotMix) * brightness;

        const si = p * 6;
        // Head vertex
        sPos[si] = pt.pos.x;
        sPos[si + 1] = pt.pos.y;
        sPos[si + 2] = pt.pos.z;
        sCol[si] = hr;
        sCol[si + 1] = hg;
        sCol[si + 2] = hb;
        // Tail vertex fades to 0 (additive black = transparent)
        sPos[si + 3] = tailX;
        sPos[si + 4] = tailY;
        sPos[si + 5] = tailZ;
        sCol[si + 3] = pt.baseColor.r * brightness * 0.08;
        sCol[si + 4] = pt.baseColor.g * brightness * 0.08;
        sCol[si + 5] = pt.baseColor.b * brightness * 0.08;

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

      // Animate pooled dynamic PointLight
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
      {[0, 1, 2].map((slot) => (
        <pointLight
          key={slot}
          ref={(el) => {
            lightRefs.current[slot] = el;
          }}
          intensity={0}
          distance={44}
          decay={1.4}
        />
      ))}
    </group>
  );
}
