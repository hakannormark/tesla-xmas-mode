import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isConstrainedGpu } from '../core/deviceProfile';

export type VehicleGlbId =
  | 'cybercab'
  | 'cybertruck'
  | 'roadster'
  | 'semi'
  | 'semi_coca'
  | 'flying_roadster'
  | 'model_x_service';

export const VEHICLE_GLB_FILES: Record<VehicleGlbId, string> = {
  cybercab: 'tesla-cybercab.glb',
  cybertruck: 'tesla-cybertruck.glb',
  roadster: 'tesla-roadster.glb',
  semi: 'tesla-semi.glb',
  semi_coca: 'tesla-semi-julkaravan.glb',
  flying_roadster: 'flying-roadster.glb',
  model_x_service: 'model-x-service.glb',
};

export const VEHICLE_GLB_STORAGE_KEY = 'tesla-xmas-glb-vehicles';

export function readInitialGlbVehicles(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(VEHICLE_GLB_STORAGE_KEY) === '0'
      ? false
      : true;
  } catch {
    return true;
  }
}

export function saveGlbVehicles(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(VEHICLE_GLB_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

interface VehicleTemplate {
  scene: THREE.Group;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

const loader = new GLTFLoader();
const templateCache = new Map<VehicleGlbId, VehicleTemplate>();
const pendingLoads = new Map<VehicleGlbId, Promise<VehicleTemplate | null>>();
const vehicleLoadQueue: Array<() => void> = [];
let activeVehicleLoads = 0;
let preloaded = false;

function scheduleVehicleLoad<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeVehicleLoads++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeVehicleLoads--;
          const next = vehicleLoadQueue.shift();
          if (next) next();
        });
    };
    const maxConcurrent = isConstrainedGpu() ? 1 : 3;
    if (activeVehicleLoads < maxConcurrent) {
      run();
    } else {
      vehicleLoadQueue.push(run);
    }
  });
}

function normalizeVehicleTemplate(raw: THREE.Group): VehicleTemplate {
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
    if (mesh.geometry) {
      mesh.geometry.userData = { ...mesh.geometry.userData, shared: true };
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let hasTransparentGlass = false;
    for (const mat of mats) {
      if (!mat) continue;
      mat.userData = { ...mat.userData, shared: true };
      if (mat.transparent && mat.opacity < 0.75) {
        hasTransparentGlass = true;
      }
      const std = mat as THREE.MeshStandardMaterial;
      if (std.emissiveMap || std.map) {
        if (std.emissiveMap) {
          std.emissiveIntensity = Math.min(0.85, std.emissiveIntensity ?? 0.5);
        }
      } else if (std.emissive && (std.emissive.r > 0.04 || std.emissive.g > 0.04 || std.emissive.b > 0.04)) {
        std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 2.4);
      }
    }
    mesh.castShadow = !hasTransparentGlass;
    mesh.receiveShadow = true;
  });

  return {
    scene: root,
    sizeX: Math.max(size.x, 0.5),
    sizeY: Math.max(size.y, 0.5),
    sizeZ: Math.max(size.z, 0.5),
  };
}

function loadVehicleTemplate(id: VehicleGlbId): Promise<VehicleTemplate | null> {
  const cached = templateCache.get(id);
  if (cached) return Promise.resolve(cached);

  const inflight = pendingLoads.get(id);
  if (inflight) return inflight;

  const file = VEHICLE_GLB_FILES[id];
  const url =
    typeof document !== 'undefined'
      ? new URL(`models/vehicles/${file}`, document.baseURI).href
      : `./models/vehicles/${file}`;

  const promise = scheduleVehicleLoad(
    () =>
      new Promise<VehicleTemplate | null>((resolve) => {
        loader.load(
          url,
          (gltf) => {
            const tpl = normalizeVehicleTemplate(gltf.scene);
            templateCache.set(id, tpl);
            resolve(tpl);
          },
          undefined,
          (err) => {
            console.warn('[vehicleGlbLibrary] Failed to load', file, err);
            resolve(null);
          }
        );
      })
  );

  pendingLoads.set(id, promise);
  return promise;
}

export function preloadVehicleGlbs(): void {
  if (preloaded) return;
  preloaded = true;
  for (const id of Object.keys(VEHICLE_GLB_FILES) as VehicleGlbId[]) {
    if (id === 'model_x_service') continue;
    void loadVehicleTemplate(id);
  }
}

export interface MountVehicleOptions {
  rotationY?: number;
  scale?: number;
  yOffset?: number;
  onMounted?: (instance: THREE.Group) => void;
}

export function mountVehicleGlb(
  id: VehicleGlbId,
  container: THREE.Group,
  options: MountVehicleOptions = {}
): void {
  const { rotationY = 0, scale = 1, yOffset = 0, onMounted } = options;
  const attach = (tpl: VehicleTemplate) => {
    if (container.userData?.disposed === true) return;
    const instance = tpl.scene.clone(true);
    instance.rotation.y = rotationY;
    instance.scale.setScalar(scale);
    instance.position.y = yOffset;
    container.add(instance);
    onMounted?.(instance);
  };

  const cached = templateCache.get(id);
  if (cached) {
    attach(cached);
    return;
  }

  void loadVehicleTemplate(id).then((tpl) => {
    if (tpl) attach(tpl);
  });
}
