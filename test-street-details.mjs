import assert from 'node:assert/strict';
import { Group } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const load = name => server.ssrLoadModule('/src/three/' + name + '.ts');
  const { shopWalk } = await load('snowWalk');
  const { mapClearance } = await load('mapClearance');
  const { lightCaravan } = await load('caravanLights');
  const { shop } = await load('winterShop');
  const { winterShrub } = await load('winterShrub');
  const barrier = z => ({ widthM: 2, points: [{ x:-5,z }, { x:5,z }] });
  const door = { x:0,z:0 }, street = { x:0,z:11 };
  for (const water of [false,true]) {
    const { clear } = mapClearance({ buildings:[], roads:[barrier(11)], waters:water ? [barrier(5)] : [] });
    const steps = [];
    shopWalk(door, street, 1, clear, (x,z) => steps.push({ x,z }));
    assert.ok(steps.length >= 5);
    assert.ok(steps.every(p => p.z < (water ? 3.71 : 9.71) && clear(p,.3)));
    assert.ok(steps.every((p,i) => !i || p.z > steps[i-1].z));
  }
  const model = new Group();
  for (const name of ['Dragbil', 'Släp']) {
    const node = new Group();
    node.name = name;
    model.add(node);
  }
  lightCaravan(model);
  const copy = model.clone();
  const trailer = copy.getObjectByName('Släp');
  const lights = trailer.children[0];
  assert.equal(lights.geometry.attributes.position.count, 126);
  assert.equal(lights.geometry, model.getObjectByName('Släp').children[0].geometry);
  assert.equal(copy.getObjectByName('Dragbil').children[0].geometry.attributes.position.count, 2);
  const check = geometry => {
    const { position, color } = geometry.attributes;
    assert.equal(position.count, color.count);
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(color.array.every(Number.isFinite));
  };
  check(winterShrub());
  for (let i=0; i<8; i++) {
    const unit = shop(i%4, i<4);
    check(unit.details);
    check(unit.panels);
    assert.ok(unit.eave > 3 && unit.eave < unit.top);
  }
  console.log('Footprints, caravan, shrubs and eight storefronts passed');
} finally {
  await server.close();
}
