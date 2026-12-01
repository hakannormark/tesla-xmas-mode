interface KVPutOptions {
  expirationTtl?: number;
}

interface AnalyticsKV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: KVPutOptions): Promise<void>;
}

interface Env {
  ANALYTICS_KV?: AnalyticsKV;
}

interface CfProperties {
  country?: string;
  city?: string;
  region?: string;
  colo?: string;
}

interface PagesContext {
  request: Request & { cf?: CfProperties };
  env: Env;
}

interface DailyStats {
  date: string;
  totalEvents: number;
  pageViews: number;
  sids: string[];
  byEvent: Record<string, number>;
  byCountry: Record<string, number>;
  byCity: Record<string, number>;
  byDevice: Record<string, number>;
  byRef: Record<string, number>;
  byMode: Record<string, number>;
  byVehicle: Record<string, number>;
  byRoute: Record<string, number>;
  byLocale: Record<string, number>;
}

function bump(map: Record<string, number>, key: unknown): void {
  if (typeof key !== 'string' && typeof key !== 'number' && typeof key !== 'boolean') return;
  const clean = String(key).trim().slice(0, 64);
  if (!clean) return;
  map[clean] = (map[clean] ?? 0) + 1;
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text && text.length <= 2048) {
      body = JSON.parse(text) as Record<string, unknown>;
    }
  } catch {
    return new Response(null, { status: 400 });
  }

  const event = typeof body.event === 'string' ? body.event.slice(0, 48) : 'unknown';
  const sid = typeof body.sid === 'string' ? body.sid.slice(0, 24) : '';
  const device = typeof body.device === 'string' ? body.device.slice(0, 24) : 'unknown';
  const ref = typeof body.ref === 'string' ? body.ref.slice(0, 64) : 'direct';
  const cf = request.cf ?? {};
  const country = cf.country || 'XX';
  const city = cf.city || '';

  // Emits structured JSON into Cloudflare Real-Time Logs even without KV configured
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      event,
      sid,
      device,
      country,
      city,
      ref,
      utm: body.utm,
      mode: body.mode,
      vehicle: body.vehicle,
      route: body.route,
      locale: body.locale,
      screen: body.screen,
    })
  );

  if (env.ANALYTICS_KV) {
    const date = new Date().toISOString().slice(0, 10);
    const kvKey = `stats:${date}`;
    try {
      const raw = await env.ANALYTICS_KV.get(kvKey);
      const stats: DailyStats = raw
        ? (JSON.parse(raw) as DailyStats)
        : {
            date,
            totalEvents: 0,
            pageViews: 0,
            sids: [],
            byEvent: {},
            byCountry: {},
            byCity: {},
            byDevice: {},
            byRef: {},
            byMode: {},
            byVehicle: {},
            byRoute: {},
            byLocale: {},
          };

      stats.totalEvents++;
      bump(stats.byEvent, event);

      if (event === 'page_view') {
        stats.pageViews++;
        bump(stats.byCountry, country);
        if (city) bump(stats.byCity, `${city}, ${country}`);
        bump(stats.byDevice, device);
        bump(stats.byRef, body.utm ? `utm:${body.utm}` : ref);
        bump(stats.byLocale, body.locale);
      }

      if (sid && !stats.sids.includes(sid) && stats.sids.length < 2000) {
        stats.sids.push(sid);
      }

      if (body.mode) bump(stats.byMode, body.mode);
      if (body.vehicle) bump(stats.byVehicle, body.vehicle);
      if (body.route) bump(stats.byRoute, body.route);

      await env.ANALYTICS_KV.put(kvKey, JSON.stringify(stats), {
        expirationTtl: 60 * 60 * 24 * 90,
      });
    } catch {
      // Never fail page UX on KV write contention
    }
  }

  return new Response(null, { status: 204 });
}
