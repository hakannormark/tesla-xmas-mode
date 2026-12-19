import { streetAtCar } from '../three/mappedRoads';
import { isConstrainedGpu } from './deviceProfile';
import districtRaw from './defaultDemo.json';
import type {
  OsmBiome,
  OsmBuilding,
  OsmBuildingKind,
  OsmForestPatch,
  OsmMapSnapshot,
  OsmPoi,
  OsmPoint2D,
  OsmRoadRibbon,
  OsmWaterFeature,
  OsmWorldState,
} from './osmWorld';
import type { TelemetryFrame } from './telemetry';

interface RawDemoRoad {
  name: string | null;
  points: number[][];
  width: number;
  highway?: string;
  maxspeed?: number;
  oneway?: -1 | 0 | 1;
  lanes?: number;
  tunnel?: boolean;
}

interface RawDemoBuilding {
  ring: number[][];
  height: number;
  kind?: OsmBuildingKind;
  name?: string;
  levels?: number;
  roofShape?: string;
  tesla?: boolean;
}

interface RawDemoWater {
  points: number[][];
  isPolygon: boolean;
  width: number;
  name?: string;
}

interface RawDemoData {
  source: string;
  origin: number[];
  path: number[][];
  roads: RawDemoRoad[];
  buildings: RawDemoBuilding[];
  waters?: RawDemoWater[];
  forests?: number[][];
  pois?: OsmPoi[];
  trafficSignals?: number[][];
  crossings?: number[][];
  trees?: number[][];
  streetLamps?: number[][];
}

const district = districtRaw as RawDemoData;
const masterOriginLat = district.origin[0];
const masterOriginLon = district.origin[1];
const masterCosLat = Math.cos((masterOriginLat * Math.PI) / 180);

const points = (coordinates: number[][]): OsmPoint2D[] =>
  coordinates.map(([x, z]) => ({ x, z }));

const path: OsmPoint2D[] = points(district.path);

// Precompute master-coordinate geometry & bounding centers for fast sliding-window extraction
interface IndexedBuilding {
  cx: number;
  cz: number;
  widthM: number;
  depthM: number;
  areaM2: number;
  ring: OsmPoint2D[];
  heightM: number;
  kind: OsmBuildingKind;
  name: string | null;
  levels?: number;
  roofShape?: string;
  tesla?: boolean;
}

const indexedBuildings: IndexedBuilding[] = district.buildings.map((b) => {
  const ring = points(b.ring);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sumX = 0;
  let sumZ = 0;
  for (const p of ring) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    sumX += p.x;
    sumZ += p.z;
  }
  const widthM = Math.max(3, maxX - minX);
  const depthM = Math.max(3, maxZ - minZ);
  const areaM2 = widthM * depthM;
  return {
    cx: sumX / Math.max(1, ring.length),
    cz: sumZ / Math.max(1, ring.length),
    widthM,
    depthM,
    areaM2,
    ring,
    heightM: b.height,
    kind: b.kind ?? (areaM2 >= 290 ? 'large_building' : areaM2 >= 115 ? 'medium_house' : 'small_cottage'),
    name: b.name ?? null,
    levels: b.levels,
    roofShape: b.roofShape,
    tesla: b.tesla,
  };
});

interface IndexedRoad {
  raw: RawDemoRoad;
  pts: OsmPoint2D[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isMajor: boolean;
}

const indexedRoads: IndexedRoad[] = district.roads.map((r) => {
  const pts = points(r.points);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const hw = r.highway ?? (r.width >= 7 ? 'secondary' : 'residential');
  const isMajor =
    r.width >= 7 || hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary';
  return { raw: r, pts, minX, maxX, minZ, maxZ, isMajor };
});

interface IndexedWater {
  raw: RawDemoWater;
  pts: OsmPoint2D[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const indexedWaters: IndexedWater[] = (district.waters ?? []).map((w) => {
  const pts = points(w.points);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { raw: w, pts, minX, maxX, minZ, maxZ };
});

const indexedForests: OsmForestPatch[] = (district.forests ?? []).map(([centerX, centerZ, radiusM, density]) => ({
  centerX,
  centerZ,
  radiusM,
  density,
}));

const indexedPois: OsmPoi[] = district.pois ?? [];
const indexedSignals: OsmPoint2D[] = points(district.trafficSignals ?? []);
const indexedCrossings: OsmPoint2D[] = points(district.crossings ?? []);
const indexedTrees: OsmPoint2D[] = points(district.trees ?? []);
const indexedLamps: OsmPoint2D[] = points(district.streetLamps ?? []);

// Compute overall corridor geo bounds for districtAtFix()
let pathMinX = Infinity;
let pathMaxX = -Infinity;
let pathMinZ = Infinity;
let pathMaxZ = -Infinity;
for (const p of path) {
  if (p.x < pathMinX) pathMinX = p.x;
  if (p.x > pathMaxX) pathMaxX = p.x;
  if (p.z < pathMinZ) pathMinZ = p.z;
  if (p.z > pathMaxZ) pathMaxZ = p.z;
}

const latMin = masterOriginLat - (pathMaxZ + 450) / 110540;
const latMax = masterOriginLat - (pathMinZ - 450) / 110540;
const lonMin = masterOriginLon + (pathMinX - 450) / (111320 * masterCosLat);
const lonMax = masterOriginLon + (pathMaxX + 450) / (111320 * masterCosLat);

const MAX_WINDOW_BUILDINGS = isConstrainedGpu() ? 52 : 92;

export function buildWindowSnapshot(centerX: number, centerZ: number, version: number): OsmWorldState {
  const winLat = masterOriginLat - centerZ / 110540;
  const winLon = masterOriginLon + centerX / (111320 * masterCosLat);
  const cosScale = Math.cos((winLat * Math.PI) / 180) / masterCosLat;

  const shiftPt = (x: number, z: number): OsmPoint2D => ({
    x: (x - centerX) * cosScale,
    z: z - centerZ,
  });

  // 1. Roads within 440m
  const roadRadius = 440;
  const roadRadiusSq = roadRadius * roadRadius;
  const roads: OsmRoadRibbon[] = [];
  let nearestRoadName: string | null = null;
  let nearestRoadDistSq = Infinity;

  for (const ir of indexedRoads) {
    if (
      ir.maxX < centerX - roadRadius ||
      ir.minX > centerX + roadRadius ||
      ir.maxZ < centerZ - roadRadius ||
      ir.minZ > centerZ + roadRadius
    ) {
      continue;
    }
    let anyNear = false;
    for (const p of ir.pts) {
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq <= roadRadiusSq) anyNear = true;
      if (ir.raw.name && dSq < nearestRoadDistSq) {
        nearestRoadDistSq = dSq;
        nearestRoadName = ir.raw.name;
      }
    }
    if (!anyNear) continue;
    roads.push({
      name: ir.raw.name,
      points: ir.pts.map((p) => shiftPt(p.x, p.z)),
      widthM: ir.raw.width,
      isMajor: ir.isMajor,
      highway: ir.raw.highway ?? (ir.isMajor ? 'secondary' : 'residential'),
      lanes: ir.raw.lanes,
      oneway: ir.raw.oneway,
      maxspeed: ir.raw.maxspeed ?? (ir.isMajor ? 50 : 40),
      tunnel: ir.raw.tunnel,
    });
  }

  // 2. Buildings within 330m, sorted nearest-first and capped for steady 60 FPS
  const bldgRadiusSq = 330 * 330;
  const nearBuildings: Array<{ dSq: number; b: IndexedBuilding }> = [];
  for (const ib of indexedBuildings) {
    const dx = ib.cx - centerX;
    const dz = ib.cz - centerZ;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bldgRadiusSq) {
      nearBuildings.push({ dSq, b: ib });
    }
  }
  nearBuildings.sort((a, b) => a.dSq - b.dSq);
  const windowBuildings: OsmBuilding[] = nearBuildings
    .slice(0, MAX_WINDOW_BUILDINGS + 180)
    .map(({ b }) => ({
      id: `demo-${b.cx.toFixed(2)}-${b.cz.toFixed(2)}`,
      footprint: b.ring.map((p) => shiftPt(p.x, p.z)),
      centerX: (b.cx - centerX) * cosScale,
      centerZ: b.cz - centerZ,
      widthM: b.widthM,
      depthM: b.depthM,
      areaM2: b.areaM2,
      heightM: b.heightM,
      levels: b.levels,
      roofShape: b.roofShape,
      tesla: b.tesla,
      kind: b.kind,
      name: b.name,
    }));

  const buildings = windowBuildings.slice(0, MAX_WINDOW_BUILDINGS);
  const distantBuildings = windowBuildings.slice(MAX_WINDOW_BUILDINGS);

  // 3. Waters within 460m
  const waterRadius = 460;
  const waterRadiusSq = waterRadius * waterRadius;
  const waters: OsmWaterFeature[] = [];
  for (const iw of indexedWaters) {
    if (
      iw.maxX < centerX - waterRadius ||
      iw.minX > centerX + waterRadius ||
      iw.maxZ < centerZ - waterRadius ||
      iw.minZ > centerZ + waterRadius
    ) {
      continue;
    }
    const anyNear = iw.pts.some((p) => (p.x - centerX) ** 2 + (p.z - centerZ) ** 2 <= waterRadiusSq);
    if (!anyNear) continue;
    waters.push({
      points: iw.pts.map((p) => shiftPt(p.x, p.z)),
      isPolygon: iw.raw.isPolygon,
      widthM: iw.raw.width,
      name: iw.raw.name ?? null,
    });
  }

  // 4. Forests within 360m
  const forestRadiusSq = 360 * 360;
  const forests: OsmForestPatch[] = [];
  for (const f of indexedForests) {
    if ((f.centerX - centerX) ** 2 + (f.centerZ - centerZ) ** 2 <= forestRadiusSq) {
      forests.push({
        centerX: (f.centerX - centerX) * cosScale,
        centerZ: f.centerZ - centerZ,
        radiusM: f.radiusM,
        density: f.density,
      });
    }
  }

  // 5. POIs, signals, crossings, trees, lamps within 340m
  const featureRadiusSq = 340 * 340;
  const filterShiftPts = (list: OsmPoint2D[]): OsmPoint2D[] => {
    const out: OsmPoint2D[] = [];
    for (const p of list) {
      if ((p.x - centerX) ** 2 + (p.z - centerZ) ** 2 <= featureRadiusSq) {
        out.push(shiftPt(p.x, p.z));
      }
    }
    return out;
  };

  const pois: OsmPoi[] = [];
  let nearestLandmark: string | null = null;
  let nearestLandmarkDistSq = Infinity;
  let nearestCharger: string | null = null;
  let nearestChargerDistSq = Infinity;

  for (const p of indexedPois) {
    const dSq = (p.x - centerX) ** 2 + (p.z - centerZ) ** 2;
    if (dSq > featureRadiusSq) continue;
    const shifted = shiftPt(p.x, p.z);
    pois.push({ ...p, x: shifted.x, z: shifted.z });
    if (p.kind === 'charger') {
      if (dSq < nearestChargerDistSq) {
        nearestChargerDistSq = dSq;
        nearestCharger = p.name;
      }
    } else if (dSq < nearestLandmarkDistSq) {
      nearestLandmarkDistSq = dSq;
      nearestLandmark = p.name;
    }
  }

  const biome: OsmBiome =
    waters.length > 0 ? 'water' : forests.length > 0 && buildings.length < 7 ? 'forest' : 'village';

  const snapshot: OsmMapSnapshot = {
    version,
    biome,
    originLat: winLat,
    originLon: winLon,
    roads,
    buildings,
    distantBuildings,
    waters,
    forests,
    pois,
    trees: filterShiftPts(indexedTrees),
    streetLamps: filterShiftPts(indexedLamps),
    trafficSignals: filterShiftPts(indexedSignals),
    crossings: filterShiftPts(indexedCrossings),
  };

  return {
    enabled: true,
    isLiveOsm: true,
    placeName: 'Ludvika',
    roadName: nearestRoadName ?? 'Spelmansvägen',
    biome,
    nearbyLandmark: nearestLandmark,
    nearbyChargerName: nearestCharger ?? 'Tesla Supercharger',
    isNearRealTunnel: false,
    landmarkPulse: 0,
    buildingCount: buildings.length,
    waterCount: waters.length,
    forestCount: forests.length,
    demoTravelM: 0,
    countryCode: 'se',
    snapshot,
  };
}

function initialHeadingDeg(): number {
  const a = path[0];
  const b = path[1] ?? path[0];
  return ((Math.atan2(b.x - a.x, a.z - b.z) * 180) / Math.PI + 360) % 360;
}

// Use the bundled Ludvika geometry for a real GPS fix only where a mapped road is nearby.
let lastFix = { lat: NaN, lon: NaN, covered: false };
let lastFixCenter = { x: NaN, z: NaN };
let lastFixMap: OsmWorldState | undefined;

export function districtAtFix(frame: TelemetryFrame): OsmWorldState | undefined {
  if (frame.latitude !== lastFix.lat || frame.longitude !== lastFix.lon) {
    const inCorridor =
      frame.latitude >= latMin &&
      frame.latitude <= latMax &&
      frame.longitude >= lonMin &&
      frame.longitude <= lonMax;
    let covered = false;
    if (inCorridor) {
      const mx = (frame.longitude - masterOriginLon) * 111320 * masterCosLat;
      const mz = -(frame.latitude - masterOriginLat) * 110540;
      if (
        !lastFixMap ||
        !Number.isFinite(lastFixCenter.x) ||
        Math.hypot(mx - lastFixCenter.x, mz - lastFixCenter.z) > 165
      ) {
        lastFixCenter = { x: mx, z: mz };
        lastFixMap = buildWindowSnapshot(mx, mz, -1);
      }
      covered = !!streetAtCar(lastFixMap.snapshot, frame);
    }
    lastFix = { lat: frame.latitude, lon: frame.longitude, covered };
  }
  return lastFix.covered ? lastFixMap : undefined;
}

export class LocalDemoDrive {
  map: OsmWorldState;
  private index = 0;
  private offset = 0;
  private previousHeading?: number;
  private distance = 0;
  private windowCenterX: number;
  private windowCenterZ: number;
  private windowVersion = -1;

  constructor() {
    const hRad = (initialHeadingDeg() * Math.PI) / 180;
    this.windowCenterX = path[0].x + Math.sin(hRad) * 65;
    this.windowCenterZ = path[0].z - Math.cos(hRad) * 65;
    this.map = buildWindowSnapshot(this.windowCenterX, this.windowCenterZ, this.windowVersion);
  }

  seekTo(pathIndex: number, offsetM = 0): void {
    const safeIdx = Math.max(0, Math.min(path.length - 2, Math.floor(pathIndex)));
    this.index = safeIdx;
    this.offset = Math.max(0, offsetM);
    this.previousHeading = undefined;
    const a = path[safeIdx];
    const b = path[safeIdx + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = Math.min(1, this.offset / len);
    const curX = a.x + (b.x - a.x) * t;
    const curZ = a.z + (b.z - a.z) * t;
    const headingRad = Math.atan2(b.x - a.x, a.z - b.z);
    this.windowCenterX = curX + Math.sin(headingRad) * 65;
    this.windowCenterZ = curZ - Math.cos(headingRad) * 65;
    this.windowVersion -= 1;
    this.map = buildWindowSnapshot(this.windowCenterX, this.windowCenterZ, this.windowVersion);
  }

  advance(frame: TelemetryFrame, dt: number): void {
    const step = (frame.speedKmh / 3.6) * dt;
    this.offset += step;
    this.distance += step;
    let a = path[this.index];
    let b = path[this.index + 1];
    let length = Math.hypot(b.x - a.x, b.z - a.z);
    let wrapped = false;
    while (this.offset >= length) {
      this.offset -= length;
      this.index = (this.index + 1) % (path.length - 1);
      if (this.index === 0) {
        this.previousHeading = undefined;
        wrapped = true;
      }
      a = path[this.index];
      b = path[this.index + 1];
      length = Math.hypot(b.x - a.x, b.z - a.z);
    }

    const t = length > 1e-4 ? this.offset / length : 0;
    const curX = a.x + (b.x - a.x) * t;
    const curZ = a.z + (b.z - a.z) * t;

    frame.latitude = masterOriginLat - curZ / 110540;
    frame.longitude = masterOriginLon + curX / (111320 * masterCosLat);

    const heading = ((Math.atan2(b.x - a.x, a.z - b.z) * 180) / Math.PI + 360) % 360;
    const delta = ((heading - (this.previousHeading ?? heading) + 540) % 360) - 180;
    frame.headingDeg = ((this.previousHeading ?? heading) + delta * Math.min(1, dt * 5) + 360) % 360;
    frame.turnRate = Math.max(-1, Math.min(1, delta / 20));
    this.previousHeading = frame.headingDeg;
    frame.tripKm = this.distance / 1000;
    frame.northPoleDistanceKm = (90 - frame.latitude) * 111.32;
    frame.northPoleRelativeBearingDeg = (360 - frame.headingDeg) % 360;

    if (wrapped || Math.hypot(curX - this.windowCenterX, curZ - this.windowCenterZ) > 88) {
      const rad = (heading * Math.PI) / 180;
      this.windowCenterX = curX + Math.sin(rad) * 65;
      this.windowCenterZ = curZ - Math.cos(rad) * 65;
      this.windowVersion -= 1;
      this.map = buildWindowSnapshot(this.windowCenterX, this.windowCenterZ, this.windowVersion);
    }
  }
}
