import type { TruckSpill } from './truckSpill';
import * as THREE from 'three';
import { geoDeltaMeters, type OsmMapSnapshot, type OsmPoint2D, type OsmRoadRibbon } from '../core/osmWorld';
import type { ChristmasMapData } from './ChristmasMap';
import { getEffectiveLanes, getTravelLaneCenters } from './mappedRoads';
import { getSoftGlowTexture } from './pixarMaterials';
import {
  createAccurateCybertruck,
  createAccurateStarmanRoadster,
  createAccurateTeslaSemi,
  type AccurateCybertruckHandle,
  type AccurateSemiHandle,
  type StarmanRoadsterGroup,
} from './teslaModels';
import { createPixarForestAnimal, type PixarAnimalHandle, type WildlifeKind } from './pixarWildlife';
import {
  mountVehicleGlb,
  preloadVehicleGlbs,
  readInitialGlbVehicles,
  type VehicleGlbId,
} from './vehicleGlbLibrary';

function ptKey(p: OsmPoint2D): string {
  return `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
}

interface RoadSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dx: number;
  dz: number;
  len: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  startDist: number;
}

interface DrivableRoad {
  road: OsmRoadRibbon;
  segs: RoadSeg[];
  totalLen: number;
}

type FleetRole =
  | 'semi_coca'
  | 'cyber_tree'
  | 'semi_tesla'
  | 'cyber_plow'
  | 'roadster'
  | 'cybercab'
  | 'gift_sleigh';

interface TurnArc {
  t: number;
  durationDist: number;
  p0x: number;
  p0z: number;
  p1x: number;
  p1z: number;
  p2x: number;
  p2z: number;
  p3x: number;
  p3z: number;
  nextRoadIdx: number;
  nextDist: number;
  nextDir: 1 | -1;
}

type TrafficFlow = 'oncoming' | 'same_dir';

interface MovingVehicle {
  group: THREE.Group;
  aoMesh: THREE.Mesh;
  classicVisual: THREE.Object3D;
  glbVisual?: THREE.Group;
  trailerNode?: THREE.Object3D;
  trailerAngle: number;
  glbReady: boolean;
  groundGlow: THREE.Mesh;
  tailGlow: THREE.Mesh;
  role: FleetRole;
  flow: TrafficFlow;
  isSemi: boolean;
  halfLength: number;
  halfWidth: number;
  laneSlot: number;
  semiHandle?: AccurateSemiHandle;
  cyberHandle?: AccurateCybertruckHandle;
  roadsterHandle?: StarmanRoadsterGroup;
  roadIdx: number;
  dist: number;
  dir: 1 | -1;
  baseSpeed: number;
  currentSpeed: number;
  wheelPhase: number;
  phase: number;
  worldX: number;
  worldZ: number;
  renderX: number;
  renderZ: number;
  poseTx: number;
  poseTz: number;
  hasPose: boolean;
  smoothYaw: number;
  smoothPitch: number;
  smoothRoll: number;
  blockedSec: number;
  avoidLat: number;
  turnArc?: TurnArc;
}

export interface TrafficObstacle {
  x: number;
  z: number;
  tx: number;
  tz: number;
  halfLength: number;
  halfWidth: number;
  speed: number;
}

const PLAYER_CORRIDOR_HALF_W = 2.05;

interface PlayerFrame {
  px: number;
  pz: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
}

interface RoadSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
}

interface BezierSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

const PROBE_FRACS = [0, 0.35, 0.7, 1.0] as const;
const TURN_CHECK_PROBES = [0, 12, 24] as const;

const _roadSample: RoadSample = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
const _roadSample2: RoadSample = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
const _bezierSample: BezierSample = { x: 0, z: 0, tx: 0, tz: 0 };
const _bezierSample2: BezierSample = { x: 0, z: 0, tx: 0, tz: 0 };
const _placePlayerFrame: PlayerFrame = { px: 0, pz: 0, fwdX: 0, fwdZ: -1, rightX: 1, rightZ: 0 };
const _parkedPlayerFrame: PlayerFrame = { px: 0, pz: 0, fwdX: 0, fwdZ: -1, rightX: 1, rightZ: 0 };
const _overtakePlayerFrame: PlayerFrame = { px: 0, pz: 0, fwdX: 0, fwdZ: -1, rightX: 1, rightZ: 0 };

function makePlayerFrame(
  playerPos: THREE.Vector3,
  playerHeading: number,
  out: PlayerFrame = { px: 0, pz: 0, fwdX: 0, fwdZ: -1, rightX: 1, rightZ: 0 },
): PlayerFrame {
  const fwdX = Math.sin(playerHeading);
  const fwdZ = -Math.cos(playerHeading);
  out.px = playerPos.x;
  out.pz = playerPos.z;
  out.fwdX = fwdX;
  out.fwdZ = fwdZ;
  out.rightX = -fwdZ;
  out.rightZ = fwdX;
  return out;
}

function vehicleDimensions(role: FleetRole, useGlb = false): { halfLength: number; halfWidth: number } {
  if (role === 'semi_coca') {
    return { halfLength: 7.55, halfWidth: 1.52 };
  }
  if (role === 'semi_tesla') {
    return useGlb ? { halfLength: 5.45, halfWidth: 1.42 } : { halfLength: 7.55, halfWidth: 1.52 };
  }
  if (role === 'cyber_tree' || role === 'cyber_plow') {
    return { halfLength: 3.1, halfWidth: 1.15 };
  }
  if (role === 'roadster') {
    return { halfLength: 2.4, halfWidth: 1.05 };
  }
  if (role === 'cybercab') {
    return { halfLength: 2.35, halfWidth: 1.05 };
  }
  return { halfLength: 5.5, halfWidth: 1.2 };
}

function obbOverlap(
  ax: number,
  az: number,
  atx: number,
  atz: number,
  aHalfLen: number,
  aHalfWid: number,
  bx: number,
  bz: number,
  btx: number,
  btz: number,
  bHalfLen: number,
  bHalfWid: number,
  padLen = 0,
  padWid = 0,
): boolean {
  const anx = -atz;
  const anz = atx;
  const bnx = -btz;
  const bnz = btx;
  const dx = bx - ax;
  const dz = bz - az;
  const al = aHalfLen + padLen;
  const aw = aHalfWid + padWid;
  const bl = bHalfLen + padLen;
  const bw = bHalfWid + padWid;

  // Axis 0: (atx, atz)
  if (
    Math.abs(dx * atx + dz * atz) >
    al + bl * Math.abs(btx * atx + btz * atz) + bw * Math.abs(bnx * atx + bnz * atz)
  ) {
    return false;
  }
  // Axis 1: (anx, anz)
  if (
    Math.abs(dx * anx + dz * anz) >
    aw + bl * Math.abs(btx * anx + btz * anz) + bw * Math.abs(bnx * anx + bnz * anz)
  ) {
    return false;
  }
  // Axis 2: (btx, btz)
  if (
    Math.abs(dx * btx + dz * btz) >
    al * Math.abs(atx * btx + atz * btz) + aw * Math.abs(anx * btx + anz * btz) + bl
  ) {
    return false;
  }
  // Axis 3: (bnx, bnz)
  if (
    Math.abs(dx * bnx + dz * bnz) >
    al * Math.abs(atx * bnx + atz * bnz) + aw * Math.abs(anx * bnx + anz * bnz) + bw
  ) {
    return false;
  }
  return true;
}

function legalRoadDir(road: OsmRoadRibbon, preferred: 1 | -1): 1 | -1 {
  if (road.oneway === 1) return 1;
  if (road.oneway === -1) return -1;
  return preferred;
}

function isDirLegalOnRoad(road: OsmRoadRibbon, dir: 1 | -1): boolean {
  if (road.oneway === 1) return dir === 1;
  if (road.oneway === -1) return dir === -1;
  return true;
}

/**
 * Signed lateral offset along the road's travel-right normal `(nx * dir, nz * dir)`.
 * Uses shared `getTravelLaneCenters` so traffic aligns with player lanes.
 */
function getTravelRightOffset(
  dr: DrivableRoad,
  car: Pick<MovingVehicle, 'isSemi' | 'laneSlot'>,
): number {
  const centers = getTravelLaneCenters(dr.road);
  if (centers.length === 1) {
    if (dr.road.oneway === 1 || dr.road.oneway === -1) return 0;
    const halfRoad = dr.road.widthM * 0.5;
    const maxOnRoad = Math.max(1.35, halfRoad - (car.isSemi ? 1.15 : 0.95));
    const idealLane = Math.max(1.45, Math.min(2.35, dr.road.widthM * 0.27));
    return Math.min(idealLane, maxOnRoad);
  }
  const laneIdx = car.isSemi
    ? centers.length >= 3
      ? centers.length - 1 - (car.laneSlot % 2)
      : centers.length - 1
    : car.laneSlot % centers.length;
  return centers[laneIdx];
}

/**
 * Multi-point full-footprint check (front bumper, center, rear trailer, plus intermediate points
 * for long vehicles like the 17m Tesla Semi) against the player's longitudinal/lateral corridor.
 */
function footprintHitsPlayerCorridor(
  x: number,
  z: number,
  tx: number,
  tz: number,
  halfLength: number,
  halfWidth: number,
  pf: PlayerFrame,
  alongMin: number,
  alongMax: number,
  extraLatPad = 0,
): boolean {
  const latLimit = PLAYER_CORRIDOR_HALF_W + halfWidth + extraLatPad;
  const steps = halfLength >= 5 ? 6 : 2;
  for (let i = 0; i <= steps; i++) {
    const frac = -1 + (2 * i) / steps;
    const wx = x + tx * halfLength * frac;
    const wz = z + tz * halfLength * frac;
    const rx = wx - pf.px;
    const rz = wz - pf.pz;
    const along = rx * pf.fwdX + rz * pf.fwdZ;
    const lat = rx * pf.rightX + rz * pf.rightZ;
    if (along >= alongMin && along <= alongMax && Math.abs(lat) <= latLimit) {
      return true;
    }
  }
  return false;
}

function buildTurnArc(
  poseX: number,
  poseZ: number,
  poseTx: number,
  poseTz: number,
  nextRoadIdx: number,
  nextDr: DrivableRoad,
  nextDist: number,
  nextDir: 1 | -1,
  car: Pick<MovingVehicle, 'isSemi' | 'laneSlot'>,
): TurnArc {
  const nextSample = sampleRoad(nextDr, nextDist, _roadSample2);
  const nextOff = getTravelRightOffset(nextDr, car);
  const p0x = poseX;
  const p0z = poseZ;
  const p3x = nextSample.x + nextSample.nx * nextDir * nextOff;
  const p3z = nextSample.z + nextSample.nz * nextDir * nextOff;
  const chord = Math.hypot(p3x - p0x, p3z - p0z);
  const h = THREE.MathUtils.clamp(chord * 0.44, 1.8, 8.5);
  const entryTx = nextSample.tx * nextDir;
  const entryTz = nextSample.tz * nextDir;
  return {
    t: 0,
    durationDist: Math.max(5.5, chord * 1.15),
    p0x,
    p0z,
    p1x: p0x + poseTx * h,
    p1z: p0z + poseTz * h,
    p2x: p3x - entryTx * h,
    p2z: p3z - entryTz * h,
    p3x,
    p3z,
    nextRoadIdx,
    nextDist,
    nextDir,
  };
}

function wouldTurnArcCrossPlayer(
  arc: TurnArc,
  nextDr: DrivableRoad,
  car: Pick<MovingVehicle, 'halfLength' | 'halfWidth' | 'isSemi' | 'laneSlot'>,
  pf: PlayerFrame,
): boolean {
  // Check samples along the full cubic Bezier turn (captures Semi nose & swinging rear trailer)
  for (let i = 1; i <= 5; i++) {
    const ev = evalCubicBezier(arc, i / 5, _bezierSample2);
    if (
      footprintHitsPlayerCorridor(
        ev.x,
        ev.z,
        ev.tx,
        ev.tz,
        car.halfLength,
        car.halfWidth,
        pf,
        -12,
        60,
        0.85,
      )
    ) {
      return true;
    }
  }
  // Also check 16m past turn exit along the destination road
  const postDist = THREE.MathUtils.clamp(arc.nextDist + arc.nextDir * 14, 0, nextDr.totalLen);
  const postS = sampleRoad(nextDr, postDist, _roadSample2);
  const postOff = getTravelRightOffset(nextDr, car);
  const px = postS.x + postS.nx * arc.nextDir * postOff;
  const pz = postS.z + postS.nz * arc.nextDir * postOff;
  const ptx = postS.tx * arc.nextDir;
  const ptz = postS.tz * arc.nextDir;
  // Ignore if post-turn is already parallel same-dir cleanly ahead or parallel opposite in another lane
  const postAlign = ptx * pf.fwdX + ptz * pf.fwdZ;
  if (Math.abs(postAlign) < 0.78) {
    if (
      footprintHitsPlayerCorridor(px, pz, ptx, ptz, car.halfLength, car.halfWidth, pf, -12, 60, 0.7)
    ) {
      return true;
    }
  }
  return false;
}

interface ParkedVehicleSlot {
  group: THREE.Group;
  classicVisual: THREE.Object3D;
  glbVisual?: THREE.Group;
  glbReady: boolean;
  x: number;
  z: number;
  placed: boolean;
  side: 1 | -1;
}

interface SidewalkWalker {
  id: string;
  kind: 'rudolf' | 'reindeer' | 'elf';
  group: THREE.Group;
  animalHandle: PixarAnimalHandle;
  roadIdx: number;
  dist: number;
  dir: 1 | -1;
  side: 1 | -1;
  speed: number;
  phase: number;
  smoothYaw: number;
  placed: boolean;
}

const MOVING_ROSTER: Array<{ role: FleetRole; flow: TrafficFlow }> = [
  { role: 'semi_coca', flow: 'oncoming' },
  { role: 'cybercab', flow: 'same_dir' },
  { role: 'cyber_tree', flow: 'same_dir' },
  { role: 'semi_tesla', flow: 'same_dir' },
  { role: 'roadster', flow: 'oncoming' },
  { role: 'cybercab', flow: 'oncoming' },
  { role: 'roadster', flow: 'same_dir' },
  { role: 'cyber_tree', flow: 'oncoming' },
];

const PARKED_SLOT_COUNT = 6;

const WALKER_ROSTER: Array<'rudolf' | 'reindeer' | 'elf'> = [
  'rudolf',
  'elf',
  'reindeer',
  'elf',
  'reindeer',
  'elf',
  'rudolf',
  'elf',
  'reindeer',
  'elf',
];

function smoothRoadPolyline(points: OsmPoint2D[]): OsmPoint2D[] {
  if (points.length < 3) return points;
  const out: OsmPoint2D[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1];
    const p = points[i];
    const b = points[i + 1];
    const d1 = Math.hypot(p.x - a.x, p.z - a.z);
    const d2 = Math.hypot(b.x - p.x, b.z - p.z);
    if (d1 < 2 || d2 < 2) {
      out.push(p);
      continue;
    }
    const u1x = (p.x - a.x) / d1;
    const u1z = (p.z - a.z) / d1;
    const u2x = (b.x - p.x) / d2;
    const u2z = (b.z - p.z) / d2;
    const dot = u1x * u2x + u1z * u2z;
    if (dot > 0.992) {
      out.push(p);
      continue;
    }
    const fillet = Math.min(d1 * 0.36, d2 * 0.36, 7.5);
    const sx = p.x - u1x * fillet;
    const sz = p.z - u1z * fillet;
    const ex = p.x + u2x * fillet;
    const ez = p.z + u2z * fillet;
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const mt = 1 - t;
      out.push({
        x: mt * mt * sx + 2 * mt * t * p.x + t * t * ex,
        z: mt * mt * sz + 2 * mt * t * p.z + t * t * ez,
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function evalCubicBezier(
  arc: TurnArc,
  t: number,
  out: BezierSample = { x: 0, z: 0, tx: 0, tz: 0 },
): BezierSample {
  const mt = 1 - t;
  const x =
    mt * mt * mt * arc.p0x +
    3 * mt * mt * t * arc.p1x +
    3 * mt * t * t * arc.p2x +
    t * t * t * arc.p3x;
  const z =
    mt * mt * mt * arc.p0z +
    3 * mt * mt * t * arc.p1z +
    3 * mt * t * t * arc.p2z +
    t * t * t * arc.p3z;
  const dx =
    3 * mt * mt * (arc.p1x - arc.p0x) +
    6 * mt * t * (arc.p2x - arc.p1x) +
    3 * t * t * (arc.p3x - arc.p2x);
  const dz =
    3 * mt * mt * (arc.p1z - arc.p0z) +
    6 * mt * t * (arc.p2z - arc.p1z) +
    3 * t * t * (arc.p3z - arc.p2z);
  const len = Math.hypot(dx, dz) || 1;
  out.x = x;
  out.z = z;
  out.tx = dx / len;
  out.tz = dz / len;
  return out;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-lambda * dt));
}

function sampleRoad(
  drivable: DrivableRoad,
  dist: number,
  out: RoadSample = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 },
): RoadSample {
  const d = THREE.MathUtils.clamp(dist, 0, drivable.totalLen);
  for (let i = 0; i < drivable.segs.length; i++) {
    const seg = drivable.segs[i];
    if (d <= seg.startDist + seg.len || i === drivable.segs.length - 1) {
      const local = THREE.MathUtils.clamp(d - seg.startDist, 0, seg.len);
      const frac = local / Math.max(seg.len, 0.001);
      out.x = seg.ax + seg.dx * frac;
      out.z = seg.az + seg.dz * frac;
      out.tx = seg.tx;
      out.tz = seg.tz;
      out.nx = seg.nx;
      out.nz = seg.nz;
      return out;
    }
  }
  const last = drivable.segs[drivable.segs.length - 1];
  out.x = last.bx;
  out.z = last.bz;
  out.tx = last.tx;
  out.tz = last.tz;
  out.nx = last.nx;
  out.nz = last.nz;
  return out;
}

function closestDistanceAlongRoad(drivable: DrivableRoad, p: THREE.Vector3): { along: number; dist: number } {
  let bestDist = Infinity;
  let bestAlong = drivable.totalLen * 0.5;
  for (const seg of drivable.segs) {
    const t = THREE.MathUtils.clamp(
      ((p.x - seg.ax) * seg.dx + (p.z - seg.az) * seg.dz) / Math.max(seg.len * seg.len, 0.001),
      0,
      1,
    );
    const cx = seg.ax + seg.dx * t;
    const cz = seg.az + seg.dz * t;
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d < bestDist) {
      bestDist = d;
      bestAlong = seg.startDist + t * seg.len;
    }
  }
  return { along: bestAlong, dist: bestDist };
}

function disposeObjectTree(root: THREE.Object3D): void {
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  root.traverse(obj => {
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      (obj as THREE.InstancedMesh).dispose();
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.shared && !seenGeo.has(mesh.geometry)) {
      seenGeo.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (!m.userData?.shared && !seenMat.has(m)) {
          seenMat.add(m);
          m.dispose();
        }
      }
    } else if (mat && !mat.userData?.shared && !seenMat.has(mat)) {
      seenMat.add(mat);
      mat.dispose();
    }
  });
}

export class AmbientTraffic {
  readonly group = new THREE.Group();
  private readonly movingLayer = new THREE.Group();
  private readonly parkedLayer = new THREE.Group();
  private readonly pedLayer = new THREE.Group();

  private readonly movingFleet: MovingVehicle[] = [];
  private readonly walkers: SidewalkWalker[] = [];
  private readonly parkedTemplates: THREE.Group[] = [];
  private readonly parkedSlots: ParkedVehicleSlot[] = [];
  private junctionPts: OsmPoint2D[] = [];
  private fleetInitialized = false;
  private walkersInitialized = false;
  private recycleAccum = 0;

  private drivableRoads: DrivableRoad[] = [];
  private endpointLinks = new Map<string, Array<{ roadIdx: number; atEnd: boolean }>>();
  private builtSnapshotVersion?: number;
  private builtElevVersion?: number;
  private builtOriginLat?: number;
  private builtOriginLon?: number;
  private builtRoadsRef?: OsmMapSnapshot['roads'];
  private hasBuiltOnce = false;
  private enabled = true;
  private useGlbVehicles = readInitialGlbVehicles();
  private readonly frameScratch: PlayerFrame = { px: 0, pz: 0, fwdX: 0, fwdZ: -1, rightX: 1, rightZ: 0 };
  private readonly obstaclesOut: TrafficObstacle[] = [];
  private readonly obstaclePool: TrafficObstacle[] = [];
  private readonly overtakePlanOut = { lateralShift: 0, liftY: 0 };

  // Shared lightweight geometries & materials for festive gift sleighs, walkers, beams & AO shadows
  private readonly beamPlaneGeo = new THREE.PlaneGeometry(4.6, 9.6).rotateX(-Math.PI * 0.5);
  private readonly tailGlowPlaneGeo = new THREE.PlaneGeometry(3.2, 4.2).rotateX(-Math.PI * 0.5);
  private readonly semiTailGlowPlaneGeo = new THREE.PlaneGeometry(4.0, 5.2).rotateX(-Math.PI * 0.5);
  private readonly aoPlaneGeo = new THREE.PlaneGeometry(2.7, 5.4).rotateX(-Math.PI * 0.5);
  private readonly semiAoPlaneGeo = new THREE.PlaneGeometry(3.2, 11.4).rotateX(-Math.PI * 0.5);
  private readonly sleighBodyGeo = new THREE.BoxGeometry(1.42, 0.56, 2.75);
  private readonly sleighRunnerGeo = new THREE.BoxGeometry(0.11, 0.10, 3.05);
  private readonly sleighPostGeo = new THREE.BoxGeometry(0.08, 0.28, 0.08);
  private readonly giftBoxGeo = new THREE.BoxGeometry(0.46, 0.42, 0.46);
  private readonly sleighLampGeo = new THREE.SphereGeometry(0.12, 8, 8);

  private readonly sleighRedMat = new THREE.MeshPhysicalMaterial({
    color: '#b6142c',
    roughness: 0.24,
    metalness: 0.28,
    clearcoat: 0.9,
  });
  private readonly sleighGoldMat = new THREE.MeshStandardMaterial({
    color: '#f2c15c',
    roughness: 0.28,
    metalness: 0.78,
  });
  private readonly sleighLampMat = new THREE.MeshBasicMaterial({
    color: '#fff2be',
    toneMapped: false,
  });
  private readonly sleighTailMat = new THREE.MeshBasicMaterial({
    color: '#ff2b46',
    toneMapped: false,
  });
  private readonly giftMats: THREE.MeshStandardMaterial[] = [0x1c7c54, 0x26569e, 0xd8334a, 0xe8b23c].map(
    hex => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.42 }),
  );
  private readonly beamMat = new THREE.MeshBasicMaterial({
    map: getSoftGlowTexture(),
    color: '#fff2cc',
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  private readonly tailGlowMat = new THREE.MeshBasicMaterial({
    map: getSoftGlowTexture(),
    color: '#ff243c',
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  private readonly tailGlowBrakeMat = new THREE.MeshBasicMaterial({
    map: getSoftGlowTexture(),
    color: '#ff243c',
    transparent: true,
    opacity: 0.54,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  private readonly aoShadowMat = new THREE.MeshBasicMaterial({
    map: getSoftGlowTexture(),
    color: '#040916',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });

  constructor() {
    this.group.add(this.movingLayer, this.parkedLayer, this.pedLayer);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  addCaravanLight(spill: TruckSpill, center: THREE.Vector3) {
    if (!this.group.visible) return;
    for (const car of this.movingFleet) {
      if (car.role !== 'semi_coca' || !car.group.visible) continue;
      const p=car.group.position;
      spill.add(center,p.x,p.z,Math.sin(car.smoothYaw),Math.cos(car.smoothYaw),car.glbVisual?.visible ? 8.2 : 7.8);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isUsingGlbVehicles(): boolean {
    return this.useGlbVehicles;
  }

  setUseGlbVehicles(enabled: boolean): void {
    this.useGlbVehicles = enabled;
    if (enabled) {
      preloadVehicleGlbs();
    }
    this.syncVehicleVisualModes();
  }

  private applyMovingVisual(car: MovingVehicle): void {
    const showGlb = this.useGlbVehicles && car.glbReady && Boolean(car.glbVisual);
    car.classicVisual.visible = !showGlb;
    if (car.glbVisual) {
      car.glbVisual.visible = showGlb;
    }
    const dims = vehicleDimensions(car.role, showGlb);
    car.halfLength = dims.halfLength;
    car.halfWidth = dims.halfWidth;
    if (car.isSemi) {
      if (car.role === 'semi_coca') {
        car.groundGlow.position.z = showGlb ? 7.6 : 8.2;
        car.tailGlow.position.z = showGlb ? -7.5 : -7.8;
        car.aoMesh.scale.z = showGlb ? 1.15 : 1.0;
      } else {
        car.groundGlow.position.z = showGlb ? 4.4 : 8.2;
        car.tailGlow.position.z = showGlb ? -4.3 : -7.8;
        car.aoMesh.scale.z = showGlb ? 0.65 : 1.0;
      }
    }
  }

  private applyParkedVisual(ps: ParkedVehicleSlot): void {
    const showGlb = this.useGlbVehicles && ps.glbReady && Boolean(ps.glbVisual);
    ps.classicVisual.visible = !showGlb;
    if (ps.glbVisual) {
      ps.glbVisual.visible = showGlb;
    }
  }

  private syncVehicleVisualModes(): void {
    for (const car of this.movingFleet) {
      this.applyMovingVisual(car);
    }
    for (const ps of this.parkedSlots) {
      this.applyParkedVisual(ps);
    }
  }

  private createHolidayGiftSleigh(withHeadGlow = false): THREE.Group {
    const sleigh = new THREE.Group();
    const body = new THREE.Mesh(this.sleighBodyGeo, this.sleighRedMat);
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    sleigh.add(body);

    for (const sx of [-0.62, 0.62]) {
      const runner = new THREE.Mesh(this.sleighRunnerGeo, this.sleighGoldMat);
      runner.position.set(sx, 0.08, 0);
      sleigh.add(runner);
      for (const pz of [-0.85, 0.85]) {
        const post = new THREE.Mesh(this.sleighPostGeo, this.sleighGoldMat);
        post.position.set(sx, 0.24, pz);
        sleigh.add(post);
      }
    }

    const giftOffsets: Array<[number, number, number, number]> = [
      [-0.32, 0.94, -0.45, 0.14],
      [0.30, 0.96, -0.35, -0.18],
      [0.0, 0.98, 0.25, 0.08],
      [-0.24, 1.32, -0.25, 0.28],
    ];
    giftOffsets.forEach(([gx, gy, gz, rotY], idx) => {
      const box = new THREE.Mesh(this.giftBoxGeo, this.giftMats[idx % this.giftMats.length]);
      box.position.set(gx, gy, gz);
      box.rotation.y = rotY;
      box.castShadow = true;
      sleigh.add(box);
    });

    if (withHeadGlow) {
      const starLamp = new THREE.Mesh(this.sleighLampGeo, this.sleighLampMat);
      starLamp.position.set(0, 0.72, 1.42);
      const rearLamp = new THREE.Mesh(this.sleighLampGeo, this.sleighTailMat);
      rearLamp.scale.set(1.6, 0.7, 0.6);
      rearLamp.position.set(0, 0.56, -1.42);
      sleigh.add(starLamp, rearLamp);
    }

    return sleigh;
  }

  private ensureFleetInitialized(): void {
    if (this.fleetInitialized) return;
    this.fleetInitialized = true;
    if (this.useGlbVehicles) {
      preloadVehicleGlbs();
    }

    let nonSemiLaneCounter = 0;
    let semiLaneCounter = 0;
    for (let k = 0; k < MOVING_ROSTER.length; k++) {
      const { role, flow } = MOVING_ROSTER[k];
      const root = new THREE.Group();
      const isSemi = role === 'semi_coca' || role === 'semi_tesla';
      const dims = vehicleDimensions(role, false);
      const laneSlot = isSemi ? semiLaneCounter++ : nonSemiLaneCounter++;

      const ao = new THREE.Mesh(isSemi ? this.semiAoPlaneGeo : this.aoPlaneGeo, this.aoShadowMat);
      ao.position.y = 0.035;
      root.add(ao);

      let semiHandle: AccurateSemiHandle | undefined;
      let cyberHandle: AccurateCybertruckHandle | undefined;
      let roadsterHandle: StarmanRoadsterGroup | undefined;
      let classicVisual: THREE.Object3D;
      let glbId: VehicleGlbId | undefined;

      if (role === 'semi_coca' || role === 'semi_tesla') {
        semiHandle = createAccurateTeslaSemi(role === 'semi_coca' ? 'coca_cola' : 'tesla');
        semiHandle.group.scale.setScalar(0.72);
        semiHandle.group.rotation.y = Math.PI; // -Z forward -> +Z forward
        classicVisual = semiHandle.group;
        glbId = role === 'semi_coca' ? 'semi_coca' : 'semi';
      } else if (role === 'cyber_tree' || role === 'cyber_plow') {
        cyberHandle = createAccurateCybertruck(role === 'cyber_tree', role === 'cyber_plow');
        cyberHandle.group.scale.setScalar(0.94);
        cyberHandle.group.rotation.y = Math.PI; // -Z forward -> +Z forward
        classicVisual = cyberHandle.group;
        glbId = 'cybertruck';
      } else if (role === 'roadster' || role === 'cybercab') {
        roadsterHandle = createAccurateStarmanRoadster();
        roadsterHandle.scale.setScalar(role === 'cybercab' ? 0.90 : 0.92);
        roadsterHandle.rotation.y = -Math.PI * 0.5; // +X forward -> +Z forward
        classicVisual = roadsterHandle;
        glbId = role === 'cybercab' ? 'cybercab' : 'roadster';
      } else {
        const sleigh = this.createHolidayGiftSleigh(true);
        sleigh.position.y = 0.18;
        classicVisual = sleigh;
      }
      root.add(classicVisual);

      let glbSlot: THREE.Group | undefined;
      if (glbId) {
        glbSlot = new THREE.Group();
        glbSlot.visible = false;
        root.add(glbSlot);
      }

      const groundGlow = new THREE.Mesh(this.beamPlaneGeo, this.beamMat);
      groundGlow.position.set(0, 0.09, isSemi ? 8.2 : 5.6);
      const tailGlow = new THREE.Mesh(
        isSemi ? this.semiTailGlowPlaneGeo : this.tailGlowPlaneGeo,
        this.tailGlowMat
      );
      tailGlow.position.set(0, 0.09, isSemi ? -7.8 : -3.8);
      root.add(groundGlow, tailGlow);

      this.movingLayer.add(root);
      const car: MovingVehicle = {
        group: root,
        aoMesh: ao,
        classicVisual,
        glbVisual: glbSlot,
        trailerAngle: 0,
        glbReady: false,
        groundGlow,
        tailGlow,
        role,
        flow,
        isSemi,
        halfLength: dims.halfLength,
        halfWidth: dims.halfWidth,
        laneSlot,
        semiHandle,
        cyberHandle,
        roadsterHandle,
        roadIdx: 0,
        dist: 0,
        dir: k % 2 === 0 ? 1 : -1,
        baseSpeed: isSemi ? 8.2 : 10.2,
        currentSpeed: isSemi ? 8.2 : 10.2,
        wheelPhase: k * 4.5,
        phase: k * 1.4,
        worldX: 0,
        worldZ: 0,
        renderX: 0,
        renderZ: 0,
        poseTx: 0,
        poseTz: -1,
        hasPose: false,
        smoothYaw: 0,
        smoothPitch: 0,
        smoothRoll: 0,
        blockedSec: 0,
        avoidLat: 0,
      };
      this.movingFleet.push(car);

      if (glbId && glbSlot) {
        const mountScale =
          role === 'semi_coca' ? 0.86 : role === 'cybercab' ? 0.98 : isSemi ? 1.0 : 0.96;
        mountVehicleGlb(glbId, glbSlot, {
          rotationY: 0,
          scale: mountScale,
          onMounted: (instance) => {
            car.glbReady = true;
            if (role === 'semi_coca') {
              car.trailerNode = instance.getObjectByName('Släp');
            }
            this.applyMovingVisual(car);
          },
        });
      }
    }

    // Build lightweight recyclable parked vehicle slots directly (supporting live classic/GLB switching)
    for (let i = 0; i < PARKED_SLOT_COUNT; i++) {
      const parked = new THREE.Group();
      parked.visible = false;
      const ao = new THREE.Mesh(this.aoPlaneGeo, this.aoShadowMat);
      ao.position.y = 0.03;
      parked.add(ao);

      const variant = i % 4;
      let classicVisual: THREE.Object3D;
      let glbId: VehicleGlbId | undefined;
      let mountScale = 0.96;

      if (variant === 0) {
        const ct = createAccurateCybertruck(true, false);
        ct.group.scale.setScalar(0.92);
        ct.group.rotation.y = Math.PI;
        classicVisual = ct.group;
        glbId = 'cybertruck';
      } else if (variant === 1 || variant === 2) {
        const rd = createAccurateStarmanRoadster();
        rd.scale.setScalar(0.90);
        rd.rotation.y = -Math.PI * 0.5;
        classicVisual = rd;
        glbId = variant === 1 ? 'cybercab' : 'roadster';
        mountScale = variant === 1 ? 0.98 : 0.95;
      } else {
        classicVisual = this.createHolidayGiftSleigh(false);
      }
      parked.add(classicVisual);

      let glbSlot: THREE.Group | undefined;
      if (glbId) {
        glbSlot = new THREE.Group();
        glbSlot.visible = false;
        parked.add(glbSlot);
      }

      this.parkedLayer.add(parked);
      const slot: ParkedVehicleSlot = {
        group: parked,
        classicVisual,
        glbVisual: glbSlot,
        glbReady: false,
        x: 0,
        z: 0,
        placed: false,
        side: i % 2 === 0 ? 1 : -1,
      };
      this.parkedSlots.push(slot);

      if (glbId && glbSlot) {
        mountVehicleGlb(glbId, glbSlot, {
          rotationY: 0,
          scale: mountScale,
          onMounted: () => {
            slot.glbReady = true;
            this.applyParkedVisual(slot);
          },
        });
      }
    }
  }

  private ensureWalkersInitialized(): void {
    if (this.walkersInitialized) return;
    this.walkersInitialized = true;

    for (let p = 0; p < WALKER_ROSTER.length; p++) {
      const kind = WALKER_ROSTER[p];
      const group = new THREE.Group();
      const animalHandle = createPixarForestAnimal(kind as WildlifeKind, p + 31);
      animalHandle.group.scale.setScalar(kind === 'elf' ? 1.16 : 1.12);
      group.add(animalHandle.group);

      this.pedLayer.add(group);
      this.walkers.push({
        id: `street-${kind}-${p}`,
        kind,
        group,
        animalHandle,
        roadIdx: 0,
        dist: 0,
        dir: p % 2 === 0 ? 1 : -1,
        side: p % 2 === 0 ? 1 : -1,
        speed: kind === 'elf' ? 1.25 + (p % 3) * 0.14 : 1.55 + (p % 3) * 0.18,
        phase: p * 1.65,
        smoothYaw: 0,
        placed: false,
      });
    }
  }

  getTappableCritters(center: THREE.Vector3): Array<{
    id: string;
    kind: 'rudolf' | 'reindeer' | 'elf';
    x: number;
    y: number;
    z: number;
    onTap: () => void;
  }> {
    const out: Array<{
      id: string;
      kind: 'rudolf' | 'reindeer' | 'elf';
      x: number;
      y: number;
      z: number;
      onTap: () => void;
    }> = [];
    for (const w of this.walkers) {
      if (!w.group.visible) continue;
      const p = w.group.position;
      if (Math.hypot(p.x - center.x, p.z - center.z) > 95) continue;
      out.push({
        id: w.id,
        kind: w.kind,
        x: p.x,
        y: p.y + 1.0,
        z: p.z,
        onTap: () => w.animalHandle.triggerJoyJump?.(),
      });
    }
    return out;
  }

  getVehicleBounds(): Array<{ x: number; z: number; radius: number; height: number }> {
    const out: Array<{ x: number; z: number; radius: number; height: number }> = [];
    if (!this.enabled) return out;
    for (const car of this.movingFleet) {
      if (!car.group.visible || !car.hasPose) continue;
      out.push({
        x: car.worldX,
        z: car.worldZ,
        radius: Math.max(car.isSemi ? 6.6 : 3.2, car.halfLength),
        height: car.isSemi ? 3.25 : 2.15,
      });
    }
    for (let i = 0; i < this.parkedSlots.length; i++) {
      const ps = this.parkedSlots[i];
      if (!ps.placed) continue;
      out.push({ x: ps.x, z: ps.z, radius: 2.8, height: 2.1 });
    }
    return out;
  }

  getMovingObstacles(): TrafficObstacle[] {
    this.obstaclesOut.length = 0;
    if (!this.enabled) return this.obstaclesOut;
    let poolIdx = 0;
    for (let i = 0; i < this.movingFleet.length; i++) {
      const car = this.movingFleet[i];
      if (!car.group.visible || !car.hasPose) continue;
      let item = this.obstaclePool[poolIdx];
      if (!item) {
        item = { x: 0, z: 0, tx: 0, tz: 0, halfLength: 0, halfWidth: 0, speed: 0 };
        this.obstaclePool.push(item);
      }
      item.x = car.renderX;
      item.z = car.renderZ;
      item.tx = car.poseTx;
      item.tz = car.poseTz;
      item.halfLength = car.halfLength;
      item.halfWidth = car.halfWidth;
      item.speed = car.currentSpeed;
      this.obstaclesOut.push(item);
      poolIdx++;
    }
    return this.obstaclesOut;
  }

  private placeTrafficAhead(
    car: MovingVehicle,
    k: number,
    playerPos: THREE.Vector3,
    playerHeading: number,
    targetAheadMin: number,
    targetAheadMax: number,
    convoyPositions: ReadonlyArray<{ x: number; z: number }> = [],
  ): void {
    const pf = makePlayerFrame(playerPos, playerHeading, _placePlayerFrame);
    const { fwdX, fwdZ } = pf;
    const desiredAhead = THREE.MathUtils.lerp(targetAheadMin, targetAheadMax, (k * 0.37) % 1);
    const isSameDir = car.flow === 'same_dir';
    const minAheadGate = isSameDir ? 58 : 72;

    let bestScore = Infinity;
    let bestRoadIdx = car.roadIdx;
    let bestDist = 0;
    let bestDir: 1 | -1 = 1;

    for (let rIdx = 0; rIdx < this.drivableRoads.length; rIdx++) {
      const dr = this.drivableRoads[rIdx];
      if (car.isSemi && dr.road.widthM < 6.4) continue;
      const isOneway = dr.road.oneway === 1 || dr.road.oneway === -1;
      const step = Math.max(18, Math.min(34, dr.totalLen * 0.25));
      for (let d = 10; d <= dr.totalLen - 10; d += step) {
        const s = sampleRoad(dr, d, _roadSample);
        const rawDx = s.x - playerPos.x;
        const rawDz = s.z - playerPos.z;
        const dotFwd = s.tx * fwdX + s.tz * fwdZ;

        // Strictly enforce oneway direction; never choose illegal reverse direction
        const preferredDir: 1 | -1 = isSameDir
          ? dotFwd >= 0
            ? 1
            : -1
          : dotFwd > 0.08
            ? -1
            : dotFwd < -0.08
              ? 1
              : rawDx * s.tx + rawDz * s.tz >= 0
                ? -1
                : 1;
        const candDir = legalRoadDir(dr.road, preferredDir);
        const travelTx = s.tx * candDir;
        const travelTz = s.tz * candDir;
        const travelDotFwd = travelTx * fwdX + travelTz * fwdZ;

        const rightOff = getTravelRightOffset(dr, car);
        const candX = s.x + s.nx * candDir * rightOff;
        const candZ = s.z + s.nz * candDir * rightOff;
        const dx = candX - playerPos.x;
        const dz = candZ - playerPos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        const effMinAhead = travelDotFwd >= 0.2 ? 58 : minAheadGate;
        if (ahead < effMinAhead || ahead > 240) continue;

        // Never spawn a crossing vehicle whose footprint or immediate path cuts across the player's approaching corridor
        if (Math.abs(travelDotFwd) < 0.6) {
          let crossesPlayer = false;
          for (let pi = 0; pi < TURN_CHECK_PROBES.length; pi++) {
            const probe = TURN_CHECK_PROBES[pi];
            if (
              footprintHitsPlayerCorridor(
                candX + travelTx * probe,
                candZ + travelTz * probe,
                travelTx,
                travelTz,
                car.halfLength,
                car.halfWidth,
                pf,
                -12,
                62,
                1.4,
              )
            ) {
              crossesPlayer = true;
              break;
            }
          }
          if (crossesPlayer) continue;
        } else if (
          footprintHitsPlayerCorridor(
            candX,
            candZ,
            travelTx,
            travelTz,
            car.halfLength,
            car.halfWidth,
            pf,
            -14,
            34,
            0.8,
          )
        ) {
          continue;
        }

        const lateral = Math.abs(dx * pf.rightX + dz * pf.rightZ);
        const alignmentPenalty = Math.abs(travelDotFwd) < (isSameDir ? 0.45 : 0.25) ? 95 : 0;
        // On one-way motorways: oncoming slots prefer a parallel opposite carriageway if one exists,
        // otherwise gracefully fall back to legal same-dir traffic in available lanes (never wrong-way!)
        let flowPenalty = 0;
        if (isOneway) {
          if (isSameDir && travelDotFwd < -0.25) flowPenalty = 135;
          else if (!isSameDir && travelDotFwd > 0.25) flowPenalty = 55;
        }

        let nearMoving = false;
        const minRoadGap = car.isSemi ? 50 : 36;
        for (let m = 0; m < this.movingFleet.length; m++) {
          const other = this.movingFleet[m];
          if (other === car) continue;
          if (
            (other.hasPose &&
              other.roadIdx === rIdx &&
              other.dir === candDir &&
              Math.abs(other.dist - d) < minRoadGap &&
              (!isOneway || getEffectiveLanes(dr.road) <= 1 || other.laneSlot % getEffectiveLanes(dr.road) === car.laneSlot % getEffectiveLanes(dr.road))) ||
            (other.hasPose &&
              obbOverlap(
                candX,
                candZ,
                travelTx,
                travelTz,
                car.halfLength,
                car.halfWidth,
                other.renderX,
                other.renderZ,
                other.poseTx,
                other.poseTz,
                other.halfLength,
                other.halfWidth,
                12,
                0.9,
              ))
          ) {
            nearMoving = true;
            break;
          }
        }
        if (nearMoving) continue;

        let nearConvoy = false;
        for (let c = 0; c < convoyPositions.length; c++) {
          const cv = convoyPositions[c] as { x: number; z: number; heading?: number };
          const cvTx = cv.heading !== undefined ? Math.sin(cv.heading) : travelTx;
          const cvTz = cv.heading !== undefined ? -Math.cos(cv.heading) : travelTz;
          if (
            obbOverlap(
              candX,
              candZ,
              travelTx,
              travelTz,
              car.halfLength,
              car.halfWidth,
              cv.x,
              cv.z,
              cvTx,
              cvTz,
              7.6,
              1.52,
              12,
              0.9,
            )
          ) {
            nearConvoy = true;
            break;
          }
        }
        if (nearConvoy) continue;

        let nearParked = false;
        for (let p = 0; p < this.parkedSlots.length; p++) {
          const ps = this.parkedSlots[p];
          if (ps.placed && Math.hypot(ps.x - candX, ps.z - candZ) < 9) {
            nearParked = true;
            break;
          }
        }
        const candLatToPlayer = Math.abs(dx * pf.rightX + dz * pf.rightZ);
        const sameLanePenalty =
          travelDotFwd > 0.5 && ahead < 120 && getTravelLaneCenters(dr.road).length >= 2 && candLatToPlayer < 2.2
            ? 160
            : 0;
        const crowdPenalty = nearParked ? 90 : 0;
        const score =
          Math.abs(ahead - desiredAhead) +
          lateral * 0.55 +
          alignmentPenalty +
          flowPenalty +
          sameLanePenalty +
          crowdPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestRoadIdx = rIdx;
          bestDist = d;
          bestDir = candDir;
        }
      }
    }

    if (bestScore === Infinity) {
      car.hasPose = false;
      car.group.visible = false;
      car.turnArc = undefined;
      car.blockedSec = 0;
      car.avoidLat = 0;
      return;
    }

    car.roadIdx = bestRoadIdx;
    car.dist = bestDist;
    car.dir = bestDir;
    car.turnArc = undefined;
    car.hasPose = false;
    car.blockedSec = 0;
    car.avoidLat = 0;
    const dr = this.drivableRoads[bestRoadIdx];
    const sInit = dr ? sampleRoad(dr, bestDist, _roadSample) : undefined;
    const actualSameDir = sInit ? (sInit.tx * bestDir) * fwdX + (sInit.tz * bestDir) * fwdZ >= 0.2 : isSameDir;
    const isHighway = dr?.road.highway === 'motorway' || dr?.road.highway === 'trunk';
    const speedKmh = isHighway
      ? actualSameDir
        ? 54
        : 60
      : dr?.road.maxspeed && dr.road.maxspeed > 40
        ? 38
        : 28;
    const flowMul = actualSameDir && !isHighway ? 0.95 : 1.0;
    car.baseSpeed = (car.isSemi ? 0.85 : 1.0) * flowMul * (speedKmh / 3.6);
    car.currentSpeed = car.baseSpeed;
  }

  /**
   * Finds a connected road segment (via endpoint link OR nearby T-junction / OSM way split within 14m)
   * while strictly enforcing `road.oneway` and refusing turns that pull across the player's approaching corridor.
   */
  private findRoadContinuation(
    car: MovingVehicle,
    poseX: number,
    poseZ: number,
    poseTx: number,
    poseTz: number,
    pf: PlayerFrame,
    atEnd: boolean,
    dr: DrivableRoad,
    time: number,
    k: number,
    mustAvoidDespawn: boolean,
  ): { roadIdx: number; dist: number; dir: 1 | -1; blockedByPlayer?: false } | { blockedByPlayer: true } | undefined {
    const endPt = dr.road.points[atEnd ? dr.road.points.length - 1 : 0];
    const rawLinks = this.endpointLinks.get(ptKey(endPt));
    let sawPlayerBlockedLegalTurn = false;

    const isCandidateSafe = (
      nextRoadIdx: number,
      nextDr: DrivableRoad,
      nextDist: number,
      nextDir: 1 | -1,
    ): boolean => {
      const arc = buildTurnArc(poseX, poseZ, poseTx, poseTz, nextRoadIdx, nextDr, nextDist, nextDir, car);
      if (wouldTurnArcCrossPlayer(arc, nextDr, car, pf)) {
        sawPlayerBlockedLegalTurn = true;
        return false;
      }
      return true;
    };

    // Pass 1: exact endpoint links (strictly obeying oneway; prefer flow-aligned & player-safe)
    if (rawLinks) {
      for (const enforceFlow of mustAvoidDespawn ? [true, false] : [true]) {
        const candidates: Array<{ roadIdx: number; dist: number; dir: 1 | -1; wide: boolean }> = [];
        for (let li = 0; li < rawLinks.length; li++) {
          const l = rawLinks[li];
          if (l.roadIdx === car.roadIdx) continue;
          const nextDr = this.drivableRoads[l.roadIdx];
          if (!nextDr) continue;
          const dirSign: 1 | -1 = l.atEnd ? -1 : 1;
          // Strictly enforce oneway direction
          if (!isDirLegalOnRoad(nextDr.road, dirSign)) continue;
          const entry = sampleRoad(nextDr, l.atEnd ? nextDr.totalLen : 0, _roadSample2);
          const dotTurn = entry.tx * dirSign * poseTx + entry.tz * dirSign * poseTz;
          if (dotTurn <= -0.45) continue;
          const dotFwd = entry.tx * dirSign * pf.fwdX + entry.tz * dirSign * pf.fwdZ;
          const isOnewayNext = nextDr.road.oneway === 1 || nextDr.road.oneway === -1;
          const flowOk =
            !enforceFlow ||
            isOnewayNext ||
            (car.flow === 'same_dir' ? dotFwd >= -0.25 : dotFwd <= 0.25);
          if (!flowOk) continue;
          const inset = Math.min(nextDr.totalLen * 0.22, 5.5);
          const nextDist = l.atEnd ? nextDr.totalLen - inset : inset;
          if (!isCandidateSafe(l.roadIdx, nextDr, nextDist, dirSign)) continue;
          candidates.push({ roadIdx: l.roadIdx, dist: nextDist, dir: dirSign, wide: nextDr.road.widthM >= 6.4 });
        }
        if (candidates.length > 0) {
          const pool = car.isSemi ? candidates.filter(c => c.wide) : candidates;
          const pickList = pool.length > 0 ? pool : candidates;
          const targetPick = Math.floor(time * 7 + car.roadIdx + k) % pickList.length;
          return pickList[targetPick];
        }
      }
    }

    // Pass 2: T-junction / mid-segment / nearby road continuation within 6.5m (strictly obeying oneway)
    let bestScore = Infinity;
    let bestResult: { roadIdx: number; dist: number; dir: 1 | -1 } | undefined;
    for (let rIdx = 0; rIdx < this.drivableRoads.length; rIdx++) {
      if (rIdx === car.roadIdx) continue;
      const candDr = this.drivableRoads[rIdx];
      for (let si = 0; si < candDr.segs.length; si++) {
        const seg = candDr.segs[si];
        const t = THREE.MathUtils.clamp(
          ((poseX - seg.ax) * seg.dx + (poseZ - seg.az) * seg.dz) / Math.max(seg.len * seg.len, 0.001),
          0,
          1,
        );
        const cx = seg.ax + seg.dx * t;
        const cz = seg.az + seg.dz * t;
        const d = Math.hypot(poseX - cx, poseZ - cz);
        if (d > 6.5) continue;
        const along = seg.startDist + t * seg.len;
        const rawDot = seg.tx * poseTx + seg.tz * poseTz;
        const dirSign = legalRoadDir(candDr.road, rawDot >= 0 ? 1 : -1);
        const alignedDot = (seg.tx * dirSign) * poseTx + (seg.tz * dirSign) * poseTz;
        // Reject sharp turns or wrong-way jumps across medians
        if (alignedDot < 0.05) continue;
        const remain = dirSign > 0 ? candDr.totalLen - along : along;
        if (remain < 8) continue;
        const targetAlong = THREE.MathUtils.clamp(along + dirSign * 4.5, 2, candDr.totalLen - 2);
        if (!isCandidateSafe(rIdx, candDr, targetAlong, dirSign)) continue;
        const semiNarrowPenalty = car.isSemi && candDr.road.widthM < 6.4 ? 12 : 0;
        const score = d + (1 - Math.max(0, alignedDot)) * 7.5 + semiNarrowPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestResult = { roadIdx: rIdx, dist: targetAlong, dir: dirSign };
        }
      }
    }
    if (bestResult) return bestResult;
    if (sawPlayerBlockedLegalTurn) return { blockedByPlayer: true };
    return undefined;
  }

  /**
   * Re-anchors an active visible vehicle onto the closest matching road in a refreshed OsmMapSnapshot
   * without snapping its world position or hiding it, while strictly enforcing `road.oneway`.
   */
  private reanchorVehicleOnSnapshot(car: MovingVehicle): boolean {
    let bestScore = Infinity;
    let bestRoadIdx = -1;
    let bestDist = 0;
    let bestDir: 1 | -1 = 1;

    for (let rIdx = 0; rIdx < this.drivableRoads.length; rIdx++) {
      const dr = this.drivableRoads[rIdx];
      const laneOff = getTravelRightOffset(dr, car);
      for (let si = 0; si < dr.segs.length; si++) {
        const seg = dr.segs[si];
        const t = THREE.MathUtils.clamp(
          ((car.worldX - seg.ax) * seg.dx + (car.worldZ - seg.az) * seg.dz) / Math.max(seg.len * seg.len, 0.001),
          0,
          1,
        );
        const rawDot = seg.tx * car.poseTx + seg.tz * car.poseTz;
        const dirSign = legalRoadDir(dr.road, rawDot >= 0 ? 1 : -1);
        const alignedDot = (seg.tx * dirSign) * car.poseTx + (seg.tz * dirSign) * car.poseTz;
        if (alignedDot < 0.35) continue;
        const cx = seg.ax + seg.dx * t + seg.nx * dirSign * laneOff;
        const cz = seg.az + seg.dz * t + seg.nz * dirSign * laneOff;
        const d = Math.hypot(car.worldX - cx, car.worldZ - cz);
        if (d > 7.5) continue;
        const score = d + (1 - alignedDot) * 8;
        if (score < bestScore) {
          bestScore = score;
          bestRoadIdx = rIdx;
          bestDist = seg.startDist + t * seg.len;
          bestDir = dirSign;
        }
      }
    }

    if (bestRoadIdx < 0) return false;
    car.roadIdx = bestRoadIdx;
    car.dist = bestDist;
    car.dir = bestDir;
    car.turnArc = undefined;
    return true;
  }

  /**
   * Full-footprint (front bumper + center + rear trailer) intersection & corridor yield check.
   * Smoothly halts crossing, turning, or approaching-junction vehicles outside the player's lane
   * until the player has passed, without blocking oncoming traffic in separate parallel lanes.
   */
  private shouldYieldForPlayer(
    car: MovingVehicle,
    poseX: number,
    poseZ: number,
    poseTx: number,
    poseTz: number,
    dr: DrivableRoad | undefined,
    pf: PlayerFrame,
  ): boolean {
    const rx = poseX - pf.px;
    const rz = poseZ - pf.pz;
    const cAlong = rx * pf.fwdX + rz * pf.fwdZ;
    const cLat = rx * pf.rightX + rz * pf.rightZ;
    if (Math.abs(cAlong) > 85 && Math.abs(cLat) > 48) return false;

    const carAlign = poseTx * pf.fwdX + poseTz * pf.fwdZ;
    const carLatVel = poseTx * pf.rightX + poseTz * pf.rightZ;

    // 1. Same-direction traffic immediately behind player in same lane: brake instead of rear-ending player
    if (
      carAlign > 0.72 &&
      Math.abs(cLat) < PLAYER_CORRIDOR_HALF_W + car.halfWidth * 0.5 &&
      cAlong < 0 &&
      cAlong + car.halfLength > -15
    ) {
      return true;
    }

    // 2. Parallel oncoming/same-dir traffic cleanly outside player's lane passes unobstructed
    const isCrossingOrTurning = Math.abs(carAlign) < 0.78 || Boolean(car.turnArc);
    if (!isCrossingOrTurning) {
      // Only guard if approaching an intersection near the player's corridor from a curving/merging lane
      return false;
    }

    const headingTowardCorridor =
      (cLat > 0.4 && carLatVel < -0.1) || (cLat < -0.4 && carLatVel > 0.1);
    const currentlyInCorridor = footprintHitsPlayerCorridor(
      poseX,
      poseZ,
      poseTx,
      poseTz,
      car.halfLength,
      car.halfWidth,
      pf,
      -12,
      58,
      0.25,
    );

    // 3. Approaching the player's corridor from either side: yield smoothly BEFORE front bumper enters lane
    if (headingTowardCorridor) {
      const stopLookahead = (car.isSemi ? 16 : 10) + car.currentSpeed * 1.15;
      for (let pi = 0; pi < PROBE_FRACS.length; pi++) {
        const probeD = stopLookahead * PROBE_FRACS[pi];
        if (
          footprintHitsPlayerCorridor(
            poseX + poseTx * probeD,
            poseZ + poseTz * probeD,
            poseTx,
            poseTz,
            car.halfLength,
            car.halfWidth,
            pf,
            -12,
            60,
            0.85,
          )
        ) {
          return true;
        }
      }
    }

    // 4. Active turnArc: stop BEFORE the turn swings cab or 17m rear trailer into player's lane
    if (car.turnArc && !currentlyInCorridor) {
      const remStart = car.turnArc.t;
      for (let i = 1; i <= 4; i++) {
        const tt = Math.min(1, remStart + ((1 - remStart) * i) / 4);
        const ev = evalCubicBezier(car.turnArc, tt, _bezierSample2);
        if (
          footprintHitsPlayerCorridor(
            ev.x,
            ev.z,
            ev.tx,
            ev.tz,
            car.halfLength,
            car.halfWidth,
            pf,
            -12,
            56,
            0.75,
          )
        ) {
          return true;
        }
      }
    }

    // 5. Side-street junction approach: stop before stop line if junction sits in player's approaching path
    if (!car.turnArc && dr) {
      const remainDist = car.dir > 0 ? dr.totalLen - car.dist : car.dist;
      const junctionLook = (car.isSemi ? 22 : 14) + car.currentSpeed * 0.85;
      if (remainDist <= junctionLook) {
        const endS = sampleRoad(dr, car.dir > 0 ? dr.totalLen : 0, _roadSample2);
        const endRx = endS.x - pf.px;
        const endRz = endS.z - pf.pz;
        const endAlong = endRx * pf.fwdX + endRz * pf.fwdZ;
        const endLat = endRx * pf.rightX + endRz * pf.rightZ;
        if (
          endAlong >= -12 &&
          endAlong <= 60 &&
          Math.abs(endLat) <= PLAYER_CORRIDOR_HALF_W + car.halfWidth + 5.5 &&
          Math.abs(cLat) > PLAYER_CORRIDOR_HALF_W + 0.6
        ) {
          return true;
        }
      }
    }

    // 6. Close-range crossing emergency stop if still angled toward player's lane
    if (currentlyInCorridor && headingTowardCorridor && cAlong > -12 && cAlong < 30) {
      return true;
    }

    return false;
  }

  private tryPlaceParkedAhead(
    slot: ParkedVehicleSlot,
    slotIdx: number,
    mapData: ChristmasMapData,
    playerPos: THREE.Vector3,
    playerHeading: number,
    groundAt?: (x: number, z: number) => number,
    minAhead = 46,
    maxAhead = 185,
  ): boolean {
    const pf = makePlayerFrame(playerPos, playerHeading, _parkedPlayerFrame);
    const { fwdX, fwdZ } = pf;
    const desiredAhead = THREE.MathUtils.lerp(minAhead, maxAhead, ((slotIdx * 0.31) + 0.18) % 1);
    let bestScore = Infinity;
    let bestX = 0;
    let bestZ = 0;
    let bestYaw = 0;

    for (let rIdx = 0; rIdx < this.drivableRoads.length; rIdx++) {
      const dr = this.drivableRoads[rIdx];
      const hw = dr.road.highway ?? '';
      if (
        hw === 'motorway' ||
        hw === 'trunk' ||
        hw.endsWith('_link') ||
        (dr.road.oneway && getEffectiveLanes(dr.road) <= 1) ||
        dr.totalLen < 38
      ) {
        continue;
      }
      for (let d = 20; d < dr.totalLen - 16; d += 38) {
        const s = sampleRoad(dr, d, _roadSample);
        const curbOffset = Math.max(3.85, dr.road.widthM * 0.5 + 1.35);
        const px = s.x + s.nx * slot.side * curbOffset;
        const pz = s.z + s.nz * slot.side * curbOffset;
        const dx = px - playerPos.x;
        const dz = pz - playerPos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        if (ahead < minAhead || ahead > maxAhead) continue;
        if (Math.hypot(dx, dz) < 22) continue;
        if (mapData.clearance && !mapData.clearance.clear({ x: px, z: pz }, 1.45)) continue;
        if (footprintHitsPlayerCorridor(px, pz, s.tx, s.tz, 3.2, 1.3, pf, -14, 48, 0.8)) continue;

        let nearJunction = false;
        for (let j = 0; j < this.junctionPts.length; j++) {
          if (Math.hypot(this.junctionPts[j].x - px, this.junctionPts[j].z - pz) < 16) {
            nearJunction = true;
            break;
          }
        }
        if (nearJunction) continue;

        let nearOther = false;
        for (let o = 0; o < this.parkedSlots.length; o++) {
          const other = this.parkedSlots[o];
          if (other !== slot && other.placed && Math.hypot(other.x - px, other.z - pz) < 28) {
            nearOther = true;
            break;
          }
        }
        if (nearOther) continue;

        const lateral = Math.abs(dx * -fwdZ + dz * fwdX);
        const score = Math.abs(ahead - desiredAhead) + lateral * 0.45;
        if (score < bestScore) {
          bestScore = score;
          bestX = px;
          bestZ = pz;
          const faceDir = legalRoadDir(dr.road, slot.side);
          bestYaw = Math.atan2(s.tx * faceDir, s.tz * faceDir);
        }
      }
    }

    if (bestScore === Infinity) return false;
    slot.x = bestX;
    slot.z = bestZ;
    slot.placed = true;
    slot.group.position.set(bestX, groundAt?.(bestX, bestZ) ?? 0, bestZ);
    slot.group.rotation.y = bestYaw;
    slot.group.visible = true;
    return true;
  }

  private tryPlaceWalkerAhead(
    walker: SidewalkWalker,
    walkerIdx: number,
    mapData: ChristmasMapData,
    playerPos: THREE.Vector3,
    playerHeading: number,
    minAhead = 34,
    maxAhead = 148,
  ): boolean {
    const fwdX = Math.sin(playerHeading);
    const fwdZ = -Math.cos(playerHeading);
    const desiredAhead = THREE.MathUtils.lerp(minAhead, maxAhead, ((walkerIdx * 0.27) + 0.12) % 1);
    let bestScore = Infinity;
    let bestRoadIdx = 0;
    let bestDist = 0;
    let bestYaw = 0;

    for (let rIdx = 0; rIdx < this.drivableRoads.length; rIdx++) {
      const dr = this.drivableRoads[rIdx];
      const step = Math.max(18, Math.min(36, dr.totalLen * 0.25));
      for (let d = 6; d <= dr.totalLen - 6; d += step) {
        const s = sampleRoad(dr, d, _roadSample);
        const vergeOffset = dr.road.widthM * 0.5 + 1.95;
        const px = s.x + s.nx * walker.side * vergeOffset;
        const pz = s.z + s.nz * walker.side * vergeOffset;
        const dx = px - playerPos.x;
        const dz = pz - playerPos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        if (ahead < minAhead || ahead > maxAhead) continue;
        if (mapData.clearance && !mapData.clearance.clear({ x: px, z: pz }, 0.45)) continue;
        const lateral = Math.abs(dx * -fwdZ + dz * fwdX);
        const score = Math.abs(ahead - desiredAhead) + lateral * 0.5;
        if (score < bestScore) {
          bestScore = score;
          bestRoadIdx = rIdx;
          bestDist = d;
          bestYaw = Math.atan2(s.tx * walker.dir, s.tz * walker.dir);
        }
      }
    }

    if (bestScore === Infinity) return false;
    walker.roadIdx = bestRoadIdx;
    walker.dist = bestDist;
    walker.smoothYaw = bestYaw;
    walker.placed = true;
    walker.group.visible = true;
    return true;
  }

  private rebuild(
    snapshot: OsmMapSnapshot,
    mapData: ChristmasMapData,
    playerPos: THREE.Vector3,
    playerHeading: number,
    groundAt?: (x: number, z: number) => number,
  ): void {
    this.ensureFleetInitialized();
    this.ensureWalkersInitialized();

    // Compute exact coordinate-frame shift matching christmasDrive.ts when snapshot origin moves
    let shiftX = 0;
    let shiftZ = 0;
    const originUnchanged =
      this.builtOriginLat === snapshot.originLat && this.builtOriginLon === snapshot.originLon;
    if (
      this.builtOriginLat !== undefined &&
      this.builtOriginLon !== undefined &&
      !originUnchanged
    ) {
      const delta = geoDeltaMeters(snapshot.originLat, snapshot.originLon, this.builtOriginLat, this.builtOriginLon);
      shiftX = delta.x;
      shiftZ = delta.z;
    }
    if (this.hasBuiltOnce && originUnchanged && this.builtRoadsRef === snapshot.roads) {
      return;
    }
    this.builtOriginLat = snapshot.originLat;
    this.builtOriginLon = snapshot.originLon;
    this.builtRoadsRef = snapshot.roads;
    const isInitialBuild = !this.hasBuiltOnce;
    this.hasBuiltOnce = true;

    this.drivableRoads = [];
    this.endpointLinks.clear();
    this.junctionPts = [];

    const pointDegree = new Map<string, { deg: number; x: number; z: number }>();

    for (const road of snapshot.roads) {
      if (road.points.length < 2) continue;
      for (const p of road.points) {
        const k = ptKey(p);
        const existing = pointDegree.get(k);
        if (existing) {
          existing.deg += 1;
        } else {
          pointDegree.set(k, { deg: 1, x: p.x, z: p.z });
        }
      }
      const smoothed = smoothRoadPolyline(road.points);
      const segs: RoadSeg[] = [];
      let totalLen = 0;
      for (let i = 1; i < smoothed.length; i++) {
        const a = smoothed[i - 1];
        const b = smoothed[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.6) continue;
        const tx = dx / len;
        const tz = dz / len;
        segs.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          dx,
          dz,
          len,
          tx,
          tz,
          nx: -tz,
          nz: tx,
          startDist: totalLen,
        });
        totalLen += len;
      }
      if (totalLen >= 28 && segs.length > 0) {
        const idx = this.drivableRoads.length;
        this.drivableRoads.push({ road, segs, totalLen });
        const startK = ptKey(road.points[0]);
        const endK = ptKey(road.points[road.points.length - 1]);
        let startList = this.endpointLinks.get(startK);
        if (!startList) {
          startList = [];
          this.endpointLinks.set(startK, startList);
        }
        startList.push({ roadIdx: idx, atEnd: false });
        let endList = this.endpointLinks.get(endK);
        if (!endList) {
          endList = [];
          this.endpointLinks.set(endK, endList);
        }
        endList.push({ roadIdx: idx, atEnd: true });
      }
    }

    if (!this.drivableRoads.length) {
      this.movingLayer.visible = false;
      this.pedLayer.visible = false;
      return;
    }
    this.movingLayer.visible = true;
    this.pedLayer.visible = true;

    for (const entry of pointDegree.values()) {
      if (entry.deg >= 2) {
        this.junctionPts.push({ x: entry.x, z: entry.z });
      }
    }

    const fwdX = Math.sin(playerHeading);
    const fwdZ = -Math.cos(playerHeading);

    const rankedRoads = this.drivableRoads
      .map((dr, i) => ({
        i,
        ...closestDistanceAlongRoad(dr, playerPos),
        totalLen: dr.totalLen,
      }))
      .sort((a, b) => a.dist - b.dist || b.totalLen - a.totalLen);

    // 1. Preserve visible in-view moving vehicles seamlessly across snapshot refreshes; only place hidden/out-of-view ones
    for (let k = 0; k < this.movingFleet.length; k++) {
      const car = this.movingFleet[k];
      if (!isInitialBuild && car.hasPose && car.group.visible) {
        car.worldX += shiftX;
        car.worldZ += shiftZ;
        car.renderX += shiftX;
        car.renderZ += shiftZ;
        if (car.turnArc) {
          car.turnArc.p0x += shiftX;
          car.turnArc.p0z += shiftZ;
          car.turnArc.p1x += shiftX;
          car.turnArc.p1z += shiftZ;
          car.turnArc.p2x += shiftX;
          car.turnArc.p2z += shiftZ;
          car.turnArc.p3x += shiftX;
          car.turnArc.p3z += shiftZ;
        }
        const dx = car.worldX - playerPos.x;
        const dz = car.worldZ - playerPos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        const dist = Math.hypot(dx, dz);
        if (ahead > -30 && dist < 200) {
          // Stay visible and re-anchor onto closest matching road; if no road matches within 7.5m, recycle cleanly
          if (this.reanchorVehicleOnSnapshot(car)) {
            car.group.position.set(car.worldX, groundAt?.(car.worldX, car.worldZ) ?? car.group.position.y, car.worldZ);
            continue;
          }
          car.group.visible = false;
        }
      }
      const minAhead = isInitialBuild
        ? (car.flow === 'same_dir' ? 46 + (k % 3) * 28 : 84 + k * 28)
        : (car.flow === 'same_dir' ? 115 + (k % 3) * 24 : 138 + k * 18);
      const maxAhead = isInitialBuild
        ? (car.flow === 'same_dir' ? 120 + (k % 3) * 26 : 124 + k * 30)
        : (car.flow === 'same_dir' ? 195 : 225);
      this.placeTrafficAhead(car, k, playerPos, playerHeading, minAhead, maxAhead);
    }

    // 2. Preserve visible in-view parked vehicles; only place/recycle out-of-view parked slots
    for (let i = 0; i < this.parkedSlots.length; i++) {
      const ps = this.parkedSlots[i];
      if (!isInitialBuild && ps.placed && ps.group.visible) {
        ps.x += shiftX;
        ps.z += shiftZ;
        const dx = ps.x - playerPos.x;
        const dz = ps.z - playerPos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        const dist = Math.hypot(dx, dz);
        if (ahead > -28 && dist < 195) {
          ps.group.position.set(ps.x, groundAt?.(ps.x, ps.z) ?? ps.group.position.y, ps.z);
          continue;
        }
      }
      ps.placed = false;
      ps.group.visible = false;
      this.tryPlaceParkedAhead(
        ps,
        i,
        mapData,
        playerPos,
        playerHeading,
        groundAt,
        isInitialBuild ? 26 : 112,
        isInitialBuild ? 175 : 195,
      );
    }

    // 3. Place the 10 Street Reindeer (incl. Rudolf) & Elves strolling sidewalks
    this.walkers.forEach((walker, p) => {
      const rank = rankedRoads[p % rankedRoads.length];
      const dr = this.drivableRoads[rank.i];
      walker.roadIdx = rank.i;
      let placed = false;

      const candidateFracs =
        p < 2
          ? [THREE.MathUtils.clamp((rank.along + 24 + p * 18) / Math.max(dr.totalLen, 1), 0.14, 0.86), 0.35, 0.65]
          : [0.14 + ((p * 0.23) % 0.72), 0.28, 0.72, 0.5];

      for (const f of candidateFracs) {
        const testDist = THREE.MathUtils.clamp(dr.totalLen * f, 4, Math.max(5, dr.totalLen - 4));
        const sample = sampleRoad(dr, testDist, _roadSample);
        const vergeOffset = dr.road.widthM * 0.5 + 1.95;
        const pt = {
          x: sample.x + sample.nx * walker.side * vergeOffset,
          z: sample.z + sample.nz * walker.side * vergeOffset,
        };
        if (!mapData.clearance || mapData.clearance.clear(pt, 0.45)) {
          walker.dist = testDist;
          walker.smoothYaw = Math.atan2(sample.tx * walker.dir, sample.tz * walker.dir);
          placed = true;
          break;
        }
      }
      walker.placed = placed;
      walker.group.visible = placed;
    });
  }

  update(
    dt: number,
    time: number,
    snapshot: OsmMapSnapshot,
    mapData: ChristmasMapData,
    playerPos: THREE.Vector3,
    playerHeading: number,
    groundAt?: (x: number, z: number) => number,
    elevationVersion = 0,
    convoyPositions: ReadonlyArray<{ x: number; y: number; z: number; heading: number }> = [],
    sleighAlert = 0,
    playerSpeedMs = 0,
  ): void {
    const resolvedElev = groundAt ? elevationVersion : -1;
    if (this.builtSnapshotVersion !== snapshot.version) {
      this.builtSnapshotVersion = snapshot.version;
      this.builtElevVersion = resolvedElev;
      this.rebuild(snapshot, mapData, playerPos, playerHeading, groundAt);
    } else if (this.builtElevVersion !== resolvedElev) {
      this.builtElevVersion = resolvedElev;
      for (const ps of this.parkedSlots) {
        if (ps.placed) {
          ps.group.position.y = groundAt?.(ps.x, ps.z) ?? 0;
        }
      }
    }
    if (!this.enabled || !this.drivableRoads.length) return;

    const pf = makePlayerFrame(playerPos, playerHeading, this.frameScratch);
    const { fwdX: fwdPlayerX, fwdZ: fwdPlayerZ } = pf;

    for (let k = 0; k < this.movingFleet.length; k++) {
      const car = this.movingFleet[k];
      if (!car.hasPose && !car.group.visible) {
        car.blockedSec += dt;
        if (car.blockedSec < 0.7) continue;
        car.blockedSec = 0;
        this.placeTrafficAhead(
          car,
          k,
          playerPos,
          playerHeading,
          car.flow === 'same_dir' ? 92 : 115,
          car.flow === 'same_dir' ? 195 : 225,
          convoyPositions,
        );
        if (!car.hasPose) continue;
      }
      let dr = this.drivableRoads[car.roadIdx];
      if (!dr) {
        car.hasPose = false;
        car.group.visible = false;
        continue;
      }

      let poseX = car.worldX;
      let poseZ = car.worldZ;
      let poseTx = car.poseTx;
      let poseTz = car.poseTz;

      if (!car.hasPose) {
        car.dir = legalRoadDir(dr.road, car.dir);
        const initSample = sampleRoad(dr, car.dist, _roadSample);
        const initOff = getTravelRightOffset(dr, car);
        poseX = initSample.x + initSample.nx * car.dir * initOff;
        poseZ = initSample.z + initSample.nz * car.dir * initOff;
        poseTx = initSample.tx * car.dir;
        poseTz = initSample.tz * car.dir;
        car.worldX = poseX;
        car.worldZ = poseZ;
        car.renderX = poseX;
        car.renderZ = poseZ;
        car.poseTx = poseTx;
        car.poseTz = poseTz;
        car.smoothYaw = Math.atan2(poseTx, poseTz);
        car.hasPose = true;
      } else if (car.turnArc) {
        const ev = evalCubicBezier(car.turnArc, car.turnArc.t, _bezierSample);
        poseX = ev.x;
        poseZ = ev.z;
        poseTx = ev.tx;
        poseTz = ev.tz;
      } else {
        car.dir = legalRoadDir(dr.road, car.dir);
        const curSample = sampleRoad(dr, car.dist, _roadSample);
        const laneOffset = getTravelRightOffset(dr, car);
        poseX = curSample.x + curSample.nx * car.dir * laneOffset;
        poseZ = curSample.z + curSample.nz * car.dir * laneOffset;
        poseTx = curSample.tx * car.dir;
        poseTz = curSample.tz * car.dir;
      }

      const dPlayer = Math.hypot(poseX - playerPos.x, poseZ - playerPos.z);
      const aheadPlayer = (poseX - playerPos.x) * fwdPlayerX + (poseZ - playerPos.z) * fwdPlayerZ;

      // ONLY recycle a vehicle once it is cleanly behind the camera or deep out in the fog (or deadlocked)
      const outOfView =
        aheadPlayer < -32 ||
        dPlayer > 205 ||
        (car.blockedSec > 3.5 && (aheadPlayer < -10 || dPlayer > 32));
      if (outOfView) {
        const minSpawn = car.flow === 'same_dir' ? 115 : 138;
        const maxSpawn = car.flow === 'same_dir' ? 205 : 225;
        this.placeTrafficAhead(car, k, playerPos, playerHeading, minSpawn, maxSpawn, convoyPositions);
        if (!car.hasPose) continue;
        dr = this.drivableRoads[car.roadIdx];
        const s = sampleRoad(dr, car.dist, _roadSample);
        const off = getTravelRightOffset(dr, car);
        poseX = s.x + s.nx * car.dir * off;
        poseZ = s.z + s.nz * car.dir * off;
        poseTx = s.tx * car.dir;
        poseTz = s.tz * car.dir;
        car.worldX = poseX;
        car.worldZ = poseZ;
        car.renderX = poseX;
        car.renderZ = poseZ;
        car.poseTx = poseTx;
        car.poseTz = poseTz;
        car.smoothYaw = Math.atan2(poseTx, poseTz);
        car.hasPose = true;
      }

      // Full-OBB direction-aware pairwise spacing + convoy separation + full-footprint player corridor yield
      let shouldYieldTraffic = false;
      const stopDist = (car.isSemi ? 15 : 8) + car.currentSpeed * 1.35;
      const checkObstacle = (
        bx: number,
        bz: number,
        btx: number,
        btz: number,
        bHalfLen: number,
        bHalfWid: number,
        bSpeed: number,
      ): boolean => {
        const dx = bx - poseX;
        const dz = bz - poseZ;
        const sep = Math.hypot(dx, dz);
        if (sep > car.halfLength + bHalfLen + stopDist + 10) return false;
        const dirDot = poseTx * btx + poseTz * btz;
        const latSep = Math.abs(dx * -poseTz + dz * poseTx);
        const fwdDot = sep > 0.01 ? (dx * poseTx + dz * poseTz) / sep : 1;

        if (dirDot > 0.45) {
          if (latSep > car.halfWidth + bHalfWid + 0.9) return false;
          if (fwdDot > 0.15 && sep < car.halfLength + bHalfLen + stopDist) {
            return obbOverlap(
              poseX + poseTx * stopDist * 0.5,
              poseZ + poseTz * stopDist * 0.5,
              poseTx,
              poseTz,
              car.halfLength,
              car.halfWidth,
              bx,
              bz,
              btx,
              btz,
              bHalfLen,
              bHalfWid,
              stopDist * 0.5 + 1.8,
              0.45,
            );
          }
          return false;
        }

        if (Math.abs(dirDot) <= 0.45) {
          for (let pi = 0; pi < PROBE_FRACS.length; pi++) {
            const frac = PROBE_FRACS[pi];
            const pDist = stopDist * frac;
            const oDist = bSpeed * 0.6 * frac;
            if (
              obbOverlap(
                poseX + poseTx * pDist,
                poseZ + poseTz * pDist,
                poseTx,
                poseTz,
                car.halfLength,
                car.halfWidth,
                bx + btx * oDist,
                bz + btz * oDist,
                btx,
                btz,
                bHalfLen,
                bHalfWid,
                1.4,
                0.5,
              )
            ) {
              return true;
            }
          }
          return false;
        }

        // Opposite traffic yields if head-on in same lateral path
        const oppLook = car.isSemi ? 12 : 7;
        if (latSep <= car.halfWidth + bHalfWid + 0.45 && fwdDot > 0.35) {
          return obbOverlap(
            poseX + poseTx * (oppLook * 0.5),
            poseZ + poseTz * (oppLook * 0.5),
            poseTx,
            poseTz,
            car.halfLength,
            car.halfWidth,
            bx,
            bz,
            btx,
            btz,
            bHalfLen,
            bHalfWid,
            oppLook * 0.5,
            0.3,
          );
        }
        return false;
      };

      for (let m = 0; m < this.movingFleet.length; m++) {
        if (m === k) continue;
        const other = this.movingFleet[m];
        if (!other.hasPose) continue;
        if (
          checkObstacle(
            other.renderX,
            other.renderZ,
            other.poseTx,
            other.poseTz,
            other.halfLength,
            other.halfWidth,
            other.currentSpeed,
          )
        ) {
          shouldYieldTraffic = true;
          break;
        }
      }
      if (!shouldYieldTraffic) {
        for (let c = 0; c < convoyPositions.length; c++) {
          const cv = convoyPositions[c];
          const cvTx = Math.sin(cv.heading);
          const cvTz = -Math.cos(cv.heading);
          if (checkObstacle(cv.x, cv.z, cvTx, cvTz, 7.6, 1.52, 15)) {
            shouldYieldTraffic = true;
            break;
          }
        }
      }

      let yieldForPlayer = this.shouldYieldForPlayer(car, poseX, poseZ, poseTx, poseTz, dr, pf);

      const relRx = poseX - pf.px;
      const relRz = poseZ - pf.pz;
      const relAlong = relRx * pf.fwdX + relRz * pf.fwdZ;
      const relLat = relRx * pf.rightX + relRz * pf.rightZ;
      const relAlign = poseTx * pf.fwdX + poseTz * pf.fwdZ;
      const sameDirAheadInCorridor =
        relAlign > 0.65 &&
        relAlong > -(car.halfLength + 6) &&
        relAlong < 90 &&
        Math.abs(relLat) < PLAYER_CORRIDOR_HALF_W + car.halfWidth + 0.9;

      // On multi-lane roads, shift lane well ahead of an overtaking player if the adjacent lane is clear
      if (sameDirAheadInCorridor && relAlong > 18 && !car.turnArc && dr) {
        const laneCount = getTravelLaneCenters(dr.road).length;
        if (laneCount >= 2) {
          const candSlot = (car.laneSlot + 1) % laneCount;
          if (candSlot !== car.laneSlot) {
            const oldSlot = car.laneSlot;
            car.laneSlot = candSlot;
            const testOff = getTravelRightOffset(dr, car);
            const curS = sampleRoad(dr, car.dist, _roadSample);
            const testX = curS.x + curS.nx * car.dir * testOff;
            const testZ = curS.z + curS.nz * car.dir * testOff;
            let laneFree = true;
            for (let m = 0; m < this.movingFleet.length; m++) {
              if (m === k) continue;
              const other = this.movingFleet[m];
              if (other.hasPose && Math.hypot(other.renderX - testX, other.renderZ - testZ) < 28) {
                laneFree = false;
                break;
              }
            }
            if (!laneFree) car.laneSlot = oldSlot;
          }
        }
      }

      // Blocked vehicles stay cleanly stopped (never creep forward into the vehicle ahead!)
      car.blockedSec = shouldYieldTraffic && !yieldForPlayer ? car.blockedSec + dt : 0;
      let isBraking = yieldForPlayer || shouldYieldTraffic;
      let targetSpeed = yieldForPlayer || shouldYieldTraffic ? 0 : car.baseSpeed;
      if (sameDirAheadInCorridor && !yieldForPlayer && !shouldYieldTraffic) {
        targetSpeed = Math.max(targetSpeed, playerSpeedMs + 8.0);
        isBraking = false;
      }
      car.currentSpeed = THREE.MathUtils.damp(
        car.currentSpeed,
        targetSpeed,
        yieldForPlayer || shouldYieldTraffic ? 10.0 : sameDirAheadInCorridor ? 9.5 : 3.2,
        dt,
      );
      if ((yieldForPlayer || shouldYieldTraffic) && car.currentSpeed < 0.25) car.currentSpeed = 0;

      const prevX = poseX;
      const prevZ = poseZ;
      const prevTx = poseTx;
      const prevTz = poseTz;
      const prevDist = car.dist;
      const prevArcT = car.turnArc?.t;
      const prevInCloseBox = footprintHitsPlayerCorridor(
        prevX,
        prevZ,
        prevTx,
        prevTz,
        car.halfLength,
        car.halfWidth,
        pf,
        -11,
        38,
        0.35,
      );

      if (car.turnArc) {
        car.turnArc.t += (car.currentSpeed * dt) / Math.max(4, car.turnArc.durationDist);
        if (car.turnArc.t >= 1) {
          car.roadIdx = car.turnArc.nextRoadIdx;
          car.dist = car.turnArc.nextDist;
          car.dir = car.turnArc.nextDir;
          car.turnArc = undefined;
          dr = this.drivableRoads[car.roadIdx];
        } else {
          const ev = evalCubicBezier(car.turnArc, car.turnArc.t, _bezierSample);
          poseX = ev.x;
          poseZ = ev.z;
          poseTx = ev.tx;
          poseTz = ev.tz;
        }
      }

      if (!car.turnArc && dr) {
        car.dist += car.dir * car.currentSpeed * dt;
        const exitPad = Math.min(dr.totalLen * 0.12, 3.5);
        if (car.dist > dr.totalLen - exitPad || car.dist < exitPad) {
          const atEnd = car.dist > dr.totalLen * 0.5;
          const inView = aheadPlayer > -16 && dPlayer < 135;
          const cont = this.findRoadContinuation(
            car,
            poseX,
            poseZ,
            poseTx,
            poseTz,
            pf,
            atEnd,
            dr,
            time,
            k,
            inView,
          );
          if (cont && 'blockedByPlayer' in cont && cont.blockedByPlayer) {
            // A legal turn exists, but the player is approaching — hold smoothly before the junction!
            car.dist = atEnd ? dr.totalLen - exitPad : exitPad;
            car.currentSpeed = 0;
            yieldForPlayer = true;
            isBraking = true;
          } else if (cont && !('blockedByPlayer' in cont)) {
            const nextDr = this.drivableRoads[cont.roadIdx];
            car.turnArc = buildTurnArc(
              poseX,
              poseZ,
              poseTx,
              poseTz,
              cont.roadIdx,
              nextDr,
              cont.dist,
              cont.dir,
              car,
            );
          } else if (!inView) {
            this.placeTrafficAhead(
              car,
              k,
              playerPos,
              playerHeading,
              car.flow === 'same_dir' ? 115 : 138,
              car.flow === 'same_dir' ? 205 : 225,
              convoyPositions,
            );
            continue;
          } else {
            // Dead-end while visible: stop neatly at the road end instead of driving off-road!
            car.dist = atEnd ? dr.totalLen - exitPad : exitPad;
            car.currentSpeed = 0;
            yieldForPlayer = true;
            isBraking = true;
          }
        }
        if (!car.turnArc) {
          const nextSample = sampleRoad(dr, car.dist, _roadSample);
          const nextLaneOffset = getTravelRightOffset(dr, car);
          const targetX = nextSample.x + nextSample.nx * car.dir * nextLaneOffset;
          const targetZ = nextSample.z + nextSample.nz * car.dir * nextLaneOffset;
          // Smooth lateral correction if slightly offset after snapshot re-anchor
          const err = Math.hypot(targetX - poseX, targetZ - poseZ);
          if (err > 0.35 && err < 16) {
            const blend = 1 - Math.exp(-4.5 * dt);
            poseX = THREE.MathUtils.lerp(poseX, targetX, blend);
            poseZ = THREE.MathUtils.lerp(poseZ, targetZ, blend);
          } else {
            poseX = targetX;
            poseZ = targetZ;
          }
          poseTx = nextSample.tx * car.dir;
          poseTz = nextSample.tz * car.dir;
        }
      }

      // Predictive multi-point clearance guard (player corridor + car-vs-car / car-vs-convoy OBB rollback)
      const nextAlign = poseTx * pf.fwdX + poseTz * pf.fwdZ;
      const visAlign = Math.sin(car.smoothYaw) * pf.fwdX + Math.cos(car.smoothYaw) * pf.fwdZ;
      const nextAhead = (poseX - pf.px) * pf.fwdX + (poseZ - pf.pz) * pf.fwdZ;
      const isCrossingOrTurning =
        Math.abs(nextAlign) < 0.78 ||
        Boolean(car.turnArc) ||
        (car.isSemi && Math.abs(visAlign) < 0.78);
      const isTailgatingPlayer = nextAlign > 0.72 && nextAhead <= 2 && nextAhead > -(car.halfLength + 14);
      let rollback = false;
      if (!prevInCloseBox && (isCrossingOrTurning || isTailgatingPlayer)) {
        const nextEntersCloseBox =
          footprintHitsPlayerCorridor(
            poseX,
            poseZ,
            poseTx,
            poseTz,
            car.halfLength,
            car.halfWidth,
            pf,
            -11,
            38,
            0.35,
          ) ||
          (car.isSemi &&
            footprintHitsPlayerCorridor(
              poseX,
              poseZ,
              Math.sin(car.smoothYaw),
              Math.cos(car.smoothYaw),
              car.halfLength,
              car.halfWidth,
              pf,
              -11,
              38,
              0.35,
            ));
        if (nextEntersCloseBox) {
          rollback = true;
          yieldForPlayer = true;
        }
      }
      if (!rollback) {
        for (let m = 0; m < this.movingFleet.length && !rollback; m++) {
          if (m === k) continue;
          const other = this.movingFleet[m];
          if (!other.hasPose) continue;
          if (
            obbOverlap(
              poseX,
              poseZ,
              poseTx,
              poseTz,
              car.halfLength,
              car.halfWidth,
              other.renderX,
              other.renderZ,
              other.poseTx,
              other.poseTz,
              other.halfLength,
              other.halfWidth,
              1.1,
              0.35,
            )
          ) {
            const dirDot = poseTx * other.poseTx + poseTz * other.poseTz;
            const fwd = (other.renderX - poseX) * poseTx + (other.renderZ - poseZ) * poseTz;
            if (fwd > -1.0 || (dirDot <= 0.45 && k > m)) {
              rollback = true;
            }
          }
        }
        for (let c = 0; c < convoyPositions.length && !rollback; c++) {
          const cv = convoyPositions[c];
          const cvTx = Math.sin(cv.heading);
          const cvTz = -Math.cos(cv.heading);
          if (
            obbOverlap(
              poseX,
              poseZ,
              poseTx,
              poseTz,
              car.halfLength,
              car.halfWidth,
              cv.x,
              cv.z,
              cvTx,
              cvTz,
              7.6,
              1.52,
              1.1,
              0.35,
            )
          ) {
            const dirDot = poseTx * cvTx + poseTz * cvTz;
            const fwd = (cv.x - poseX) * poseTx + (cv.z - poseZ) * poseTz;
            if (fwd > -1.0 || dirDot <= 0.45) {
              rollback = true;
            }
          }
        }
      }
      if (rollback) {
        poseX = prevX;
        poseZ = prevZ;
        poseTx = prevTx;
        poseTz = prevTz;
        car.dist = prevDist;
        if (car.turnArc && prevArcT !== undefined) {
          car.turnArc.t = prevArcT;
        }
        car.currentSpeed = 0;
        isBraking = true;
      }

      car.wheelPhase += car.currentSpeed * 3.6 * dt;

      if (car.semiHandle && car.classicVisual.visible) {
        car.semiHandle.update(dt, car.wheelPhase, isBraking, 0.22, time);
      }
      if (car.cyberHandle && car.classicVisual.visible) {
        car.cyberHandle.update(car.wheelPhase, time);
      }
      if (car.roadsterHandle && car.classicVisual.visible) {
        car.roadsterHandle.updateWheels?.(car.wheelPhase);
      }

      car.groundGlow.visible = true;
      car.tailGlow.visible = true;
      car.tailGlow.material = isBraking ? this.tailGlowBrakeMat : this.tailGlowMat;
      car.group.visible = true;

      car.worldX = poseX;
      car.worldZ = poseZ;
      car.poseTx = poseTx;
      car.poseTz = poseTz;

      // Fail-safe player-corridor lateral clearance clamped strictly inside road asphalt width
      const finRx = poseX - pf.px;
      const finRz = poseZ - pf.pz;
      const finFwd = finRx * pf.fwdX + finRz * pf.fwdZ;
      const finLat = finRx * pf.rightX + finRz * pf.rightZ;
      const finAlign = poseTx * pf.fwdX + poseTz * pf.fwdZ;
      let desiredAvoidLat = 0;
      if (finFwd > -(car.halfLength + 14) && finFwd < car.halfLength + 48) {
        const minClearLat = 1.15 + car.halfWidth + 0.55;
        if (Math.abs(finLat) < minClearLat) {
          if (finAlign < -0.35) {
            const env = THREE.MathUtils.smoothstep(finFwd, -(car.halfLength + 10), -(car.halfLength + 2)) *
              (1 - THREE.MathUtils.smoothstep(finFwd, car.halfLength + 24, car.halfLength + 48));
            desiredAvoidLat = (-minClearLat - finLat) * env;
          } else if (finAlign > 0.35 && finFwd > -(car.halfLength + 14) && finFwd < car.halfLength + 26) {
            // Maintain full lateral clearance past the entire front cab (negative finFwd = beside cab!)
            const env = THREE.MathUtils.smoothstep(finFwd, -(car.halfLength + 14), -(car.halfLength + 5)) *
              (1 - THREE.MathUtils.smoothstep(finFwd, car.halfLength + 14, car.halfLength + 26));
            const sideSign = finLat < -0.5 ? -1 : 1;
            desiredAvoidLat = (sideSign * minClearLat - finLat) * env;
          }
        }
      }
      let maxAvoid = finAlign > 0.35 ? 1.65 : 1.35;
      if (dr && !car.turnArc) {
        const roadCenter = sampleRoad(dr, car.dist, _roadSample);
        const curLatFromCenter = (poseX - roadCenter.x) * roadCenter.nx + (poseZ - roadCenter.z) * roadCenter.nz;
        const projOnRoadNormal = pf.rightX * roadCenter.nx + pf.rightZ * roadCenter.nz;
        const edgeMarginFactor = finAlign > 0.35 ? 0.35 : 0.75;
        const maxCenterDist = Math.max(0.45, dr.road.widthM * 0.5 - car.halfWidth * edgeMarginFactor);
        if (Math.abs(projOnRoadNormal) > 0.15) {
          const sign = desiredAvoidLat >= 0 ? 1 : -1;
          const room =
            sign * projOnRoadNormal > 0
              ? maxCenterDist - curLatFromCenter
              : maxCenterDist + curLatFromCenter;
          maxAvoid = Math.min(maxAvoid, Math.max(0, room / Math.abs(projOnRoadNormal)));
        }
      }
      desiredAvoidLat = THREE.MathUtils.clamp(desiredAvoidLat, -maxAvoid, maxAvoid);
      if (Math.abs(desiredAvoidLat) > 0.01) {
        const candRenderX = poseX + pf.rightX * desiredAvoidLat;
        const candRenderZ = poseZ + pf.rightZ * desiredAvoidLat;
        for (let m = 0; m < this.movingFleet.length; m++) {
          if (m === k) continue;
          const other = this.movingFleet[m];
          if (!other.hasPose) continue;
          if (
            obbOverlap(
              candRenderX,
              candRenderZ,
              poseTx,
              poseTz,
              car.halfLength,
              car.halfWidth,
              other.renderX,
              other.renderZ,
              other.poseTx,
              other.poseTz,
              other.halfLength,
              other.halfWidth,
              0.8,
              0.3,
            )
          ) {
            desiredAvoidLat = 0;
            break;
          }
        }
        if (Math.abs(desiredAvoidLat) > 0.01) {
          for (let c = 0; c < convoyPositions.length; c++) {
            const cv = convoyPositions[c];
            if (
              obbOverlap(
                candRenderX,
                candRenderZ,
                poseTx,
                poseTz,
                car.halfLength,
                car.halfWidth,
                cv.x,
                cv.z,
                Math.sin(cv.heading),
                -Math.cos(cv.heading),
                7.6,
                1.52,
                0.8,
                0.3,
              )
            ) {
              desiredAvoidLat = 0;
              break;
            }
          }
        }
      }
      car.avoidLat = THREE.MathUtils.damp(car.avoidLat, desiredAvoidLat, 7.5, dt);
      const renderX = poseX + pf.rightX * car.avoidLat;
      const renderZ = poseZ + pf.rightZ * car.avoidLat;
      car.renderX = renderX;
      car.renderZ = renderZ;

      const wy = groundAt?.(renderX, renderZ) ?? 0;
      const hover = car.role === 'gift_sleigh' ? 0.08 * Math.sin(time * 3.1 + car.phase) : 0;
      const targetPitch =
        dPlayer < 150 && groundAt
          ? Math.atan2(
              groundAt(renderX + poseTx * 2.0, renderZ + poseTz * 2.0) -
                groundAt(renderX - poseTx * 2.0, renderZ - poseTz * 2.0),
              4.0
            )
          : 0;
      const targetYaw = Math.atan2(poseTx, poseTz);
      const prevYaw = car.smoothYaw;
      car.smoothYaw = dampAngle(car.smoothYaw, targetYaw, 6.2, dt);
      const yawDelta = Math.atan2(Math.sin(car.smoothYaw - prevYaw), Math.cos(car.smoothYaw - prevYaw));
      const targetRoll = THREE.MathUtils.clamp(-yawDelta * 2.2, -0.07, 0.07);
      car.smoothPitch = THREE.MathUtils.damp(car.smoothPitch, targetPitch, 5.5, dt);
      car.smoothRoll = THREE.MathUtils.damp(car.smoothRoll, targetRoll, 5.5, dt);

      if (car.trailerNode && car.glbVisual?.visible) {
        const yawRate = yawDelta / Math.max(dt, 0.016);
        const targetTrailer = THREE.MathUtils.clamp(-yawRate * 0.28, -0.34, 0.34);
        car.trailerAngle = THREE.MathUtils.damp(car.trailerAngle, targetTrailer, 5.0, dt);
        car.trailerNode.rotation.y = car.trailerAngle;
      }

      car.group.position.set(renderX, wy + hover, renderZ);
      car.group.rotation.order = 'YXZ';
      car.group.rotation.y = car.smoothYaw;
      car.group.rotation.x = -car.smoothPitch;
      car.group.rotation.z = car.smoothRoll;
    }

    // Periodically recycle parked vehicles ONLY once cleanly behind the camera or deep in fog
    this.recycleAccum += dt;
    if (this.recycleAccum >= 0.4) {
      this.recycleAccum = 0;
      for (let i = 0; i < this.parkedSlots.length; i++) {
        const ps = this.parkedSlots[i];
        const dx = ps.x - playerPos.x;
        const dz = ps.z - playerPos.z;
        const ahead = dx * fwdPlayerX + dz * fwdPlayerZ;
        const dist = Math.hypot(dx, dz);
        if (!ps.placed || ahead < -32 || dist > 195) {
          ps.placed = false;
          ps.group.visible = false;
          this.tryPlaceParkedAhead(ps, i, mapData, playerPos, playerHeading, groundAt, 112, 195);
        }
      }
    }

    for (let p = 0; p < this.walkers.length; p++) {
      const walker = this.walkers[p];
      let dr = this.drivableRoads[walker.roadIdx];
      if (!dr || !walker.placed) {
        if (!this.tryPlaceWalkerAhead(walker, p, mapData, playerPos, playerHeading, 46, 145)) {
          walker.group.visible = false;
          continue;
        }
        dr = this.drivableRoads[walker.roadIdx];
      }
      const cur = sampleRoad(dr, walker.dist, _roadSample);
      const vergeOffset = dr.road.widthM * 0.5 + 1.95;
      const wx = cur.x + cur.nx * walker.side * vergeOffset;
      const wz = cur.z + cur.nz * walker.side * vergeOffset;
      const dx = wx - playerPos.x;
      const dz = wz - playerPos.z;
      const dPlayer = Math.hypot(dx, dz);
      const ahead = dx * fwdPlayerX + dz * fwdPlayerZ;

      // Recycle walkers ahead once passed or far away
      if (ahead < -24 || dPlayer > 175) {
        walker.placed = false;
        if (!this.tryPlaceWalkerAhead(walker, p, mapData, playerPos, playerHeading, 46, 145)) {
          walker.group.visible = false;
          continue;
        }
        dr = this.drivableRoads[walker.roadIdx];
      }

      // Distance & behind-camera culling for walker updates
      if (dPlayer > 115 || ahead < -18) {
        walker.group.visible = false;
        continue;
      }
      walker.group.visible = true;

      const moveSpeed = dPlayer < 9 ? 0.2 : walker.speed;
      walker.dist += walker.dir * moveSpeed * dt;
      if (walker.dist >= dr.totalLen - 3 || walker.dist <= 3) {
        walker.dir = walker.dir === 1 ? -1 : 1;
        walker.dist = THREE.MathUtils.clamp(walker.dist, 3, dr.totalLen - 3);
      }

      const next = sampleRoad(dr, walker.dist, _roadSample);
      const px = next.x + next.nx * walker.side * vergeOffset;
      const pz = next.z + next.nz * walker.side * vergeOffset;
      const py = groundAt?.(px, pz) ?? 0;

      const targetYaw =
        dPlayer < 10
          ? Math.atan2(playerPos.x - px, playerPos.z - pz)
          : Math.atan2(next.tx * walker.dir, next.tz * walker.dir);
      walker.smoothYaw = dampAngle(walker.smoothYaw, targetYaw, 5.5, dt);

      walker.group.position.set(px, py, pz);
      walker.group.rotation.y = walker.smoothYaw;
      walker.animalHandle.update(dt, time, dPlayer < 14 ? Math.max(0.6, sleighAlert) : sleighAlert);
    }
  }

  /**
   * Computes a smooth left-lane FSD overtaking offset (and narrow-road hover lift safety net)
   * when passing a slower or stopped same-direction vehicle such as a Semi truck.
   */
  getPlayerOvertakePlan(
    playerPos: THREE.Vector3,
    playerHeading: number,
    roadWidthM = 7.0,
  ): { lateralShift: number; liftY: number } {
    if (!this.enabled || !this.drivableRoads.length) {
      this.overtakePlanOut.lateralShift = 0;
      this.overtakePlanOut.liftY = 0;
      return this.overtakePlanOut;
    }
    const pf = makePlayerFrame(playerPos, playerHeading, _overtakePlayerFrame);
    let desiredShift = 0;
    let emergencyLiftY = 0;

    let oncomingBlocksLeftPass = false;
    for (let m = 0; m < this.movingFleet.length; m++) {
      const other = this.movingFleet[m];
      if (!other.hasPose || !other.group.visible) continue;
      const oAlign = other.poseTx * pf.fwdX + other.poseTz * pf.fwdZ;
      if (oAlign >= -0.35) continue;
      const oAlong = (other.renderX - pf.px) * pf.fwdX + (other.renderZ - pf.pz) * pf.fwdZ;
      const oLat = (other.renderX - pf.px) * pf.rightX + (other.renderZ - pf.pz) * pf.rightZ;
      if (oAlong > -(other.halfLength + 12) && oAlong < other.halfLength + 40 && oLat < 0.8 && oLat > -4.5) {
        oncomingBlocksLeftPass = true;
        break;
      }
    }

    const maxLeftShift = Math.max(1.2, Math.min(3.1, roadWidthM * 0.5 - 0.65));

    for (let k = 0; k < this.movingFleet.length; k++) {
      const car = this.movingFleet[k];
      if (!car.hasPose || !car.group.visible) continue;
      const align = car.poseTx * pf.fwdX + car.poseTz * pf.fwdZ;
      if (align <= 0.55) continue;

      // Signed longitudinal offset of vehicle center along player forward axis (+ = ahead, - = cab/front passing)
      const relAlong = (car.renderX - pf.px) * pf.fwdX + (car.renderZ - pf.pz) * pf.fwdZ;
      if (relAlong < -(car.halfLength + 11) || relAlong > car.halfLength + 30) continue;

      const relLat = (car.renderX - pf.px) * pf.rightX + (car.renderZ - pf.pz) * pf.rightZ;
      const reqClearance = 1.15 + car.halfWidth + 0.55;
      if (Math.abs(relLat) >= reqClearance + 0.6) continue;

      const env =
        THREE.MathUtils.smoothstep(relAlong, -(car.halfLength + 11), -(car.halfLength + 4)) *
        (1 - THREE.MathUtils.smoothstep(relAlong, car.halfLength + 14, car.halfLength + 30));
      if (env <= 0.001) continue;

      // Target negative (left-lane) lateral offset for the player vehicle so there is clean separation around trailer & cab
      const neededPlayerLat = relLat - reqClearance;
      if (neededPlayerLat < 0) {
        const clampedLeft = oncomingBlocksLeftPass
          ? Math.max(-1.05, neededPlayerLat * env)
          : Math.max(-maxLeftShift, neededPlayerLat * env);
        desiredShift = Math.min(desiredShift, clampedLeft);
      }

      // Narrow-road or oncoming-blocked safety net: lift sleigh over cab height instead of clipping through it
      const resultingGap = Math.abs(relLat - desiredShift);
      const hardMinGap = 1.05 + car.halfWidth;
      if (resultingGap < hardMinGap && relAlong > -(car.halfLength + 4.5) && relAlong < car.halfLength + 7.5) {
        const closeEnv =
          THREE.MathUtils.smoothstep(relAlong, -(car.halfLength + 4.5), -(car.halfLength + 1.5)) *
          (1 - THREE.MathUtils.smoothstep(relAlong, car.halfLength + 3.5, car.halfLength + 7.5));
        const targetLift = car.isSemi ? 4.4 : 2.5;
        emergencyLiftY = Math.max(emergencyLiftY, targetLift * closeEnv);
      }
    }

    this.overtakePlanOut.lateralShift = desiredShift;
    this.overtakePlanOut.liftY = emergencyLiftY;
    return this.overtakePlanOut;
  }

  dispose(): void {
    this.movingLayer.clear();
    this.parkedLayer.clear();
    this.pedLayer.clear();

    for (const car of this.movingFleet) {
      if (car.glbVisual) car.glbVisual.userData.disposed = true;
      disposeObjectTree(car.group);
    }
    this.movingFleet.length = 0;

    for (const ps of this.parkedSlots) {
      if (ps.glbVisual) ps.glbVisual.userData.disposed = true;
      disposeObjectTree(ps.group);
    }
    for (const tpl of this.parkedTemplates) disposeObjectTree(tpl);
    this.parkedTemplates.length = 0;
    this.parkedSlots.length = 0;

    for (const w of this.walkers) disposeObjectTree(w.group);
    this.walkers.length = 0;

    this.beamPlaneGeo.dispose();
    this.tailGlowPlaneGeo.dispose();
    this.semiTailGlowPlaneGeo.dispose();
    this.aoPlaneGeo.dispose();
    this.semiAoPlaneGeo.dispose();
    this.sleighBodyGeo.dispose();
    this.sleighRunnerGeo.dispose();
    this.sleighPostGeo.dispose();
    this.giftBoxGeo.dispose();
    this.sleighLampGeo.dispose();
    this.sleighRedMat.dispose();
    this.sleighGoldMat.dispose();
    this.sleighLampMat.dispose();
    this.sleighTailMat.dispose();
    this.giftMats.forEach(m => m.dispose());
    this.beamMat.dispose();
    this.tailGlowMat.dispose();
    this.tailGlowBrakeMat.dispose();
    this.aoShadowMat.dispose();
  }
}
