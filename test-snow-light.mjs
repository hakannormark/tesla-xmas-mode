import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { SnowLight, snowField } = await server.ssrLoadModule('/src/three/snowLight.ts');
  const { TruckSpill } = await server.ssrLoadModule('/src/three/truckSpill.ts');
  const { bakePowder, powderMap } = await server.ssrLoadModule('/src/three/powder.ts');
  const copy = bakePowder();
  const { data, width, height } = powderMap.image;
  assert.equal(data.byteLength, 65536);
  assert.deepEqual(copy.image.data, data);
  assert(powderMap.generateMipmaps);
  // Wrapped gradients agree with the height field on both sides of each seam.
  const heightAt = (x, y) => data[4 * (((y + height) % height) * width + (x + width) % width)];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      const dx = heightAt(x - 1, y) - heightAt(x + 1, y);
      const dz = heightAt(x, y - 1) - heightAt(x, y + 1);
      if (Math.abs(dx) > 3) assert((data[i + 1] - 127.5) * dx > 0);
      if (Math.abs(dz) > 3) assert((data[i + 2] - 127.5) * dz > 0);
    }
  }
  copy.dispose();
  const bake = new SnowLight();
  const at = (x, z, channel = 0) => bake.pixels[2 * ((192 + z) * 384 + 192 + x) + channel];
  assert.equal(bake.pixels.length, 384 * 384 * 2);
  bake.stamp(180, 0, 10, 10, 0, 1, 1);
  assert(!bake.pixels.some(Boolean));
  for (let n = 0; n < 20; n++) bake.stamp(0.375, 0.375, 6, 1, Math.PI / 2, 0.7, 0.5);
  assert.equal(at(0, 0), 255);
  assert.equal(at(0, 0, 1), 128);
  assert(at(0, 3) > 0);
  assert.equal(at(3, 0), 0);
  bake.stamp(144, 0, 6, 6, 0, 1, 1);
  assert(at(191, 0) > 0);
  assert.equal(at(-192, 1), 0);
  bake.pixels.fill(0);
  bake.building(
    [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 12, z: 10 },
      { x: 0, z: 10 },
      { x: 0, z: 0 },
    ],
    8,
    42,
  );
  assert(at(6, 0, 1) > 100);
  assert(bake.pixels.some((v, i) => i % 2 === 0 && v > 0));
  snowField.shift.value.set(5, 16);
  snowField.activate(bake);
  assert.equal(snowField.shift.value.length(), 0);
  assert.equal(snowField.atlas.value.image.data, bake.pixels);
  const spill = new TruckSpill();
  const car = { x: 100, z: 0 };
  spill.add(car, 0, 0, 1, 0, 8);
  spill.add(car, 100, 15, 0, -1, 8);
  spill.add(car, 95, 0, 1, 0, 7);
  spill.add(car, 105, 4, 0, 1, 7);
  assert.deepEqual(
    spill.beams.map((v) => v.toArray()),
    [
      [100, 7, 0, -1],
      [102, 0, 1, 0],
    ],
  );
  spill.reset();
  assert(spill.beams.every((v) => v.length() === 0));
  console.log('Snow light and caravan checks passed');
} finally {
  await server.close();
}
