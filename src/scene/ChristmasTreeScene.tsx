import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type {
  FireworkBroadcast,
  FireworkStyle,
  OrnamentType,
  PlacementDraft,
  SharedOrnament,
  SpringConfig,
} from '../types/tree';
import { RANDOM_PROP_TYPES } from '../types/tree';
import { isTapWithinThreshold } from '../utils/validation';
import { AttachedOrnament } from './AttachedOrnament';
import { FireworksSystem } from './FireworksSystem';
import { OrnamentMesh } from './OrnamentMesh';
import {
  applyFireworkShockwave,
  applyOrnamentBounce,
  findNearestHangableBone,
  stepRigSprings,
  type RigHandle,
} from './rigEngine';
import { WinterEnvironment } from './WinterEnvironment';

interface ChristmasTreeSceneProps {
  rig: RigHandle;
  ornaments: SharedOrnament[];
  placementDraft: PlacementDraft | null;
  aimMode: boolean;
  selectedOrnamentId: string | null;
  showSkeleton: boolean;
  springConfig: SpringConfig;
  fireworkQueueRef: React.MutableRefObject<FireworkBroadcast[]>;
  onPlaceOrnament: (payload: {
    boneName: string;
    localPosition: [number, number, number];
    normal: [number, number, number];
  }) => void;
  onLaunchAtTarget: (target: [number, number, number]) => void;
  onSelectOrnament: (ornament: SharedOrnament | null) => void;
  onFireworkLaunchAudio: (style: FireworkStyle) => void;
  onFireworkBoomAudio: (style: FireworkStyle, size: number) => void;
  getMusicEnergy?: () => number;
}

export function ChristmasTreeScene({
  rig,
  ornaments,
  placementDraft,
  aimMode,
  selectedOrnamentId,
  showSkeleton,
  springConfig,
  fireworkQueueRef,
  onPlaceOrnament,
  onLaunchAtTarget,
  onSelectOrnament,
  onFireworkLaunchAudio,
  onFireworkBoomAudio,
  getMusicEnergy,
}: ChristmasTreeSceneProps) {
  const { scene } = useThree();
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const ghostGroupRef = useRef<THREE.Group | null>(null);
  const ghostActiveRef = useRef(false);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);

  const skyGeo = useMemo(() => new THREE.SphereGeometry(36, 20, 14), []);
  const dummyObj = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    return () => {
      skyGeo.dispose();
    };
  }, [skyGeo]);

  // SkeletonHelper toggle (strictly driven by ?debug=1 panel)
  useEffect(() => {
    if (skeletonHelperRef.current) {
      scene.remove(skeletonHelperRef.current);
      skeletonHelperRef.current.dispose();
      skeletonHelperRef.current = null;
    }
    if (showSkeleton) {
      const helper = new THREE.SkeletonHelper(rig.skeletonRoot);
      scene.add(helper);
      skeletonHelperRef.current = helper;
    }
    return () => {
      if (skeletonHelperRef.current) {
        scene.remove(skeletonHelperRef.current);
        skeletonHelperRef.current.dispose();
        skeletonHelperRef.current = null;
      }
    };
  }, [rig, showSkeleton, scene]);

  // Reset cursor when exiting placement/aim mode
  useEffect(() => {
    if (!placementDraft && !aimMode) {
      document.body.style.cursor = '';
      ghostActiveRef.current = false;
      if (ghostGroupRef.current) ghostGroupRef.current.visible = false;
    } else {
      document.body.style.cursor = 'crosshair';
    }
    return () => {
      document.body.style.cursor = '';
    };
  }, [placementDraft, aimMode]);

  // Step damped bone spring solver + twinkle instanced fairy lights
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = state.clock.elapsedTime;
    stepRigSprings(rig, dt, elapsed, springConfig);

    // Update instanced fairy lights with minimal CPU & subtle live music beat pulse
    const beatEnergy = getMusicEnergy ? getMusicEnergy() : 0;
    for (const batch of rig.fairyLightBatches) {
      for (let i = 0; i < batch.items.length; i++) {
        const item = batch.items[i];
        const pulse = 0.58 + 0.42 * Math.sin(elapsed * item.speed + item.phase);
        const s = 0.82 + pulse * 0.36 + beatEnergy * 0.42;
        dummyObj.position.copy(item.localPosition);
        dummyObj.scale.setScalar(s);
        dummyObj.updateMatrix();
        batch.mesh.setMatrixAt(i, dummyObj.matrix);
        tempColor.copy(item.baseColor).multiplyScalar(0.5 + pulse * 0.9 + beatEnergy * 0.85);
        batch.mesh.setColorAt(i, tempColor);
      }
      batch.mesh.instanceMatrix.needsUpdate = true;
      if (batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
    }
  });

  const computeHangTransform = useCallback((e: ThreeEvent<PointerEvent>) => {
    const rawNormal = e.face
      ? e.face.normal.clone().transformDirection(e.object.matrixWorld).normalize()
      : new THREE.Vector3(0, 0, 1);
    const radial = new THREE.Vector3(e.point.x, 0, e.point.z);
    if (radial.lengthSq() > 0.0001) {
      radial.normalize();
    } else {
      radial.set(rawNormal.x, 0, rawNormal.z);
      if (radial.lengthSq() > 0.0001) radial.normalize();
      else radial.set(0, 0, 1);
    }
    // Offset radially outward so hanging ornaments clear sloped pine cones below the hook
    const worldPt = e.point.clone().addScaledVector(radial, 0.38);
    worldPt.y += 0.1;
    const faceNormal = rawNormal.clone().multiplyScalar(0.3).addScaledVector(radial, 0.7).normalize();
    return { worldPt, worldNormal: faceNormal, radial };
  }, []);

  const handleTreePointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!placementDraft || !ghostGroupRef.current) return;
      if (!rig.decoratableMeshes.includes(e.object as THREE.Mesh)) return;
      e.stopPropagation();

      const { worldPt, radial } = computeHangTransform(e);
      ghostGroupRef.current.position.copy(worldPt);
      ghostGroupRef.current.rotation.y = Math.atan2(radial.x, radial.z);
      ghostGroupRef.current.visible = true;
      ghostActiveRef.current = true;
    },
    [placementDraft, rig.decoratableMeshes, computeHangTransform],
  );

  const handleTreePointerOut = useCallback(() => {
    if (ghostGroupRef.current) {
      ghostGroupRef.current.visible = false;
      ghostActiveRef.current = false;
    }
  }, []);

  const handleTreePointerDown = useCallback((e: ThreeEvent<PointerEvent>) => {
    pointerDownRef.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
  }, []);

  const handleTreePointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const start = pointerDownRef.current;
      pointerDownRef.current = null;
      if (!start) return;
      if (!isTapWithinThreshold(start, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }, 6)) {
        return;
      }

      if (placementDraft && rig.decoratableMeshes.includes(e.object as THREE.Mesh)) {
        e.stopPropagation();
        const { worldPt, worldNormal } = computeHangTransform(e);

        rig.root.updateMatrixWorld(true);
        const targetBone = findNearestHangableBone(rig, worldPt, e.object);
        const localPos = targetBone.worldToLocal(worldPt.clone());

        applyOrnamentBounce(rig, targetBone.name, 1.0);
        onPlaceOrnament({
          boneName: targetBone.name,
          localPosition: [
            Number(localPos.x.toFixed(4)),
            Number(localPos.y.toFixed(4)),
            Number(localPos.z.toFixed(4)),
          ],
          normal: [
            Number(worldNormal.x.toFixed(4)),
            Number(worldNormal.y.toFixed(4)),
            Number(worldNormal.z.toFixed(4)),
          ],
        });
      }
    },
    [placementDraft, rig, onPlaceOrnament, computeHangTransform],
  );

  const handleSkyPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!aimMode && !selectedOrnamentId) return;
      pointerDownRef.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY };
    },
    [aimMode, selectedOrnamentId],
  );

  const handleSkyPointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const start = pointerDownRef.current;
      pointerDownRef.current = null;
      if (!start) return;
      if (!isTapWithinThreshold(start, { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY }, 6)) {
        return;
      }
      if (aimMode) {
        e.stopPropagation();
        const pt = e.point.clone().multiplyScalar(0.55);
        pt.y = Math.max(7.2, Math.min(21, pt.y));
        onLaunchAtTarget([
          Number(pt.x.toFixed(2)),
          Number(pt.y.toFixed(2)),
          Number(pt.z.toFixed(2)),
        ]);
      } else if (selectedOrnamentId) {
        onSelectOrnament(null);
      }
    },
    [aimMode, selectedOrnamentId, onLaunchAtTarget, onSelectOrnament],
  );

  const handleDetonate = useCallback(
    (origin: THREE.Vector3, style: FireworkStyle, size: number) => {
      const baseStrength = style === 'willow' || style === 'palm' ? 0.16 : 0.24;
      applyFireworkShockwave(rig, origin, baseStrength * Math.min(1.5, Math.max(0.7, size)));
      onFireworkBoomAudio(style, size);
    },
    [rig, onFireworkBoomAudio],
  );

  const ghostPreviewType: OrnamentType = useMemo(() => {
    if (!placementDraft) return 'bell';
    if (placementDraft.type === 'surprise') return RANDOM_PROP_TYPES[3]; // disco silhouette
    return placementDraft.type;
  }, [placementDraft]);

  return (
    <>
      <WinterEnvironment />

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.06}
        enablePan={false}
        minPolarAngle={0.18}
        maxPolarAngle={Math.PI * 0.485}
        minDistance={5.5}
        maxDistance={32}
        target={[0, 4.4, 0]}
      />

      {/* Active Rigged Christmas Tree (Procedural or Custom Blender .GLB) */}
      <primitive
        object={rig.root}
        onPointerMove={handleTreePointerMove}
        onPointerOut={handleTreePointerOut}
        onPointerDown={handleTreePointerDown}
        onPointerUp={handleTreePointerUp}
      />

      {/* Synced Ornaments parented directly to their resolved THREE.Bone */}
      {ornaments.map((ornament) => (
        <AttachedOrnament
          key={ornament.id}
          ornament={ornament}
          rig={rig}
          interactive={!placementDraft && !aimMode}
          selected={selectedOrnamentId === ornament.id}
          onSelect={(orn) => onSelectOrnament(orn)}
        />
      ))}

      {/* Translucent Placement Ghost Preview */}
      {placementDraft && (
        <group ref={ghostGroupRef} visible={false}>
          <OrnamentMesh
            type={ghostPreviewType}
            color={placementDraft.color}
            imageDataUrl={placementDraft.imageDataUrl}
            ghost
          />
        </group>
      )}

      {/* Invisible BackSide Sky Dome for Aim Mode & background deselection */}
      <mesh
        geometry={skyGeo}
        onPointerDown={handleSkyPointerDown}
        onPointerUp={handleSkyPointerUp}
      >
        <meshBasicMaterial visible={false} side={THREE.BackSide} />
      </mesh>

      {/* Reworked Multi-Stage Studio Fireworks */}
      <FireworksSystem
        queueRef={fireworkQueueRef}
        onLaunch={onFireworkLaunchAudio}
        onDetonate={handleDetonate}
      />
    </>
  );
}
