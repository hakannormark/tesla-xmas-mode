import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Vite dev only. Exercise the real automatic scheduler without user gestures.
// Hold the cold network request and simulate blank decoder output on startup.
const base = new URL(process.argv[2] || 'http://127.0.0.1:5183/');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 648 },
    userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this instanceof HTMLVideoElement && !this.muted) {
        window.soundBlocked = true;
        return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
      }
      return play.apply(this, args);
    };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (src, ...args) {
      if (src instanceof HTMLVideoElement && window.blank) {
        window.blankSeen = true;
        this.clearRect(0, 0, this.canvas.width, this.canvas.height);
        return;
      }
      return draw.call(this, src, ...args);
    };
    window.blank = true;
  });
  await page.route('**/src/christmasDrive.ts*', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('stage.render();',
      'stage.render(); window.check = { festivities, stage, renderer, cinema: festivities.skyCinema };');
    await route.fulfill({ response, body });
  });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let requests = 0;
  await page.route('**/*.mp4', async route => {
    requests++;
    await gate;
    // Fixed bright scene. Keep normal byte-range handling.
    await route.continue({ url: new URL('elonverse/elon-079-look-for-steps-and-parts-you-can-remove.mp4', base).href });
  });
  await page.goto(new URL('?demo=1', base).href, { waitUntil: 'domcontentloaded' });
  await page.locator('.street-board').filter({ hasText: /Spelmansvägen/i }).waitFor();
  const start = () => page.evaluate(() => { window.check.festivities.cinemaCooldownSec = 0; });
  const bar = page.locator('[data-cinema-bar]');
  const checkHidden = async () => {
    assert(await bar.isHidden());
    assert(await page.evaluate(() => {
      const c = window.check.cinema;
      return c.isActive() && !c.getHasVideoFrame() && !c.group.visible && c.getIntensity() === 0;
    }));
  };
  await start();
  await page.waitForFunction(() => window.check.cinema.isActive());
  await page.waitForTimeout(2100);
  assert(requests > 0);
  await checkHidden();
  release();
  await page.waitForFunction(() => window.blankSeen && window.check.cinema.video.currentTime > .25);
  await checkHidden();
  if (process.argv.includes('--black-canvas')) {
    await page.waitForFunction(() => window.check.cinema.directVideoTex !== null);
  } else {
    await page.evaluate(() => { window.blank = false; });
  }
  for (let show = 1; show <= 2; show++) {
    await bar.waitFor();
    await page.waitForFunction(() => {
      const c = window.check.cinema;
      return c.getIntensity() > .99 && c.video.currentTime > 1.5 && c.getHasVideoFrame();
    });
    const lit = await page.evaluate(() => {
      const { stage, renderer, cinema } = window.check;
      if (!window.soundBlocked || !cinema.video.muted || cinema.video.paused) return 0;
      // Compare the same sky pixels with and without video, holding the
      // camera, shader time, aurora and scene geometry completely still.
      const gl = renderer.getContext();
      const w = gl.drawingBufferWidth, h = Math.floor(gl.drawingBufferHeight / 2);
      const readSky = () => {
        stage.render();
        const data = new Uint8Array(w * h * 4);
        gl.readPixels(0, h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const flag = cinema.screenMat.uniforms.uHasVideo;
      const film = readSky();
      flag.value = 0;
      const sky = readSky();
      flag.value = 1;
      let count = 0;
      for (let i = 0; i < sky.length; i += 4) {
        if (film[i] > sky[i] + 15 || film[i+1] > sky[i+1] + 15 || film[i+2] > sky[i+2] + 15) count++;
      }
      return count;
    });
    console.log('Auto show', show, 'lit pixels', lit);
    assert(lit > 500);
    if (show === 1) {
      await page.evaluate(() => window.check.festivities.stopSkyCinema());
      await page.waitForFunction(() => window.check.cinema.state === 'idle');
      await start();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
