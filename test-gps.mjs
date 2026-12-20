import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false },
});
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const clockDescriptor = Object.getOwnPropertyDescriptor(performance, 'now');
try {
  const { TelemetryEngine } = await server.ssrLoadModule('/src/core/telemetry.ts');
  let now = 0;
  Object.defineProperty(performance, 'now', { value: () => now, configurable: true });
  const watches = [];
  const cleared = [];
  const geolocation = {
    watchPosition(ok, fail) {
      watches.push({
        fix: (speed, heading = 90) => ok({ coords: {
          latitude: 60.1264, longitude: 15.1759, speed, heading, accuracy: 3,
        }}),
        error: code => fail({ code, PERMISSION_DENIED: 1 }),
      });
      return watches.length - 1;
    },
    clearWatch: id => cleared.push(id),
  };
  Object.defineProperty(globalThis, 'navigator', { value: { geolocation }, configurable: true });
  const engine = new TelemetryEngine('gps');
  function tick(seconds) {
    let frame;
    for (let i = 0; i < seconds * 20; i++) {
      now += 50;
      frame = engine.update(.05);
    }
    return { ...frame };
  }
  assert.equal(tick(9).gpsStatus, 'error');
  const first = watches[0];
  first.fix(20);
  const moving = tick(3);
  assert.equal(Math.round(moving.speedKmh), 72);
  first.error(2);
  const lost = tick(1);
  assert.equal(lost.gpsStatus, 'searching');
  assert.equal(lost.tripKm, moving.tripKm);
  assert.equal(lost.inTunnel, true);
  assert.equal(lost.speedKmh, 0);
  first.fix(20, 270);
  const recovered = tick(2);
  assert.equal(recovered.turnRate, 0);
  assert.equal(recovered.gpsStatus, 'active');
  assert.equal(recovered.inTunnel, false);
  first.error(1);
  const denied = tick(60);
  assert.deepEqual(cleared, [0]);
  assert.equal(denied.tripKm, recovered.tripKm);
  assert.equal(denied.speedKmh, 0);
  assert.equal(denied.gpsStatus, 'error');
  assert.equal(denied.inTunnel, false);
  engine.setSource('manual');
  engine.setSource('gps');
  first.fix(30);
  first.error(1);
  assert.equal(tick(1).gpsStatus, 'searching');
  assert.equal(tick(1).tripKm, denied.tripKm);
  const second = watches[1];
  second.fix(20);
  const silent = tick(5);
  assert.equal(silent.gpsStatus, 'searching');
  assert.equal(silent.isMoving, false);
  const expired = tick(60);
  assert.equal(expired.tripKm, silent.tripKm);
  assert.equal(expired.gpsStatus, 'error');
  assert.equal(expired.inTunnel, false);
  second.fix(0);
  assert.equal(tick(60).gpsStatus, 'active');
  second.error(3);
  assert.equal(tick(1).gpsStatus, 'error');
  engine.setForceTunnel(true);
  assert.equal(tick(1).inTunnel, true);
  engine.dispose();
  assert.deepEqual(cleared, [0, 1]);
  geolocation.watchPosition = () => { throw new Error('Blocked'); };
  assert.equal(new TelemetryEngine('gps').update(.05).gpsStatus, 'error');
  console.log('GPS loss, timeout, retry, stale callbacks, parking and tunnel passed');
} finally {
  if (clockDescriptor) Object.defineProperty(performance, 'now', clockDescriptor);
  else delete performance.now;
  if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
  else delete globalThis.navigator;
  await server.close();
}
