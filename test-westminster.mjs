import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

// Requires live OSRM and OSM responses. Chrome's heap counter does not
// include the entire browser process, GPU or separate workers.
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info'] });
try {
  const desktop = process.argv.includes('--desktop');
  const profile = desktop ? { viewport: { width: 1152, height: 648 } } : devices['Pixel 7'];
  const page = await browser.newPage({ ...profile, locale: 'sv-SE' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  const base = process.argv.slice(2).find((arg) => arg.startsWith('http')) ?? 'http://127.0.0.1:4173/dev/';
  await page.goto(base + '?demo=1', { waitUntil: 'domcontentloaded' });
  const board = page.locator('.street-board');
  const waitForStreet = (pattern) => board.filter({ hasText: pattern }).waitFor({ timeout: 60000 });
  await waitForStreet(/Spelmansvägen/i);
  await page.waitForTimeout(3300);
  const sample = async () => {
    const mib = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    console.log(mib, 'MiB', (await board.innerText()).split('\n').slice(1).join(' '));
    assert(mib > 0 && mib < 650, 'Unexpected JS heap growth during route switch');
  };
  await sample();
  await page.click('[data-demo-route]');
  await page.click('[data-preset-id=london]');
  await waitForStreet(/Westminster|Bridge Street|Parliament Street/i);
  await sample();
  const exitVisible = await page.locator('[data-demo-exit]').evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
  });
  assert(exitVisible, 'GPS button extends beyond viewport');
  await page.locator('[data-demo-speed]').fill('90');
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(2500);
    await sample();
  }
  if (process.argv.includes('--repeat')) {
    for (let i = 0; i < 2; i++) {
      for (const [id, street] of [
        ['default_demo', /Spelmansvägen/i],
        ['london', /Westminster|Bridge Street|Parliament Street/i],
      ]) {
        await page.click('[data-demo-route]');
        await page.click('[data-preset-id=' + id + ']');
        await waitForStreet(street);
        await page.waitForTimeout(3000);
        await sample();
      }
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
