import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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
] as const;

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

function normalizeTemplate(raw: THREE.Group): HouseTemplate {
  raw.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raw);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const root = new THREE.Group();
  raw.position.set(-center.x, -box.min.y, -center.z);
  root.add(raw);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    if (mesh.geometry) {
      mesh.geometry.userData = { ...mesh.geometry.userData, shared: true };
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.userData = { ...mat.userData, shared: true };
      const std = mat as THREE.MeshStandardMaterial;
      if (std.emissive && (std.emissive.r > 0.08 || std.emissive.g > 0.08 || std.emissive.b > 0.08)) {
        std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 2.2);
      }
    }
  });

  return {
    scene: root,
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
