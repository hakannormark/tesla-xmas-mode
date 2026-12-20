import { lightCaravan } from './caravanLights';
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

// Share the finish across oncoming traffic and the interactive convoy.
function winterFinish(mat: THREE.MeshStandardMaterial) {
  if (mat.name.includes('langskylt') || mat.name.includes('bakdorr')) {
    if (mat.map) mat.map.anisotropy = 4;
    if (mat.emissiveMap) mat.emissiveMap.anisotropy = 4;
    mat.emissive.setRGB(.73, .63, .49);
    mat.emissiveIntensity = .85;
  }
  const glass = mat.name.includes('panoramaglas');
  const paint = mat.name.includes('Pärlvit');
  if (mat.name.includes('Däckgummi')) {
    mat.color.set('#20232b');
    mat.roughness = .83;
  }
  if (!glass && !paint) return;
  mat.color.set(glass ? '#1b334d' : '#c91622');
  mat.metalness = glass ? .53 : .24;
  mat.roughness = glass ? .13 : .27;
  mat.customProgramCacheKey = () => glass ? 'caravan-glass' : 'caravan-red';
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 cabLocal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ncabLocal=position;');
    shader.fragmentShader = 'varying vec3 cabLocal;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (glass ? `
        vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float a=atan(ray.x,ray.z);
        float line=.12+.055*sin(a*22.)+.024*sin(a*91.);
        float sky=smoothstep(line-.015,line+.015,ray.y);
        float gleam=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        totalEmissiveRadiance+=vec3(.035,.075,.14)*sky*(.45+.7*gleam);
        totalEmissiveRadiance+=vec3(.18,.09,.032)*exp(-abs(ray.y-line)*45.)*pow(abs(sin(a*12.)),14.);
      ` : `
        float frost=smoothstep(3.78,3.90,cabLocal.y+.042*sin(cabLocal.x*21.)+.028*sin(cabLocal.z*33.));
        diffuseColor.rgb*=.49+.51*smoothstep(.22,1.3,cabLocal.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.78,.9),frost);
      `));
  };
}

// Two crossed ribbons at each ion nozzle, in flying-roadster.glb coordinates.
// All sky clones share the same eight triangles and material.
function ionTrails(): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], indices: number[] = [];
  for (const x of [-1.16, 1.16]) {
    for (const vertical of [false, true]) {
      const i = pos.length / 3;
      for (const t of [0, 1]) {
        for (const side of [-1, 1]) {
          const width = side * (.24 + t * .16);
          pos.push(x + (vertical ? 0 : width), .36 + (vertical ? width : 0), -1.26 - t * 3.8);
          uv.push(t, side);
        }
      }
      indices.push(i, i+1, i+2, i+2, i+1, i+3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 trail;
      void main(){
        trail = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 trail;
      void main(){
        float light = (1.-trail.x)*(1.-abs(trail.y));
        gl_FragColor = vec4(mix(vec3(.13,.56,1.),vec3(.86,1.,1.),light*light),light*light);
      }`,
  });
  mat.forceSinglePass = true;
  return new THREE.Mesh(geo, mat);
}

function normalizeVehicleTemplate(raw: THREE.Group, id: VehicleGlbId): VehicleTemplate {
  raw.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raw);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const root = new THREE.Group();
  raw.position.set(-center.x, -box.min.y, -center.z);
  root.add(raw);
  if (id === 'semi_coca') lightCaravan(raw);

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
      if (id === 'semi_coca') winterFinish(std);
      // The airborne Roadster is a sky marker. Street fog otherwise turns
      // even its LEDs into a flat silhouette at 115–185 metres.
      if (id === 'flying_roadster') {
        std.fog = false;
        if (std.isMeshStandardMaterial && std.emissive.getHex() === 0) {
          std.emissive.copy(std.color).multiplyScalar(std.color.r > std.color.g * 2 ? .38 : .18);
          std.emissiveIntensity = 1;
          std.metalness = Math.min(.48, std.metalness);
        }
        continue;
      }
      if (std.emissiveMap || std.map) {
        if (std.emissiveMap) {
          std.emissiveIntensity = Math.min(0.85, std.emissiveIntensity ?? 0.5);
        }
      } else if (std.emissive && (std.emissive.r > 0.04 || std.emissive.g > 0.04 || std.emissive.b > 0.04)) {
        std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 2.4);
      }
    }
    mesh.castShadow = id !== 'flying_roadster' && !hasTransparentGlass;
    mesh.receiveShadow = true;
  });

  if (id === 'flying_roadster') raw.add(ionTrails());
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
            const tpl = normalizeVehicleTemplate(gltf.scene, id);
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
