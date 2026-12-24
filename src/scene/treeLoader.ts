import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { indexRigArmature, type RigHandle } from './rigEngine';

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const GLB_MAGIC_UINT32 = 0x46546c67; // 'glTF'

let sharedLoader: GLTFLoader | null = null;
let sharedDraco: DRACOLoader | null = null;

function getLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  const loader = new GLTFLoader();
  sharedDraco = new DRACOLoader();
  sharedDraco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(sharedDraco);
  sharedLoader = loader;
  return loader;
}

function isValidGltfBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) === GLB_MAGIC_UINT32) return true;
  // Support ASCII .gltf JSON files
  const firstByte = new Uint8Array(buffer, 0, Math.min(32, buffer.byteLength));
  const prefix = new TextDecoder().decode(firstByte).trimStart();
  return prefix.startsWith('{');
}

function normalizeAndWrapGltf(gltf: GLTF, rigName: string): RigHandle {
  const model = gltf.scene;
  model.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  rawBox.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetHeight = 8.2;
  const scale = targetHeight / maxDim;

  const wrapper = new THREE.Group();
  wrapper.name = 'CustomGlb_Wrapper';
  wrapper.position.set(0, 0.42, 0);

  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y;

  wrapper.add(model);
  wrapper.updateMatrixWorld(true);

  return indexRigArmature(wrapper, rigName, true);
}

/**
 * Probes `/models/christmas_tree.glb` safely without crashing when absent or when
 * a host returns an HTML SPA fallback instead of a binary glTF asset.
 */
export async function tryLoadDefaultGlb(
  url = '/models/christmas_tree.glb',
): Promise<RigHandle | null> {
  try {
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return null;

    const buffer = await res.arrayBuffer();
    if (!isValidGltfBuffer(buffer)) return null;

    const gltf = await new Promise<GLTF>((resolve, reject) => {
      getLoader().parse(buffer, '/models/', resolve, reject);
    });
    return normalizeAndWrapGltf(gltf, 'CUSTOM_GLB');
  } catch {
    return null;
  }
}

export async function parseUploadedGlb(file: File): Promise<RigHandle> {
  const buffer = await file.arrayBuffer();
  if (!isValidGltfBuffer(buffer)) {
    throw new Error('File is not a valid glTF 2.0 (.glb or .gltf) asset.');
  }
  const gltf = await new Promise<GLTF>((resolve, reject) => {
    getLoader().parse(buffer, '', resolve, reject);
  });
  const cleanName = file.name.replace(/\.(glb|gltf)$/i, '').slice(0, 20) || 'BLENDER_GLB';
  return normalizeAndWrapGltf(gltf, cleanName);
}
