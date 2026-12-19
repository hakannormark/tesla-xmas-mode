import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { RoadLanterns, bakeBankLight } = await server.ssrLoadModule('/src/three/roadLanterns.ts');
  const lamps = new RoadLanterns();
  const origin = new Vector3();
  const offset = new Vector3(-120, 4, 17);
  lamps.reset([19, 10, 4, 22, 16, 5].map(x => new Vector3(x, 4, 0)));
  lamps.update(origin, offset);
  assert.deepEqual(lamps.slots.map(v => v.x), [-116, -115, -110, -104]);
  assert.equal(lamps.slots[0].y, 8);
  assert.equal(lamps.slots[0].z, 17);
  assert.ok(lamps.slots[3].w > 0 && lamps.slots[3].w < 1);
  lamps.update(offset, origin);
  assert.ok(lamps.slots.every(v => v.w === 0));
  const source = new Vector3(-0.2, 4, 0);
  lamps.reset([source]);
  lamps.update(origin, origin);
  assert.deepEqual(lamps.slots.map(v => v.w), [1, 0, 0, 0]);
  const bank = new BufferGeometry();
  bank.setAttribute('position', new Float32BufferAttribute([-.2,0,0, 3,0,0, 8,0,0, -.2,5,0], 3));
  bakeBankLight(bank, [source]);
  const light = bank.getAttribute('lampLight');
  assert.equal(light.getX(0), 1);
  assert.ok(light.getX(1) > 0 && light.getX(1) < 1);
  assert.equal(light.getX(2), 0);
  assert.equal(light.getX(3), 0);
  bakeBankLight(bank, []);
  assert.ok(bank.getAttribute('lampLight').array.every(v => v === 0));
  console.log('Road lights, GPS shift, cutoff and bank illumination passed');
} finally {
  await server.close();
}
