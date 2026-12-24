import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyFireworkShockwave,
  applyOrnamentBounce,
  buildProceduralRiggedTree,
  findNearestHangableBone,
  resolveOrnamentBone,
  stepRigSprings,
} from '../rigEngine';
import { DEFAULT_SPRING_CONFIG } from '../../types/tree';

describe('rigEngine', () => {
  it('builds a procedural tree with Root -> Trunk_01..03 -> Branch_T1..T4_* -> Topper hierarchy', () => {
    const rig = buildProceduralRiggedTree();
    try {
      expect(rig.boneMap.has('Root')).toBe(true);
      expect(rig.boneMap.has('Trunk_01')).toBe(true);
      expect(rig.boneMap.has('Trunk_02')).toBe(true);
      expect(rig.boneMap.has('Trunk_03')).toBe(true);
      expect(rig.boneMap.has('Topper')).toBe(true);

      const branchNames = rig.hangableBones.map((b) => b.bone.name);
      expect(branchNames.some((n) => n.startsWith('Branch_T1_'))).toBe(true);
      expect(branchNames.some((n) => n.startsWith('Branch_T2_'))).toBe(true);
      expect(branchNames.some((n) => n.startsWith('Branch_T3_'))).toBe(true);
      expect(branchNames.some((n) => n.startsWith('Branch_T4_'))).toBe(true);
      expect(rig.decoratableMeshes.length).toBeGreaterThan(10);
    } finally {
      rig.dispose();
    }
  });

  it('clamps dt, applies spring bounce, and settles back toward rest pose', () => {
    const rig = buildProceduralRiggedTree();
    try {
      const targetBranch = rig.hangableBones[0];
      expect(targetBranch).toBeDefined();
      applyOrnamentBounce(rig, targetBranch.bone.name, 1.0);
      expect(Math.abs(targetBranch.velX) + Math.abs(targetBranch.velZ)).toBeGreaterThan(0.5);

      // Verify tactile ripple propagated to adjacent branch bones
      const rippledSiblings = rig.hangableBones.filter(
        (b) => b !== targetBranch && Math.hypot(b.velX, b.velZ) > 0.05,
      );
      expect(rippledSiblings.length).toBeGreaterThanOrEqual(1);

      stepRigSprings(rig, 5, 0, DEFAULT_SPRING_CONFIG); // dt must be clamped <= 0.05
      expect(Math.abs(targetBranch.angleX)).toBeLessThan(0.4);
      expect(Math.abs(targetBranch.angleZ)).toBeLessThan(0.4);

      const peakAngle = Math.hypot(targetBranch.angleX, targetBranch.angleZ);
      for (let i = 0; i < 120; i++) {
        stepRigSprings(rig, 1 / 60, i / 60, DEFAULT_SPRING_CONFIG);
      }
      const settledAngle = Math.hypot(targetBranch.angleX, targetBranch.angleZ);
      expect(settledAngle).toBeLessThan(Math.max(peakAngle, 0.08));
    } finally {
      rig.dispose();
    }
  });

  it('applies radial firework shockwave impulses attenuated by distance', () => {
    const rig = buildProceduralRiggedTree();
    try {
      const nearOrigin = new THREE.Vector3(0, 6, 3);
      applyFireworkShockwave(rig, nearOrigin, 0.4);
      const totalVel = rig.bones.reduce(
        (sum, b) => sum + Math.hypot(b.velX, b.velZ),
        0,
      );
      expect(totalVel).toBeGreaterThan(0.5);
    } finally {
      rig.dispose();
    }
  });

  it('resolves exact bone names and gracefully falls back when missing', () => {
    const rig = buildProceduralRiggedTree();
    try {
      const branch = rig.hangableBones[1];
      const exact = resolveOrnamentBone(rig, branch.bone.name, [0.3, 0.2, 0.1]);
      expect(exact.boneState.bone.name).toBe(branch.bone.name);
      expect(exact.localPosition).toEqual([0.3, 0.2, 0.1]);

      const fallback = resolveOrnamentBone(rig, 'NonExistent_Bone_99', [1, 2, 1]);
      expect(fallback.boneState.bone).toBeDefined();
      expect(rig.hangableBones.map((b) => b.bone.name)).toContain(fallback.boneState.bone.name);

      const hit = findNearestHangableBone(rig, new THREE.Vector3(2.2, 2.5, 0));
      expect(hit.name.startsWith('Branch_')).toBe(true);
    } finally {
      rig.dispose();
    }
  });
});
