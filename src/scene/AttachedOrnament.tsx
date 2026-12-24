import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { SharedOrnament } from '../types/tree';
import { isTapWithinThreshold } from '../utils/validation';
import { OrnamentMesh } from './OrnamentMesh';
import { resolveOrnamentBone, type RigHandle } from './rigEngine';

interface AttachedOrnamentProps {
  ornament: SharedOrnament;
  rig: RigHandle;
  interactive: boolean;
  selected: boolean;
  onSelect: (ornament: SharedOrnament) => void;
}

export function AttachedOrnament({
  ornament,
  rig,
  interactive,
  selected,
  onSelect,
}: AttachedOrnamentProps) {
  const groupRef = useRef<THREE.Group | null>(null);
  const swingGroupRef = useRef<THREE.Group | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);

  const resolved = useMemo(
    () => resolveOrnamentBone(rig, ornament.boneName, ornament.localPosition),
    [rig, ornament.boneName, ornament.localPosition],
  );

  // Secondary pendulum simulation state (kept in mutable ref for zero GC in useFrame)
  const simRef = useRef({
    angleX: 0.14,
    angleZ: -0.1,
    velX: 2.2,
    velZ: -1.4,
    scaleProgress: 0,
    prevBoneVelX: 0,
    prevBoneVelZ: 0,
  });

  const parentWorldQuat = useMemo(() => new THREE.Quaternion(), []);
  const uprightQuat = useMemo(() => new THREE.Quaternion(), []);
  const yawQuat = useMemo(() => new THREE.Quaternion(), []);
  const swingQuat = useMemo(() => new THREE.Quaternion(), []);
  const swingEuler = useMemo(() => new THREE.Euler(0, 0, 0, 'XYZ'), []);
  const yAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  const outwardYaw = useMemo(() => {
    const [nx, , nz] = ornament.normal;
    if (Math.hypot(nx, nz) > 0.05) {
      return Math.atan2(nx, nz);
    }
    const [lx, , lz] = resolved.localPosition;
    return Math.atan2(lx, lz);
  }, [ornament.normal, resolved.localPosition]);

  const baseScale = useMemo(() => {
    const invBoneScale = resolved.boneState.worldScale > 0.001
      ? 1 / resolved.boneState.worldScale
      : 1;
    return ornament.scale * invBoneScale;
  }, [ornament.scale, resolved.boneState.worldScale]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const rootGroup = groupRef.current;
    const swingGroup = swingGroupRef.current;
    if (!rootGroup || !swingGroup) return;

    const sim = simRef.current;

    // Pop-in spring ease
    if (sim.scaleProgress < 1) {
      sim.scaleProgress = Math.min(1, sim.scaleProgress + dt * 4.8);
      const t = sim.scaleProgress;
      const ease =
        t === 1 ? 1 : 1 - Math.pow(2, -9 * t) * Math.cos(t * Math.PI * 2.2);
      const s = Math.max(0.01, ease) * baseScale;
      rootGroup.scale.setScalar(s);
    } else {
      const targetScale = selected ? baseScale * 1.12 : baseScale;
      const cur = rootGroup.scale.x;
      if (Math.abs(cur - targetScale) > 0.001) {
        rootGroup.scale.setScalar(THREE.MathUtils.lerp(cur, targetScale, Math.min(1, dt * 10)));
      }
    }

    // Drive secondary pendulum from parent bone angular acceleration
    const b = resolved.boneState;
    const accX = (b.velX - sim.prevBoneVelX) / Math.max(dt, 0.008);
    const accZ = (b.velZ - sim.prevBoneVelZ) / Math.max(dt, 0.008);
    sim.prevBoneVelX = b.velX;
    sim.prevBoneVelZ = b.velZ;

    const impulseX = THREE.MathUtils.clamp(-accX * 0.04, -1.8, 1.8);
    const impulseZ = THREE.MathUtils.clamp(-accZ * 0.04, -1.8, 1.8);

    const k = 20;
    const c = 2.6;
    sim.velX += (-k * sim.angleX - c * sim.velX + impulseX) * dt;
    sim.velZ += (-k * sim.angleZ - c * sim.velZ + impulseZ) * dt;
    sim.angleX = THREE.MathUtils.clamp(sim.angleX + sim.velX * dt, -0.55, 0.55);
    sim.angleZ = THREE.MathUtils.clamp(sim.angleZ + sim.velZ * dt, -0.55, 0.55);

    // Keep ornament hanging vertically under gravity while anchored to its bone
    b.bone.getWorldQuaternion(parentWorldQuat);
    uprightQuat.copy(parentWorldQuat).invert();
    yawQuat.setFromAxisAngle(yAxis, outwardYaw);
    swingEuler.set(sim.angleX, 0, sim.angleZ);
    swingQuat.setFromEuler(swingEuler);

    swingGroup.quaternion.copy(uprightQuat).multiply(yawQuat).multiply(swingQuat);

    // Gentle disco ball spin
    if (ornament.type === 'disco') {
      const spinner = swingGroup.getObjectByName('disco-spinner');
      if (spinner) {
        spinner.rotation.y = state.clock.elapsedTime * 0.85;
      }
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    pointerDownRef.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive || !pointerDownRef.current) return;
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!isTapWithinThreshold(start, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }, 6)) {
      return;
    }
    e.stopPropagation();
    onSelect(ornament);
  };

  return (
    <group
      ref={groupRef}
      position={resolved.localPosition}
      scale={0.01}
      attach={(_parent, self) => {
        resolved.boneState.bone.add(self);
        return () => {
          resolved.boneState.bone.remove(self);
        };
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerOver={() => {
        if (interactive) document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (interactive) document.body.style.cursor = '';
      }}
    >
      <group ref={swingGroupRef}>
        <OrnamentMesh
          type={ornament.type}
          color={ornament.color}
          imageDataUrl={ornament.imageDataUrl}
          textureKey={ornament.imageDataUrl ? `orn:${ornament.id}` : undefined}
        />
      </group>
    </group>
  );
}
