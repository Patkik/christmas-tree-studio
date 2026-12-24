import * as THREE from 'three';
import type { SpringConfig } from '../types/tree';
import { getGlowSpriteTexture } from './ornamentAssets';

export type RigBoneRole = 'root' | 'trunk' | 'branch' | 'topper';

export interface RigBoneState {
  bone: THREE.Bone;
  role: RigBoneRole;
  restQuaternion: THREE.Quaternion;
  stiffnessScale: number;
  dampingScale: number;
  heightFactor: number;
  azimuth: number;
  angleX: number;
  angleZ: number;
  velX: number;
  velZ: number;
  worldScale: number;
}

export interface FairyLightItem {
  localPosition: THREE.Vector3;
  baseColor: THREE.Color;
  phase: number;
  speed: number;
}

export interface FairyLightBatch {
  mesh: THREE.InstancedMesh;
  items: FairyLightItem[];
}

export interface RigHandle {
  root: THREE.Group;
  skeletonRoot: THREE.Object3D;
  bones: RigBoneState[];
  boneMap: Map<string, RigBoneState>;
  hangableBones: RigBoneState[];
  decoratableMeshes: THREE.Mesh[];
  fairyLightBatches: FairyLightBatch[];
  rigName: string;
  isCustomGlb: boolean;
  dispose: () => void;
}

const TEMP_WORLD_POS = new THREE.Vector3();
const TEMP_WORLD_SCALE = new THREE.Vector3();
const TEMP_DELTA_QUAT = new THREE.Quaternion();
const TEMP_EULER = new THREE.Euler(0, 0, 0, 'XYZ');

function classifyBoneRole(name: string): RigBoneRole {
  const lower = name.toLowerCase();
  if (lower.startsWith('branch') || lower.includes('bough') || lower.startsWith('b_')) {
    return 'branch';
  }
  if (lower.includes('topper') || lower.includes('star') || lower.includes('apex')) {
    return 'topper';
  }
  if (lower.includes('trunk') || lower.includes('spine') || lower.includes('tier')) {
    return 'trunk';
  }
  if (lower === 'root' || lower.includes('root')) {
    return 'root';
  }
  return 'branch';
}

function rolePhysicsMultipliers(role: RigBoneRole): { stiffnessScale: number; dampingScale: number } {
  switch (role) {
    case 'root':
      return { stiffnessScale: 1.8, dampingScale: 1.5 };
    case 'trunk':
      return { stiffnessScale: 1.25, dampingScale: 1.2 };
    case 'topper':
      return { stiffnessScale: 0.92, dampingScale: 0.9 };
    case 'branch':
      return { stiffnessScale: 0.78, dampingScale: 0.85 };
  }
}

export function indexRigArmature(
  root: THREE.Group,
  rigName: string,
  isCustomGlb: boolean,
  extraBatches: FairyLightBatch[] = [],
  ownedGeometries: THREE.BufferGeometry[] = [],
  ownedMaterials: THREE.Material[] = [],
): RigHandle {
  root.updateMatrixWorld(true);

  const discoveredBones: THREE.Bone[] = [];
  const decoratableMeshes: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      discoveredBones.push(obj as THREE.Bone);
    }
    if ((obj as THREE.Mesh).isMesh && !(obj as THREE.InstancedMesh).isInstancedMesh) {
      const mesh = obj as THREE.Mesh;
      if (isCustomGlb) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      if (mesh.userData.decoratable !== false) {
        decoratableMeshes.push(mesh);
      }
    }
  });

  // If custom .glb has no armature bones, wrap under a synthetic Root bone for swaying/bounce
  if (discoveredBones.length === 0) {
    const syntheticRoot = new THREE.Bone();
    syntheticRoot.name = 'Root';
    while (root.children.length > 0) {
      syntheticRoot.add(root.children[0]);
    }
    root.add(syntheticRoot);
    root.updateMatrixWorld(true);
    discoveredBones.push(syntheticRoot);
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const bone of discoveredBones) {
    bone.getWorldPosition(TEMP_WORLD_POS);
    if (TEMP_WORLD_POS.y < minY) minY = TEMP_WORLD_POS.y;
    if (TEMP_WORLD_POS.y > maxY) maxY = TEMP_WORLD_POS.y;
  }
  const heightSpan = Math.max(maxY - minY, 0.5);

  const bones: RigBoneState[] = [];
  const boneMap = new Map<string, RigBoneState>();

  for (let i = 0; i < discoveredBones.length; i++) {
    const bone = discoveredBones[i];
    if (!bone.name) bone.name = `Bone_${i + 1}`;
    bone.getWorldPosition(TEMP_WORLD_POS);
    bone.getWorldScale(TEMP_WORLD_SCALE);

    const role = classifyBoneRole(bone.name);
    const { stiffnessScale, dampingScale } = rolePhysicsMultipliers(role);
    const heightFactor = THREE.MathUtils.clamp((TEMP_WORLD_POS.y - minY) / heightSpan, 0.15, 1);
    const azimuth = Math.atan2(TEMP_WORLD_POS.z, TEMP_WORLD_POS.x) + i * 0.17;
    const worldScale = Math.max(
      0.001,
      (Math.abs(TEMP_WORLD_SCALE.x) + Math.abs(TEMP_WORLD_SCALE.y) + Math.abs(TEMP_WORLD_SCALE.z)) /
        3,
    );

    const state: RigBoneState = {
      bone,
      role,
      restQuaternion: bone.quaternion.clone(),
      stiffnessScale,
      dampingScale,
      heightFactor,
      azimuth,
      angleX: 0,
      angleZ: 0,
      velX: 0,
      velZ: 0,
      worldScale,
    };
    bones.push(state);
    boneMap.set(bone.name, state);
    bone.userData.rigBoneState = state;
  }

  const branchBones = bones.filter((b) => b.role === 'branch');
  const hangableBones = branchBones.length > 0 ? branchBones : bones;

  // Bind attachBone on custom meshes if not explicitly set
  for (const mesh of decoratableMeshes) {
    if (mesh.userData.attachBone) continue;
    let p: THREE.Object3D | null = mesh;
    while (p) {
      if ((p as THREE.Bone).isBone && boneMap.has(p.name)) {
        mesh.userData.attachBone = p;
        break;
      }
      p = p.parent;
    }
    if (!mesh.userData.attachBone) {
      mesh.userData.attachBone = hangableBones[0]?.bone ?? discoveredBones[0];
    }
  }

  const dispose = () => {
    for (const geo of ownedGeometries) geo.dispose();
    for (const mat of ownedMaterials) mat.dispose();
    for (const batch of extraBatches) {
      batch.mesh.geometry.dispose();
      (batch.mesh.material as THREE.Material).dispose();
    }
    if (isCustomGlb) {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat && !disposedMats.has(mat)) {
            disposedMats.add(mat);
            mat.dispose();
          }
        }
      });
    }
  };

  return {
    root,
    skeletonRoot: discoveredBones[0],
    bones,
    boneMap,
    hangableBones,
    decoratableMeshes,
    fairyLightBatches: extraBatches,
    rigName,
    isCustomGlb,
    dispose,
  };
}

function createStarTopperMesh(
  ownedGeometries: THREE.BufferGeometry[],
  ownedMaterials: THREE.Material[],
): THREE.Mesh {
  const shape = new THREE.Shape();
  const points = 5;
  const outerR = 0.56;
  const innerR = 0.24;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.center();
  ownedGeometries.push(geo);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.38,
    roughness: 0.2,
    metalness: 0.72,
  });
  ownedMaterials.push(mat);

  const star = new THREE.Mesh(geo, mat);
  star.position.y = 0.34;
  star.userData.decoratable = false;

  const spriteMat = new THREE.SpriteMaterial({
    map: getGlowSpriteTexture(),
    color: 0xfde047,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  ownedMaterials.push(spriteMat);

  const halo = new THREE.Sprite(spriteMat);
  halo.scale.set(2.35, 2.35, 1);
  star.add(halo);
  return star;
}

function createFlutedConeSkirt(
  radius: number,
  height: number,
  twistIndex: number,
): THREE.ConeGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 11, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py < 0) {
      const px = pos.getX(i);
      const pz = pos.getZ(i);
      const angle = Math.atan2(pz, px);
      const wave = 1 + 0.11 * Math.sin(angle * 7 + twistIndex);
      pos.setX(i, px * wave);
      pos.setZ(i, pz * wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the stylized multi-tier rigged pine tree preserving the reference HTML look
 * with a genuine `Root -> Trunk_01..03 -> Branch_T1..T4_* -> Topper` bone hierarchy.
 */
export function buildProceduralRiggedTree(): RigHandle {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'ProceduralPine_RootGroup';

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const fairyLightBatches: FairyLightBatch[] = [];

  const pineMat = new THREE.MeshStandardMaterial({
    color: 0x14532d,
    roughness: 0.72,
    metalness: 0.06,
    flatShading: true,
  });
  const snowTipMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.85,
    flatShading: true,
  });
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    roughness: 0.9,
  });
  ownedMaterials.push(pineMat, snowTipMat, trunkMat);

  // Root bone
  const rootBone = new THREE.Bone();
  rootBone.name = 'Root';
  rootBone.position.set(0, 0.4, 0);
  rootGroup.add(rootBone);

  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.56, 2.2, 10);
  ownedGeometries.push(trunkGeo);
  const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
  trunkMesh.position.y = 0.95;
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  trunkMesh.userData.decoratable = false;
  rootBone.add(trunkMesh);

  // 3 structural trunk bones hosting 5 stylized fluted pine tiers + T1..T4 articulated branches
  const trunk01 = new THREE.Bone();
  trunk01.name = 'Trunk_01';
  trunk01.position.set(0, 1.55, 0);
  rootBone.add(trunk01);

  const trunk02 = new THREE.Bone();
  trunk02.name = 'Trunk_02';
  trunk02.position.set(0, 1.45, 0);
  trunk01.add(trunk02);

  const trunk03 = new THREE.Bone();
  trunk03.name = 'Trunk_03';
  trunk03.position.set(0, 1.35, 0);
  trunk02.add(trunk03);

  interface TierSpec {
    parentTrunk: THREE.Bone;
    offsetY: number;
    radius: number;
    height: number;
    branches: number;
    tierNumber: number;
    bulbCount: number;
  }

  const tiers: TierSpec[] = [
    { parentTrunk: trunk01, offsetY: 0, radius: 3.15, height: 2.25, branches: 6, tierNumber: 1, bulbCount: 10 },
    { parentTrunk: trunk02, offsetY: 0, radius: 2.6, height: 2.05, branches: 5, tierNumber: 2, bulbCount: 9 },
    { parentTrunk: trunk03, offsetY: 0, radius: 2.05, height: 1.85, branches: 4, tierNumber: 3, bulbCount: 8 },
    { parentTrunk: trunk03, offsetY: 1.25, radius: 1.48, height: 1.6, branches: 3, tierNumber: 4, bulbCount: 7 },
    { parentTrunk: trunk03, offsetY: 2.4, radius: 0.92, height: 1.35, branches: 0, tierNumber: 5, bulbCount: 5 },
  ];

  const bulbPalette = [0xffd166, 0xff4d6d, 0x38bdf8, 0x4ade80, 0xfbbf24];
  const lightsByTrunk = new Map<THREE.Bone, FairyLightItem[]>();

  for (const tier of tiers) {
    const tIdx = tier.tierNumber - 1;
    const coneGeo = createFlutedConeSkirt(tier.radius, tier.height, tIdx);
    ownedGeometries.push(coneGeo);

    const coneMesh = new THREE.Mesh(coneGeo, pineMat);
    coneMesh.position.y = tier.offsetY + tier.height * 0.42;
    coneMesh.castShadow = true;
    coneMesh.receiveShadow = true;
    coneMesh.userData.attachBone = tier.parentTrunk;
    tier.parentTrunk.add(coneMesh);

    const frostGeo = new THREE.ConeGeometry(tier.radius * 0.96, tier.height * 0.35, 11);
    ownedGeometries.push(frostGeo);
    const frostMesh = new THREE.Mesh(frostGeo, snowTipMat);
    frostMesh.position.y = tier.offsetY + tier.height * 0.18;
    frostMesh.scale.set(1.01, 0.45, 1.01);
    frostMesh.userData.decoratable = false;
    tier.parentTrunk.add(frostMesh);

    // Radiating articulated Branch_T{1..4}_{i} bones with angled bough fronds
    for (let b = 0; b < tier.branches; b++) {
      const angle = (b / tier.branches) * Math.PI * 2 + tIdx * 0.52;
      const branchBone = new THREE.Bone();
      branchBone.name = `Branch_T${tier.tierNumber}_${b + 1}`;
      branchBone.position.set(0, tier.offsetY + tier.height * 0.25, 0);
      tier.parentTrunk.add(branchBone);

      const boughGeo = new THREE.ConeGeometry(tier.radius * 0.34, tier.radius * 0.95, 6);
      boughGeo.rotateZ(-Math.PI * 0.38);
      boughGeo.translate(tier.radius * 0.46, -0.1, 0);
      ownedGeometries.push(boughGeo);

      const boughGroup = new THREE.Group();
      boughGroup.rotation.y = angle;
      const boughMesh = new THREE.Mesh(boughGeo, pineMat);
      boughMesh.castShadow = true;
      boughMesh.receiveShadow = true;
      boughMesh.userData.attachBone = branchBone;
      boughGroup.add(boughMesh);
      branchBone.add(boughGroup);
    }

    // Collect spiral twinkling fairy lights grouped per trunk bone (just 3 instanced draw calls total)
    const bucket = lightsByTrunk.get(tier.parentTrunk) ?? [];
    for (let l = 0; l < tier.bulbCount; l++) {
      const frac = l / tier.bulbCount;
      const lAngle = frac * Math.PI * 2 + tIdx * 1.1;
      const r = tier.radius * (0.94 - frac * 0.38);
      const ly = tier.offsetY - tier.height * 0.04 + frac * tier.height * 0.55;
      const col = bulbPalette[(l + tIdx) % bulbPalette.length];
      bucket.push({
        localPosition: new THREE.Vector3(Math.cos(lAngle) * r, ly, Math.sin(lAngle) * r),
        baseColor: new THREE.Color(col),
        phase: (l * 1.37 + tIdx * 0.89) % (Math.PI * 2),
        speed: 2.2 + ((l + tIdx) % 5) * 0.45,
      });
    }
    lightsByTrunk.set(tier.parentTrunk, bucket);
  }

  // Create one InstancedMesh per structural trunk bone
  const dummy = new THREE.Object3D();
  for (const [trunkBone, items] of lightsByTrunk.entries()) {
    const bulbGeo = new THREE.SphereGeometry(0.068, 8, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const inst = new THREE.InstancedMesh(bulbGeo, bulbMat, items.length);
    inst.userData.decoratable = false;
    items.forEach((item, idx) => {
      dummy.position.copy(item.localPosition);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx, item.baseColor);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    trunkBone.add(inst);
    fairyLightBatches.push({ mesh: inst, items });
  }

  // Apex Star Topper Bone
  const topperBone = new THREE.Bone();
  topperBone.name = 'Topper';
  topperBone.position.set(0, 3.72, 0);
  trunk03.add(topperBone);

  const starMesh = createStarTopperMesh(ownedGeometries, ownedMaterials);
  topperBone.add(starMesh);

  const starLight = new THREE.PointLight(0xfde047, 3.2, 12, 1.5);
  starLight.position.set(0, 0.35, 0);
  topperBone.add(starLight);

  return indexRigArmature(
    rootGroup,
    'PROCEDURAL_PINE',
    false,
    fairyLightBatches,
    ownedGeometries,
    ownedMaterials,
  );
}

/**
 * Integrates damped harmonic spring motion (F = -k * x - c * v) plus layered winter wind sway.
 */
export function stepRigSprings(
  rig: RigHandle,
  rawDt: number,
  elapsed: number,
  config: SpringConfig,
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt === 0) return;

  for (let i = 0; i < rig.bones.length; i++) {
    const b = rig.bones[i];
    const windScale = b.role === 'root' ? 0.35 : b.role === 'trunk' ? 0.65 : 1.0;
    const windAmp = (0.008 + b.heightFactor * 0.014) * windScale;
    const windX = Math.sin(elapsed * 1.05 + b.azimuth + b.heightFactor * 1.4) * windAmp;
    const windZ = Math.cos(elapsed * 0.82 + b.azimuth * 1.25) * windAmp * 1.15;

    const k = config.stiffness * b.stiffnessScale;
    const c = config.damping * b.dampingScale;

    const forceX = -k * (b.angleX - windX) - c * b.velX;
    const forceZ = -k * (b.angleZ - windZ) - c * b.velZ;

    b.velX += forceX * dt;
    b.velZ += forceZ * dt;
    b.angleX = THREE.MathUtils.clamp(b.angleX + b.velX * dt, -0.35, 0.35);
    b.angleZ = THREE.MathUtils.clamp(b.angleZ + b.velZ * dt, -0.35, 0.35);

    TEMP_EULER.set(b.angleX, 0, b.angleZ);
    TEMP_DELTA_QUAT.setFromEuler(TEMP_EULER);
    b.bone.quaternion.copy(b.restQuaternion).multiply(TEMP_DELTA_QUAT);
  }
}

export function applyOrnamentBounce(
  rig: RigHandle,
  boneName: string,
  strength = 1.0,
): void {
  const target = rig.boneMap.get(boneName) ?? rig.hangableBones[0];
  if (!target) return;

  rig.root.updateMatrixWorld(true);
  target.velX += 1.45 * strength;
  target.velZ += Math.sin(target.azimuth * 3.1) * 0.72 * strength;

  const parentObj = target.bone.parent;
  if (parentObj && (parentObj as THREE.Bone).isBone) {
    const parentState = rig.boneMap.get(parentObj.name);
    if (parentState) {
      parentState.velX += 0.45 * strength;
      parentState.velZ += 0.25 * strength * Math.cos(target.azimuth);
    }
  }

  // Tactile physics ripple to adjacent sibling branch bones
  const originPos = new THREE.Vector3();
  target.bone.getWorldPosition(originPos);
  for (const candidate of rig.hangableBones) {
    if (candidate === target) continue;
    candidate.bone.getWorldPosition(TEMP_WORLD_POS);
    const dist = originPos.distanceTo(TEMP_WORLD_POS);
    if (dist < 3.4) {
      const ripple = strength * 0.48 * (1 - dist / 3.4);
      candidate.velX += ripple * 1.15;
      candidate.velZ += ripple * Math.sin(candidate.azimuth * 2.3);
    }
  }
}

export function applyFireworkShockwave(
  rig: RigHandle,
  burstWorldPos: THREE.Vector3,
  strength = 0.22,
): void {
  rig.root.updateMatrixWorld(true);
  for (let i = 0; i < rig.bones.length; i++) {
    const b = rig.bones[i];
    b.bone.getWorldPosition(TEMP_WORLD_POS);
    const dx = TEMP_WORLD_POS.x - burstWorldPos.x;
    const dz = TEMP_WORLD_POS.z - burstWorldPos.z;
    const dist = TEMP_WORLD_POS.distanceTo(burstWorldPos);
    const atten = Math.max(0.18, 1 - dist / 26);
    const len = Math.max(Math.hypot(dx, dz), 0.25);

    const roleFactor = b.role === 'root' ? 0.3 : b.role === 'trunk' ? 0.65 : 1.0;
    const impulse = strength * atten * roleFactor * (4.5 + (i % 4) * 0.7);
    b.velX += (dz / len) * impulse;
    b.velZ += (-dx / len) * impulse;
  }
}

export function findNearestHangableBone(
  rig: RigHandle,
  worldPoint: THREE.Vector3,
  preferredObject?: THREE.Object3D,
): THREE.Bone {
  const attached = preferredObject?.userData?.attachBone as THREE.Bone | undefined;
  if (attached) {
    const state = rig.boneMap.get(attached.name);
    if (state && state.role === 'branch') return attached;
  }

  let best = rig.hangableBones[0]?.bone ?? rig.bones[0].bone;
  let bestDist = Infinity;
  for (const candidate of rig.hangableBones) {
    candidate.bone.getWorldPosition(TEMP_WORLD_POS);
    const d = TEMP_WORLD_POS.distanceToSquared(worldPoint);
    if (d < bestDist) {
      bestDist = d;
      best = candidate.bone;
    }
  }
  return best;
}

export function resolveOrnamentBone(
  rig: RigHandle,
  boneName: string,
  fallbackLocalPos: [number, number, number],
): { boneState: RigBoneState; localPosition: [number, number, number] } {
  const exact = rig.boneMap.get(boneName);
  if (exact) {
    return { boneState: exact, localPosition: fallbackLocalPos };
  }

  // Graceful fallback when a custom Blender .glb has different bone naming
  const targetVec = new THREE.Vector3(
    fallbackLocalPos[0],
    fallbackLocalPos[1],
    fallbackLocalPos[2],
  );
  let best = rig.hangableBones[0] ?? rig.bones[0];
  let bestDist = Infinity;
  for (const b of rig.hangableBones) {
    b.bone.getWorldPosition(TEMP_WORLD_POS);
    const d = TEMP_WORLD_POS.distanceToSquared(targetVec);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  const clamped: [number, number, number] = [
    THREE.MathUtils.clamp(fallbackLocalPos[0], -2.5, 2.5),
    THREE.MathUtils.clamp(fallbackLocalPos[1], -1.5, 2.0),
    THREE.MathUtils.clamp(fallbackLocalPos[2], -2.5, 2.5),
  ];
  return { boneState: best, localPosition: clamped };
}
