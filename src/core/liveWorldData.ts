export interface LiveFlight {
  callsign: string;
  hex?: string;
  aircraft?: string;
  registration?: string;
  airline?: string;
  originLabel?: string;
  destinationLabel?: string;
  routeResolved?: boolean;
  altitudeM: number;
  headingDeg: number;
  groundspeedKts: number;
  bearingDeg: number;
  distanceKm: number;
  isLive: boolean;
}

export interface LiveWorldState {
  kpIndex: number;
  auroraLiveBoost: number;
  isAuroraAlert: boolean;
  kpLive: boolean;

  issLat: number;
  issLon: number;
  issDistanceKm: number;
  issBearingDeg: number;
  issVelocityKmh: number;
  issNearby: boolean;
  issLive: boolean;

  nextSpaceXName: string;
  nextSpaceXNetIso: string | null;
  nextSpaceXCountdown: string;
  nextSpaceXLaunchToday: boolean;
  spaceXLive: boolean;

  flights: LiveFlight[];
  flightsLive: boolean;
}

interface AdsbDbAirport {
  municipality?: string;
  name?: string;
  iata_code?: string;
  icao_code?: string;
  latitude?: number;
  longitude?: number;
}

interface AdsbDbFlightRoute {
  callsign?: string;
  callsign_iata?: string;
  airline?: { name?: string };
  origin?: AdsbDbAirport;
  destination?: AdsbDbAirport;
}

interface RegionalFlightSeed {
  callsign: string;
  airline: string;
  aircraft: string;
  originLabel: string;
  destinationLabel: string;
  altitudeM: number;
  groundspeedKts: number;
  baseBearing: number;
  headingDeg: number;
  distanceKm: number;
  resolved: boolean;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDegBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Dead-reckons an aircraft's geographic coordinates forward from its last ADS-B fix
 * using its reported track (degrees true) and groundspeed (knots).
 */
function deadReckonLatLon(
  lat: number,
  lon: number,
  trackDeg: number,
  groundspeedKts: number,
  elapsedSec: number,
  out: { lat: number; lon: number } = { lat: 0, lon: 0 }
): { lat: number; lon: number } {
  const clampedSec = Math.max(0, Math.min(45, elapsedSec));
  if (clampedSec <= 0 || groundspeedKts <= 5 || !Number.isFinite(trackDeg)) {
    out.lat = lat;
    out.lon = lon;
    return out;
  }
  const distM = groundspeedKts * 0.514444 * clampedSec;
  const rad = (trackDeg * Math.PI) / 180;
  const dNorthM = Math.cos(rad) * distM;
  const dEastM = Math.sin(rad) * distM;
  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  out.lat = lat + dNorthM / 111320;
  out.lon = lon + dEastM / (111320 * cosLat);
  return out;
}

function formatAirport(a?: AdsbDbAirport): string {
  if (!a) return 'Okänd';
  const city = a.municipality || a.name;
  const code = a.iata_code || a.icao_code;
  return [city, code].filter(Boolean).join(' · ') || 'Okänd';
}

function formatCountdown(
  netIso: string | null,
  out: { label: string; isToday: boolean } = { label: 'T-12h 40m', isToday: false }
): { label: string; isToday: boolean } {
  if (!netIso) {
    out.label = 'T-12h 40m';
    out.isToday = false;
    return out;
  }
  const targetMs = Date.parse(netIso);
  if (!Number.isFinite(targetMs)) {
    out.label = 'T-12h 40m';
    out.isToday = false;
    return out;
  }
  const diffSec = Math.round((targetMs - Date.now()) / 1000);
  const absH = Math.abs(diffSec) / 3600;
  const isToday = absH <= 18;
  if (diffSec <= 0) {
    const minsAgo = Math.round(Math.abs(diffSec) / 60);
    out.label = minsAgo < 90 ? `T+${minsAgo}m LIVE!` : 'LIFTOFF!';
    out.isToday = isToday;
    return out;
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) {
    out.label = `T-${days}d ${hours}h`;
    out.isToday = false;
    return out;
  }
  out.label = `T-${hours}h ${String(mins).padStart(2, '0')}m`;
  out.isToday = isToday;
  return out;
}

const MAX_LIVE_FLIGHTS = 10;

function pickRegionalSeeds(lat: number, lon: number): RegionalFlightSeed[] {
  if (lat > 54.5 && lon > 4 && lon < 32) {
    return [
      { callsign: 'SAS403', airline: 'SAS', aircraft: 'Starman Roadster', originLabel: 'Stockholm · ARN', destinationLabel: 'Köpenhamn · CPH', altitudeM: 9600, groundspeedKts: 448, baseBearing: 124, headingDeg: 205, distanceKm: 18, resolved: false },
      { callsign: 'SAS142', airline: 'SAS', aircraft: 'Starman Roadster', originLabel: 'Oslo · OSL', destinationLabel: 'Stockholm · ARN', altitudeM: 10200, groundspeedKts: 462, baseBearing: 162, headingDeg: 95, distanceKm: 21, resolved: false },
      { callsign: 'FIN801', airline: 'Finnair', aircraft: 'Starman Roadster', originLabel: 'Helsingfors · HEL', destinationLabel: 'London · LHR', altitudeM: 10900, groundspeedKts: 485, baseBearing: 248, headingDeg: 245, distanceKm: 24, resolved: false },
      { callsign: 'DLH801', airline: 'Lufthansa', aircraft: 'Starman Roadster', originLabel: 'Stockholm · ARN', destinationLabel: 'Frankfurt · FRA', altitudeM: 8800, groundspeedKts: 430, baseBearing: 22, headingDeg: 192, distanceKm: 19, resolved: false },
    ];
  }
  if (lon > -15 && lon <= 40 && lat > 34) {
    return [
      { callsign: 'BAW781', airline: 'British Airways', aircraft: 'Starman Roadster', originLabel: 'London · LHR', destinationLabel: 'Paris · CDG', altitudeM: 10100, groundspeedKts: 455, baseBearing: 126, headingDeg: 235, distanceKm: 18, resolved: false },
      { callsign: 'KLM1109', airline: 'KLM', aircraft: 'Starman Roadster', originLabel: 'Amsterdam · AMS', destinationLabel: 'Zürich · ZRH', altitudeM: 9400, groundspeedKts: 442, baseBearing: 168, headingDeg: 165, distanceKm: 22, resolved: false },
      { callsign: 'AFR1062', airline: 'Air France', aircraft: 'Starman Roadster', originLabel: 'Paris · CDG', destinationLabel: 'Milano · MXP', altitudeM: 10600, groundspeedKts: 450, baseBearing: 256, headingDeg: 135, distanceKm: 24, resolved: false },
      { callsign: 'DLH400', airline: 'Lufthansa', aircraft: 'Starman Roadster', originLabel: 'Frankfurt · FRA', destinationLabel: 'New York · JFK', altitudeM: 11200, groundspeedKts: 492, baseBearing: 28, headingDeg: 295, distanceKm: 20, resolved: false },
    ];
  }
  if (lon < -105) {
    return [
      { callsign: 'UAL1', airline: 'United Airlines', aircraft: 'Starman Roadster', originLabel: 'San Francisco · SFO', destinationLabel: 'Singapore · SIN', altitudeM: 10900, groundspeedKts: 495, baseBearing: 120, headingDeg: 290, distanceKm: 18, resolved: false },
      { callsign: 'DAL40', airline: 'Delta Air Lines', aircraft: 'Starman Roadster', originLabel: 'Los Angeles · LAX', destinationLabel: 'Sydney · SYD', altitudeM: 10400, groundspeedKts: 488, baseBearing: 166, headingDeg: 235, distanceKm: 22, resolved: false },
      { callsign: 'UAL218', airline: 'United Airlines', aircraft: 'Starman Roadster', originLabel: 'Los Angeles · LAX', destinationLabel: 'New York · JFK', altitudeM: 11100, groundspeedKts: 505, baseBearing: 252, headingDeg: 75, distanceKm: 24, resolved: false },
      { callsign: 'SWA412', airline: 'Southwest', aircraft: 'Starman Roadster', originLabel: 'Las Vegas · LAS', destinationLabel: 'San Francisco · SFO', altitudeM: 10200, groundspeedKts: 468, baseBearing: 24, headingDeg: 310, distanceKm: 20, resolved: false },
    ];
  }
  if (lon < -45) {
    return [
      { callsign: 'AAL100', airline: 'American Airlines', aircraft: 'Starman Roadster', originLabel: 'New York · JFK', destinationLabel: 'London · LHR', altitudeM: 11100, groundspeedKts: 505, baseBearing: 120, headingDeg: 55, distanceKm: 19, resolved: false },
      { callsign: 'DAL4', airline: 'Delta Air Lines', aircraft: 'Starman Roadster', originLabel: 'New York · JFK', destinationLabel: 'Paris · CDG', altitudeM: 10800, groundspeedKts: 492, baseBearing: 166, headingDeg: 62, distanceKm: 22, resolved: false },
      { callsign: 'ACA872', airline: 'Air Canada', aircraft: 'Starman Roadster', originLabel: 'Toronto · YYZ', destinationLabel: 'Frankfurt · FRA', altitudeM: 10600, groundspeedKts: 480, baseBearing: 252, headingDeg: 50, distanceKm: 24, resolved: false },
      { callsign: 'UAL14', airline: 'United Airlines', aircraft: 'Starman Roadster', originLabel: 'Newark · EWR', destinationLabel: 'London · LHR', altitudeM: 11300, groundspeedKts: 500, baseBearing: 24, headingDeg: 58, distanceKm: 20, resolved: false },
    ];
  }
  return [
    { callsign: 'UAE1', airline: 'Emirates', aircraft: 'Starman Roadster', originLabel: 'Dubai · DXB', destinationLabel: 'London · LHR', altitudeM: 11200, groundspeedKts: 502, baseBearing: 122, headingDeg: 305, distanceKm: 19, resolved: false },
    { callsign: 'SIA308', airline: 'Singapore Airlines', aircraft: 'Starman Roadster', originLabel: 'Singapore · SIN', destinationLabel: 'London · LHR', altitudeM: 10800, groundspeedKts: 490, baseBearing: 164, headingDeg: 315, distanceKm: 23, resolved: false },
    { callsign: 'ANA211', airline: 'ANA', aircraft: 'Starman Roadster', originLabel: 'Tokyo · HND', destinationLabel: 'London · LHR', altitudeM: 10900, groundspeedKts: 486, baseBearing: 244, headingDeg: 335, distanceKm: 22, resolved: false },
    { callsign: 'QFA1', airline: 'Qantas', aircraft: 'Starman Roadster', originLabel: 'Sydney · SYD', destinationLabel: 'London · LHR', altitudeM: 11500, groundspeedKts: 498, baseBearing: 26, headingDeg: 310, distanceKm: 20, resolved: false },
  ];
}

interface AircraftReport {
  hex: string;
  flight?: string;
  lat?: number;
  lon?: number;
  origin?: string;
  destination?: string;
  alt_baro?: number | string;
  gs?: number;
  track?: number;
  t?: string;
  r?: string;
  seen_pos?: number;
}

export class LiveWorldDataManager {
  private lastLat = 59.3992;
  private lastLon = 18.0894;

  private lastKpFetchMs = 0;
  private lastIssFetchMs = 0;
  private lastSpaceXFetchMs = 0;
  private lastFlightsFetchMs = 0;
  private lastRouteSeedMs = 0;
  private regionKey = '';
  private regionalSeeds: RegionalFlightSeed[] = pickRegionalSeeds(59.3992, 18.0894);

  private kpIndex = 3.3;
  private kpLive = false;

  private issLat = 51.5;
  private issLon = 10.2;
  private issVelocityKmh = 27600;
  private issLive = false;

  private nextSpaceXName = 'Falcon 9 · Starlink Holiday';
  private nextSpaceXNetIso: string | null = null;
  private spaceXLive = false;

  private aircraft: AircraftReport[] = [];
  private flightsFetchedAtMs = 0;
  private lastFetchLat = NaN;
  private lastFetchLon = NaN;
  private gpsFlights = false;
  private flightRequest = 0;
  private flightsLive = false;
  private readonly inFlightRoutes = new Set<string>();
  private readonly drPosOut = { lat: 0, lon: 0 };
  private readonly countdownOut = { label: 'T-12h 40m', isToday: false };
  private readonly seenAircraft = new Set<string>();
  private readonly nearbyScratch: LiveFlight[] = [];
  private readonly nearbyPool: LiveFlight[] = [];
  private readonly regionalOut: LiveFlight[] = [];
  private readonly stateOut: LiveWorldState = {
    kpIndex: 3.3,
    auroraLiveBoost: 1.38,
    isAuroraAlert: false,
    kpLive: false,
    issLat: 51.5,
    issLon: 10.2,
    issDistanceKm: 0,
    issBearingDeg: 0,
    issVelocityKmh: 27600,
    issNearby: true,
    issLive: false,
    nextSpaceXName: 'Falcon 9 · Starlink Holiday',
    nextSpaceXNetIso: null,
    nextSpaceXCountdown: 'T-12h 40m',
    nextSpaceXLaunchToday: false,
    spaceXLive: false,
    flights: [],
    flightsLive: false,
  };

  private async fetchJson<T>(url: string, timeoutMs = 8000): Promise<T | null> {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }

  private refreshKp(now: number): void {
    if (this.lastKpFetchMs !== 0 && now - this.lastKpFetchMs < 15 * 60 * 1000) return;
    this.lastKpFetchMs = now;

    void this.fetchJson<unknown>(
      'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
      7000
    ).then((data) => {
      if (!Array.isArray(data) || data.length === 0) return;
      const last = data[data.length - 1];
      let parsed = NaN;
      if (last && typeof last === 'object' && !Array.isArray(last)) {
        const kpVal = (last as { Kp?: number | string }).Kp;
        parsed = Number(kpVal);
      } else if (Array.isArray(last) && last.length >= 2) {
        parsed = Number(last[1]);
      }
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 9.5) {
        this.kpIndex = Math.round(parsed * 10) / 10;
        this.kpLive = true;
      }
    });
  }

  private refreshIss(now: number): void {
    if (this.lastIssFetchMs !== 0 && now - this.lastIssFetchMs < 45 * 1000) return;
    this.lastIssFetchMs = now;

    void this.fetchJson<{ latitude?: number; longitude?: number; velocity?: number }>(
      'https://api.wheretheiss.at/v1/satellites/25544',
      6500
    ).then((data) => {
      if (!data) return;
      if (
        typeof data.latitude === 'number' &&
        typeof data.longitude === 'number' &&
        Number.isFinite(data.latitude) &&
        Number.isFinite(data.longitude)
      ) {
        this.issLat = data.latitude;
        this.issLon = data.longitude;
        if (typeof data.velocity === 'number' && Number.isFinite(data.velocity)) {
          this.issVelocityKmh = Math.round(data.velocity);
        }
        this.issLive = true;
      }
    });
  }

  private refreshSpaceX(now: number): void {
    if (this.lastSpaceXFetchMs !== 0 && now - this.lastSpaceXFetchMs < 30 * 60 * 1000) return;
    this.lastSpaceXFetchMs = now;

    void this.fetchJson<{ results?: Array<{ name?: string; net?: string }> }>(
      'https://lldev.thespacedevs.com/2.2.0/launch/upcoming/?search=SpaceX&limit=1',
      8000
    ).then((data) => {
      const first = data?.results?.[0];
      if (!first) return;
      if (typeof first.name === 'string' && first.name.trim()) {
        this.nextSpaceXName = first.name.trim().slice(0, 38);
      }
      if (typeof first.net === 'string') {
        this.nextSpaceXNetIso = first.net;
      }
      this.spaceXLive = true;
    });
  }

  private refreshRegionalRoutes(now: number): void {
    const newRegionKey = `${Math.round(this.lastLat / 5)}:${Math.round(this.lastLon / 5)}`;
    if (newRegionKey !== this.regionKey) {
      this.regionKey = newRegionKey;
      this.regionalSeeds = pickRegionalSeeds(this.lastLat, this.lastLon);
      this.lastRouteSeedMs = 0;
    }
    if (this.lastRouteSeedMs !== 0 && now - this.lastRouteSeedMs < 10 * 60 * 1000) return;
    this.lastRouteSeedMs = now;

    this.regionalSeeds.forEach((seed) => {
      if (seed.resolved || this.inFlightRoutes.has(seed.callsign)) return;
      this.inFlightRoutes.add(seed.callsign);
      void this.fetchJson<{ response?: { flightroute?: AdsbDbFlightRoute } }>(
        `https://api.adsbdb.com/v0/callsign/${encodeURIComponent(seed.callsign)}`,
        6000
      )
        .then((data) => {
          const route = data?.response?.flightroute;
          if (!route) return;
          if (route.airline?.name) seed.airline = route.airline.name;
          if (route.origin) seed.originLabel = formatAirport(route.origin);
          if (route.destination) seed.destinationLabel = formatAirport(route.destination);
          if (
            Number.isFinite(route.origin?.latitude) &&
            Number.isFinite(route.origin?.longitude) &&
            Number.isFinite(route.destination?.latitude) &&
            Number.isFinite(route.destination?.longitude)
          ) {
            seed.headingDeg = Math.round(
              bearingDegBetween(
                route.origin!.latitude!,
                route.origin!.longitude!,
                route.destination!.latitude!,
                route.destination!.longitude!
              )
            );
          }
          seed.resolved = true;
        })
        .finally(() => {
          this.inFlightRoutes.delete(seed.callsign);
        });
    });
  }

  resetLocation(lat?: number, lon?: number): void {
    this.flightRequest++;
    this.aircraft = [];
    this.flightsLive = false;
    this.lastFlightsFetchMs = 0;
    this.flightsFetchedAtMs = 0;
    this.lastRouteSeedMs = 0;
    this.regionKey = '';
    this.lastFetchLat = NaN;
    this.lastFetchLon = NaN;
    if (lat !== undefined && lon !== undefined) {
      this.lastLat = lat;
      this.lastLon = lon;
      this.regionalSeeds = pickRegionalSeeds(lat, lon);
      this.regionKey = `${Math.round(lat / 5)}:${Math.round(lon / 5)}`;
    }
  }

  private refreshFlights(now: number): void {
    if (now - this.lastFlightsFetchMs < 20000) return;
    this.lastFlightsFetchMs = now;
    this.lastFetchLat = this.lastLat;
    this.lastFetchLon = this.lastLon;
    const request = ++this.flightRequest;
    const path = `api/flights?lat=${this.lastLat.toFixed(2)}&lon=${this.lastLon.toFixed(2)}&dist=60`;
    const url = typeof document !== 'undefined' ? new URL(path, document.baseURI).href : `/${path}`;
    void this.fetchJson<{ ac?: AircraftReport[]; now?: number }>(url, 7000).then(data => {
      if (request !== this.flightRequest) return;
      this.flightsLive = Array.isArray(data?.ac);
      this.aircraft = data?.ac ?? [];
      const received = Date.now();
      // The edge can return a cached snapshot. Its timestamp is in seconds.
      this.flightsFetchedAtMs = data?.now ? Math.min(received, data.now * 1000) : received;
    });
  }

  update(lat: number, lon: number, fetchLiveFlights: boolean, hasFix: boolean): void {
    const movedFar =
      Number.isFinite(this.lastFetchLat) &&
      haversineKm(this.lastFetchLat, this.lastFetchLon, lat, lon) > 20;
    if (this.gpsFlights !== fetchLiveFlights || movedFar) {
      this.resetLocation(lat, lon);
    }
    this.gpsFlights = fetchLiveFlights;
    this.lastLat = lat;
    this.lastLon = lon;
    const now = Date.now();
    this.refreshKp(now);
    this.refreshIss(now);
    this.refreshSpaceX(now);
    this.refreshRegionalRoutes(now);
    if (fetchLiveFlights && hasFix) this.refreshFlights(now);
  }

  getState(viewDeg = 0, halfFovDeg = 180): LiveWorldState {
    const lat = this.lastLat;
    const lon = this.lastLon;

    const issDistanceKm = Math.round(haversineKm(lat, lon, this.issLat, this.issLon));
    const issBearingDeg = Math.round(bearingDegBetween(lat, lon, this.issLat, this.issLon));
    const issNearby = issDistanceKm <= 2600 || !this.issLive;

    const cd = formatCountdown(this.nextSpaceXNetIso, this.countdownOut);

    const nowMs = Date.now();
    const pollAgeSec = this.flightsFetchedAtMs > 0 ? Math.max(0, (nowMs - this.flightsFetchedAtMs) / 1000) : 0;
    const nearby = this.nearbyScratch;
    nearby.length = 0;
    this.seenAircraft.clear();
    let poolIdx = 0;
    for (let i = 0; i < this.aircraft.length; i++) {
      const p = this.aircraft[i];
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || typeof p.alt_baro !== 'number' ||
          !Number.isFinite(p.alt_baro) || p.alt_baro < 300 || !p.hex ||
          pollAgeSec + (p.seen_pos ?? 0) > 60) continue;
      const hex = p.hex.trim().toLowerCase();
      if (!hex || this.seenAircraft.has(hex)) continue;
      const gsKts = p.gs ?? 0;
      const trackDeg = p.track ?? 0;
      const elapsedSec = pollAgeSec + Math.min(20, Math.max(0, p.seen_pos ?? 0));
      const pos = deadReckonLatLon(p.lat!, p.lon!, trackDeg, gsKts, elapsedSec, this.drPosOut);
      const distanceKm = haversineKm(lat, lon, pos.lat, pos.lon);
      if (distanceKm > 111.2) continue;
      this.seenAircraft.add(hex);
      const cleanFlight = p.flight?.trim();
      const hasSeededRoute = Boolean(p.origin?.trim() && p.destination?.trim());
      let item = this.nearbyPool[poolIdx];
      if (!item) {
        item = {
          callsign: '',
          altitudeM: 0,
          headingDeg: 0,
          groundspeedKts: 0,
          bearingDeg: 0,
          distanceKm: 0,
          isLive: true,
        };
        this.nearbyPool.push(item);
      }
      poolIdx++;
      item.callsign = cleanFlight || p.r || p.hex;
      item.hex = hex;
      item.aircraft = p.t;
      item.registration = p.r;
      item.airline = undefined;
      item.originLabel = hasSeededRoute ? p.origin!.trim() : undefined;
      item.destinationLabel = hasSeededRoute ? p.destination!.trim() : undefined;
      item.routeResolved = false;
      item.altitudeM = Math.round(p.alt_baro * 0.3048);
      item.groundspeedKts = gsKts;
      item.headingDeg = trackDeg;
      item.bearingDeg = bearingDegBetween(lat, lon, pos.lat, pos.lon);
      item.distanceKm = distanceKm;
      item.isLive = true;
      nearby.push(item);
    }

    if (nearby.length > 1) {
      nearby.sort((a, b) => {
        // Avoid spending every model slot on flights behind the camera.
        const aVisible = Math.abs(((a.bearingDeg - viewDeg + 540) % 360) - 180) <= halfFovDeg;
        const bVisible = Math.abs(((b.bearingDeg - viewDeg + 540) % 360) - 180) <= halfFovDeg;
        if (aVisible !== bVisible) return aVisible ? -1 : 1;
        const aNamed = a.callsign !== (a.registration || a.hex);
        const bNamed = b.callsign !== (b.registration || b.hex);
        if (aNamed !== bNamed) return aNamed ? -1 : 1;
        return a.distanceKm - b.distanceKm;
      });
    }
    if (nearby.length > MAX_LIVE_FLIGHTS) {
      nearby.length = MAX_LIVE_FLIGHTS;
    }

    // A successful empty report is different from an unavailable feed.
    const useLiveNearby = this.gpsFlights && this.flightsLive;
    const hasLiveNearby = this.flightsLive && nearby.length > 0;

    if (!useLiveNearby) {
      const t = nowMs / 1000;
      const seeds = this.regionalSeeds;
      this.regionalOut.length = seeds.length;
      for (let idx = 0; idx < seeds.length; idx++) {
        const s = seeds[idx];
        // Physically accurate straight-line transit along each aircraft's true headingDeg & groundspeedKts
        // across a 64 km sky corridor (no pendulum wobble or flying sideways/backwards).
        const speedKmS = (s.groundspeedKts * 0.514444) / 1000;
        const baseRad = (s.baseBearing * Math.PI) / 180;
        const baseEastKm = Math.sin(baseRad) * s.distanceKm;
        const baseNorthKm = Math.cos(baseRad) * s.distanceKm;
        const headRad = (s.headingDeg * Math.PI) / 180;
        const dirEast = Math.sin(headRad);
        const dirNorth = Math.cos(headRad);
        const baseAlong = baseEastKm * dirEast + baseNorthKm * dirNorth;
        const perpEast = baseEastKm - dirEast * baseAlong;
        const perpNorth = baseNorthKm - dirNorth * baseAlong;
        const corridorKm = 64;
        const alongKm = (((t * speedKmS + idx * 17.3) % corridorKm) + corridorKm) % corridorKm - corridorKm * 0.5;
        const curEastKm = perpEast + dirEast * alongKm;
        const curNorthKm = perpNorth + dirNorth * alongKm;
        const bearingDeg = ((Math.atan2(curEastKm, curNorthKm) * 180) / Math.PI + 360) % 360;
        const distanceKm = Math.max(4, Math.hypot(curEastKm, curNorthKm));

        let item = this.regionalOut[idx];
        if (!item) {
          item = {
            callsign: s.callsign,
            altitudeM: s.altitudeM,
            headingDeg: s.headingDeg,
            groundspeedKts: s.groundspeedKts,
            bearingDeg,
            distanceKm,
            isLive: false,
          };
          this.regionalOut[idx] = item;
        }
        item.callsign = s.callsign;
        item.hex = undefined;
        item.aircraft = s.aircraft;
        item.registration = undefined;
        item.airline = s.airline;
        item.originLabel = s.originLabel;
        item.destinationLabel = s.destinationLabel;
        item.routeResolved = false;
        item.altitudeM = s.altitudeM;
        item.groundspeedKts = s.groundspeedKts;
        item.headingDeg = s.headingDeg;
        item.bearingDeg = bearingDeg;
        item.distanceKm = distanceKm;
        item.isLive = false;
      }
    }

    const flights = useLiveNearby ? nearby : this.regionalOut;
    const isAuroraAlert = this.kpIndex >= 4.0;
    const auroraLiveBoost = Math.max(0.75, Math.min(2.15, 0.72 + this.kpIndex * 0.2));

    const out = this.stateOut;
    out.kpIndex = this.kpIndex;
    out.auroraLiveBoost = auroraLiveBoost;
    out.isAuroraAlert = isAuroraAlert;
    out.kpLive = this.kpLive;
    out.issLat = this.issLat;
    out.issLon = this.issLon;
    out.issDistanceKm = issDistanceKm;
    out.issBearingDeg = issBearingDeg;
    out.issVelocityKmh = this.issVelocityKmh;
    out.issNearby = issNearby;
    out.issLive = this.issLive;
    out.nextSpaceXName = this.nextSpaceXName;
    out.nextSpaceXNetIso = this.nextSpaceXNetIso;
    out.nextSpaceXCountdown = cd.label;
    out.nextSpaceXLaunchToday = cd.isToday;
    out.spaceXLive = this.spaceXLive;
    out.flights = flights;
    out.flightsLive = hasLiveNearby;
    return out;
  }
}
