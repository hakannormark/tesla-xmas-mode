import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const mobile of [false, true]) {
    const profile = mobile
      ? devices['Pixel 7']
      : { viewport: { width: 1152, height: 648 }, userAgent: 'Mozilla/5.0 Tesla Chrome/131.0' };
    const p = await browser.newPage({ ...profile, locale: 'sv-SE' });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text());
    });
    // A stationary test report along the initial Ludvika bearing, at the
    // far end of the display range where street fog used to hide the car.
    await p.route('**/api/flights?*', (r) =>
      r.fulfill({
        json: {
          ac: [
            {
              hex: 'a12121',
              flight: 'ZZ901',
              lat: 60.606,
              lon: 14.768,
              alt_baro: 31000,
              gs: 0,
              track: 70,
            },
          ],
        },
      }),
    );
    await p.route('**/api.adsbdb.com/**', (r) => r.fulfill({ json: {} }));
    const loaded = p.waitForResponse((r) => r.url().endsWith('/flying-roadster.glb') && r.ok(), {
      timeout: 60000,
    });
    await p.goto((process.argv[2] || 'http://127.0.0.1:4173/dev/') + '?demo=1', {
      waitUntil: 'domcontentloaded',
    });
    await loaded;
    const button = p.getByRole('button', { name: /ZZ901/ });
    await button.waitFor();
    await p.waitForTimeout(2100);
    const box = await button.boundingBox();
    assert(box);
    const name = mobile ? 'phone' : 'tesla';
    const png = await p.screenshot({ path: join(tmpdir(), 'flying-' + name + '.png'), scale: 'css' });
    // Check pixels in the projected target, excluding the label and its emoji.
    const red = await p.evaluate(
      async ({ base64, box }) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + base64;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = box.width;
        canvas.height = box.height * 0.62;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, -box.x, -box.y);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4)
          if (data[i] > 115 && data[i] > data[i + 1] * 1.6 && data[i] > data[i + 2] * 1.25) count++;
        return count;
      },
      { base64: png.toString('base64'), box },
    );
    assert(red > 40, 'Roadster paint not visible: ' + red + ' red pixels');
    if (mobile) await button.tap();
    else await button.click();
    assert.match(await p.innerText('.flight-details'), /ZZ901/);
    assert.deepEqual(errors, []);
    console.log(name, red, 'red pixels and flight details opened');
    await p.close();
  }
} finally {
  await browser.close();
}
