import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { LiveWorldDataManager } = await server.ssrLoadModule('/src/core/liveWorldData.ts');
  const live = new LiveWorldDataManager();
  live.resetLocation(60, 15);
  live.gpsFlights = true;
  live.flightsLive = true;
  const report = { hex: 'abc123', flight: 'TEST', lat: 60.3, lon: 15, alt_baro: 30000, gs: 0 };
  live.aircraft = [report, { ...report, hex: 'ABC123' }, { ...report, hex: 'old', seen_pos: 59 }];
  live.flightsFetchedAtMs = Date.now() - 3000;
  const north = live.getState().flights;
  assert.equal(north.length, 1);
  assert.equal(north[0].bearingDeg, 0);
  assert.equal(north[0].altitudeM, 9144);
  for (let i = 0; i < 12; i++) live.aircraft.push({ ...report, hex: 'south' + i, lat: 59.99 - i * .01 });
  assert.equal(live.getState(0, 40).flights[0].hex, 'abc123');
  assert.equal(live.getState(180, 40).flights.length, 10);
  assert(live.getState(180, 40).flights.every(f => f.hex.startsWith('south')));
  live.aircraft = [];
  assert.equal(live.getState().flights.length, 0);
  live.flightsLive = false;
  assert(live.getState().flights.length > 0 && live.getState().flights.every(f => !f.isLive));
  console.log('Flight identity, age, bearing, selection and fallback passed');
} finally {
  await server.close();
}
