import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 648 },
    userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
    locale: 'sv-SE',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => localStorage.setItem('tesla-xmas-cinema-interval', 'off'));
  await page.goto((process.argv[2] || 'http://127.0.0.1:4173/dev/') + '?demo=1', {
    waitUntil: 'domcontentloaded',
  });
  await page
    .locator('.street-board')
    .filter({ hasText: /Spelmansvägen/i })
    .waitFor();
  await page.locator('[data-demo-speed]').fill('10');
  await page.waitForTimeout(2800);
  const coverage = {};
  for (const sky of ['twilight', 'midnight', 'daylight']) {
    await page.click('[data-drawer-toggle]');
    await page.click('[data-sky=' + sky + ']');
    await page.click('[data-drawer-close]');
    await page.waitForTimeout(1250);
    // Inspect the clear patch above the valley, away from the HUD.
    // A passing star, the moon and the moving aurora can dominate one frame.
    const samples = [];
    for (let i = 0; i < 5; i++) {
      if (i) await page.waitForTimeout(350);
      const png = await page.screenshot({
        path: i === 2 ? join(tmpdir(), 'aurora-' + sky + '.png') : undefined,
        clip: { x: 407, y: 5, width: 268, height: 150 },
      });
      const lit = await page.evaluate(async (base64) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + base64;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height).data;
        let bright = 0;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          if (g > 92 && g - r > 50 && g > b * 0.84) bright++;
        }
        return bright;
      }, png.toString('base64'));
      samples.push(lit);
    }
    coverage[sky] = samples.sort((a,b) => a-b)[2];
    console.log(sky, samples);
  }
  assert(coverage.daylight < 400, 'Aurora visible in daylight');
  assert(coverage.twilight > coverage.daylight + 400, 'No distinct twilight aurora');
  assert(coverage.midnight > 400 && coverage.midnight > coverage.twilight, 'Weak midnight aurora');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
