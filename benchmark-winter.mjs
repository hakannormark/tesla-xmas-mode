// Optional local dependency: npm install --no-save --package-lock=false playwright-core
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4173/dev/');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const variant of ['original/', './']) {
    const page = await browser.newPage({
      viewport: { width: 1152, height: 648 },
      userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.text().includes('Shader Error')) errors.push(message.text());
    });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === base.origin && !url.pathname.startsWith('/api/')
        ? route.continue() : route.abort();
    });
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      let calls = 0, triangles = 0, last = 0;
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = gl[name];
        gl[name] = function (...args) {
          calls++;
          const count = args[name.includes('Arrays') ? 2 : 1];
          const instances = name.endsWith('Instanced') ? args.at(-1) : 1;
          if (args[0] === gl.TRIANGLES) triangles += count * instances / 3;
          return draw.apply(this, args);
        };
      }
      window.samples = [];
      function tick(now) {
        if (calls) window.samples.push([now - last, calls, triangles]);
        calls = triangles = 0;
        last = now;
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await page.goto(new URL(variant + '?demo=1', base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.samples.length >= 180, null, {timeout: 90000});
    await page.screenshot({path: join(tmpdir(), variant === './' ? 'elonverse-winter.jpg' : 'elonverse-original.jpg')});
    await page.evaluate(() => { window.samples = []; });
    await page.waitForFunction(() => window.samples.length >= 480, null, {timeout: 100000});
    const rows = await page.evaluate(() => window.samples.slice(0, 480));
    if (errors.length) throw new Error(errors.join('\n'));
    const stats = column => {
      const sorted = rows.map(row => row[column]).sort((a,b) => a-b);
      return { median: sorted[240], p95: sorted[456] };
    };
    console.log(variant, {
      fps: 480000 / rows.reduce((sum, row) => sum + row[0], 0),
      frameMs: stats(0), draws: stats(1), triangles: stats(2),
    });
    await page.close();
  }
} finally {
  await browser.close();
}
