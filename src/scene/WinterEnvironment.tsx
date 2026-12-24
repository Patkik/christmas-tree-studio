import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getGlowSpriteTexture } from './ornamentAssets';

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
    vec3 horizon = vec3(0.055, 0.088, 0.165);
    vec3 mid = vec3(0.025, 0.042, 0.095);
    vec3 zenith = vec3(0.012, 0.018, 0.042);
    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.34, h));
    col = mix(col, zenith, smoothstep(0.32, 0.92, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SNOWFLAKE_COUNT = 650;
const STAR_COUNT = 620;

interface WinterEnvironmentProps {
  goldenMinuteRef?: React.MutableRefObject<number>;
}

const COOL_FOG = new THREE.Color('#060b16');
const GOLDEN_FOG = new THREE.Color('#1d1322');
const COOL_HEMI = new THREE.Color(0x8bb7ff);
const GOLDEN_HEMI = new THREE.Color(0xfcd34d);

export function WinterEnvironment({ goldenMinuteRef }: WinterEnvironmentProps) {
  const glowTex = useMemo(() => getGlowSpriteTexture(), []);
  const snowPointsRef = useRef<THREE.Points>(null);
  const fogRef = useRef<THREE.FogExp2 | null>(null);
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const baseLightRef = useRef<THREE.PointLight | null>(null);

  const skyGeo = useMemo(() => new THREE.SphereGeometry(140, 24, 16), []);
  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX_SHADER,
        fragmentShader: SKY_FRAGMENT_SHADER,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );

  const snowGroundGeo = useMemo(() => {
    const geo = new THREE.CircleGeometry(48, 64);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const dist = Math.hypot(vx, vy);
      if (dist > 3.5) {
        const mound =
          Math.sin(vx * 0.18) * Math.cos(vy * 0.18) * 0.65 +
          (dist > 14 ? (dist - 14) * 0.075 : 0);
        pos.setZ(i, Math.max(0, mound));
      }
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const starsGeo = useMemo(() => {
    const positions = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      const theta = ((i * 2.39996) % (Math.PI * 2));
      const u = ((i * 0.6180339887) % 1);
      const phi = Math.acos(u * 0.78 + 0.14);
      const r = 78 + (i % 7) * 5.2;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  const snowData = useMemo(() => {
    const positions = new Float32Array(SNOWFLAKE_COUNT * 3);
    const drifts = new Float32Array(SNOWFLAKE_COUNT);
    const speeds = new Float32Array(SNOWFLAKE_COUNT);
    for (let i = 0; i < SNOWFLAKE_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 40;
      positions[i * 3 + 1] = Math.random() * 26;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
      drifts[i] = Math.random() * Math.PI * 2;
      speeds[i] = 1.05 + Math.random() * 0.85;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geo, drifts, speeds };
  }, []);

  useEffect(() => {
    return () => {
      skyGeo.dispose();
      skyMat.dispose();
      snowGroundGeo.dispose();
      starsGeo.dispose();
      snowData.geo.dispose();
    };
  }, [skyGeo, skyMat, snowGroundGeo, starsGeo, snowData.geo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = state.clock.elapsedTime;
    const pts = snowPointsRef.current;
    if (!pts) return;
    const attr = pts.geometry.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < SNOWFLAKE_COUNT; i++) {
      arr[i * 3 + 1] -= dt * snowData.speeds[i];
      arr[i * 3] += Math.sin(elapsed * 0.75 + snowData.drifts[i]) * dt * 0.32;
      if (arr[i * 3 + 1] < 0) {
        arr[i * 3 + 1] = 25;
        arr[i * 3] = (Math.random() - 0.5) * 40;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 40;
      }
    }
    attr.needsUpdate = true;

    // Smoothly shift atmosphere during Golden Minute milestones
    const gm = goldenMinuteRef ? goldenMinuteRef.current : 0;
    if (fogRef.current) {
      fogRef.current.color.copy(COOL_FOG).lerp(GOLDEN_FOG, gm);
      fogRef.current.density = 0.0145 + gm * 0.0025;
    }
    if (hemiRef.current) {
      hemiRef.current.color.copy(COOL_HEMI).lerp(GOLDEN_HEMI, gm * 0.55);
      hemiRef.current.intensity = 0.74 + gm * 0.28;
    }
    if (baseLightRef.current) {
      baseLightRef.current.intensity = 2.6 + gm * 2.4;
    }
  });

  return (
    <group>
      <color attach="background" args={['#050811']} />
      <fogExp2 ref={fogRef} attach="fog" args={['#060b16', 0.0145]} />

      {/* Subtle Twilight Sky Gradient Dome */}
      <mesh geometry={skyGeo} material={skyMat} />

      {/* Lighting: Cool Moonlight + Warm Base Uplight */}
      <hemisphereLight ref={hemiRef} args={[0x8bb7ff, 0x1e293b, 0.74]} />
      <directionalLight
        position={[10, 19, 11]}
        intensity={1.32}
        color={0xcadfff}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={2}
        shadow-camera-far={44}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={11}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0005}
      />
      <pointLight
        ref={baseLightRef}
        position={[0, 1.4, 2.4]}
        color={0xffaa44}
        intensity={2.6}
        distance={14}
        decay={1.6}
      />

      {/* Rolling Snowy Mound */}
      <mesh geometry={snowGroundGeo} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <meshStandardMaterial color={0xdbeafe} roughness={0.78} metalness={0.05} />
      </mesh>

      {/* Crimson & Gold Tree Pedestal */}
      <group>
        <mesh position={[0, 0.21, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.55, 1.75, 0.42, 32]} />
          <meshStandardMaterial color={0x7f1d1d} roughness={0.44} metalness={0.22} />
        </mesh>
        <mesh position={[0, 0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.57, 0.055, 12, 48]} />
          <meshStandardMaterial color={0xfbbf24} roughness={0.24} metalness={0.86} />
        </mesh>
      </group>

      {/* Starfield */}
      <points geometry={starsGeo}>
        <pointsMaterial
          color={0xe2e8f0}
          size={0.58}
          map={glowTex}
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </points>

      {/* Gently Falling Snow */}
      <points ref={snowPointsRef} geometry={snowData.geo}>
        <pointsMaterial
          color={0xffffff}
          size={0.21}
          map={glowTex}
          transparent
          opacity={0.74}
          depthWrite={false}
        />
      </points>
    </group>
  );
}
