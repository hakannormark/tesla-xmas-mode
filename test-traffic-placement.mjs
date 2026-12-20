import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { AmbientTraffic } = await server.ssrLoadModule('/src/three/AmbientTraffic.ts');
  // Exercise placement without constructing the WebGL materials.
  const traffic = Object.create(AmbientTraffic.prototype);
  traffic.movingFleet = [];
  traffic.parkedSlots = [];
  const road = x => ({
    road: { widthM: 6.8, highway: 'residential' },
    totalLen: 300,
    segs: [{ ax: x, az: 0, bx: x, bz: -300, dx: 0, dz: -300,
      len: 300, startDist: 0, tx: 0, tz: -1, nx: 1, nz: 0 }],
  });
  const place = car => traffic.placeTrafficAhead(car, 0, { x: 0, z: 0 }, 0, 84, 124);
  for (const isSemi of [true, false]) {
    const car = { flow: 'oncoming', isSemi, laneSlot: 0, halfLength: isSemi ? 7.55 : 2.4,
      halfWidth: isSemi ? 1.52 : 1, group: { visible: true }, hasPose: true };
    traffic.drivableRoads = [road(327)];
    place(car);
    assert.equal(car.group.visible, false, 'no stale transform at the map origin');
    assert.equal(car.hasPose, false, 'a distant parallel road is outside the recycle radius');

    traffic.drivableRoads.push(road(0));
    place(car);
    assert.equal(car.hasPose, true, 'retry reserves a valid position immediately');
    assert.equal(car.group.visible, false, 'wait for the rendered transform');
    assert.ok(car.renderX < 0 && car.renderZ <= -72 && car.poseTz === 1);
    traffic.movingFleet.push(car);
    const next = { ...car, group: { visible: true } };
    place(next);
    assert.ok(next.hasPose && Math.abs(next.renderZ - car.renderZ) >= 36);
    assert.equal(next.group.visible, false);
    traffic.movingFleet.length = 0;
  }
  traffic.enabled = true;
  traffic.overtakePlanOut = {};
  const truck = { isSemi: true, group: { visible: true }, hasPose: true,
    halfLength: 7.55, halfWidth: 1.52, renderX: -3.46, renderZ: -17,
    poseTx: 0, poseTz: 1, smoothYaw: 0 };
  traffic.movingFleet.push(truck);
  const lift = () => traffic.getPlayerOvertakePlan({ x: 0, z: 0 }, 0).liftY;
  assert.equal(lift(), 0, 'stay level during a clear oncoming pass');
  truck.smoothYaw = 0.2;
  assert.equal(lift(), 4.4, 'angled cab reaches lead deer before the sleigh');
  truck.renderZ = 16;
  assert.equal(lift(), 0, 'release after the trailer');
  console.log('Traffic placement and team clearance passed');
} finally {
  await server.close();
}
