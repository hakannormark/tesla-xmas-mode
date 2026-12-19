import { sidewalkTags } from './sidewalkTags';
import type {
  OsmBiome,
  OsmBuilding,
  OsmBuildingKind,
  OsmForestPatch,
  OsmPoi,
  OsmPoint2D,
  OsmRoadRibbon,
  OsmWaterFeature,
} from './osmWorld';

export interface OsmWorkerFetchMessage {
  type: 'fetch';
  reqId: number;
  fetchLat: number;
  fetchLon: number;
  maxBuildings: number;
}

export interface OsmWorkerAbortMessage {
  type: 'abort';
  reqId?: number;
}

export type OsmWorkerRequest = OsmWorkerFetchMessage | OsmWorkerAbortMessage;

export interface OsmExtractResult {
  originLat: number;
  originLon: number;
  biome: OsmBiome;
  landmark: string | null;
  charger: string | null;
  isNearRealTunnel: boolean;
  buildings: OsmBuilding[];
  distantBuildings: OsmBuilding[];
  trees: OsmPoint2D[];
  woodland: OsmPoint2D[][];
  streetLamps: OsmPoint2D[];
  trafficSignals: OsmPoint2D[];
  crossings: OsmPoint2D[];
  roads: OsmRoadRibbon[];
  waters: OsmWaterFeature[];
  forests: OsmForestPatch[];
  pois: OsmPoi[];
}

export type OsmWorkerResponse =
  | { type: 'result'; reqId: number; data: OsmExtractResult }
  | { type: 'error'; reqId: number };

interface OverpassEl {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}

const DRIVABLE_HIGHWAY_RE =
  /^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(residential|living_street|unclassified|service|road)$/;

const EXCLUDED_SERVICE_RE =
  /^(driveway|parking_aisle|alley|emergency_access|drive-through|drive_through|yard|spur|siding|crossover|slipway|bus|irrigation|utility)$/;

const RESTRICTED_ACCESS_RE = /^(private|no|agricultural|forestry|delivery|military)$/;

const ALLOWED_MOTOR_ACCESS_RE = /^(yes|permissive|destination)$/;

function geoDeltaMetersWorker(
  originLat: number,
  originLon: number,
  lat: number,
  lon: number
): OsmPoint2D {
  const cosLat = Math.cos((originLat * Math.PI) / 180);
  return {
    x: (lon - originLon) * 111320 * cosLat,
    z: -(lat - originLat) * 110540,
  };
}

function polygonStats(pts: OsmPoint2D[]): {
  area: number;
  cx: number;
  cz: number;
  widthM: number;
  depthM: number;
} {
  let areaSum = 0;
  let cx = 0;
  let cz = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    areaSum += a.x * b.z - b.x * a.z;
    cx += a.x;
    cz += a.z;
    minX = Math.min(minX, a.x);
    maxX = Math.max(maxX, a.x);
    minZ = Math.min(minZ, a.z);
    maxZ = Math.max(maxZ, a.z);
  }
  return {
    area: Math.abs(areaSum * 0.5),
    cx: cx / Math.max(1, n),
    cz: cz / Math.max(1, n),
    widthM: Math.max(3, maxX - minX),
    depthM: Math.max(3, maxZ - minZ),
  };
}

function decimatePoints(pts: OsmPoint2D[], maxPts: number): OsmPoint2D[] {
  if (pts.length <= maxPts) return pts;
  const step = pts.length / maxPts;
  const out: OsmPoint2D[] = [];
  for (let i = 0; i < maxPts; i++) {
    out.push(pts[Math.floor(i * step)]);
  }
  return out;
}

function classifyBuilding(tags: Record<string, string>, area: number): {
  kind: OsmBuildingKind;
  heightM: number;
} {
  const bTag = tags.building ?? 'yes';
  const levels = Number.parseFloat(tags['building:levels'] ?? '');
  const amenity = tags.amenity ?? '';
  const name = tags.name ?? '';

  let heightM = 0;
  const rawHeight = Number.parseFloat(tags.height ?? '');
  if (Number.isFinite(rawHeight) && rawHeight > 2) {
    heightM = rawHeight;
  } else if (Number.isFinite(levels) && levels > 0) {
    heightM = levels * 3.4 + 1.5;
  }

  let kind: OsmBuildingKind = 'small_cottage';
  const isIndustrialOrHuge =
    bTag === 'industrial' ||
    bTag === 'warehouse' ||
    bTag === 'factory' ||
    bTag === 'supermarket' ||
    bTag === 'retail' ||
    bTag === 'hangar' ||
    tags.landuse === 'industrial';

  if (
    bTag === 'church' ||
    bTag === 'cathedral' ||
    amenity === 'place_of_worship' ||
    /kyrka|cathedral|chapel/i.test(name)
  ) {
    kind = 'church';
    if (!heightM) heightM = 16;
  } else if (bTag === 'greenhouse' || bTag === 'conservatory') {
    kind = 'greenhouse';
    if (!heightM) heightM = 4.4;
  } else if (/^(house|detached|semidetached_house|bungalow|cabin|hut|cottage|farm|terrace)$/.test(bTag)) {
    kind = 'small_cottage';
    if (!heightM) heightM = 5;
  } else if (
    (isIndustrialOrHuge && area >= 280) ||
    area >= 660 ||
    /giga|factory|warehouse|hall|center|fabrik/i.test(name)
  ) {
    kind = 'gigafactory';
    if (!heightM) heightM = 13.5 + Math.min(6, area * 0.004);
  } else if (
    area >= 290 ||
    Boolean(tags.tourism === 'attraction' || tags.historic) ||
    heightM >= 14 ||
    /slott|palace|muse|school|skola|hospital/i.test(name)
  ) {
    kind = 'large_building';
    if (!heightM) heightM = 15 + Math.min(14, area * 0.012);
  } else if (bTag === 'apartments' || (Number.isFinite(levels) && levels >= 3)) {
    kind = 'large_building';
    if (!heightM) heightM = 12;
  } else if (area >= 115 || bTag === 'residential') {
    kind = 'medium_house';
    if (!heightM) heightM = 6;
  } else {
    kind = 'small_cottage';
    if (!heightM) heightM = 4.8 + (area > 60 ? 1.5 : 0);
  }

  return {
    kind,
    heightM: Math.max(4.4, Math.min(34, heightM)),
  };
}

function isDrivableRoadTags(tags: Record<string, string>): boolean {
  const hw = tags.highway;
  if (!hw || !DRIVABLE_HIGHWAY_RE.test(hw)) return false;

  if (tags.railway && tags.railway !== 'no') return false;
  if (tags.public_transport === 'platform') return false;
  if (tags.aeroway && tags.aeroway !== 'no') return false;
  if (tags.landuse === 'railway') return false;
  if (tags.disused === 'yes' || tags.abandoned === 'yes') return false;

  const area = tags.area?.toLowerCase();
  if (area === 'yes' || area === '1' || area === 'true') return false;
  if (tags.amenity === 'parking') return false;
  const indoor = tags.indoor?.toLowerCase();
  if (indoor && indoor !== 'no') return false;

  const motorAccess = (tags.motor_vehicle ?? tags.vehicle ?? tags.motorcar)?.toLowerCase();
  if (motorAccess === 'no' || motorAccess === 'private') return false;
  const access = tags.access?.toLowerCase();
  if (access && RESTRICTED_ACCESS_RE.test(access)) {
    if (!motorAccess || !ALLOWED_MOTOR_ACCESS_RE.test(motorAccess)) return false;
  }

  if (hw === 'service') {
    const svc = tags.service?.toLowerCase();
    if (svc && EXCLUDED_SERVICE_RE.test(svc)) return false;
    if (access === 'customers' || access === 'destination') return false;
  }

  return true;
}

function isDrivableCarRoad(tags: Record<string, string>, pts: OsmPoint2D[]): boolean {
  if (!isDrivableRoadTags(tags)) return false;
  if (tags.highway === 'service' && !tags.name && !tags.ref) {
    let polyLen = 0;
    for (let i = 1; i < pts.length; i++) {
      polyLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    }
    if (polyLen < 40) return false;
    const isClosed =
      pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 2.5;
    if (isClosed && polyLen < 75 && tags.junction !== 'roundabout' && tags.junction !== 'circular') {
      return false;
    }
  }
  return true;
}

function parseOneway(tags: Record<string, string>, hw: string): -1 | 0 | 1 {
  const ow = tags.oneway?.toLowerCase();
  if (ow === '-1' || ow === 'reverse') return -1;
  if (ow === 'no' || ow === '0' || ow === 'false') return 0;
  if (ow === 'yes' || ow === '1' || ow === 'true') return 1;
  if (
    hw === 'motorway' ||
    hw === 'motorway_link' ||
    hw === 'trunk_link' ||
    tags.junction === 'roundabout' ||
    tags.junction === 'circular'
  ) {
    return 1;
  }
  return 0;
}

function computeRoadWidthM(hw: string, isMajor: boolean, lanes: number | undefined, oneway: -1 | 0 | 1): number {
  let widthM = isMajor
    ? 8.5
    : hw === 'tertiary' || hw === 'residential' || hw === 'unclassified' || hw === 'road'
      ? 6.2
      : hw.endsWith('_link')
        ? 5.4
        : 4.5;
  if (oneway !== 0 && lanes === 1) {
    widthM = Math.min(widthM, hw.endsWith('_link') ? 4.8 : 4.2);
  } else if (lanes !== undefined && lanes >= 2) {
    widthM = Math.max(widthM, Math.min(16, lanes * 3.4));
  }
  return widthM;
}

async function querySingleOverpass(
  endpoint: string,
  query: string,
  signal: AbortSignal
): Promise<OverpassEl[]> {
  const response = await fetch(endpoint, {
    method: 'POST',
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(5500)]),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.elements) || !data.elements.some((e: OverpassEl) => e.tags?.highway && e.geometry?.length)) {
    throw new Error('No road elements');
  }
  return data.elements as OverpassEl[];
}

async function fetchOsmMapJson(
  lat: number,
  lon: number,
  radiusM: number,
  signal: AbortSignal
): Promise<OverpassEl[]> {
  const dy = radiusM / 110540;
  const dx = radiusM / (111320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const bbox = [lon - dx, lat - dy, lon + dx, lat + dy].map(n => n.toFixed(6)).join(',');
  const response = await fetch('https://api.openstreetmap.org/api/0.6/map.json?bbox=' + bbox, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
  });
  if (!response.ok) throw new Error(`OSM HTTP ${response.status}`);
  const elements: OverpassEl[] = (await response.json()).elements;
  const positions = new Map<number, { lat: number; lon: number }>();
  for (const e of elements) {
    if (e.type === 'node' && e.lat !== undefined && e.lon !== undefined) {
      positions.set(e.id, { lat: e.lat, lon: e.lon });
    }
  }
  for (const e of elements) {
    if (e.type === 'way' && e.nodes) {
      const geom: { lat: number; lon: number }[] = [];
      for (let i = 0; i < e.nodes.length; i++) {
        const pos = positions.get(e.nodes[i]);
        if (pos) geom.push(pos);
      }
      e.geometry = geom;
    }
  }
  const filtered = elements.filter(e => {
    const tags = e.tags;
    if (!tags) return false;
    if (e.type === 'node') {
      return Boolean(
        tags.natural === 'tree' ||
          tags.highway === 'traffic_signals' ||
          tags.highway === 'crossing' ||
          tags.highway === 'street_lamp' ||
          tags.highway === 'services' ||
          tags.highway === 'rest_area' ||
          tags.amenity ||
          tags.tourism === 'attraction' ||
          tags.railway === 'station'
      );
    }
    if (e.type === 'way') {
      if (tags.building) return true;
      if (
        tags.amenity === 'charging_station' ||
        tags.amenity === 'fuel' ||
        tags.amenity === 'parking' ||
        tags.highway === 'services' ||
        tags.highway === 'rest_area'
      ) {
        return true;
      }
      if (tags.railway && tags.railway !== 'no') return false;
      if (tags.highway) return isDrivableRoadTags(tags);
      return Boolean(
        tags.natural === 'water' ||
          tags.natural === 'wood' ||
          tags.natural === 'grassland' ||
          tags.natural === 'heath' ||
          tags.waterway ||
          tags.landuse ||
          tags.leisure === 'park'
      );
    }
    return false;
  });
  if (!filtered.some(e => e.type === 'way' && e.tags?.highway && e.geometry?.length)) {
    throw new Error('OSM map missing road ways');
  }
  return filtered;
}

async function streetElements(
  query: string,
  lat: number,
  lon: number,
  signal: AbortSignal
): Promise<OverpassEl[]> {
  const overpassCtrl = new AbortController();
  const osmCtrl = new AbortController();
  const onParentAbort = () => {
    overpassCtrl.abort();
    osmCtrl.abort();
  };
  signal.addEventListener('abort', onParentAbort, { once: true });

  try {
    return await Promise.any([
      querySingleOverpass(
        'https://overpass-api.de/api/interpreter',
        query,
        AbortSignal.any([signal, overpassCtrl.signal])
      ).then(els => {
        osmCtrl.abort();
        return els;
      }),
      fetchOsmMapJson(lat, lon, 440, AbortSignal.any([signal, osmCtrl.signal])).then(els => {
        overpassCtrl.abort();
        return els;
      }),
    ]);
  } catch (error) {
    if (signal.aborted) throw error;
    return await fetchOsmMapJson(lat, lon, 300, signal);
  } finally {
    signal.removeEventListener('abort', onParentAbort);
  }
}

export async function fetchAndExtractOsm(
  fetchLat: number,
  fetchLon: number,
  maxBuildings: number,
  signal: AbortSignal
): Promise<OsmExtractResult> {
  const cosLat = Math.max(0.05, Math.cos((fetchLat * Math.PI) / 180));
  const radLat = 520 / 110540;
  const radLon = 520 / (111320 * cosLat);
  const bS = (fetchLat - radLat).toFixed(5);
  const bN = (fetchLat + radLat).toFixed(5);
  const bW = (fetchLon - radLon).toFixed(5);
  const bE = (fetchLon + radLon).toFixed(5);
  const bbox = `${bS},${bW},${bN},${bE}`;

  const roadBox = `(${bS},${bW},${bN},${bE})`;
  const overpassQuery =
    `[out:json][timeout:5][bbox:${bbox}];(` +
    `way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(residential|living_street|unclassified|service|road)$"]["railway"!~"."]["area"!="yes"]["indoor"!="yes"]["access"!~"^(private|no)$"]["motor_vehicle"!~"^(private|no)$"]["service"!~"^(driveway|parking_aisle|alley|emergency_access|drive-through|drive_through|yard|spur|siding|crossover|slipway|bus|irrigation|utility)$"]${roadBox};` +
    `way["building"];` +
    `way["natural"~"water|wood|grassland|heath"];` +
    `way["waterway"~"river|canal|stream"];` +
    `way["landuse"~"forest|farmland|meadow|field|farmyard|pasture|industrial|commercial|retail|residential|recreation_ground"];` +
    `way["leisure"="park"];` +
    `node["amenity"~"^(charging_station|fuel|place_of_worship|cafe|restaurant|school|library)$"];` +
    `way["amenity"~"^(charging_station|fuel|parking)$"];` +
    `node["tourism"="attraction"];` +
    `node["railway"="station"];` +
    `node["natural"="tree"];` +
    `node["highway"~"^(traffic_signals|crossing|street_lamp|services|rest_area)$"];` +
    `way["highway"~"^(services|rest_area)$"];` +
    `);out body geom;`;

  const els = await streetElements(overpassQuery, fetchLat, fetchLon, signal);

  let nextBiome: OsmBiome = 'open';
  let nextLandmark: string | null = null;
  let nextCharger: string | null = null;
  let nextTunnel = false;

  const rawBuildings: Array<{ building: OsmBuilding; isFuelCanopy: boolean }> = [];
  const fuelChargerSpots: OsmPoint2D[] = [];
  const roads: OsmRoadRibbon[] = [];
  const waters: OsmWaterFeature[] = [];
  const forests: OsmForestPatch[] = [];
  const pois: OsmPoi[] = [];
  const trees: OsmPoint2D[] = [];
  const woodland: OsmPoint2D[][] = [];
  const streetLamps: OsmPoint2D[] = [];
  const trafficSignals: OsmPoint2D[] = [];
  const crossings: OsmPoint2D[] = [];
  const seenWays = new Set<number>();

  const formatChargerName = (tags: Record<string, string>, fallback: string): string => {
    const raw = (tags.name || tags.brand || tags.operator || '').trim();
    if (!raw) return fallback;
    return /supercharger/i.test(raw) ? raw : `Supercharger · ${raw}`;
  };
  const isTeslaTagged = (tags: Record<string, string>): boolean =>
    /tesla|supercharger/i.test([tags.name, tags.brand, tags.operator, tags.network].join(' '));
  const stripClosingPoint = (pts: OsmPoint2D[]): OsmPoint2D[] =>
    pts.length > 3 &&
    Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 0.5
      ? pts.slice(0, -1)
      : pts;
  const wayCentroid = (pts: OsmPoint2D[]): { cx: number; cz: number; area: number } => {
    const ring = stripClosingPoint(pts);
    if (ring.length >= 3) {
      const stats = polygonStats(ring);
      return { cx: stats.cx, cz: stats.cz, area: stats.area };
    }
    let cx = 0;
    let cz = 0;
    for (const p of pts) {
      cx += p.x;
      cz += p.z;
    }
    return { cx: cx / Math.max(1, pts.length), cz: cz / Math.max(1, pts.length), area: 0 };
  };

  let hasWater = false;
  let hasForest = false;
  let hasUrban = false;
  let hasOpenFields = false;
  let hasHighwayOnly = false;

  for (const el of els) {
    const tags = el.tags;
    if (!tags) continue;

    if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
      const pt = geoDeltaMetersWorker(fetchLat, fetchLon, el.lat, el.lon);
      if (tags.natural === 'tree') {
        trees.push(pt);
      } else if (tags.highway === 'street_lamp') {
        streetLamps.push(pt);
      } else if (tags.highway === 'traffic_signals') {
        trafficSignals.push(pt);
      } else if (tags.highway === 'crossing') {
        crossings.push(pt);
      } else if (tags.amenity === 'charging_station') {
        const cname = tags.name || tags.operator || 'Tesla Supercharger';
        pois.push({
          x: pt.x,
          z: pt.z,
          kind: 'charger',
          chargerSource: 'charging_station',
          name: cname,
          tesla: isTeslaTagged(tags),
        });
      } else if (tags.amenity === 'fuel') {
        const cname = formatChargerName(tags, 'Tesla Supercharger');
        fuelChargerSpots.push({ x: pt.x, z: pt.z });
        pois.push({
          x: pt.x,
          z: pt.z,
          kind: 'charger',
          chargerSource: 'fuel',
          tesla: true,
          name: cname,
        });
      } else if (tags.highway === 'services' || tags.highway === 'rest_area') {
        const cname = formatChargerName(tags, 'Tesla Supercharger');
        pois.push({
          x: pt.x,
          z: pt.z,
          kind: 'charger',
          chargerSource: 'rest_area',
          tesla: true,
          name: cname,
        });
      } else if (tags.amenity === 'place_of_worship' && tags.name) {
        if (!nextLandmark) nextLandmark = tags.name;
        pois.push({ x: pt.x, z: pt.z, kind: 'church', name: tags.name });
      } else if (tags.railway === 'station' && tags.name) {
        if (!nextLandmark) nextLandmark = tags.name;
        pois.push({ x: pt.x, z: pt.z, kind: 'station', name: tags.name });
      } else if (tags.name) {
        if (!nextLandmark) nextLandmark = tags.name;
        pois.push({ x: pt.x, z: pt.z, kind: 'landmark', name: tags.name });
      }
      continue;
    }

    if (el.type !== 'way' || !el.geometry || el.geometry.length < 2) continue;
    if (seenWays.has(el.id)) continue;
    seenWays.add(el.id);
    const pts = el.geometry.map((g) => geoDeltaMetersWorker(fetchLat, fetchLon, g.lat, g.lon));

    if (tags.amenity === 'charging_station') {
      const c = wayCentroid(pts);
      const cname = tags.name || tags.operator || 'Tesla Supercharger';
      pois.push({
        x: c.cx,
        z: c.cz,
        kind: 'charger',
        chargerSource: 'charging_station',
        name: cname,
        tesla: isTeslaTagged(tags),
      });
    } else if (tags.amenity === 'fuel') {
      const c = wayCentroid(pts);
      const cname = formatChargerName(tags, 'Tesla Supercharger');
      fuelChargerSpots.push({ x: c.cx, z: c.cz });
      pois.push({
        x: c.cx,
        z: c.cz,
        kind: 'charger',
        chargerSource: 'fuel',
        tesla: true,
        name: cname,
      });
    } else if (tags.highway === 'services' || tags.highway === 'rest_area') {
      const c = wayCentroid(pts);
      const cname = formatChargerName(tags, 'Tesla Supercharger');
      pois.push({
        x: c.cx,
        z: c.cz,
        kind: 'charger',
        chargerSource: 'rest_area',
        tesla: true,
        name: cname,
      });
    } else if (tags.amenity === 'parking' && !tags.building) {
      const access = tags.access?.toLowerCase();
      const pType = tags.parking?.toLowerCase();
      if (
        access !== 'private' &&
        access !== 'no' &&
        pType !== 'underground' &&
        pType !== 'multi-storey'
      ) {
        const c = wayCentroid(pts);
        if (c.area >= 450 && c.area <= 25000) {
          pois.push({
            x: c.cx,
            z: c.cz,
            kind: 'charger',
            chargerSource: 'parking',
            tesla: true,
            name: formatChargerName(tags, 'Tesla Supercharger'),
          });
        }
      }
    }

    if (tags.building) {
      const ring =
        pts.length > 3 &&
        Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 0.3
          ? pts.slice(0, -1)
          : pts;
      if (ring.length < 3) continue;
      const stats = polygonStats(ring);
      if (stats.area < 8) continue;
      const cls = classifyBuilding(tags, stats.area);
      const isFuelCanopy =
        tags.building === 'roof' || tags.building === 'canopy' || tags.amenity === 'fuel';
      rawBuildings.push({
        isFuelCanopy,
        building: {
          id: `w-${el.id}`,
          footprint: ring,
          centerX: stats.cx,
          centerZ: stats.cz,
          widthM: stats.widthM,
          depthM: stats.depthM,
          areaM2: stats.area,
          heightM: cls.heightM,
          levels: Number.parseFloat(tags['building:levels'] ?? '') || undefined,
          roofShape: tags['roof:shape'],
          kind: cls.kind,
          tesla:
            (/tesla|gigafactory/i.test([tags.name, tags.brand, tags.operator].join(' ')) &&
              /industrial|warehouse|factory|commercial/.test(tags.building + ' ' + tags.landuse)) ||
            /gigafactory/i.test(tags.name ?? ''),
          name: tags.name ?? null,
        },
      });
      if (cls.kind === 'church' && tags.name) {
        nextLandmark = tags.name;
      }
    } else if (tags.highway && isDrivableCarRoad(tags, pts)) {
      const hw = tags.highway;
      const isMajor = hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary';
      if (isMajor) hasHighwayOnly = true;
      const lanesRaw = Number.parseInt(tags.lanes ?? '', 10);
      const lanes = Number.isFinite(lanesRaw) && lanesRaw > 0 ? Math.min(8, lanesRaw) : undefined;
      const oneway = parseOneway(tags, hw);
      const widthM = computeRoadWidthM(hw, isMajor, lanes, oneway);
      const maxspeed = Number.parseInt(tags.maxspeed ?? '', 10);
      const isTunnel = tags.tunnel === 'yes' || tags.tunnel === 'building_passage';
      if (isTunnel) nextTunnel = true;
      roads.push({
        points: pts,
        widthM,
        isMajor,
        highway: hw,
        bridge: !!tags.bridge && tags.bridge !== 'no',
        sidewalk: sidewalkTags(tags),
        lanes,
        oneway,
        maxspeed: Number.isFinite(maxspeed) && maxspeed >= 10 && maxspeed <= 160 ? maxspeed : undefined,
        tunnel: isTunnel,
        name: tags.name ?? tags.ref ?? null,
      });
    } else if (tags.railway && tags.railway !== 'no') {
      continue;
    } else if (tags.natural === 'water' || tags.waterway) {
      hasWater = true;
      const isClosed =
        pts.length > 3 &&
        Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 2;
      waters.push({
        points: decimatePoints(isClosed ? pts.slice(0, -1) : pts, 20),
        isPolygon: isClosed && tags.natural === 'water',
        widthM: tags.waterway === 'river' || tags.waterway === 'canal' ? 14 : 7,
        name: tags.name ?? tags.ref ?? null,
      });
    } else if (tags.natural === 'wood' || tags.landuse === 'forest' || tags.leisure === 'park') {
      hasForest = true;
      if (pts.length > 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 1) {
        woodland.push(pts);
      }
      const stats = polygonStats(pts);
      const estRadius = Math.max(8, Math.min(34, Math.sqrt(Math.max(50, stats.area) / Math.PI)));
      forests.push({
        centerX: stats.cx,
        centerZ: stats.cz,
        radiusM: estRadius,
        density: tags.leisure === 'park' ? 0.45 : 0.88,
      });
    } else if (
      tags.landuse === 'farmland' ||
      tags.landuse === 'meadow' ||
      tags.landuse === 'field' ||
      tags.landuse === 'farmyard' ||
      tags.landuse === 'pasture' ||
      tags.natural === 'grassland' ||
      tags.natural === 'heath'
    ) {
      hasOpenFields = true;
    } else if (
      tags.landuse === 'residential' ||
      tags.landuse === 'commercial' ||
      tags.landuse === 'retail'
    ) {
      hasUrban = true;
    }
  }

  const buildings: OsmBuilding[] = [];
  for (const item of rawBuildings) {
    if (item.isFuelCanopy && fuelChargerSpots.length > 0) {
      const b = item.building;
      const overlapsFuel = fuelChargerSpots.some(
        f =>
          Math.hypot(b.centerX - f.x, b.centerZ - f.z) <= 20 ||
          b.footprint.some(pt => Math.hypot(pt.x - f.x, pt.z - f.z) <= 20)
      );
      if (overlapsFuel) continue;
    }
    buildings.push(item.building);
  }

  if (hasWater && waters.length > 0) nextBiome = 'water';
  else if (hasForest && buildings.length < 7) nextBiome = 'forest';
  else if (buildings.length >= 4 || hasUrban) nextBiome = 'village';
  else if (hasOpenFields || (!hasForest && buildings.length <= 3 && !hasHighwayOnly)) nextBiome = 'open';
  else nextBiome = 'highway';

  const distSq = (x: number, z: number) => x * x + z * z;
  // OSM element order is unrelated to proximity. Spend finite prop budgets locally.
  for (const points of [streetLamps, crossings, trafficSignals, trees]) {
    points.sort((a, b) => distSq(a.x, a.z) - distSq(b.x, b.z));
  }
  buildings.sort((a, b) => distSq(a.centerX, a.centerZ) - distSq(b.centerX, b.centerZ));
  forests.sort((a, b) => distSq(a.centerX, a.centerZ) - distSq(b.centerX, b.centerZ));

  const chargerRank = (p: OsmPoi): number =>
    p.chargerSource === 'charging_station'
      ? 0
      : p.chargerSource === 'fuel'
        ? 1
        : p.chargerSource === 'rest_area'
          ? 2
          : 3;
  const chargerPois = pois
    .filter(p => p.kind === 'charger')
    .sort((a, b) => chargerRank(a) - chargerRank(b) || distSq(a.x, a.z) - distSq(b.x, b.z));
  const dedupedChargers: OsmPoi[] = [];
  for (const cp of chargerPois) {
    if (dedupedChargers.some(q => Math.hypot(q.x - cp.x, q.z - cp.z) < 24)) continue;
    dedupedChargers.push(cp);
    if (dedupedChargers.length >= 12) break;
  }
  const otherPois = pois
    .filter(p => p.kind !== 'charger')
    .sort((a, b) => distSq(a.x, a.z) - distSq(b.x, b.z))
    .slice(0, 8);
  const finalPois = [...dedupedChargers, ...otherPois];
  if (!nextCharger && dedupedChargers.length > 0) {
    nextCharger = dedupedChargers[0].name;
  }

  return {
    originLat: fetchLat,
    originLon: fetchLon,
    biome: nextBiome,
    landmark: nextLandmark,
    charger: nextCharger,
    isNearRealTunnel: nextTunnel,
    buildings: buildings.slice(0, maxBuildings),
    distantBuildings: buildings.slice(maxBuildings, maxBuildings + 180)
      .filter(b => b.centerX ** 2 + b.centerZ ** 2 <= 380 ** 2 && b.footprint.length <= 96),
    trees,
    woodland,
    streetLamps: streetLamps.slice(0, 120),
    trafficSignals: trafficSignals.slice(0, 24),
    crossings: crossings.slice(0, 32),
    roads,
    waters: waters.slice(0, 10),
    forests: forests.slice(0, 14),
    pois: finalPois,
  };
}

if (typeof document === 'undefined') {
  const workerSelf = globalThis as unknown as {
    onmessage: ((ev: MessageEvent<OsmWorkerRequest>) => void) | null;
    postMessage: (data: OsmWorkerResponse, transfer?: Transferable[]) => void;
  };

  let activeReqId = -1;
  let activeAbort: AbortController | null = null;

  workerSelf.onmessage = (ev: MessageEvent<OsmWorkerRequest>) => {
    const msg = ev.data;
    if (!msg) return;

    if (msg.type === 'abort') {
      if (msg.reqId === undefined || msg.reqId === activeReqId) {
        activeAbort?.abort();
        activeAbort = null;
      }
      return;
    }

    if (msg.type === 'fetch') {
      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;
      const reqId = msg.reqId;
      activeReqId = reqId;
      const timer = setTimeout(() => ctrl.abort(), 16000);

      void fetchAndExtractOsm(msg.fetchLat, msg.fetchLon, msg.maxBuildings, ctrl.signal)
        .then((data) => {
          if (ctrl.signal.aborted || activeReqId !== reqId) return;
          workerSelf.postMessage({ type: 'result', reqId, data });
        })
        .catch(() => {
          if (ctrl.signal.aborted || activeReqId !== reqId) return;
          workerSelf.postMessage({ type: 'error', reqId });
        })
        .finally(() => {
          clearTimeout(timer);
          if (activeAbort === ctrl) activeAbort = null;
        });
    }
  };
}
