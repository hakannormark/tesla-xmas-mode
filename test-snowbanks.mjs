import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { snowbankGeometry, roadJunctions } = await server.ssrLoadModule('/src/three/mappedRoads.ts');
  const road = (...points) => ({ widthM: 7, points: points.map(([x, z]) => ({ x, z })) });
  const a = road([0, -50], [0, 0], [0, 0], [0, 50]);
  const b = road([-50, 0], [0, 0], [50, 0]);
  const slope = (x, z) => 0.04 * x - 0.07 * z;
  const geometry = snowbankGeometry([a, b], slope, roadJunctions([a, b]));
  const { position, color, normal } = geometry.attributes;
  assert.equal(position.count, color.count);
  assert.ok(position.count > 0);
  assert.ok(geometry.index.array.every((i) => i < position.count));
  for (const attr of [position, color, normal]) assert.ok(attr.array.every(Number.isFinite));
  let crest = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    const rise = position.getY(i) - slope(x, z);
    if (Math.min(Math.abs(x), Math.abs(z)) <= 3.5) assert.ok(rise <= 0, 'bank intrudes into junction');
    assert.ok(normal.getY(i) > 0, 'inverted surface');
    crest = Math.max(crest, rise);
  }
  assert.ok(crest > 0.4 && crest < 0.9);
  assert.equal(snowbankGeometry([{ ...a, tunnel: true }]).attributes.position.count, 0);
  assert.equal(snowbankGeometry([{ ...a, bridge: true }]).attributes.position.count, 0);
  const crossing = snowbankGeometry([a], slope, undefined, [{ x: 0, z: 13 }]).attributes.position;
  let gap = 0;
  for (let i = 0; i < crossing.count; i++) {
    const x = crossing.getX(i),
      z = crossing.getZ(i);
    if (Math.abs(z - 13) < 1.9) {
      assert.ok(crossing.getY(i) < slope(x, z));
      gap++;
    }
  }
  assert.ok(gap >= 24);
  const { spruceBoughs, stringSpruce } = await server.ssrLoadModule('/src/three/spruceBoughs.ts');
  const tree = spruceBoughs();
  assert.ok(tree.index.array.every((i) => i < tree.attributes.position.count));
  assert.ok(tree.attributes.uv.array.every((v) => v >= 0 && v <= 1));
  assert.ok(tree.attributes.position.array.every(Number.isFinite));
  const bulbs = [];
  stringSpruce(bulbs, 7, 3, 11, 1, 1);
  assert.equal(bulbs.length, 78 * 3);
  assert.ok(bulbs.every(Number.isFinite));
  const boughLights = [];
  stringSpruce(boughLights, 0, 0, 0, 1, 0, tree);
  assert.equal(boughLights.length, tree.attributes.position.count / 3);
  assert.ok(boughLights.every(Number.isFinite));
  console.log('Snowbanks OK', position.count, 'vertices');
} finally {
  await server.close();
}
