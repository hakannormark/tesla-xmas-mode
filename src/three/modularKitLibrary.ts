import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isConstrainedGpu } from '../core/deviceProfile';
import type { HolidayThemeId } from '../core/environment';

export type ModularStyleId =
  | 'nordic_timber'
  | 'stone_townhouse'
  | 'alpine_frame'
  | 'canal_brick'
  | 'snowdrop_jugend';

export const MODULAR_STYLES: readonly ModularStyleId[] = [
  'nordic_timber',
  'stone_townhouse',
  'alpine_frame',
  'canal_brick',
  'snowdrop_jugend',
] as const;

export const MODULAR_URBAN_STYLES: readonly ModularStyleId[] = [
  'stone_townhouse',
  'canal_brick',
  'snowdrop_jugend',
  'alpine_frame',
] as const;

export type ModularModuleName =
  | 'ground_entrance_4m'
  | 'ground_window_4m'
  | 'ground_shop_4m'
  | 'ground_arcade_4m'
  | 'upper_window_4m'
  | 'upper_balcony_4m'
  | 'upper_bay_4m'
  | 'upper_hall_4m'
  | 'filler_ground_2m'
  | 'filler_upper_2m'
  | 'corner_ground'
  | 'corner_upper'
  | 'eave_4m'
  | 'eave_2m'
  | 'dormer'
  | 'chimney'
  | 'roof_cupola';

export const MODULAR_MODULE_NAMES: readonly ModularModuleName[] = [
  'ground_entrance_4m',
  'ground_window_4m',
  'ground_shop_4m',
  'upper_window_4m',
  'upper_balcony_4m',
  'upper_bay_4m',
  'filler_ground_2m',
  'filler_upper_2m',
  'corner_ground',
  'corner_upper',
  'eave_4m',
  'eave_2m',
  'dormer',
  'chimney',
  'roof_cupola',
] as const;

const STYLE_EXTRA_MODULES: Partial<Record<ModularStyleId, readonly ModularModuleName[]>> = {
  alpine_frame: ['ground_arcade_4m', 'upper_hall_4m'],
  canal_brick: ['ground_arcade_4m', 'upper_hall_4m'],
  snowdrop_jugend: ['ground_arcade_4m', 'upper_hall_4m'],
};

export interface ModularPart {
  material: THREE.Material;
  geometry: THREE.BufferGeometry;
}

export interface LoadedModularStyle {
  style: ModularStyleId;
  modules: Partial<Record<ModularModuleName, ModularPart[]>>;
  gableMaterial: THREE.Material | null;
}

const loader = new GLTFLoader();
const sharedMaterials = new Map<string, THREE.Material>();
const loadedStyles = new Map<ModularStyleId, LoadedModularStyle>();
const loadQueue: Array<() => void> = [];
const extractQueue: Array<() => void> = [];
let extractScheduled = false;

function scheduleExtract(task: () => void): void {
  extractQueue.push(task);
  if (extractScheduled) return;
  extractScheduled = true;
  const drainOne = () => {
    const next = extractQueue.shift();
    if (next) next();
    if (extractQueue.length > 0) {
      setTimeout(drainOne, 0);
    } else {
      extractScheduled = false;
    }
  };
  setTimeout(drainOne, 0);
}

let globalWindowGlowMat: THREE.MeshStandardMaterial | null = null;
const windowEmissiveWarm = new THREE.Color('#ff9e3d');
const windowEmissiveCyber = new THREE.Color('#5ce4ff');

let activeLoads = 0;
let startedPreload = false;
let kitRevision = 0;
let firstStyleAnnounced = false;
let completedStyleLoads = 0;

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
    const maxConcurrent = isConstrainedGpu() ? 2 : 6;
    if (activeLoads < maxConcurrent) {
      run();
    } else {
      loadQueue.push(run);
    }
  });
}

const MAT_TEX_KEYS = [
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

function disposeDuplicateMaterial(rawMat: THREE.Material, existing: THREE.Material): void {
  if (rawMat === existing) return;
  const rawRec = rawMat as unknown as Record<string, unknown>;
  const existingRec = existing as unknown as Record<string, unknown>;
  for (let i = 0; i < MAT_TEX_KEYS.length; i++) {
    const k = MAT_TEX_KEYS[i];
    const tex = rawRec[k] as THREE.Texture | null | undefined;
    if (tex && tex.isTexture && tex !== existingRec[k]) {
      tex.dispose();
    }
  }
  rawMat.dispose();
}

function getOrCreateSharedMaterial(style: ModularStyleId, rawMat: THREE.Material): THREE.Material {
  const matName = rawMat.name || 'default';
  const key = matName === 'WindowGlow' ? 'global:WindowGlow' : `${style}:${matName}`;
  const existing = sharedMaterials.get(key);
  if (existing) {
    if (existing !== rawMat) {
      disposeDuplicateMaterial(rawMat, existing);
    }
    return existing;
  }

  rawMat.userData = { ...rawMat.userData, shared: true };
  if (matName === 'WindowGlow') {
    const std = rawMat as THREE.MeshStandardMaterial;
    std.emissiveIntensity = 1.6;
    globalWindowGlowMat = std;
  }
  sharedMaterials.set(key, rawMat);
  return rawMat;
}

function extractModuleParts(style: ModularStyleId, scene: THREE.Group): ModularPart[] {
  scene.updateMatrixWorld(true);
  const parts: ModularPart[] = [];

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || !mesh.material) return;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!rawMat) return;
    if (!mesh.geometry.attributes.position) return;

    const material = getOrCreateSharedMaterial(style, rawMat);
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.morphAttributes = {};
    g.applyMatrix4(mesh.matrixWorld);
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') {
        g.deleteAttribute(attr);
      }
    }
    g.userData = { ...g.userData, shared: true };
    parts.push({ material, geometry: g });

    // Dispose raw uncloned glTF geometry since parts hold the normalized buffers
    if (mesh.geometry !== g) {
      mesh.geometry.dispose();
    }
  });

  return parts;
}

const ACTIVE_MODULAR_STYLES: readonly ModularStyleId[] = isConstrainedGpu()
  ? ['nordic_timber', 'stone_townhouse']
  : MODULAR_STYLES;

function loadStyle(style: ModularStyleId): void {
  const extras = STYLE_EXTRA_MODULES[style] ?? [];
  const allModules = [...MODULAR_MODULE_NAMES, ...extras];
  const entries = allModules.map((modName) => {
    const url =
      typeof document !== 'undefined'
        ? new URL(`models/vinterkit/${style}/${modName}.glb`, document.baseURI).href
        : `./models/vinterkit/${style}/${modName}.glb`;
    return scheduleLoad(
      () =>
        new Promise<[ModularModuleName, ModularPart[]] | null>((resolve) => {
          loader.load(
            url,
            (gltf) => {
              scheduleExtract(() => {
                resolve([modName, extractModuleParts(style, gltf.scene)]);
              });
            },
            undefined,
            (err) => {
              console.warn('[modularKitLibrary] Failed to load', style, modName, err);
              resolve(null);
            }
          );
        })
    );
  });

  void Promise.all(entries).then((results) => {
    completedStyleLoads++;
    if (results.every((r) => r !== null)) {
      const modules: Partial<Record<ModularModuleName, ModularPart[]>> = {};
      for (const item of results) {
        if (item) modules[item[0]] = item[1];
      }
      const gableMaterial =
        sharedMaterials.get(`${style}:WallPlaster`) ??
        sharedMaterials.get(`${style}:WallTimber`) ??
        sharedMaterials.get(`${style}:StoneBase`) ??
        null;
      loadedStyles.set(style, { style, modules, gableMaterial });

      if (!firstStyleAnnounced) {
        firstStyleAnnounced = true;
        kitRevision++;
      } else if (completedStyleLoads >= ACTIVE_MODULAR_STYLES.length) {
        kitRevision++;
      }
    } else if (completedStyleLoads >= ACTIVE_MODULAR_STYLES.length && firstStyleAnnounced) {
      kitRevision++;
    }
  });
}

export function preloadModularKit(): void {
  if (startedPreload) return;
  startedPreload = true;
  for (const style of ACTIVE_MODULAR_STYLES) {
    loadStyle(style);
  }
}

export function getModularKitRevision(): number {
  return kitRevision;
}

export function getLoadedModularStyle(preferred: ModularStyleId): LoadedModularStyle | null {
  const exact = loadedStyles.get(preferred);
  if (exact) return exact;
  if (isConstrainedGpu()) {
    const fallbackId: ModularStyleId =
      preferred === 'alpine_frame' ? 'nordic_timber' : 'stone_townhouse';
    const mapped = loadedStyles.get(fallbackId);
    if (mapped) return mapped;
  }
  for (const style of loadedStyles.values()) {
    return style;
  }
  return null;
}

export function updateModularKitAtmosphere(
  nightFactor: number,
  beat: number,
  lightShow: number,
  theme: HolidayThemeId
): void {
  if (!globalWindowGlowMat) return;
  globalWindowGlowMat.emissive.copy(theme === 'cyber2099' ? windowEmissiveCyber : windowEmissiveWarm);
  globalWindowGlowMat.emissiveIntensity =
    (0.25 + nightFactor * 1.95) * (1 + beat * 0.14 + lightShow * 0.35);
}

const xformPos = new THREE.Vector3();
const xformQuat = new THREE.Quaternion();
const xformEuler = new THREE.Euler();
const xformScale = new THREE.Vector3();
const xformMat = new THREE.Matrix4();
const xformNormalMat = new THREE.Matrix3();
const xformTmpVec = new THREE.Vector3();
const xformTmpNorm = new THREE.Vector3();

export function appendTransformedModularPart(
  source: THREE.BufferGeometry,
  outPos: number[],
  outNorm: number[],
  x: number,
  y: number,
  z: number,
  yaw: number,
  scaleX = 1,
  widthM = 0,
  startHalfTurn = 0,
  endHalfTurn = 0
): void {
  const posAttr = source.attributes.position;
  if (!posAttr || posAttr.count === 0) return;
  const normAttr = source.attributes.normal;

  xformPos.set(x, y, z);
  xformEuler.set(0, yaw, 0, 'YXZ');
  xformQuat.setFromEuler(xformEuler);
  xformScale.set(scaleX, 1, 1);
  xformMat.compose(xformPos, xformQuat, xformScale);
  xformNormalMat.getNormalMatrix(xformMat);

  const hasMiter = widthM > 0 && (startHalfTurn !== 0 || endHalfTurn !== 0);
  const invScaleX = scaleX > 0.05 ? 1 / scaleX : 1;

  for (let i = 0; i < posAttr.count; i++) {
    let lx = posAttr.getX(i);
    const ly = posAttr.getY(i);
    const lz = posAttr.getZ(i);
    if (hasMiter) {
      const t = Math.min(1, Math.max(0, lx / widthM + 0.5));
      lx += lz * invScaleX * (t * endHalfTurn - (1 - t) * startHalfTurn);
    }
    xformTmpVec.set(lx, ly, lz).applyMatrix4(xformMat);
    outPos.push(xformTmpVec.x, xformTmpVec.y, xformTmpVec.z);

    if (normAttr) {
      xformTmpNorm.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i)).applyMatrix3(xformNormalMat).normalize();
      outNorm.push(xformTmpNorm.x, xformTmpNorm.y, xformTmpNorm.z);
    } else {
      outNorm.push(0, 1, 0);
    }
  }
}

export function transformModularPart(
  source: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  yaw: number,
  scaleX = 1,
  scaleY = 1,
  scaleZ = 1
): THREE.BufferGeometry {
  const g = source.clone();
  xformPos.set(x, y, z);
  xformEuler.set(0, yaw, 0, 'YXZ');
  xformQuat.setFromEuler(xformEuler);
  xformScale.set(scaleX, scaleY, scaleZ);
  xformMat.compose(xformPos, xformQuat, xformScale);
  g.applyMatrix4(xformMat);
  return g;
}

export function transformMiteredEavePart(
  source: THREE.BufferGeometry,
  widthM: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  scaleX: number,
  startHalfTurn: number,
  endHalfTurn: number
): THREE.BufferGeometry {
  const g = source.clone();
  if (startHalfTurn !== 0 || endHalfTurn !== 0) {
    const pos = g.attributes.position;
    const invScaleX = scaleX > 0.05 ? 1 / scaleX : 1;
    for (let i = 0; i < pos.count; i++) {
      let lx = pos.getX(i);
      const lz = pos.getZ(i);
      const t = Math.min(1, Math.max(0, lx / widthM + 0.5));
      lx += lz * invScaleX * (t * endHalfTurn - (1 - t) * startHalfTurn);
      pos.setX(i, lx);
    }
    pos.needsUpdate = true;
  }
  xformPos.set(x, y, z);
  xformEuler.set(0, yaw, 0, 'YXZ');
  xformQuat.setFromEuler(xformEuler);
  xformScale.set(scaleX, 1, 1);
  xformMat.compose(xformPos, xformQuat, xformScale);
  g.applyMatrix4(xformMat);
  return g;
}
