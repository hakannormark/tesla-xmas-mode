import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// One continuous tab. Keep the route local so the same workload repeats
// without depending on public map servers. See test-westminster for live OSM.
const base = new URL(process.argv[2] || 'http://127.0.0.1:4173/');
const minutes = Number(process.argv[3] || 30);
assert(Number.isFinite(minutes) && minutes > 0);
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info'] });
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 648 }, userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
    locale: 'sv-SE',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === base.origin && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    window.framesSeen = 0;
    window.lost = false;
    document.addEventListener('webglcontextlost', () => { window.lost = true; }, true);
    requestAnimationFrame(function tick() { window.framesSeen++; requestAnimationFrame(tick); });
  });
  await page.goto(new URL('?demo=1', base).href, { waitUntil: 'domcontentloaded' });
  await page.locator('.street-board').filter({ hasText: /Spelmansvägen/i }).waitFor();
  const cdp = await page.context().newCDPSession(page);
  const started = Date.now();
  let last = started, frames = 0;
  const samples = [];
  for (let i = 0; Date.now() - started < minutes * 60000; i++) {
    await page.evaluate(i => {
      const click = selector => document.querySelector(selector).click();
      const vehicle = ['sleigh','semi','cybertruck','cybercab','starman'][i % 5];
      const camera = ['chase','map','cinematic'][i % 3];
      const event = ['starlink','starship','supercharger','cyberplow','starman'][i % 5];
      click('[data-vehicle=' + vehicle + ']');
      click('[data-cam=' + camera + ']');
      click('[data-event=' + event + ']');
      const speed = document.querySelector('[data-demo-speed]');
      speed.value = String([34,90,0,50][i % 4]);
      speed.dispatchEvent(new Event('input', { bubbles: true }));
    }, i);
    await page.waitForTimeout(15000);
    const raw = await page.evaluate(() => ({
      frames: window.framesSeen, lost: window.lost, heap: performance.memory.usedJSHeapSize,
    }));
    assert(!raw.lost && raw.frames > frames && raw.heap < 650 * 1048576);
    assert.deepEqual(errors, []);
    // Compare retained memory at the same point in each five-minute cycle.
    if (i % 20 === 19) await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    const now = Date.now();
    const row = { seconds: Math.round((now - started)/1000),
      fps: Math.round(1000 * (raw.frames - frames)/(now - last)),
      MiB: Math.round(raw.heap/1048576),
      retainedMiB: i % 20 === 19 ? Math.round(heap.usedSize/1048576) : null };
    console.log(JSON.stringify(row));
    samples.push(row);
    last = now;
    frames = raw.frames;
  }
  assert.deepEqual(errors, []);
  console.log('Completed', samples.length, 'intervals');
} finally { await browser.close(); }
