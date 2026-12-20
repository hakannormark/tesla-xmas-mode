import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    locale: 'sv-SE',
    viewport: { width: 1152, height: 648 },
    ...(process.argv.includes('--tesla') ? { userAgent: 'Mozilla/5.0 Tesla Chrome/131.0' } : {}),
    permissions: ['geolocation'],
    geolocation: { latitude: 60.126399, longitude: 15.175947, accuracy: 3 },
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (r.url().startsWith(base) && r.status() >= 400 && !r.url().includes('/api/')) errors.push(r.url());
  });
  const wait = async (target, demo) => {
    await page.locator('.drawer-scroll [data-world-switch=' + target + ']').waitFor({ state: 'attached' });
    assert.equal(await page.locator('body').getAttribute('data-original-world') !== null, target === 'winter');
    if (demo !== undefined) {
      await page.locator('.street-board').filter({ hasText: /Spelmansvägen/i }).waitFor({ timeout: 50000 });
      assert.equal(await page.locator('[data-demo-panel]').isVisible(), demo);
    }
    console.log(page.url(), target, demo);
  };
  const tesla = process.argv.includes('--tesla');
  await page.goto(tesla ? base + '?demo=1' : base, { waitUntil: 'domcontentloaded' });
  await wait('original');
  if (tesla) {
    await wait('original', true);
    await page.click('[data-drawer-toggle]');
    await page.click('.drawer-scroll [data-world-switch]');
  } else {
    await page.click('.launch-actions [data-world-switch]');
    await wait('winter');
    await page.click('[data-launch-demo]');
  }
  await wait('winter', true);
  await page.click('[data-drawer-toggle]');
  await page.click('.drawer-scroll [data-world-switch]');
  await wait('original', true);
  await page.click('[data-demo-exit]');
  await page.locator('[data-demo-panel]').waitFor({ state: 'hidden' });
  await page.click('[data-drawer-toggle]');
  await page.click('.drawer-scroll [data-world-switch]');
  await wait('winter', false);
  await page.click('[data-drawer-toggle]');
  await page.click('.drawer-scroll [data-world-switch]');
  await wait('original', false);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
