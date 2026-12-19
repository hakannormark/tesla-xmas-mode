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
  console.log('Snowbanks OK', position.count, 'vertices');
} finally {
  await server.close();
}
