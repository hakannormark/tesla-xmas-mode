import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 648 },
    userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Ten aircraft at two distances around Spelmansvägen. Disable automatic
  // cinema so the stopped camera can complete its full downward orbit.
  await page.addInitScript(() => localStorage.setItem('tesla-xmas-cinema-interval', 'off'));
  const ac = Array.from({ length: 10 }, (_, i) => {
    const angle = (i * 36 - 23) * Math.PI / 180;
    const d = i % 2 ? .46 : .12;
    return { hex: 'f0000' + i, flight: 'ZZ90' + i, alt_baro: 24500, gs: 0, track: 70,
      lat: 60.1264 + d * Math.cos(angle), lon: 15.1759 + 2 * d * Math.sin(angle) };
  });
  await page.route('**/api/flights?*', r => r.fulfill({ json: { ac } }));
  await page.route('**/src/christmasDrive.ts*', async route => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace('const dt = Math.min(0.05,', 'const dt = window.fast ? .05 : Math.min(0.05,')
      .replace('stage.render();', `
        window.check = { camera, aircraftModels, flightStars, idleOrbitBlend, idleOrbitAngle };
        if (!window.fast || Math.floor(idleOrbitAngle * 100) % 8 === 0) stage.render();
      `);
    await route.fulfill({ response, body });
  });
  await page.goto(new URL('?demo=1', process.argv[2] || 'http://127.0.0.1:5183/').href,
    { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.check?.aircraftModels.size === 10);
  await page.locator('[data-demo-speed]').fill('0');
  await page.evaluate(() => { window.fast = true; });
  await page.waitForFunction(() => {
    const { camera, aircraftModels, flightStars, idleOrbitBlend, idleOrbitAngle } = window.check;
    const stats = window.stats ??= { frames: 0, labels: 0, minHeight: Infinity, detached: 0, ground: 0 };
    for (const [id, model] of aircraftModels) {
      const btn = flightStars.buttons.get(id).button;
      const relative = model.position.clone().sub(camera.position);
      stats.minHeight = Math.min(stats.minHeight, relative.y);
      if (btn.hidden) continue;
      stats.labels++;
      const point = model.position.clone();
      point.y += .72 * model.scale.y;
      point.project(camera);
      const rect = btn.getBoundingClientRect();
      if (!model.visible || Math.abs(rect.x + rect.width / 2 - (point.x + 1) * innerWidth / 2) > 1 ||
          Math.abs(rect.y + rect.height / 2 - (1 - point.y) * innerHeight / 2) > 1) stats.detached++;
      if (idleOrbitBlend === 1) stats.ground++;
    }
    stats.frames++;
    return idleOrbitAngle > 6.25;
  }, null, { timeout: 90000 });
  const stats = await page.evaluate(() => window.stats);
  console.log(stats);
  assert(stats.labels > 0 && stats.minHeight > 10);
  assert.equal(stats.detached, 0);
  assert.equal(stats.ground, 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
