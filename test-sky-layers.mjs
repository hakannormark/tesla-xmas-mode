import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Run against Vite dev. Inspect real scene nodes without a production debug hook.
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width: 1152, height: 648 },
    userAgent: 'Mozilla/5.0 Tesla Chrome/131.0',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Shader Error|context lost/i.test(m.text())) errors.push(m.text()); });
  await page.route('**/src/christmasDrive.ts*', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('stage.render();', `
      stage.render();
      window.skyTest = { festivities, horizon, marsDepth, renderer, scene, camera, flightsRoot };
    `);
    await route.fulfill({ response, body });
  });
  await page.route('**/api/flights?*', route => route.fulfill({ json: {
    ac: [{ hex: 'a12121', flight: 'ZZ901', lat: 60.606, lon: 14.768, alt_baro: 31000, gs: 0, track: 70 }],
  } }));
  await page.goto(new URL('?demo=1&cinemaSurface=sky', process.argv[2] || 'http://127.0.0.1:5183/').href,
    { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.skyTest?.flightsRoot.children.length && window.__PROMO__);
  await page.evaluate(() => {
    window.__PROMO__.triggerEvent('starlink');
    window.__PROMO__.setSpeed(15);
  });
  await page.waitForFunction(() => {
    const { festivities: f, flightsRoot, camera } = window.skyTest;
    const train = f.events.starlinkGroup;
    const meteor = f.sky.meteors.find(m => m.group.visible);
    if (!train.visible || !meteor) return false;
    const point = camera.position.clone();
    const distance = obj => obj.getWorldPosition(point).distanceTo(camera.position);
    const flight = flightsRoot.children[0];
    const car = distance(flight);
    const behind = obj => distance(obj) > car + 15 && obj.material.depthTest;
    return car > 160 && train.children.every(behind) && meteor.group.children.every(behind);
  });
  // Force a satellite behind the centre of the planet and sample WebGL
  // immediately, before the next animation frame clears the drawing buffer.
  const pixels = await page.evaluate(() => {
    const { festivities, camera, renderer, marsDepth, scene } = window.skyTest;
    const testScene = new scene.constructor();
    const view = camera.clone();
    const disk = marsDepth.clone();
    disk.visible = true;
    const sat = festivities.events.starlinkGroup.children[0].clone();
    testScene.add(disk, sat);
    const ray = view.getWorldDirection(view.position.clone());
    disk.position.copy(view.position).addScaledVector(ray, 225);
    disk.quaternion.copy(view.quaternion);
    disk.scale.setScalar(225 * .025);
    const gl = renderer.getContext();
    const rgba = new Uint8Array(4);
    function sample(distance) {
      sat.position.copy(view.position).addScaledVector(ray, distance);
      renderer.render(testScene, view);
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return rgba[0];
    }
    const blocked = sample(276);
    const front = sample(180);
    disk.visible = false;
    return { blocked, front, clear: sample(276) };
  });
  assert(pixels.front > pixels.blocked + 40 && pixels.clear > pixels.blocked + 40, JSON.stringify(pixels));
  console.log('Mars depth', pixels);
  await page.click('[data-cinema-toggle]');
  await page.waitForFunction(() => window.skyTest.festivities.skyCinema.getHasVideoFrame());
  for (const mode of ['classic', 'oblique', 'aurora', 'skyvault']) {
    await page.evaluate(mode => window.skyTest.festivities.setSkyCinemaMode(mode), mode);
    await page.waitForTimeout(1100);
    const ok = await page.evaluate(() => {
      const { festivities: f, horizon, camera } = window.skyTest;
      const cinema = f.skyCinema;
      const ridges = horizon.group.children.slice(0, 3);
      return cinema.group.visible && cinema.getHasVideoFrame() &&
        [cinema.screenMesh, cinema.veilMesh, cinema.captionMesh].every(mesh =>
          mesh.material.depthTest && !mesh.material.depthWrite &&
          ridges.every(ridge => mesh.renderOrder < ridge.renderOrder)) &&
        [cinema.screenMat, cinema.veilMat].every(mat =>
          mat.uniforms.uRadius.value > 655 && mat.uniforms.uRadius.value < camera.far);
    });
    assert(ok, mode);
    if (process.env.SKY_SHOTS) await page.screenshot({path: process.env.SKY_SHOTS + '/' + mode + '.jpg'});
  }
  assert.deepEqual(errors, []);
  console.log('Roadster, Starlink, meteor and four cinema modes passed');
} finally {
  await browser.close();
}
