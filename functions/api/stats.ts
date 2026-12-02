interface AnalyticsKV {
  get(key: string): Promise<string | null>;
}

interface Env {
  ANALYTICS_KV?: AnalyticsKV;
  ADMIN_STATS_KEY?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

interface StoredDailyStats {
  date: string;
  totalEvents: number;
  pageViews: number;
  sids?: string[];
  byEvent?: Record<string, number>;
  byCountry?: Record<string, number>;
  byCity?: Record<string, number>;
  byDevice?: Record<string, number>;
  byRef?: Record<string, number>;
  byMode?: Record<string, number>;
  byVehicle?: Record<string, number>;
  byRoute?: Record<string, number>;
  byLocale?: Record<string, number>;
}

function mergeCounts(target: Record<string, number>, src?: Record<string, number>): void {
  if (!src) return;
  for (const [k, v] of Object.entries(src)) {
    target[k] = (target[k] ?? 0) + v;
  }
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  if (!env.ANALYTICS_KV || !env.ADMIN_STATS_KEY) {
    return Response.json(
      {
        error: 'Analytics KV or ADMIN_STATS_KEY not configured on Cloudflare Pages.',
        setup: 'Bind ANALYTICS_KV and set ADMIN_STATS_KEY secret in Pages Settings.',
      },
      { status: 503 }
    );
  }

  const url = new URL(request.url);
  const key = url.searchParams.get('key') ?? '';
  if (key !== env.ADMIN_STATS_KEY) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const daysParam = Number(url.searchParams.get('days') ?? '7');
  const days = Math.max(1, Math.min(30, Number.isFinite(daysParam) ? Math.round(daysParam) : 7));

  const totals = {
    pageViews: 0,
    uniqueSessions: 0,
    totalEvents: 0,
    likes: 0,
    byCountry: {} as Record<string, number>,
    byCity: {} as Record<string, number>,
    byDevice: {} as Record<string, number>,
    byRef: {} as Record<string, number>,
    byMode: {} as Record<string, number>,
    byVehicle: {} as Record<string, number>,
    byRoute: {} as Record<string, number>,
    byLocale: {} as Record<string, number>,
  };

  const uniqueSids = new Set<string>();
  const daily: Array<Omit<StoredDailyStats, 'sids'> & { uniqueSessions: number }> = [];

  const now = Date.now();
  for (let i = 0; i < days; i++) {
    const date = new Date(now - i * 86400000).toISOString().slice(0, 10);
    const raw = await env.ANALYTICS_KV.get(`stats:${date}`);
    if (!raw) continue;
    const parsed = JSON.parse(raw) as StoredDailyStats;
    const sids = parsed.sids ?? [];
    for (const s of sids) uniqueSids.add(s);

    totals.pageViews += parsed.pageViews ?? 0;
    totals.totalEvents += parsed.totalEvents ?? 0;
    mergeCounts(totals.byCountry, parsed.byCountry);
    mergeCounts(totals.byCity, parsed.byCity);
    mergeCounts(totals.byDevice, parsed.byDevice);
    mergeCounts(totals.byRef, parsed.byRef);
    mergeCounts(totals.byMode, parsed.byMode);
    mergeCounts(totals.byVehicle, parsed.byVehicle);
    mergeCounts(totals.byRoute, parsed.byRoute);
    mergeCounts(totals.byLocale, parsed.byLocale);

    const { sids: _omitted, ...rest } = parsed;
    daily.push({ ...rest, uniqueSessions: sids.length });
  }

  const rawLikes = await env.ANALYTICS_KV.get('likes:total');
  totals.likes = Math.max(0, Number.parseInt(rawLikes ?? '0', 10) || 0);
  totals.uniqueSessions = uniqueSids.size;

  return Response.json(
    { days, totals, daily },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
