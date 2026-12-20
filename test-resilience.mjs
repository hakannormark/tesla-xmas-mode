import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

// Use a production build on a private ephemeral port. No external API or GPS.
const server = process.argv[2] ? null : await preview({
  preview: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
  const base = new URL(process.argv[2] || server.resolvedUrls.local[0]);
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({
    viewport: { width: 1152, height: 648 }, userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
    locale: 'sv-SE',
    // Software rasterization on hosted runners. Keep the CSS viewport intact.
    deviceScaleFactor: process.env.CI ? 0.35 : 1,
  });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => {
    const watches = window.watches = [];
    navigator.geolocation.watchPosition = (ok, fail) => {
      watches.push({
        fix: speed => ok({ coords: { latitude: 60.1264, longitude: 15.1759, speed, heading: 50, accuracy: 3 } }),
        fail: code => fail({ code, PERMISSION_DENIED: 1 }),
      });
      return watches.length - 1;
    };
    navigator.geolocation.clearWatch = () => {};
  });
  let attempts = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'router.project-osrm.org') {
      attempts++;
      if (attempts === 1) return route.abort();
      const coordinates = attempts === 2 ? [[0, 0], [null, 100]] :
        [[-0.1185, 51.5008], [-0.119, 51.5007], [-0.12, 51.5006]];
      return route.fulfill({ json: { routes: [{ geometry: { coordinates } }] } });
    }
    return url.origin === base.origin && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort();
  });
  await page.goto(new URL('?demo=1', base).href, { waitUntil: 'domcontentloaded' });
  await page.locator('.street-board').filter({ hasText: /Spelmansvägen/i }).waitFor();
  const click = selector => page.locator(selector).click();
  await click('[data-demo-route]');
  for (let i = 1; i <= 2; i++) {
    await click('[data-preset-id=london]');
    await page.locator('[data-dm=status].is-error').waitFor();
    assert.equal(attempts, i);
  }
  await click('[data-preset-id=london]');
  await page.locator('[data-demo-panel] strong').filter({ hasText: /Westminster/ }).waitFor();
  await click('[data-demo-route]');
  await click('[data-preset-id=default_demo]');
  await page.locator('.street-board').filter({ hasText: /Spelmansvägen/i }).waitFor();
  await click('[data-demo-exit]');
  const speed = value => page.waitForFunction(v => document.querySelector('[data-speed]').textContent === v, value);
  // A single fix may expire before the display converges at low frame rates.
  await page.evaluate(() => {
    watches[0].fix(20);
    window.feed = setInterval(() => watches[0].fix(20), 500);
  });
  await speed('72');
  await page.evaluate(() => {
    clearInterval(window.feed);
    watches[0].fail(2);
  });
  await speed('–');
  await page.evaluate(() => watches[0].fail(1));
  await click('[data-gps]');
  await page.evaluate(() => watches[0].fix(25));
  await page.waitForTimeout(500);
  assert.equal(await page.locator('[data-speed]').textContent(), '–');
  await page.evaluate(() => watches[1].fix(0));
  await speed('0');
  assert.deepEqual(errors, []);
  console.log('Offline demo, route failure and recovery, GPS loss and retry passed');
} finally {
  await browser?.close();
  await server?.close();
}
