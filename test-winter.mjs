import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const p = await browser.newPage({
    viewport: { width: 1152, height: 648 },
    userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
    locale: 'sv-SE',
  });
  p.setDefaultTimeout(20000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this instanceof HTMLVideoElement) window.testMovie = this;
      return play.apply(this, args);
    };
  });
  p.on('console', (m) => {
    if (m.text().includes('Shader Error')) errors.push(m.text());
  });
  p.on('response', (r) => {
    if (r.url().includes('mp4')) console.log(r.status(), r.url());
  });
  await p.goto((process.argv[2] || 'http://127.0.0.1:4173/dev/') + '?demo=1', {
    waitUntil: 'domcontentloaded',
  });
  await p.waitForSelector('.demo-pill:not([hidden])');
  await p.locator('[data-demo-speed]').fill('15');
  await p.waitForTimeout(2800);
  await p.click('[data-drawer-toggle]');
  await p.click('[data-event=starlink]');
  await p.waitForTimeout(4800);
  // Fixed Ludvika demo heading at 15 km/h. Hit the middle of the visible train.
  await p.mouse.click(490, 104);
  await p.waitForTimeout(170);
  await p.mouse.click(490, 104);
  await p.waitForTimeout(200);
  await p.screenshot({ path: join(tmpdir(), 'winter-starlink.jpg') });
  console.log(await p.innerText('[data-magic-toggle]'));
  console.log(await p.innerText('[data-festive-status]'));
  if (!(await p.innerText('[data-festive-status]')).includes('Starlink · +25'))
    throw Error('Starlink tap missed');
  assert.match(await p.innerText('[data-magic-toggle]'), /25$/);
  await p.click('[data-cinema-toggle]');
  await p.waitForSelector('[data-cinema-bar]:visible');
  await p.waitForFunction(() => window.testMovie?.videoWidth > 0 && window.testMovie.currentTime > 1.3);
  await p.waitForTimeout(900);
  await p.screenshot({ path: join(tmpdir(), 'winter-cinema.jpg') });
  console.log(await p.innerText('[data-cinema-title]'));
  await p.click('[data-cinema-stop]');
  await p.waitForSelector('[data-cinema-bar]', { state: 'hidden' });
  if (await p.locator('.drawer-scroll [data-world-switch]').count()) {
    await p.click('[data-drawer-toggle]');
    await p.click('.drawer-scroll [data-world-switch=original]');
    await p.locator('.drawer-scroll [data-world-switch=winter]').waitFor({ state: 'attached' });
  } else {
    await p.getByText('Visa original', { exact: true }).click();
    await p.getByText('Visa vinter', { exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
