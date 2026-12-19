/// <reference types="vite/client" />
import { isConstrainedGpu } from './deviceProfile';
import OsmWorker from './osmWorker?worker';
import { fetchAndExtractOsm, type OsmExtractResult, type OsmWorkerResponse } from './osmWorker';
import { DriveSource } from './telemetry';
import { units } from './units';

export type OsmBiome = 'village' | 'forest' | 'water' | 'highway' | 'open';
export type OsmBuildingKind =
  | 'small_cottage'
  | 'medium_house'
  | 'large_building'
  | 'gigafactory'
  | 'church'
  | 'greenhouse';

export interface OsmPoint2D {
  x: number; // +East meters relative to snapshot origin
  z: number; // +South meters relative to snapshot origin (-Z is North)
}

export interface OsmBuilding {
  id: string;
  footprint: OsmPoint2D[];
  centerX: number;
  centerZ: number;
  widthM: number;
  depthM: number;
  areaM2: number;
  heightM: number;
  levels?: number;
  roofShape?: string;
  tesla?: boolean;
  kind: OsmBuildingKind;
  name: string | null;
}

export interface OsmRoadRibbon {
  points: OsmPoint2D[];
  widthM: number;
  isMajor: boolean;
  highway?: string;
  bridge?: boolean;
  sidewalk?: {left?: boolean; right?: boolean};
  lanes?: number;
  oneway?: -1 | 0 | 1;
  maxspeed?: number;
  tunnel?: boolean;
  name: string | null;
}

export interface OsmWaterFeature {
  points: OsmPoint2D[];
  isPolygon: boolean;
  widthM: number;
  name: string | null;
}

export interface OsmForestPatch {
  centerX: number;
  centerZ: number;
  radiusM: number;
  density: number;
}

export type OsmChargerSource = 'charging_station' | 'fuel' | 'rest_area' | 'parking';

export interface OsmPoi {
  x: number;
  z: number;
  kind: 'charger' | 'landmark' | 'church' | 'station';
  chargerSource?: OsmChargerSource;
  tesla?: boolean;
  name: string;
}

export interface OsmMapSnapshot {
  version: number;
  biome: OsmBiome;
  originLat: number;
  originLon: number;
  buildings: OsmBuilding[];
  distantBuildings?: OsmBuilding[];
  roads: OsmRoadRibbon[];
  waters: OsmWaterFeature[];
  forests: OsmForestPatch[];
  pois: OsmPoi[];
  trees?: OsmPoint2D[];
  woodland?: OsmPoint2D[][];
  streetLamps?: OsmPoint2D[];
  trafficSignals?: OsmPoint2D[];
  crossings?: OsmPoint2D[];
}

export interface OsmWorldState {
  enabled: boolean;
  isLiveOsm: boolean;
  placeName: string;
  roadName: string;
  biome: OsmBiome;
  nearbyLandmark: string | null;
  nearbyChargerName: string | null;
  isNearRealTunnel: boolean;
  landmarkPulse: number; // 0..1 decays smoothly after place/landmark discovery
  snapshot: OsmMapSnapshot;
  buildingCount: number;
  waterCount: number;
  forestCount: number;
  demoTravelM: number;
  countryCode?: string | null;
}

interface DemoStop {
  placeName: string;
  roadName: string;
  biome: OsmBiome;
  nearbyLandmark: string | null;
  nearbyChargerName: string | null;
  lat: number;
  lon: number;
}

const SWEDISH_WINTER_TOUR: DemoStop[] = [
  {
    placeName: 'Stockholm',
    roadName: 'Strandvägen',
    biome: 'village',
    nearbyLandmark: 'Kungliga Slottet',
    nearbyChargerName: null,
    lat: 59.3322,
    lon: 18.0815,
  },
  {
    placeName: 'Upplandsslätten',
    roadName: 'Landsväg 255',
    biome: 'open',
    nearbyLandmark: 'Vintervidderna',
    nearbyChargerName: null,
    lat: 59.721,
    lon: 17.785,
  },
  {
    placeName: 'Roslagen',
    roadName: 'Nordskogen',
    biome: 'forest',
    nearbyLandmark: 'Glittrande Granskog',
    nearbyChargerName: null,
    lat: 59.685,
    lon: 18.705,
  },
  {
    placeName: 'Giga Nord',
    roadName: 'E4 Express',
    biome: 'highway',
    nearbyLandmark: 'Tesla Gigafactory Nord',
    nearbyChargerName: 'Supercharger Giga Nord',
    lat: 59.506,
    lon: 17.921,
  },
  {
    placeName: 'Sigtuna',
    roadName: 'Stora Gatan',
    biome: 'village',
    nearbyLandmark: 'Mariakyrkan',
    nearbyChargerName: null,
    lat: 59.617,
    lon: 17.723,
  },
  {
    placeName: 'Uppsala',
    roadName: 'Fyrisån',
    biome: 'water',
    nearbyLandmark: 'Uppsala Domkyrka',
    nearbyChargerName: null,
    lat: 59.858,
    lon: 17.634,
  },
];

export function geoDeltaMeters(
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

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function rectFootprint(cx: number, cz: number, w: number, d: number, yawRad = 0): OsmPoint2D[] {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  const corners: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  return corners.map(([lx, lz]) => ({
    x: cx + lx * c - lz * s,
    z: cz + lx * s + lz * c,
  }));
}

function buildDemoSnapshot(stopIndex: number, version: number): OsmMapSnapshot {
  const stop = SWEDISH_WINTER_TOUR[stopIndex % SWEDISH_WINTER_TOUR.length];
  const buildings: OsmBuilding[] = [];
  const roads: OsmRoadRibbon[] = [];
  const waters: OsmWaterFeature[] = [];
  const forests: OsmForestPatch[] = [];
  const pois: OsmPoi[] = [];

  const addBoxBuilding = (
    id: string,
    cx: number,
    cz: number,
    w: number,
    d: number,
    heightM: number,
    kind: OsmBuildingKind,
    name: string | null = null,
    yaw = 0
  ) => {
    buildings.push({
      id,
      footprint: rectFootprint(cx, cz, w, d, yaw),
      centerX: cx,
      centerZ: cz,
      widthM: w,
      depthM: d,
      areaM2: w * d,
      heightM,
      kind,
      name,
    });
  };

  if (stop.placeName === 'Stockholm') {
    // Urban boulevard: medium_house townhouses lining East, frozen Nybroviken bay West, grand Palace landmark
    waters.push({
      points: [
        { x: -16, z: 30 },
        { x: -16, z: -240 },
        { x: -110, z: -240 },
        { x: -110, z: 30 },
      ],
      isPolygon: true,
      widthM: 80,
      name: 'Nybroviken',
    });
    for (let i = 0; i < 8; i++) {
      const bz = -14 - i * 26;
      addBoxBuilding(`sthlm-a-${i}`, 22, bz, 15, 16, 12.5 + (i % 3) * 2.5, 'medium_house');
      if (i % 2 === 0) {
        addBoxBuilding(`sthlm-b-${i}`, 44, bz - 6, 17, 15, 14 + (i % 2) * 3, 'medium_house');
      }
    }
    addBoxBuilding('sthlm-palace', -30, -125, 22, 32, 19, 'large_building', 'Kungliga Slottet');
    pois.push({ x: -13, z: -125, kind: 'landmark', name: 'Kungliga Slottet' });
    roads.push({ points: [{ x: 11, z: -60 }, { x: 75, z: -60 }], widthM: 6, isMajor: false, name: 'Torggatan' });
    roads.push({ points: [{ x: 11, z: -134 }, { x: 75, z: -134 }], widthM: 6, isMajor: false, name: 'Slottsbacken' });
    // Minimal crisp city park accents (no pine wall!)
    forests.push(
      { centerX: -14, centerZ: -45, radiusM: 8, density: 0.35 },
      { centerX: 14, centerZ: -102, radiusM: 8, density: 0.35 }
    );
  } else if (stop.placeName === 'Upplandsslätten') {
    // Wide-open snowy Swedish agricultural countryside! Almost zero trees, vast horizon, one cute red stuga!
    addBoxBuilding('upp-stuga', -22, -92, 7.6, 6.2, 5.2, 'small_cottage', 'Lillstugan', 0.14);
    addBoxBuilding('upp-stuga-2', 26, -158, 7.2, 5.8, 5.0, 'small_cottage', null, -0.18);
    // Just 1 tiny lonely roadside birch/pine grove far off on horizon
    forests.push({ centerX: -48, centerZ: -140, radiusM: 10, density: 0.28 });
    pois.push({ x: 13, z: -88, kind: 'landmark', name: 'Vintervidderna' });
  } else if (stop.placeName === 'Roslagen') {
    // True enchanted deep Nordic winter pine forest with tucked-in warm small timber cottages
    for (let i = 0; i < 9; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cz = -18 - i * 23;
      forests.push({
        centerX: side * (22 + (i % 3) * 9),
        centerZ: cz,
        radiusM: 18,
        density: 0.85,
      });
      if (i === 2) {
        addBoxBuilding('ros-cottage-1', -20, cz, 8.2, 6.6, 5.4, 'small_cottage', 'Skogstorpet', 0.18);
      } else if (i === 5) {
        addBoxBuilding('ros-cottage-2', 21, cz, 7.8, 6.4, 5.2, 'small_cottage', 'Jägarstugan', -0.2);
      }
    }
    roads.push({ points: [{ x: 11, z: -76 }, { x: 68, z: -92 }], widthM: 4.5, isMajor: false, name: 'Skogsvägen' });
    pois.push({ x: 13, z: -76, kind: 'landmark', name: 'Glittrande Granskog' });
  } else if (stop.placeName === 'Giga Nord') {
    // Open winter highway flanking a massive recognizable Tesla Gigafactory + V4 Supercharger!
    addBoxBuilding(
      'giga-factory-1',
      -34,
      -96,
      26,
      44,
      14.5,
      'gigafactory',
      'Tesla Gigafactory Nord'
    );
    addBoxBuilding('giga-office-2', 28, -148, 22, 18, 12.0, 'large_building', 'Giga Design Hub');
    addBoxBuilding('giga-cottage-gate', 22, -46, 8, 6.5, 5.4, 'small_cottage', 'Entrévakt', -0.15);
    pois.push({
      x: 15,
      z: -96,
      kind: 'charger',
      chargerSource: 'charging_station',
      tesla: true,
      name: 'Supercharger Giga Nord',
    });
    roads.push({ points: [{ x: -75, z: -64 }, { x: 75, z: -64 }], widthM: 8, isMajor: true, name: 'Giga Allé' });
    forests.push({ centerX: 46, centerZ: -64, radiusM: 14, density: 0.45 });
  } else if (stop.placeName === 'Sigtuna') {
    // Cozy historic Swedish wooden small town: small cottages + medium inns + Mariakyrkan church spire
    waters.push({
      points: [
        { x: -34, z: 30 },
        { x: -38, z: -240 },
        { x: -115, z: -240 },
        { x: -115, z: 30 },
      ],
      isPolygon: true,
      widthM: 70,
      name: 'Sigtunafjärden',
    });
    for (let i = 0; i < 8; i++) {
      const cz = -16 - i * 24;
      addBoxBuilding(
        `sig-l-${i}`,
        -19,
        cz,
        i % 2 === 0 ? 7.8 : 11.2,
        i % 2 === 0 ? 6.4 : 9.0,
        i % 2 === 0 ? 5.4 : 8.5,
        i % 2 === 0 ? 'small_cottage' : 'medium_house'
      );
      addBoxBuilding(
        `sig-r-${i}`,
        19,
        cz - 6,
        i % 2 === 1 ? 8.0 : 12.0,
        i % 2 === 1 ? 6.6 : 9.4,
        i % 2 === 1 ? 5.6 : 9.0,
        i % 2 === 1 ? 'small_cottage' : 'medium_house'
      );
    }
    addBoxBuilding('sig-church', 31, -110, 14, 22, 18, 'church', 'Mariakyrkan');
    pois.push({ x: 13, z: -92, kind: 'landmark', name: 'Sigtuna Julmarknad' });
    roads.push({ points: [{ x: -34, z: -92 }, { x: 64, z: -92 }], widthM: 5, isMajor: false, name: 'Stora Torget' });
    forests.push({ centerX: -30, centerZ: -175, radiusM: 12, density: 0.42 });
  } else {
    // Uppsala: Frozen Fyrisån river + medium townhouses + twin-spire Uppsala Domkyrka!
    waters.push({
      points: [
        { x: -20, z: 30 },
        { x: -22, z: -110 },
        { x: -27, z: -240 },
      ],
      isPolygon: false,
      widthM: 16,
      name: 'Fyrisån',
    });
    for (let i = 0; i < 7; i++) {
      const cz = -18 - i * 28;
      addBoxBuilding(`upp-r-${i}`, 22, cz, 14.5, 13.5, 11.5 + (i % 2) * 3, 'medium_house');
      if (i % 2 === 0) {
        addBoxBuilding(`upp-l-${i}`, -39, cz - 8, 12, 11, 10.5, 'medium_house');
      }
    }
    addBoxBuilding('upp-dom', -40, -116, 20, 32, 26, 'church', 'Uppsala Domkyrka');
    pois.push({ x: -16, z: -116, kind: 'church', name: 'Uppsala Domkyrka' });
    roads.push({ points: [{ x: -65, z: -116 }, { x: 65, z: -116 }], widthM: 6, isMajor: false, name: 'Dombron' });
    forests.push({ centerX: 34, centerZ: -182, radiusM: 14, density: 0.42 });
  }

  return {
    version,
    biome: stop.biome,
    originLat: stop.lat,
    originLon: stop.lon,
    buildings,
    roads,
    waters,
    forests,
    pois,
  };
}

const OSM_CACHE_KEY = 'tesla-xmas-osm-cache-v3';

interface CachedOsmEntry {
  cellKey: string;
  savedAtMs: number;
  lat: number;
  lon: number;
  placeName: string;
  roadName: string;
  biome: OsmBiome;
  nearbyLandmark: string | null;
  nearbyChargerName: string | null;
  isNearRealTunnel: boolean;
  snapshot: OsmMapSnapshot;
}

function osmCellKey(lat: number, lon: number): string {
  return `${Math.round(lat / 0.003)}:${Math.round(lon / 0.005)}`;
}

export class OsmWorldDirector {
  private enabled = true;
  private isLiveOsm = false;
  private placeName = SWEDISH_WINTER_TOUR[0].placeName;
  private roadName = SWEDISH_WINTER_TOUR[0].roadName;
  private biome: OsmBiome = SWEDISH_WINTER_TOUR[0].biome;
  private nearbyLandmark: string | null = SWEDISH_WINTER_TOUR[0].nearbyLandmark;
  private nearbyChargerName: string | null = SWEDISH_WINTER_TOUR[0].nearbyChargerName;
  private countryCode: string | null = 'se';
  private isNearRealTunnel = false;
  private landmarkPulse = 0.7;

  private demoIdx = 0;
  private demoTravelM = 0;
  private snapshotVersion = 1;
  private snapshot: OsmMapSnapshot = buildDemoSnapshot(0, 1);

  private lastFetchMs = 0;
  private retryMap = false;
  private inflightAbort: AbortController | null = null;
  private pendingCacheTimer?: number;
  private pendingCacheIdle?: number;
  private lastCacheCheckCell = '';
  private lastCacheCheckMs = 0;
  private osmWorker: Worker | null | undefined = undefined;
  private nextWorkerReqId = 1;
  private pendingWorkerReqs = new Map<
    number,
    { resolve: (res: OsmExtractResult) => void; reject: (err: Error) => void; cleanup: () => void }
  >();
  private placeListeners = new Set<(state: OsmWorldState) => void>();

  constructor(liveOnly = false) {
    if (liveOnly) return;
    try {
      const saved = localStorage.getItem('tesla-xmas-osm');
      if (saved === '0') this.enabled = false;
    } catch {
      // Ignore storage access errors
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    try {
      localStorage.setItem('tesla-xmas-osm', enabled ? '1' : '0');
    } catch {
      // Ignore
    }
  }

  resetLiveRoute(): void {
    this.inflightAbort?.abort();
    this.inflightAbort = null;
    this.lastFetchMs = 0;
    this.lastCacheCheckCell = '';
    this.lastCacheCheckMs = 0;
    this.isLiveOsm = false;
    this.countryCode = null;
    this.snapshotVersion++;
  }

  onPlaceChange(cb: (state: OsmWorldState) => void): () => void {
    this.placeListeners.add(cb);
    return () => this.placeListeners.delete(cb);
  }

  private emitPlaceChange(): void {
    const snap = this.getState();
    for (const cb of this.placeListeners) {
      cb(snap);
    }
  }

  nextDemoStop(): void {
    this.demoIdx = (this.demoIdx + 1) % SWEDISH_WINTER_TOUR.length;
    this.demoTravelM = 0;
    const stop = SWEDISH_WINTER_TOUR[this.demoIdx];
    this.isLiveOsm = false;
    this.countryCode = 'se';
    this.placeName = stop.placeName;
    this.roadName = stop.roadName;
    this.biome = stop.biome;
    this.nearbyLandmark = stop.nearbyLandmark;
    this.nearbyChargerName = stop.nearbyChargerName;
    this.isNearRealTunnel = false;
    this.landmarkPulse = 1.0;
    this.snapshotVersion++;
    this.snapshot = buildDemoSnapshot(this.demoIdx, this.snapshotVersion);
    this.emitPlaceChange();
  }

  update(
    dt: number,
    source: DriveSource,
    lat: number,
    lon: number,
    isMoving: boolean,
    speedKmh = 55,
    gpsReady = true,
    headingDeg = 0,
    route?: { pointAhead(meters: number): { lat: number; lon: number } }
  ): OsmWorldState {
    if (this.landmarkPulse > 0) {
      this.landmarkPulse = Math.max(0, this.landmarkPulse - dt * 0.25);
    }

    if ((!this.enabled || source !== 'gps') && this.inflightAbort) {
      this.inflightAbort.abort();
      this.inflightAbort = null;
    }
    if (!this.enabled || source !== 'gps') this.lastFetchMs = 0;
    if (!this.enabled || (source === 'gps' && !gpsReady)) {
      return this.getState();
    }

    if (source === 'gps') {
      units.setGeoLocation(lat, lon, this.countryCode !== 'se' ? this.countryCode : null);
      const now = Date.now();
      if (!this.isLiveOsm) {
        const cell = osmCellKey(lat, lon);
        if (cell !== this.lastCacheCheckCell || now - this.lastCacheCheckMs >= 5000) {
          this.lastCacheCheckCell = cell;
          this.lastCacheCheckMs = now;
          this.tryHydrateFromCache(lat, lon);
        }
      }
      const distFromOrigin = this.isLiveOsm
        ? haversineMeters(this.snapshot.originLat, this.snapshot.originLon, lat, lon)
        : 9999;
      let forwardPastOrigin = 9999;
      if (this.isLiveOsm) {
        const hRad = (headingDeg * Math.PI) / 180;
        const rel = geoDeltaMeters(this.snapshot.originLat, this.snapshot.originLon, lat, lon);
        forwardPastOrigin = rel.x * Math.sin(hRad) - rel.z * Math.cos(hRad);
      }

      if (
        !this.inflightAbort &&
        (this.lastFetchMs === 0 ||
          (now - this.lastFetchMs >= 7000 &&
            (forwardPastOrigin >= 70 || distFromOrigin >= 180)) ||
          (now - this.lastFetchMs >= 14000 && (!this.isLiveOsm || this.retryMap)))
      ) {
        this.lastFetchMs = now;
        const ahead = isMoving ? Math.max(0, Math.min(105, speedKmh * 2.45)) : 0;
        void this.fetchLiveOsm(lat, lon, ahead, headingDeg, route?.pointAhead(ahead));
      }
    } else {
      // Curated offline Swedish Street-View corridors
      this.countryCode = 'se';
      units.setGeoLocation(lat, lon, 'se');
      if (this.isLiveOsm) {
        this.isLiveOsm = false;
        this.snapshotVersion++;
        this.snapshot = buildDemoSnapshot(this.demoIdx, this.snapshotVersion);
      }
      if (isMoving) {
        this.demoTravelM += (Math.max(12, speedKmh) / 3.6) * dt * 0.65;
        if (this.demoTravelM >= 185) {
          this.nextDemoStop();
        }
      }
    }

    return this.getState();
  }

  private tryHydrateFromCache(lat: number, lon: number): boolean {
    try {
      const raw = localStorage.getItem(OSM_CACHE_KEY);
      if (!raw) return false;
      const entries: CachedOsmEntry[] = JSON.parse(raw);
      if (!Array.isArray(entries)) return false;
      const now = Date.now();
      const match = entries.find(
        e => now - e.savedAtMs < 24 * 3600 * 1000 && haversineMeters(e.lat, e.lon, lat, lon) <= 280
      );
      if (!match?.snapshot?.roads?.length) return false;
      this.isLiveOsm = true;
      this.placeName = match.placeName;
      this.roadName = match.roadName;
      this.biome = match.biome;
      this.nearbyLandmark = match.nearbyLandmark;
      this.nearbyChargerName = match.nearbyChargerName;
      this.isNearRealTunnel = match.isNearRealTunnel;
      this.snapshotVersion++;
      this.snapshot = { ...match.snapshot, version: this.snapshotVersion };
      this.emitPlaceChange();
      return true;
    } catch {
      return false;
    }
  }

  private saveToCache(entry: CachedOsmEntry): void {
    if (this.pendingCacheTimer !== undefined) {
      window.clearTimeout(this.pendingCacheTimer);
      this.pendingCacheTimer = undefined;
    }
    if (this.pendingCacheIdle !== undefined && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(this.pendingCacheIdle);
      this.pendingCacheIdle = undefined;
    }

    const writeCompact = () => {
      this.pendingCacheTimer = undefined;
      this.pendingCacheIdle = undefined;
      try {
        const snap = entry.snapshot;
        const maxBSq = 360 * 360;
        const maxRSq = 420 * 420;
        const compactEntry: CachedOsmEntry = {
          ...entry,
          snapshot: {
            ...snap,
            buildings: snap.buildings.filter(b => b.centerX * b.centerX + b.centerZ * b.centerZ <= maxBSq).slice(0, 140),
            roads: snap.roads.filter(r => r.points.some(p => p.x * p.x + p.z * p.z <= maxRSq)),
            trees: snap.trees ? snap.trees.slice(0, 60) : undefined,
          },
        };
        localStorage.setItem(OSM_CACHE_KEY, JSON.stringify([compactEntry]));
      } catch {
        // Ignore quota / privacy storage failures
      }
    };

    const scheduleIdleWrite = () => {
      if (typeof window.requestIdleCallback === 'function') {
        this.pendingCacheIdle = window.requestIdleCallback((deadline) => {
          if (!deadline.didTimeout && deadline.timeRemaining() < 4) {
            scheduleIdleWrite();
            return;
          }
          writeCompact();
        }, { timeout: 2500 });
      } else {
        this.pendingCacheTimer = window.setTimeout(writeCompact, 800);
      }
    };
    scheduleIdleWrite();
  }

  private getOsmWorker(): Worker | null {
    if (this.osmWorker !== undefined) return this.osmWorker;
    if (typeof Worker === 'undefined') {
      this.osmWorker = null;
      return null;
    }
    try {
      const worker = new OsmWorker();
      worker.onmessage = (ev: MessageEvent<OsmWorkerResponse>) => {
        const msg = ev.data;
        if (!msg) return;
        const pending = this.pendingWorkerReqs.get(msg.reqId);
        if (!pending) return;
        this.pendingWorkerReqs.delete(msg.reqId);
        pending.cleanup();
        if (msg.type === 'result') {
          pending.resolve(msg.data);
        } else {
          pending.reject(new Error('OSM worker error'));
        }
      };
      worker.onerror = () => {
        this.osmWorker = null;
        for (const [id, pending] of this.pendingWorkerReqs) {
          this.pendingWorkerReqs.delete(id);
          pending.cleanup();
          pending.reject(new Error('OSM worker crashed'));
        }
        try {
          worker.terminate();
        } catch {
          // Ignore terminate failure
        }
      };
      this.osmWorker = worker;
      return worker;
    } catch {
      this.osmWorker = null;
      return null;
    }
  }

  private extractOsmOffMainThread(
    fetchLat: number,
    fetchLon: number,
    maxBuildings: number,
    signal: AbortSignal
  ): Promise<OsmExtractResult> {
    const worker = this.getOsmWorker();
    if (!worker) {
      return fetchAndExtractOsm(fetchLat, fetchLon, maxBuildings, signal);
    }

    return new Promise<OsmExtractResult>((resolve, reject) => {
      const reqId = this.nextWorkerReqId++;
      const onAbort = () => {
        const pending = this.pendingWorkerReqs.get(reqId);
        if (!pending) return;
        this.pendingWorkerReqs.delete(reqId);
        pending.cleanup();
        try {
          worker.postMessage({ type: 'abort', reqId });
        } catch {
          // Ignore postMessage errors
        }
        reject(new DOMException('Aborted', 'AbortError'));
      };
      const cleanup = () => signal.removeEventListener('abort', onAbort);
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      this.pendingWorkerReqs.set(reqId, { resolve, reject, cleanup });
      try {
        worker.postMessage({ type: 'fetch', reqId, fetchLat, fetchLon, maxBuildings });
      } catch {
        this.pendingWorkerReqs.delete(reqId);
        cleanup();
        this.osmWorker = null;
        fetchAndExtractOsm(fetchLat, fetchLon, maxBuildings, signal).then(resolve, reject);
      }
    }).catch((err) => {
      if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      return fetchAndExtractOsm(fetchLat, fetchLon, maxBuildings, signal);
    });
  }

  private async fetchLiveOsm(lat: number, lon: number, lookaheadM: number, headingDeg: number, target?: { lat: number; lon: number }): Promise<void> {
    this.inflightAbort?.abort();
    const ctrl = new AbortController();
    this.inflightAbort = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 16000);

    try {
      // Prefer the known route over a straight projection through a turn.
      const hRad = (headingDeg * Math.PI) / 180;
      const cosLat = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
      const fetchLat = target?.lat ?? lat + (Math.cos(hRad) * lookaheadM) / 110540;
      const fetchLon = target?.lon ?? lon + (Math.sin(hRad) * lookaheadM) / (111320 * cosLat);

      const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(
        5
      )}&lon=${lon.toFixed(5)}&zoom=18&addressdetails=1`;

      // Non-blocking reverse geocoding so 3D OSM geometry appears immediately without waiting on Nominatim
      void fetch(nomUrl, { signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(4000)]) })
        .then(r => (r.ok ? r.json() : null))
        .then(nomData => {
          if (ctrl.signal.aborted || !nomData?.address) return;
          const addr = nomData.address;
          const nextPlace = addr.city || addr.town || addr.village || addr.suburb || addr.municipality || this.placeName;
          const nextRoad = addr.road || addr.neighbourhood || this.roadName || nextPlace;
          const nextCountry = typeof addr.country_code === 'string' ? addr.country_code.toLowerCase() : this.countryCode;
          if (nextCountry) {
            this.countryCode = nextCountry;
            units.setGeoLocation(lat, lon, nextCountry);
          }
          if (nextPlace !== this.placeName || nextRoad !== this.roadName) {
            this.placeName = nextPlace;
            this.roadName = nextRoad;
            this.emitPlaceChange();
          }
        })
        .catch(() => {});

      const maxBuildings = isConstrainedGpu() ? 135 : 220;
      const extracted = await this.extractOsmOffMainThread(fetchLat, fetchLon, maxBuildings, ctrl.signal);
      if (ctrl.signal.aborted) return;

      const nextPlace = this.isLiveOsm ? this.placeName : '';
      const nextRoad = this.isLiveOsm ? this.roadName : '';
      const placeChanged =
        nextPlace !== this.placeName ||
        extracted.biome !== this.biome ||
        extracted.landmark !== this.nearbyLandmark;

      this.retryMap = false;
      this.isLiveOsm = true;
      this.placeName = nextPlace;
      this.roadName = nextRoad;
      this.biome = extracted.biome;
      this.nearbyLandmark = extracted.landmark;
      this.nearbyChargerName = extracted.charger;
      this.isNearRealTunnel = extracted.isNearRealTunnel;
      this.snapshotVersion++;
      this.snapshot = {
        version: this.snapshotVersion,
        biome: extracted.biome,
        originLat: extracted.originLat,
        originLon: extracted.originLon,
        buildings: extracted.buildings,
        distantBuildings: extracted.distantBuildings,
        trees: extracted.trees,
        woodland: extracted.woodland,
        streetLamps: extracted.streetLamps,
        trafficSignals: extracted.trafficSignals,
        crossings: extracted.crossings,
        roads: extracted.roads,
        waters: extracted.waters,
        forests: extracted.forests,
        pois: extracted.pois,
      };

      this.saveToCache({
        cellKey: osmCellKey(lat, lon),
        savedAtMs: Date.now(),
        lat,
        lon,
        placeName: nextPlace,
        roadName: nextRoad,
        biome: extracted.biome,
        nearbyLandmark: extracted.landmark,
        nearbyChargerName: extracted.charger,
        isNearRealTunnel: extracted.isNearRealTunnel,
        snapshot: this.snapshot,
      });

      if (placeChanged) {
        this.landmarkPulse = 1.0;
        this.emitPlaceChange();
      }
    } catch {
      this.retryMap = true;
    } finally {
      clearTimeout(timer);
      if (this.inflightAbort === ctrl) this.inflightAbort = null;
    }
  }

  getState(): OsmWorldState {
    return {
      enabled: this.enabled,
      isLiveOsm: this.isLiveOsm,
      placeName: this.placeName,
      roadName: this.roadName,
      biome: this.biome,
      nearbyLandmark: this.nearbyLandmark,
      nearbyChargerName: this.nearbyChargerName,
      isNearRealTunnel: this.isNearRealTunnel,
      landmarkPulse: this.landmarkPulse,
      snapshot: this.snapshot,
      buildingCount: this.snapshot.buildings.length,
      waterCount: this.snapshot.waters.length,
      forestCount: this.snapshot.forests.length,
      demoTravelM: this.demoTravelM,
      countryCode: this.countryCode,
    };
  }
}
