import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'Android Mobile' },
    configurable: true,
  });
  const { skyline } = await server.ssrLoadModule('/src/three/skyline.ts');
  const { LocalDemoDrive } = await server.ssrLoadModule('/src/core/localDemo.ts');
  const { RouteDemoDrive } = await server.ssrLoadModule('/src/core/demoRoutes.ts');
  const drive = new LocalDemoDrive();
  const first = drive.map.snapshot;
  assert.equal(first.buildings.length, 52);
  assert(first.distantBuildings.length > 0 && first.distantBuildings.length <= 180);
  const scene = skyline(first);
  scene.preview();
  const geo = scene.mesh.geometry;
  const total = geo.drawRange.count;
  assert(total > 0 && total === geo.index.count);
  assert(geo.index.array.every((i) => i < geo.attributes.position.count));
  for (const attr of Object.values(geo.attributes)) assert(attr.array.every(Number.isFinite));
  scene.preview(first);
  assert(!scene.mesh.visible);
  const ready = scene.waitFor(first.buildings[0].id);
  const cached = scene.waitFor(first.buildings[1].id);
  cached();
  scene.activate();
  const pending = geo.drawRange.count;
  assert(pending > 0 && pending < total);
  ready();
  assert(geo.drawRange.count > 0 && geo.drawRange.count < pending);
  const far = geo.drawRange.count;
  ready();
  assert.equal(geo.drawRange.count, far);
  geo.dispose();
  const frame = { speedKmh: 72 };
  for (let i = 0; i < 200 && drive.map.snapshot === first; i++) drive.advance(frame, 0.05);
  const next = drive.map.snapshot;
  assert.notEqual(first, next);
  const oldIds = new Set([...first.buildings, ...first.distantBuildings].map((b) => b.id));
  const shared = next.buildings.filter((b) => oldIds.has(b.id));
  assert(shared.length > 0);
  const waypoints = [
    { lat: 0, lon: 0 },
    { lat: 0, lon: 0.0004 },
    { lat: 0.002, lon: 0.0004 },
  ];
  const route = new RouteDemoDrive({ name: 'turn', waypoints });
  assert(route.pointAhead(90).lat > 0);
  assert.equal(route.pointAhead(90).lon, 0.0004);
  assert.deepEqual(route.pointAhead(0), waypoints[0]);
  assert.deepEqual(route.pointAhead(1000), waypoints[2]);
  console.log(
    first.buildings.length,
    'detailed,',
    first.distantBuildings.length,
    'distant,',
    far / 3,
    'distant triangles,',
    shared.length,
    'stable IDs after shift',
  );
} finally {
  await server.close();
}
