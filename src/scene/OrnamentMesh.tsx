import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { OrnamentType } from '../types/tree';
import {
  acquireOrnamentTexture,
  getSharedOrnamentAssets,
  releaseOrnamentTexture,
} from './ornamentAssets';

interface OrnamentMeshProps {
  type: OrnamentType;
  color?: string;
  imageDataUrl?: string;
  textureKey?: string;
  ghost?: boolean;
}

export function OrnamentMesh({
  type,
  color,
  imageDataUrl,
  textureKey,
  ghost = false,
}: OrnamentMeshProps) {
  const assets = useMemo(() => getSharedOrnamentAssets(), []);
  const { geometries: g, materials: m } = assets;

  const tintColor = useMemo(() => color ?? defaultColorForType(type), [color, type]);

  const tintedMat = useMemo(() => {
    if (ghost) return m.ghostShell;
    return new THREE.MeshStandardMaterial({
      color: tintColor,
      roughness: type === 'gift' ? 0.38 : type === 'rocket' ? 0.28 : 0.48,
      metalness: type === 'rocket' ? 0.22 : 0.08,
    });
  }, [ghost, m.ghostShell, tintColor, type]);

  const baubleMat = useMemo(() => {
    if (ghost) return m.ghostShell;
    return new THREE.MeshPhysicalMaterial({
      color: tintColor,
      roughness: 0.14,
      metalness: 0.32,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
  }, [ghost, m.ghostShell, tintColor]);

  useEffect(() => {
    return () => {
      if (!ghost) {
        tintedMat.dispose();
        baubleMat.dispose();
      }
    };
  }, [ghost, tintedMat, baubleMat]);

  const [photoTex, setPhotoTex] = useState<THREE.Texture | null>(null);
  const effectiveKey = textureKey ?? (imageDataUrl ? `inline:${imageDataUrl.slice(0, 64)}:${imageDataUrl.length}` : '');

  useEffect(() => {
    if ((type !== 'polaroid' && type !== 'photo-bauble') || !imageDataUrl || !effectiveKey) {
      setPhotoTex(null);
      return;
    }
    const tex = acquireOrnamentTexture(effectiveKey, imageDataUrl, (loaded) => {
      setPhotoTex(loaded);
    });
    setPhotoTex(tex);
    return () => {
      releaseOrnamentTexture(effectiveKey);
    };
  }, [type, imageDataUrl, effectiveKey]);

  const photoMat = useMemo(() => {
    if (ghost) return m.ghostShell;
    return new THREE.MeshBasicMaterial({
      map: photoTex ?? null,
      color: photoTex ? 0xffffff : 0x1e293b,
    });
  }, [ghost, m.ghostShell, photoTex]);

  useEffect(() => {
    return () => {
      if (!ghost) photoMat.dispose();
    };
  }, [ghost, photoMat]);

  const mat = (normal: THREE.Material) => (ghost ? m.ghostShell : normal);

  return (
    <group>
      {/* Hanging Thread & Cap */}
      <mesh geometry={g.hookThread} material={mat(m.string)} position={[0, -0.11, 0]} />
      <mesh geometry={g.metalCap} material={mat(m.goldMetal)} position={[0, -0.22, 0]} />

      {/* Ornament Body suspended from hook tip y = -0.22 */}
      <group position={[0, -0.22, 0]}>
        {type === 'polaroid' && (
          <group>
            <mesh
              geometry={g.polaroidFrame}
              material={mat(m.polaroidPaper)}
              position={[0, -0.42, 0]}
              castShadow={!ghost}
            />
            <mesh geometry={g.polaroidPhoto} material={photoMat} position={[0, -0.35, 0.023]} />
            <mesh
              geometry={g.polaroidPhoto}
              material={photoMat}
              position={[0, -0.35, -0.023]}
              rotation={[0, Math.PI, 0]}
            />
            <mesh geometry={g.polaroidClip} material={mat(m.goldMetal)} position={[0, -0.02, 0]} />
          </group>
        )}

        {type === 'photo-bauble' && (
          <group>
            <mesh
              geometry={g.baubleSphere}
              material={baubleMat}
              position={[0, -0.32, 0]}
              castShadow={!ghost}
            />
            <mesh geometry={g.baubleDisc} material={photoMat} position={[0, -0.32, 0.24]} />
            <mesh
              geometry={g.baubleDisc}
              material={photoMat}
              position={[0, -0.32, -0.24]}
              rotation={[0, Math.PI, 0]}
            />
            <mesh geometry={g.baubleRing} material={mat(m.goldMetal)} position={[0, -0.32, 0.24]} />
            <mesh
              geometry={g.baubleRing}
              material={mat(m.goldMetal)}
              position={[0, -0.32, -0.24]}
              rotation={[0, Math.PI, 0]}
            />
          </group>
        )}

        {type === 'duck' && (
          <group>
            <mesh
              geometry={g.duckTorso}
              material={mat(color ? tintedMat : m.duckYellow)}
              scale={[1.2, 0.92, 0.95]}
              position={[0, -0.36, 0]}
              castShadow={!ghost}
            />
            <mesh
              geometry={g.duckHead}
              material={mat(color ? tintedMat : m.duckYellow)}
              position={[0.12, -0.16, 0]}
              castShadow={!ghost}
            />
            <mesh
              geometry={g.duckBeak}
              material={mat(m.duckBeak)}
              rotation={[0, 0, -Math.PI / 2]}
              position={[0.29, -0.17, 0]}
            />
            <mesh
              geometry={g.duckTail}
              material={mat(color ? tintedMat : m.duckYellow)}
              rotation={[0, 0, Math.PI * 0.35]}
              position={[-0.25, -0.29, 0]}
            />
            <mesh geometry={g.duckEye} material={mat(m.darkEye)} position={[0.215, -0.13, 0.08]} />
            <mesh geometry={g.duckEye} material={mat(m.darkEye)} position={[0.215, -0.13, -0.08]} />
          </group>
        )}

        {type === 'cat' && (
          <group>
            <mesh geometry={g.catHead} material={tintedMat} position={[0, -0.26, 0]} castShadow={!ghost} />
            <mesh
              geometry={g.catEar}
              material={tintedMat}
              rotation={[0, Math.PI / 4, 0]}
              position={[-0.12, -0.05, 0]}
            />
            <mesh
              geometry={g.catEar}
              material={tintedMat}
              rotation={[0, Math.PI / 4, 0]}
              position={[0.12, -0.05, 0]}
            />
            <mesh geometry={g.catEye} material={mat(m.darkEye)} position={[-0.1, -0.23, 0.175]} />
            <mesh geometry={g.catEye} material={mat(m.darkEye)} position={[0.1, -0.23, 0.175]} />
            <mesh geometry={g.catSnout} material={mat(m.whiteMatte)} position={[0, -0.3, 0.17]} />
            <mesh geometry={g.catNose} material={mat(m.pinkNose)} position={[0, -0.28, 0.205]} />
          </group>
        )}

        {type === 'rocket' && (
          <group>
            <mesh
              geometry={g.rocketHull}
              material={mat(m.rocketHull)}
              position={[0, -0.36, 0]}
              castShadow={!ghost}
            />
            <mesh geometry={g.rocketCone} material={tintedMat} position={[0, -0.04, 0]} />
            <mesh
              geometry={g.rocketPorthole}
              material={mat(m.rocketGlass)}
              position={[0, -0.32, 0.11]}
            />
            {[0, 1, 2].map((f) => {
              const a = (f / 3) * Math.PI * 2;
              return (
                <mesh
                  key={f}
                  geometry={g.rocketFin}
                  material={tintedMat}
                  position={[Math.cos(a) * 0.16, -0.52, Math.sin(a) * 0.16]}
                  rotation={[0, -a, 0]}
                />
              );
            })}
          </group>
        )}

        {type === 'disco' && (
          <mesh
            name="disco-spinner"
            geometry={g.discoBall}
            material={mat(m.discoMirror)}
            position={[0, -0.28, 0]}
            castShadow={!ghost}
          />
        )}

        {type === 'candy' && (
          <group>
            {Array.from({ length: 7 }, (_, s) => (
              <mesh
                key={s}
                geometry={g.candySeg}
                material={mat(s % 2 === 0 ? m.candyRed : m.candyWhite)}
                position={[0, -0.18 - s * 0.078, 0]}
              />
            ))}
            <mesh geometry={g.candyArch} material={mat(m.candyRed)} position={[0.108, -0.14, 0]} />
          </group>
        )}

        {type === 'gift' && (
          <group>
            <mesh geometry={g.giftBox} material={tintedMat} position={[0, -0.25, 0]} castShadow={!ghost} />
            <mesh geometry={g.giftRibA} material={mat(m.goldMetal)} position={[0, -0.25, 0]} />
            <mesh geometry={g.giftRibB} material={mat(m.goldMetal)} position={[0, -0.25, 0]} />
          </group>
        )}

        {type === 'bell' && (
          <group>
            <mesh
              geometry={g.bellDome}
              material={mat(m.goldMetal)}
              position={[0, -0.2, 0]}
              castShadow={!ghost}
            />
            <mesh geometry={g.bellClapper} material={mat(m.goldDark)} position={[0, -0.39, 0]} />
          </group>
        )}
      </group>
    </group>
  );
}

function defaultColorForType(type: OrnamentType): string {
  switch (type) {
    case 'duck':
      return '#facc15';
    case 'cat':
      return '#f97316';
    case 'rocket':
      return '#ef4444';
    case 'disco':
      return '#e2e8f0';
    case 'candy':
      return '#ef4444';
    case 'gift':
      return '#3b82f6';
    case 'bell':
      return '#fbbf24';
    case 'photo-bauble':
      return '#b91c1c';
    case 'polaroid':
      return '#f8fafc';
  }
}
