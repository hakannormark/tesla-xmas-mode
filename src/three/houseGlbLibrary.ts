import * as THREE from 'three';
import { registerHouseLod } from './houseLod';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isConstrainedGpu } from '../core/deviceProfile';

export const HOUSE_GLB_FILES = [
  'skepparstugan.glb',
  'urmakarvillan.glb',
  'lotshuset.glb',
  'stjarnkikarstugan.glb',
  'kransvillan.glb',
  'julbokhandeln.glb',
  'midnattsvardshuset.glb',
  'mandelbageriet.glb',
  'frostorangeriet.glb',
  'mossglantan.glb',
  'stjarnvaktarens-torn.glb',
] as const;

export const HOUSE_GLB_COUNT = HOUSE_GLB_FILES.length;

export const WINDMILL_GLB_FILES = [
  'saffranskvarnen.glb',
  'kanelkvarnen.glb',
] as const;

export const IRREGULAR_VILLA_GLB_FILES = [
  'lingonflygeln.glb',
  'stjarnudden.glb',
  'tallbacken.glb',
] as const;

export const CIVIC_LANDMARK_GLB_FILES = [
  'fjallgarden.glb',
  'polarsaluhallen.glb',
  'vinterpalatset.glb',
] as const;

export const MID_VILLA_GLB_FILES = [
  'paronlunden.glb',
  'granbacken.glb',
  'vinterkajen.glb',
] as const;

export const VINTERSTATION_GLB_FILE = 'vinterstation.glb';
export const VINTERVAXTHUS_GLB_FILE = 'vintervaxthus.glb';

export const TESLA_SAFE_HOUSE_GLB_FILES = [
  'skepparstugan.glb',
  'urmakarvillan.glb',
  'lotshuset.glb',
  'stjarnkikarstugan.glb',
  'kransvillan.glb',
  'mandelbageriet.glb',
  'paronlunden.glb',
  'granbacken.glb',
] as const;

interface HouseTemplate {
  scene: THREE.Group;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

const loader = new GLTFLoader();
const templateCache = new Map<string, HouseTemplate>();
const pendingLoads = new Map<string, Promise<HouseTemplate | null>>();
const loadQueue: Array<() => void> = [];
const normalizeQueue: Array<() => void> = [];
let normalizeScheduled = false;
let activeLoads = 0;
let preloaded = false;
let preloadedExtended = false;
const instTmpMat = new THREE.Matrix4();
const placementMatPool: THREE.Matrix4[] = [];

function scheduleNormalize(task: () => void): void {
  normalizeQueue.push(task);
  if (normalizeScheduled) return;
  normalizeScheduled = true;
  const drainOne = () => {
    const next = normalizeQueue.shift();
    if (next) next();
    if (normalizeQueue.length > 0) {
      setTimeout(drainOne, 0);
    } else {
      normalizeScheduled = false;
    }
  };
  setTimeout(drainOne, 0);
}

function scheduleLoad<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeLoads++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeLoads--;
          const next = loadQueue.shift();
          if (next) next();
        });
    };
    const maxConcurrent = isConstrainedGpu() ? 1 : 3;
    if (activeLoads < maxConcurrent) {
      run();
    } else {
      loadQueue.push(run);
    }
  });
}

function isSignOrTextNode(name: string): boolean {
  const lower = name.toLowerCase();
  if (!lower || lower.includes('skyltfönst')) return false;
  return /bokstäv|lettering|fris|skylt|text|plakat|banderoll/.test(lower);
}

const SIGN_TEX_KEYS = [
  'map',
  'emissiveMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
] as const;

function collectKeptResources(root: THREE.Object3D): {
  mats: Set<THREE.Material>;
  texs: Set<THREE.Texture>;
} {
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      if (!m) continue;
      mats.add(m);
      const rec = m as unknown as Record<string, unknown>;
      for (let i = 0; i < SIGN_TEX_KEYS.length; i++) {
        const tex = rec[SIGN_TEX_KEYS[i]] as THREE.Texture | null | undefined;
        if (tex && tex.isTexture) texs.add(tex);
      }
    }
  });
  return { mats, texs };
}
function tuneSharedMaterial(mat: THREE.Material): void {
  if (mat.userData.shared) return;
  mat.userData = { ...mat.userData, shared: true };
  const std = mat as THREE.MeshStandardMaterial;
  if (std.emissive && (std.emissive.r > 0.08 || std.emissive.g > 0.08 || std.emissive.b > 0.08)) {
    if (std.emissive.r > std.emissive.b) {
      std.emissive.multiply(new THREE.Color(1, 0.58, 0.22));
    }
    std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 1.65);
  }
}

function prepareGeometryForMerge(
  source: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4
): THREE.BufferGeometry | null {
  if (!source.attributes.position) return null;
  const g = source.clone();
  g.morphAttributes = {};
  g.applyMatrix4(worldMatrix);
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

function normalizeTemplate(raw: THREE.Group): HouseTemplate {
  // Strip any text/sign nodes (while preserving skyltfönster) before computing bounds or merging
  const signNodes: THREE.Object3D[] = [];
  raw.traverse((obj) => {
    if (obj !== raw && isSignOrTextNode(obj.name)) {
      signNodes.push(obj);
    }
  });
  for (const node of signNodes) {
    node.removeFromParent();
  }

  raw.updateMatrixWorld(true);
  raw.traverse((obj) => {
    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      inst.computeBoundingBox();
    }
  });
  const box = new THREE.Box3().setFromObject(raw);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Shift raw so centered XZ = 0 and base Y = 0 in world coordinates
  raw.position.set(-center.x, -box.min.y, -center.z);
  raw.updateMatrixWorld(true);

  const optimizedRoot = new THREE.Group();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  raw.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || !mesh.material) return;

    const inst = obj as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      const mat = Array.isArray(inst.material) ? inst.material[0] : inst.material;
      if (!mat || !inst.geometry.attributes.position) return;
      tuneSharedMaterial(mat);
      const cleanGeo = inst.geometry.clone();
      cleanGeo.morphAttributes = {};
      if (!cleanGeo.attributes.normal) {
        cleanGeo.computeVertexNormals();
      }
      for (const attrName of Object.keys(cleanGeo.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
          cleanGeo.deleteAttribute(attrName);
        }
      }
      cleanGeo.userData = { ...cleanGeo.userData, shared: true };
      cleanGeo.computeBoundingBox();
      cleanGeo.computeBoundingSphere();
      const cleanInst = new THREE.InstancedMesh(cleanGeo, mat, inst.count);
      inst.matrixWorld.decompose(cleanInst.position, cleanInst.quaternion, cleanInst.scale);
      cleanInst.updateMatrix();
      for (let k = 0; k < inst.count; k++) {
        inst.getMatrixAt(k, instTmpMat);
        cleanInst.setMatrixAt(k, instTmpMat);
      }
      cleanInst.instanceMatrix.needsUpdate = true;
      cleanInst.computeBoundingBox();
      cleanInst.computeBoundingSphere();
      cleanInst.castShadow = false;
      cleanInst.receiveShadow = true;
      optimizedRoot.add(cleanInst);
      return;
    }

    if (Array.isArray(mesh.material) || mesh.matrixWorld.determinant() < 0) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat) tuneSharedMaterial(mat);
      }
      const baked = mesh.geometry.clone();
      baked.userData = { ...baked.userData, shared: true };
      const fallbackMesh = new THREE.Mesh(baked, mesh.material);
      fallbackMesh.applyMatrix4(mesh.matrixWorld);
      baked.computeBoundingBox();
      baked.computeBoundingSphere();
      fallbackMesh.castShadow = false;
      fallbackMesh.receiveShadow = true;
      optimizedRoot.add(fallbackMesh);
      return;
    }

    const mat = mesh.material;
    tuneSharedMaterial(mat);
    const prepared = prepareGeometryForMerge(mesh.geometry, mesh.matrixWorld);
    if (!prepared) return;
    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = [];
      buckets.set(mat, bucket);
    }
    bucket.push(prepared);
  });

  for (const [mat, geoms] of buckets) {
    if (geoms.length === 0) continue;
    if (geoms.length === 1) {
      geoms[0].userData = { ...geoms[0].userData, shared: true };
      geoms[0].computeBoundingBox();
      geoms[0].computeBoundingSphere();
      const single = new THREE.Mesh(geoms[0], mat);
      single.castShadow = false;
      single.receiveShadow = true;
      optimizedRoot.add(single);
      continue;
    }

    const allHaveUv = geoms.every((g) => Boolean(g.attributes.uv));
    if (!allHaveUv) {
      for (const g of geoms) {
        if (g.attributes.uv) g.deleteAttribute('uv');
      }
    }

    const allHaveColor = geoms.every((g) => Boolean(g.attributes.color));
    if (!allHaveColor) {
      for (const g of geoms) {
        if (g.attributes.color) g.deleteAttribute('color');
      }
    }

    const anyIndexed = geoms.some((g) => Boolean(g.index));
    const allIndexed = geoms.every((g) => Boolean(g.index));
    let mergeInput = geoms;
    if (anyIndexed && !allIndexed) {
      mergeInput = geoms.map((g) => {
        if (!g.index) return g;
        const nonIdx = g.toNonIndexed();
        g.dispose();
        return nonIdx;
      });
    }

    let merged: THREE.BufferGeometry | null = null;
    try {
      merged = mergeGeometries(mergeInput, false);
    } catch {
      merged = null;
    }

    if (merged) {
      for (const g of mergeInput) g.dispose();
      merged.userData = { ...merged.userData, shared: true };
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mergedMesh = new THREE.Mesh(merged, mat);
      mergedMesh.castShadow = false;
      mergedMesh.receiveShadow = true;
      optimizedRoot.add(mergedMesh);
    } else {
      for (const g of mergeInput) {
        g.userData = { ...g.userData, shared: true };
        g.computeBoundingBox();
        g.computeBoundingSphere();
        const fallbackMesh = new THREE.Mesh(g, mat);
        fallbackMesh.castShadow = false;
        fallbackMesh.receiveShadow = true;
        optimizedRoot.add(fallbackMesh);
      }
    }
  }

  // Dispose original unmerged geometries stripped out during optimization
  raw.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry.dispose();
    }
  });
  const kept = collectKeptResources(optimizedRoot);
  for (const node of signNodes) {
    node.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m || kept.mats.has(m)) continue;
            const rec = m as unknown as Record<string, unknown>;
            for (let i = 0; i < SIGN_TEX_KEYS.length; i++) {
              const tex = rec[SIGN_TEX_KEYS[i]] as THREE.Texture | null | undefined;
              if (tex && tex.isTexture && !kept.texs.has(tex)) {
                tex.dispose();
              }
            }
            m.dispose();
          }
        }
      }
    });
  }

  return {
    scene: optimizedRoot,
    sizeX: Math.max(size.x, 1),
    sizeY: Math.max(size.y, 1),
    sizeZ: Math.max(size.z, 1),
  };
}

function loadHouseTemplateByFile(file: string): Promise<HouseTemplate | null> {
  const cached = templateCache.get(file);
  if (cached) return Promise.resolve(cached);

  const inflight = pendingLoads.get(file);
  if (inflight) return inflight;

  const url =
    typeof document !== 'undefined'
      ? new URL(`models/houses/${file}`, document.baseURI).href
      : `./models/houses/${file}`;
  const promise = scheduleLoad(
    () =>
      new Promise<HouseTemplate | null>((resolve) => {
        loader.load(
          url,
          (gltf) => {
            scheduleNormalize(() => {
              const tpl = normalizeTemplate(gltf.scene);
              templateCache.set(file, tpl);
              resolve(tpl);
            });
          },
          undefined,
          (err) => {
            console.warn('[houseGlbLibrary] Failed to load', file, err);
            resolve(null);
          }
        );
      })
  ).finally(() => {
    pendingLoads.delete(file);
  });
  pendingLoads.set(file, promise);
  return promise;
}

export function preloadHouseGlbs(): void {
  if (preloaded) return;
  preloaded = true;
  if (isConstrainedGpu()) {
    for (const file of TESLA_SAFE_HOUSE_GLB_FILES) {
      void loadHouseTemplateByFile(file);
    }
    for (const file of ['lingonflygeln.glb', 'tallbacken.glb'] as const) {
      void loadHouseTemplateByFile(file);
    }
    return;
  }
  for (const file of HOUSE_GLB_FILES) {
    void loadHouseTemplateByFile(file);
  }
  for (const file of MID_VILLA_GLB_FILES) {
    void loadHouseTemplateByFile(file);
  }
}

export function preloadExtendedHouseGlbs(): void {
  preloadHouseGlbs();
  if (preloadedExtended) return;
  preloadedExtended = true;
  for (const file of IRREGULAR_VILLA_GLB_FILES) {
    void loadHouseTemplateByFile(file);
  }
  for (const file of CIVIC_LANDMARK_GLB_FILES) {
    void loadHouseTemplateByFile(file);
  }
}

export interface MountHouseOptions {
  minScale?: number;
  maxScale?: number;
  onMounted?: (topHeightM: number) => void;
}

export function mountHouseGlbByFile(
  file: string,
  container: THREE.Group,
  fitWidthM: number,
  fitDepthM: number,
  options: MountHouseOptions = {}
): void {
  const { minScale = 0.85, maxScale = 2.35, onMounted } = options;
  const attach = (tpl: HouseTemplate) => {
    if (!container.parent || container.userData?.disposed === true) return;
    const fit = THREE.MathUtils.clamp(
      Math.min((fitWidthM * 0.92) / tpl.sizeX, (fitDepthM * 0.92) / tpl.sizeZ),
      minScale,
      maxScale
    );
    const instance = tpl.scene.clone(true);
    instance.scale.setScalar(fit);
    container.add(instance);
    onMounted?.(tpl.sizeY * fit);
  };

  const cached = templateCache.get(file);
  if (cached) {
    attach(cached);
    return;
  }

  void loadHouseTemplateByFile(file).then((tpl) => {
    if (tpl) attach(tpl);
  });
}

export function resolveHouseGlbFile(index: number): string {
  const pool = isConstrainedGpu() ? TESLA_SAFE_HOUSE_GLB_FILES : HOUSE_GLB_FILES;
  const safeIdx = ((index % pool.length) + pool.length) % pool.length;
  return pool[safeIdx];
}

export function mountHouseGlb(
  index: number,
  container: THREE.Group,
  fitWidthM: number,
  fitDepthM: number,
  onMounted?: (topHeightM: number) => void
): void {
  mountHouseGlbByFile(resolveHouseGlbFile(index), container, fitWidthM, fitDepthM, { onMounted });
}

export interface GlbHousePlacement {
  file: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  fitWidthM: number;
  fitDepthM: number;
  minScale?: number;
  maxScale?: number;
  onMounted?: (topHeightM: number) => void;
}

const batchPlaceObj = new THREE.Object3D();
const batchChildMat = new THREE.Matrix4();
const batchSubMat = new THREE.Matrix4();
const batchFinalMat = new THREE.Matrix4();

/**
 * Combines all placements of the same house GLB template inside a map chunk into
 * shared THREE.InstancedMesh draw calls (collapsing 80+ house Groups into ~20 draws).
 */
export function mountInstancedHouseGroup(
  file: string,
  placements: readonly GlbHousePlacement[],
  parent: THREE.Group,
  instanceBag: THREE.InstancedMesh[]
): void {
  if (placements.length === 0) return;

  const buildFromTemplate = (tpl: HouseTemplate) => {
    if (parent.userData?.disposed === true) return;

    const start = instanceBag.length;
    while (placementMatPool.length < placements.length) {
      placementMatPool.push(new THREE.Matrix4());
    }
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const fit = THREE.MathUtils.clamp(
        Math.min((p.fitWidthM * 0.92) / tpl.sizeX, (p.fitDepthM * 0.92) / tpl.sizeZ),
        p.minScale ?? 0.85,
        p.maxScale ?? 2.35
      );
      batchPlaceObj.position.set(p.x, p.y, p.z);
      batchPlaceObj.rotation.set(0, p.yaw, 0);
      batchPlaceObj.scale.setScalar(fit);
      batchPlaceObj.updateMatrix();
      placementMatPool[i].copy(batchPlaceObj.matrix);
      p.onMounted?.(tpl.sizeY * fit);
    }

    for (const child of tpl.scene.children) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry || !mesh.material) continue;
      child.updateMatrix();

      const inst = child as THREE.InstancedMesh;
      if (inst.isInstancedMesh && !Array.isArray(inst.material)) {
        const total = placements.length * inst.count;
        if (total <= 0) continue;
        const flat = new THREE.InstancedMesh(inst.geometry, inst.material, total);
        let cursor = 0;
        for (let i = 0; i < placements.length; i++) {
          batchChildMat.multiplyMatrices(placementMatPool[i], child.matrix);
          for (let j = 0; j < inst.count; j++) {
            inst.getMatrixAt(j, batchSubMat);
            batchFinalMat.multiplyMatrices(batchChildMat, batchSubMat);
            flat.setMatrixAt(cursor++, batchFinalMat);
          }
        }
        flat.instanceMatrix.needsUpdate = true;
        flat.computeBoundingBox();
        flat.computeBoundingSphere();
        flat.castShadow = false;
        flat.receiveShadow = true;
        parent.add(flat);
        instanceBag.push(flat);
        continue;
      }

      if (!Array.isArray(mesh.material)) {
        const mergedInst = new THREE.InstancedMesh(mesh.geometry, mesh.material, placements.length);
        for (let i = 0; i < placements.length; i++) {
          batchFinalMat.multiplyMatrices(placementMatPool[i], child.matrix);
          mergedInst.setMatrixAt(i, batchFinalMat);
        }
        mergedInst.instanceMatrix.needsUpdate = true;
        mergedInst.computeBoundingBox();
        mergedInst.computeBoundingSphere();
        mergedInst.castShadow = false;
        mergedInst.receiveShadow = true;
        parent.add(mergedInst);
        instanceBag.push(mergedInst);
        continue;
      }

      for (let i = 0; i < placements.length; i++) {
        const clone = mesh.clone();
        clone.applyMatrix4(placementMatPool[i]);
        clone.castShadow = false;
        clone.receiveShadow = true;
        parent.add(clone);
      }
    }
    if (file !== VINTERVAXTHUS_GLB_FILE && tpl.scene.children.every(child => !Array.isArray((child as THREE.Mesh).material))) {
      registerHouseLod(parent, tpl.scene, placements, placementMatPool, instanceBag, start);
    }
  };

  const cached = templateCache.get(file);
  if (cached) {
    buildFromTemplate(cached);
    return;
  }

  void loadHouseTemplateByFile(file).then((tpl) => {
    if (tpl) buildFromTemplate(tpl);
  });
}

export function mountFixedScaleGlbByFile(
  file: string,
  container: THREE.Group,
  scale = 1,
  onMounted?: (topHeightM: number) => void,
  instanceBag?: THREE.InstancedMesh[]
): void {
  const attach = (tpl: HouseTemplate) => {
    if (!container.parent || container.userData?.disposed === true) return;
    const instance = tpl.scene.clone(true);
    instance.scale.setScalar(scale);
    container.add(instance);
    if (instanceBag) {
      instance.traverse((obj) => {
        if ((obj as THREE.InstancedMesh).isInstancedMesh) {
          instanceBag.push(obj as THREE.InstancedMesh);
        }
      });
    }
    onMounted?.(tpl.sizeY * scale);
  };

  const cached = templateCache.get(file);
  if (cached) {
    attach(cached);
    return;
  }

  void loadHouseTemplateByFile(file).then((tpl) => {
    if (tpl) attach(tpl);
  });
}
