interface PagesContext {
  request: Request;
  waitUntil?: (promise: Promise<unknown>) => void;
}

interface UpstreamAircraft {
  hex?: string;
  flight?: string;
  r?: string;
  t?: string;
  origin?: string;
  destination?: string;
  alt_baro?: number | string;
  gs?: number;
  track?: number;
  lat?: number;
  lon?: number;
  seen_pos?: number;
}

interface CompactAircraft {
  hex: string;
  flight?: string;
  r?: string;
  t?: string;
  origin?: string;
  destination?: string;
  alt_baro: number;
  gs: number;
  track: number;
  lat: number;
  lon: number;
  seen_pos: number;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const UPSTREAM_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

function approxDistSq(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const cosLat = Math.cos((lat1 * Math.PI) / 180);
  const dLat = lat2 - lat1;
  const dLon = (lon2 - lon1) * cosLat;
  return dLat * dLat + dLon * dLon;
}

function normalizeAdsbList(
  rawList: UpstreamAircraft[] | undefined,
  refLat: number,
  refLon: number
): CompactAircraft[] {
  if (!Array.isArray(rawList)) return [];
  const valid: Array<{ item: CompactAircraft; hasFlight: boolean; distSq: number }> = [];

  for (const p of rawList) {
    if (
      !p ||
      typeof p.hex !== 'string' ||
      !p.hex.trim() ||
      typeof p.lat !== 'number' ||
      typeof p.lon !== 'number' ||
      !Number.isFinite(p.lat) ||
      !Number.isFinite(p.lon) ||
      typeof p.alt_baro !== 'number' ||
      !Number.isFinite(p.alt_baro) ||
      p.alt_baro < 300
    ) {
      continue;
    }
    const seenPos = typeof p.seen_pos === 'number' && Number.isFinite(p.seen_pos) ? p.seen_pos : 0;
    if (seenPos > 60) continue;

    const flight = typeof p.flight === 'string' ? p.flight.trim() : '';
    const reg = typeof p.r === 'string' ? p.r.trim() : '';
    const type = typeof p.t === 'string' ? p.t.trim() : '';
    const origin = typeof p.origin === 'string' ? p.origin.trim() : '';
    const destination = typeof p.destination === 'string' ? p.destination.trim() : '';
    const gs = typeof p.gs === 'number' && Number.isFinite(p.gs) ? Math.round(p.gs * 10) / 10 : 0;
    const track = typeof p.track === 'number' && Number.isFinite(p.track) ? Math.round(p.track * 10) / 10 : 0;

    const item: CompactAircraft = {
      hex: p.hex.trim(),
      alt_baro: Math.round(p.alt_baro),
      gs,
      track,
      lat: p.lat,
      lon: p.lon,
      seen_pos: Math.round(seenPos * 10) / 10,
    };
    if (flight) item.flight = flight;
    if (reg) item.r = reg;
    if (type) item.t = type;
    if (origin) item.origin = origin;
    if (destination) item.destination = destination;

    valid.push({
      item,
      hasFlight: Boolean(flight),
      distSq: approxDistSq(refLat, refLon, p.lat, p.lon),
    });
  }

  valid.sort((a, b) => {
    if (a.hasFlight !== b.hasFlight) return a.hasFlight ? -1 : 1;
    return a.distSq - b.distSq;
  });

  return valid.slice(0, 32).map((entry) => entry.item);
}

async function fetchJsonWithDiag(
  url: string,
  extraHeaders?: Record<string, string>
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(url, {
      headers: extraHeaders ? { ...UPSTREAM_HEADERS, ...extraHeaders } : UPSTREAM_HEADERS,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, error: msg.slice(0, 120) };
  } finally {
    clearTimeout(timer);
  }
}

function boundsForDist(lat: number, lon: number, distNm: number) {
  const dLat = (distNm * 1.852) / 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLon = dLat / cosLat;
  return {
    lamin: Math.max(-90, lat - dLat).toFixed(3),
    lamax: Math.min(90, lat + dLat).toFixed(3),
    lomin: Math.max(-180, lon - dLon).toFixed(3),
    lomax: Math.min(180, lon + dLon).toFixed(3),
  };
}

async function fetchAdsbFi(
  lat: number,
  lon: number,
  dist: number,
  errors: Record<string, string>
): Promise<CompactAircraft[] | null> {
  const res = await fetchJsonWithDiag(`https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${dist}`);
  if (!res.ok) {
    errors['adsb.fi'] = res.error;
    return null;
  }
  const data = res.data as { aircraft?: UpstreamAircraft[] };
  if (!Array.isArray(data?.aircraft)) {
    errors['adsb.fi'] = 'invalid payload';
    return null;
  }
  return normalizeAdsbList(data.aircraft, lat, lon);
}

async function fetchAdsbLol(
  lat: number,
  lon: number,
  dist: number,
  errors: Record<string, string>
): Promise<CompactAircraft[] | null> {
  const res = await fetchJsonWithDiag(`https://api.adsb.lol/v2/point/${lat}/${lon}/${dist}`);
  if (!res.ok) {
    errors['adsb.lol'] = res.error;
    return null;
  }
  const data = res.data as { ac?: UpstreamAircraft[] };
  if (!Array.isArray(data?.ac)) {
    errors['adsb.lol'] = 'invalid payload';
    return null;
  }
  return normalizeAdsbList(data.ac, lat, lon);
}

async function fetchFr24(
  lat: number,
  lon: number,
  dist: number,
  errors: Record<string, string>
): Promise<CompactAircraft[] | null> {
  const b = boundsForDist(lat, lon, dist);
  const url = `https://data-cloud.flightradar24.com/zones/fcgi/feed.js?bounds=${b.lamax},${b.lamin},${b.lomin},${b.lomax}&faa=1&satellite=1&mlat=1&flarm=1&adsb=1&gnd=0&air=1&vehicles=0&estimated=0&gliders=0&stats=0`;
  const res = await fetchJsonWithDiag(url, { Referer: 'https://www.flightradar24.com/' });
  if (!res.ok) {
    errors.fr24 = res.error;
    return null;
  }
  if (!res.data || typeof res.data !== 'object') {
    errors.fr24 = 'invalid payload';
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const mapped: UpstreamAircraft[] = [];
  let sawFeedArray = false;

  for (const val of Object.values(res.data as Record<string, unknown>)) {
    if (!Array.isArray(val) || val.length < 17) continue;
    sawFeedArray = true;
    const hex = typeof val[0] === 'string' ? val[0].trim() : '';
    const sLat = val[1];
    const sLon = val[2];
    const track = val[3];
    const altBaro = val[4];
    const gs = val[5];
    const type = typeof val[8] === 'string' ? val[8].trim() : '';
    const reg = typeof val[9] === 'string' ? val[9].trim() : '';
    const ts = typeof val[10] === 'number' ? val[10] : nowSec;
    const origin = typeof val[11] === 'string' ? val[11].trim() : '';
    const destination = typeof val[12] === 'string' ? val[12].trim() : '';
    const iataFlight = typeof val[13] === 'string' ? val[13].trim() : '';
    const onGround = val[14] === 1;
    const icaoCallsign = typeof val[16] === 'string' ? val[16].trim() : '';

    if (onGround || typeof sLat !== 'number' || typeof sLon !== 'number' || typeof altBaro !== 'number' || altBaro < 300) {
      continue;
    }
    mapped.push({
      hex,
      flight: icaoCallsign || iataFlight || undefined,
      r: reg || undefined,
      t: type || undefined,
      origin: origin || undefined,
      destination: destination || undefined,
      lat: sLat,
      lon: sLon,
      alt_baro: altBaro,
      gs: typeof gs === 'number' && Number.isFinite(gs) ? gs : 0,
      track: typeof track === 'number' && Number.isFinite(track) ? track : 0,
      seen_pos: Math.max(0, nowSec - ts),
    });
  }

  if (!sawFeedArray && !('full_count' in (res.data as Record<string, unknown>))) {
    errors.fr24 = 'unexpected response shape';
    return null;
  }

  return normalizeAdsbList(mapped, lat, lon);
}

async function fetchOpenSky(
  lat: number,
  lon: number,
  dist: number,
  errors: Record<string, string>
): Promise<CompactAircraft[] | null> {
  const b = boundsForDist(lat, lon, dist);
  const res = await fetchJsonWithDiag(
    `https://opensky-network.org/api/states/all?lamin=${b.lamin}&lomin=${b.lomin}&lamax=${b.lamax}&lomax=${b.lomax}`
  );
  if (!res.ok) {
    errors.opensky = res.error;
    return null;
  }
  const data = res.data as { time?: number; states?: unknown[][] | null };
  if (!Array.isArray(data?.states)) {
    errors.opensky = 'invalid payload';
    return null;
  }
  const nowSec = typeof data.time === 'number' && Number.isFinite(data.time) ? data.time : Math.floor(Date.now() / 1000);
  const mapped: UpstreamAircraft[] = [];

  for (const s of data.states) {
    if (!Array.isArray(s) || s.length < 11) continue;
    const hex = typeof s[0] === 'string' ? s[0].trim() : '';
    const callsign = typeof s[1] === 'string' ? s[1].trim() : '';
    const timePos = typeof s[3] === 'number' ? s[3] : nowSec;
    const sLon = s[5];
    const sLat = s[6];
    const baroAltM = s[7];
    const onGround = s[8] === true;
    const velocityMs = s[9];
    const trueTrack = s[10];

    if (onGround || typeof sLat !== 'number' || typeof sLon !== 'number' || typeof baroAltM !== 'number') {
      continue;
    }
    mapped.push({
      hex,
      flight: callsign || undefined,
      lat: sLat,
      lon: sLon,
      alt_baro: Math.round(baroAltM / 0.3048),
      gs: typeof velocityMs === 'number' && Number.isFinite(velocityMs) ? velocityMs * 1.94384 : 0,
      track: typeof trueTrack === 'number' && Number.isFinite(trueTrack) ? trueTrack : 0,
      seen_pos: Math.max(0, nowSec - timePos),
    });
  }

  return normalizeAdsbList(mapped, lat, lon);
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  const rawLat = Number(url.searchParams.get('lat'));
  const rawLon = Number(url.searchParams.get('lon'));
  const rawDist = url.searchParams.get('dist');
  const parsedDist = rawDist === null ? 60 : Number(rawDist);
  const isDebug = url.searchParams.get('debug') === '1';

  if (
    !Number.isFinite(rawLat) ||
    !Number.isFinite(rawLon) ||
    rawLat < -90 ||
    rawLat > 90 ||
    rawLon < -180 ||
    rawLon > 180
  ) {
    return new Response(JSON.stringify({ source: 'invalid', ac: [] }), {
      status: 400,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const rLat = Math.round(rawLat * 10) / 10;
  const rLon = Math.round(rawLon * 10) / 10;
  const rDist = Math.round(Math.max(10, Math.min(80, Number.isFinite(parsedDist) ? parsedDist : 60)));

  const cacheKeyUrl = `https://christmas-elonverse.pages.dev/api/flights?lat=${rLat.toFixed(1)}&lon=${rLon.toFixed(1)}&dist=${rDist}`;
  const cacheKey = new Request(cacheKeyUrl, { method: 'GET' });
  let edgeCache: Cache | undefined;
  if (!isDebug) {
    try {
      edgeCache = (caches as unknown as { default?: Cache }).default;
      const cached = await edgeCache?.match(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      edgeCache = undefined;
    }
  }

  const errors: Record<string, string> = {};
  let source: 'adsb.fi' | 'adsb.lol' | 'fr24' | 'opensky' | 'none' = 'none';
  let ac: CompactAircraft[] | null = null;

  ac = await fetchFr24(rLat, rLon, rDist, errors);
  if (ac !== null) {
    source = 'fr24';
  } else {
    ac = await fetchAdsbLol(rLat, rLon, rDist, errors);
    if (ac !== null) {
      source = 'adsb.lol';
    } else {
      ac = await fetchOpenSky(rLat, rLon, rDist, errors);
      if (ac !== null) {
        source = 'opensky';
      } else {
        ac = await fetchAdsbFi(rLat, rLon, rDist, errors);
        if (ac !== null) {
          source = 'adsb.fi';
        }
      }
    }
  }

  if (ac === null) {
    return new Response(JSON.stringify({ source: 'none', ac: [], errors }), {
      status: 502,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const payload = isDebug
    ? { source, now: Math.floor(Date.now() / 1000), ac, errors }
    : { source, now: Math.floor(Date.now() / 1000), ac };

  const response = new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': isDebug ? 'no-store' : 'public, max-age=20, s-maxage=20',
    },
  });

  if (edgeCache && !isDebug) {
    try {
      const putPromise = edgeCache.put(cacheKey, response.clone());
      if (typeof context.waitUntil === 'function') {
        context.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    } catch {
      // Ignore cache write failures
    }
  }

  return response;
}
