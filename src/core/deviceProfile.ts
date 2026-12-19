export function isTeslaBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/tesla|qtcarbrowser/i.test(ua)) return true;

  const uaData = (navigator as { userAgentData?: { brands?: Array<{ brand?: string }> } }).userAgentData;
  if (uaData?.brands?.some((b) => /tesla/i.test(b.brand || ''))) return true;

  // Modern Tesla Chromium strips custom tokens and reports X11/Wayland Linux desktop Chromium on a touchscreen
  const isLinuxChromium =
    /\bLinux\b/i.test(ua) &&
    !/android|cros|mobile|iphone|ipad|ipod|windows|macintosh/i.test(ua) &&
    /chrome|chromium/i.test(ua);
  if (!isLinuxChromium) return false;

  const hasTouch =
    (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 0) ||
    (typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
        Boolean(window.matchMedia?.('(hover: none)').matches)));
  return hasTouch;
}

export function isMobilePhone(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod|android|mobile/i.test(navigator.userAgent || '')
  );
}

export function isConstrainedGpu(): boolean {
  if (isMobilePhone() || isTeslaBrowser()) return true;
  if (typeof navigator !== 'undefined') {
    const mem = (navigator as { deviceMemory?: number }).deviceMemory;
    if (typeof mem === 'number' && mem <= 2) return true;
  }
  return false;
}
