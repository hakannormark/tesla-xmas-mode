import { isTeslaBrowser } from './deviceProfile';

export type AnalyticsDeviceType = 'tesla' | 'ios' | 'android' | 'desktop';

function detectDeviceType(): AnalyticsDeviceType {
  if (typeof navigator === 'undefined') return 'desktop';
  if (isTeslaBrowser()) return 'tesla';
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'desktop';
}

function getSessionId(): string {
  try {
    const key = 'christmas-elonverse-sid';
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const arr = new Uint8Array(6);
    crypto.getRandomValues(arr);
    const id = Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return 'anon';
  }
}

function getReferrerHost(): string {
  try {
    if (!document.referrer) return 'direct';
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    return host.slice(0, 64) || 'direct';
  } catch {
    return 'direct';
  }
}

function getUtmSource(): string | undefined {
  try {
    const src = new URLSearchParams(window.location.search).get('utm_source');
    return src ? src.slice(0, 48) : undefined;
  } catch {
    return undefined;
  }
}

let initialized = false;

export function trackEvent(
  event: string,
  data?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;
  const host = window.location.hostname;
  // Skip analytics calls on localhost/dev or static file origins
  if (!host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
    return;
  }
  const payload = JSON.stringify({
    event: event.slice(0, 48),
    sid: getSessionId(),
    device: detectDeviceType(),
    screen: `${window.innerWidth}x${window.innerHeight}`,
    ref: getReferrerHost(),
    utm: getUtmSource(),
    ...data,
  });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('./api/event', blob);
      return;
    }
    void fetch('./api/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Analytics must never interrupt rendering or driving
  }
}

export function initAnalytics(locale: string): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // Optional Cloudflare Web Analytics token injected at build time
  const cfToken = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_CF_BEACON_TOKEN;
  if (cfToken && typeof document !== 'undefined') {
    const s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.dataset.cfBeacon = JSON.stringify({ token: cfToken });
    document.head.appendChild(s);
  }

  trackEvent('page_view', { locale });
}

function isAnalyticsHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return Boolean(host && host !== 'localhost' && host !== '127.0.0.1' && window.location.protocol !== 'file:');
}

export async function fetchLikeCount(): Promise<number | null> {
  if (!isAnalyticsHost()) return null;
  try {
    const res = await fetch('./api/like', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { count?: unknown };
    return typeof data.count === 'number' && Number.isFinite(data.count) ? data.count : null;
  } catch {
    return null;
  }
}

export async function sendLike(): Promise<number | null> {
  if (!isAnalyticsHost()) return null;
  try {
    const res = await fetch('./api/like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sid: getSessionId(),
        device: detectDeviceType(),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { count?: unknown };
    return typeof data.count === 'number' && Number.isFinite(data.count) ? data.count : null;
  } catch {
    return null;
  }
}
