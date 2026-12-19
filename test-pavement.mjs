import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { sidewalkTags } = await server.ssrLoadModule('/src/core/sidewalkTags.ts');
  const { mapClearance } = await server.ssrLoadModule('/src/three/mapClearance.ts');
  const { planPromenades, buildPromenades, intersectsWalk, shopApproach } = await server.ssrLoadModule(
    '/src/three/winterPavement.ts',
  );
  const road = {
    points: [
      { x: -45, z: 0 },
      { x: 45, z: 0 },
    ],
    widthM: 6,
    highway: 'residential',
  };
  const crossing = {
    points: [
      { x: 0, z: -20 },
      { x: 0, z: 20 },
    ],
    widthM: 7,
  };
  const building = {
    centerX: 22,
    centerZ: 6,
    footprint: [
      { x: 20, z: 4 },
      { x: 24, z: 4 },
      { x: 24, z: 10 },
      { x: 20, z: 10 },
    ],
  };
  const water = {
    points: [
      { x: -22, z: 3 },
      { x: -22, z: 16 },
    ],
    widthM: 4,
  };
  const { clear } = mapClearance({ roads: [road, crossing], buildings: [building], waters: [water] });
  function plan(overrides, buildings = []) {
    const paths = [];
    const seg = { road: { ...road, ...overrides }, ax: -45, az: 0, tx: 1, tz: 0, len: 90 };
    Array.from(planPromenades([seg], buildings, clear, paths, true));
    return paths;
  }
  assert.equal(plan({}).length, 0);
  assert.ok(plan({}, [building]).length);
  for (const flags of [
    { tunnel: true },
    { bridge: true },
    { isMajor: true },
    { highway: 'motorway' },
    { sidewalk: sidewalkTags({ sidewalk: 'no' }) },
  ]) {
    assert.equal(plan(flags, [building]).length, 0);
  }
  const paths = plan({ sidewalk: sidewalkTags({ sidewalk: 'both', 'sidewalk:left': 'separate' }) });
  assert.ok(paths.length >= 3);
  assert.ok(paths.every((run) => run.start.z > 0));
  const straight = { ...road, sidewalk: sidewalkTags({ sidewalk: 'right' }) };
  const split = Array.from({ length: 10 }, (_, i) => ({
    road: straight,
    ax: 3 * i,
    az: 0,
    tx: 1,
    tz: 0,
    len: 3,
  }));
  const merged = [];
  Array.from(planPromenades(split, [], () => true, merged, true));
  assert.equal(merged.length, 1);
  assert.equal(merged[0].length, 30);
  const other = plan({ sidewalk: sidewalkTags({ sidewalk: 'left' }) });
  assert.ok(other.length && other.every((run) => run.start.z < 0));
  const posts = [],
    walks = [];
  const height = (x, z) => 0.06 * x - 0.01 * z;
  const { geo, lights } = buildPromenades(paths, height, (p) => posts.push(p), walks);
  const pos = geo.attributes.position;
  assert.equal(pos.count, geo.attributes.color.count);
  assert.equal(pos.count, geo.attributes.uv.count);
  assert.ok(geo.index.array.every((i) => i < pos.count));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    assert.ok(clear({ x, z }, 0.01));
    assert.ok(Number.isFinite(pos.getY(i)));
  }
  assert.ok(posts.length && walks.length && lights.attributes.position.count);
  assert.ok(walks.every((w) => paths.some((run) => intersectsWalk(run, w, 0.1))));
  for (const w of walks) {
    const { x, z, y, yaw, halfSpan, slope } = w;
    assert.ok(
      Math.abs(
        y + halfSpan * slope - height(x + Math.cos(yaw) * halfSpan, z - Math.sin(yaw) * halfSpan) - 0.09,
      ) < 0.001,
    );
  }
  const door = { x: 12, z: 12 };
  const street = { x: 12, z: 0 };
  const approach = shopApproach(door, street, paths, clear);
  assert.ok(approach);
  assert.ok(approach.tz < -0.7);
  assert.equal(
    shopApproach(door, street, paths, (p, r) => p.z - r > 8),
    undefined,
  );
  assert.equal(shopApproach(door, street, other, clear), undefined);
  const extended = buildPromenades(paths, height, () => {}, [], [approach]).geo;
  assert.ok(extended.attributes.position.count > pos.count);
  assert.ok(extended.index.array.every((i) => i < extended.attributes.position.count));
  for (let i = pos.count; i < extended.attributes.position.count; i++) {
    const p = extended.attributes.position;
    assert.ok(clear({ x: p.getX(i), z: p.getZ(i) }, 0.01));
  }
  console.log('Sidewalk sides, clearance, packed snow, bulbs and slopes passed');
} finally {
  await server.close();
}
