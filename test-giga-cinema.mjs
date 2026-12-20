import assert from 'node:assert/strict';
import { PerspectiveCamera, Texture } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { usesGigaFacade, buildingWallHeight } = await server.ssrLoadModule('/src/three/christmasBuildingStyles.ts');
  const { GigaFacadeCinema } = await server.ssrLoadModule('/src/three/GigaFacadeCinema.ts');
  const { LocalDemoDrive } = await server.ssrLoadModule('/src/core/localDemo.ts');
  const demo = new LocalDemoDrive();
  demo.seekTo(9, 0);
  assert(demo.map.snapshot.buildings.some(b => b.kind === 'gigafactory' && !b.tesla && usesGigaFacade(b)));
  assert(usesGigaFacade({ kind: 'large_building', areaM2: 260 }));
  assert(!usesGigaFacade({ kind: 'large_building', areaM2: 259 }));
  assert(!usesGigaFacade({ kind: 'church', tesla: true }));
  assert(!usesGigaFacade({ kind: 'medium_house', areaM2: 300 }));
  assert.equal(buildingWallHeight({ kind: 'gigafactory', heightM: 4 }), 8.2);

  // Only the glow texture needs a canvas for this headless test.
  globalThis.document = { createElement: () => ({
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }) };
  const cinema = new GigaFacadeCinema();
  delete globalThis.document;
  const camera = new PerspectiveCamera(45, 16 / 9, 0.2, 850);
  const texture = new Texture();
  const wall = { id: 'front', x: 0, y: 6, z: -35, nx: 0, nz: 1, width: 9 };
  const update = () => cinema.update(1, 0, 1, true, texture, [
    wall, { ...wall, id: 'back', nz: -1 }, { ...wall, id: 'side', x: 70 },
  ], camera);
  update();
  assert.equal(cinema.getVisibleCount(), 1);
  assert(cinema.activeSlotIds.has('front'));
  assert.equal(cinema.screenMat.uniforms.uVideo.value, texture);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  update();
  assert.equal(cinema.getVisibleCount(), 0);
  assert.equal(cinema.group.visible, false);
  cinema.dispose();
  texture.dispose();
  console.log('Giga facades, shared film and sky fallback passed');
} finally {
  await server.close();
}
