import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HOUSE_GLB_FILES = [
  'saffranskvarnen.glb',
  'skepparstugan.glb',
  'urmakarvillan.glb',
  'lotshuset.glb',
  'stjarnkikarstugan.glb',
  'kransvillan.glb',
  'julbokhandeln.glb',
  'midnattsvardshuset.glb',
  'mandelbageriet.glb',
  'kanelkvarnen.glb',
  'frostorangeriet.glb',
  'mossglantan.glb',
  'stjarnvaktarens-torn.glb',
] as const;

export const HOUSE_GLB_COUNT = HOUSE_GLB_FILES.length;

interface HouseTemplate {
  scene: THREE.Group;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

const loader = new GLTFLoader();
const templateCache = new Map<number, HouseTemplate>();
const pendingLoads = new Map<number, Promise<HouseTemplate | null>>();
const loadQueue: Array<() => void> = [];
let activeLoads = 0;
let preloaded = false;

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
    if (activeLoads < 2) {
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

function tuneSharedMaterial(mat: THREE.Material): void {
  mat.userData = { ...mat.userData, shared: true };
  const std = mat as THREE.MeshStandardMaterial;
  if (std.emissive && (std.emissive.r > 0.08 || std.emissive.g > 0.08 || std.emissive.b > 0.08)) {
    std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 2.2);
  }
}

function prepareGeometryForMerge(
  source: THREE.BufferGeometry,
  worldMatrix: THREE.Matrix4
): THREE.BufferGeometry | null {
  if (!source.attributes.position) return null;
  const g = source.index ? source.toNonIndexed() : source.clone();
  g.morphAttributes = {};
  g.applyMatrix4(worldMatrix);
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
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

    if (Array.isArray(mesh.material) || mesh.matrixWorld.determinant() < 0) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat) tuneSharedMaterial(mat);
      }
      const baked = mesh.geometry.clone();
      baked.userData = { ...baked.userData, shared: true };
      const fallbackMesh = new THREE.Mesh(baked, mesh.material);
      fallbackMesh.applyMatrix4(mesh.matrixWorld);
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

    let merged: THREE.BufferGeometry | null = null;
    try {
      merged = mergeGeometries(geoms, false);
    } catch {
      merged = null;
    }

    if (merged) {
      for (const g of geoms) g.dispose();
      merged.userData = { ...merged.userData, shared: true };
      const mergedMesh = new THREE.Mesh(merged, mat);
      mergedMesh.castShadow = false;
      mergedMesh.receiveShadow = true;
      optimizedRoot.add(mergedMesh);
    } else {
      for (const g of geoms) {
        g.userData = { ...g.userData, shared: true };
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
  for (const node of signNodes) {
    node.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        mesh.geometry.dispose();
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

function loadHouseTemplate(index: number): Promise<HouseTemplate | null> {
  const safeIdx = ((index % HOUSE_GLB_FILES.length) + HOUSE_GLB_FILES.length) % HOUSE_GLB_FILES.length;
  const cached = templateCache.get(safeIdx);
  if (cached) return Promise.resolve(cached);

  const inflight = pendingLoads.get(safeIdx);
  if (inflight) return inflight;

  const file = HOUSE_GLB_FILES[safeIdx];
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
            const tpl = normalizeTemplate(gltf.scene);
            templateCache.set(safeIdx, tpl);
            resolve(tpl);
          },
          undefined,
          (err) => {
            console.warn('[houseGlbLibrary] Failed to load', file, err);
            resolve(null);
          }
        );
      })
  );
  pendingLoads.set(safeIdx, promise);
  return promise;
}

export function preloadHouseGlbs(): void {
  if (preloaded) return;
  preloaded = true;
  for (let i = 0; i < HOUSE_GLB_FILES.length; i++) {
    void loadHouseTemplate(i);
  }
}

export function mountHouseGlb(
  index: number,
  container: THREE.Group,
  fitWidthM: number,
  fitDepthM: number,
  onMounted?: (topHeightM: number) => void
): void {
  const attach = (tpl: HouseTemplate) => {
    if (!container.parent) return;
    const fit = THREE.MathUtils.clamp(
      Math.min((fitWidthM * 0.92) / tpl.sizeX, (fitDepthM * 0.92) / tpl.sizeZ),
      0.85,
      2.35
    );
    const instance = tpl.scene.clone(true);
    instance.scale.setScalar(fit);
    container.add(instance);
    onMounted?.(tpl.sizeY * fit);
  };

  const safeIdx = ((index % HOUSE_GLB_FILES.length) + HOUSE_GLB_FILES.length) % HOUSE_GLB_FILES.length;
  const cached = templateCache.get(safeIdx);
  if (cached) {
    attach(cached);
    return;
  }

  void loadHouseTemplate(safeIdx).then((tpl) => {
    if (tpl) attach(tpl);
  });
}
