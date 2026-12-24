import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PresencePeer } from '../types/tree';
import { getGlowSpriteTexture } from './ornamentAssets';

interface FireflyPresenceOrbitsProps {
  peers: PresencePeer[];
}

const FIREFLY_COLORS = [0xfde68a, 0x7dd3fc, 0x6ee7b7, 0xfda4af, 0xc4b5fd];
const MAX_FIREFLIES = 30;

export function FireflyPresenceOrbits({ peers }: FireflyPresenceOrbitsProps) {
  const glowTex = useMemo(() => getGlowSpriteTexture(), []);
  const spriteRefs = useRef<Map<string, THREE.Sprite>>(new Map());
  const angleRef = useRef<Map<string, number>>(new Map());

  const remotePeers = useMemo(
    () => peers.filter((p) => !p.isSelf).slice(0, MAX_FIREFLIES),
    [peers],
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = state.clock.elapsedTime;

    remotePeers.forEach((peer, idx) => {
      const sprite = spriteRefs.current.get(peer.clientId);
      if (!sprite) return;

      const cur = angleRef.current.get(peer.clientId) ?? peer.azimuth;
      // Shortest-arc lerp toward peer's live camera azimuth
      const diff = Math.atan2(Math.sin(peer.azimuth - cur), Math.cos(peer.azimuth - cur));
      const nextAngle = cur + diff * Math.min(1, dt * 3.5);
      angleRef.current.set(peer.clientId, nextAngle);

      const radius = 4.65 + (idx % 4) * 0.34;
      const baseHeight = 2.4 + ((idx * 1.17) % 3.8);
      const bob = Math.sin(elapsed * 1.65 + idx * 1.3) * 0.28;

      sprite.position.set(
        Math.sin(nextAngle) * radius,
        baseHeight + bob,
        Math.cos(nextAngle) * radius,
      );

      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 3.4 + idx * 2.1);
      const size = 0.36 + pulse * 0.16;
      sprite.scale.set(size, size, 1);
      sprite.material.opacity = 0.65 + pulse * 0.32;
    });
  });

  if (remotePeers.length === 0) return null;

  return (
    <group>
      {remotePeers.map((peer, idx) => {
        const col = FIREFLY_COLORS[idx % FIREFLY_COLORS.length];
        return (
          <sprite
            key={peer.clientId}
            ref={(el) => {
              if (el) spriteRefs.current.set(peer.clientId, el);
              else spriteRefs.current.delete(peer.clientId);
            }}
          >
            <spriteMaterial
              map={glowTex}
              color={col}
              transparent
              opacity={0.85}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        );
      })}
    </group>
  );
}
