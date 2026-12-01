export function isTeslaBrowser(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    /tesla|qtcarbrowser/i.test(navigator.userAgent || '')
  );
}

export function isConstrainedGpu(): boolean {
  if (isTeslaBrowser()) return true;
  if (typeof navigator !== 'undefined') {
    const mem = (navigator as { deviceMemory?: number }).deviceMemory;
    if (typeof mem === 'number' && mem <= 2) return true;
  }
  return false;
}
