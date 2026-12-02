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
}

interface PagesContext {
  request: Request & { cf?: CfProperties };
  env: Env;
}

const LIKES_KEY = 'likes:total';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { env } = context;
  let count = 0;
  if (env.ANALYTICS_KV) {
    try {
      const raw = await env.ANALYTICS_KV.get(LIKES_KEY);
      count = Math.max(0, Number.parseInt(raw ?? '0', 10) || 0);
    } catch {
      count = 0;
    }
  }
  return Response.json(
    { count },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text && text.length <= 1024) {
      body = JSON.parse(text) as Record<string, unknown>;
    }
  } catch {
    // Allow empty POST body
  }

  const cf = request.cf ?? {};
  const country = cf.country || 'XX';
  const city = cf.city || '';
  const device = typeof body.device === 'string' ? body.device.slice(0, 24) : 'unknown';

  let count = 1;
  if (env.ANALYTICS_KV) {
    try {
      const raw = await env.ANALYTICS_KV.get(LIKES_KEY);
      count = Math.max(0, Number.parseInt(raw ?? '0', 10) || 0) + 1;
      await env.ANALYTICS_KV.put(LIKES_KEY, String(count));

      const date = new Date().toISOString().slice(0, 10);
      const statsKey = `stats:${date}`;
      const rawStats = await env.ANALYTICS_KV.get(statsKey);
      if (rawStats) {
        const parsed = JSON.parse(rawStats) as {
          totalEvents?: number;
          byEvent?: Record<string, number>;
        };
        parsed.totalEvents = (parsed.totalEvents ?? 0) + 1;
        parsed.byEvent = parsed.byEvent ?? {};
        parsed.byEvent.like = (parsed.byEvent.like ?? 0) + 1;
        await env.ANALYTICS_KV.put(statsKey, JSON.stringify(parsed), {
          expirationTtl: 60 * 60 * 24 * 90,
        });
      }
    } catch {
      // Never block response on KV error
    }
  }

  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      event: 'like',
      country,
      city,
      device,
      count,
    })
  );

  return Response.json(
    { count },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
