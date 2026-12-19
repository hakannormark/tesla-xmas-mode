import assert from 'node:assert/strict';
import * as T from 'three';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
});
try {
  const { teamShadows, batchTeam } = await server.ssrLoadModule('/src/three/winterTeam.ts');
  const root = new T.Group();
  const deer = Array.from({ length: 7 }, (_, i) => {
    const rig = new T.Group();
    rig.position.set(i % 2, 1, -2 - i);
    root.add(rig);
    return rig;
  });
  const heading = 0.81;
  root.position.set(6, 2, -4);
  root.rotation.y = -heading;
  const shade = teamShadows(root, deer);
  const ground = (x, z) => 0.09 * x - 0.035 * z;
  shade.update(heading, ground);
  const matrix = new T.Matrix4();
  assert.equal(shade.mesh.count, 10);
  for (let i = 0; i < 10; i++) {
    shade.mesh.getMatrixAt(i, matrix);
    for (const corner of shade.mesh.geometry.attributes.position.array.keys()) {
      if (corner % 3) continue;
      const p = new T.Vector3().fromBufferAttribute(shade.mesh.geometry.attributes.position, corner / 3).applyMatrix4(matrix);
      assert.ok(Math.abs(p.y - ground(p.x, p.z) - 0.086) < 1e-5);
    }
  }
  const opacity = shade.mesh.geometry.attributes.strength;
  const before = opacity.getX(9);
  root.position.y += 3;
  shade.update(heading, ground);
  assert.ok(opacity.getX(9) < before);
  root.visible = false;
  shade.update(heading);
  assert.equal(shade.mesh.visible, false);
  root.visible = true;

  const leg = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  leg.position.y = -1;
  deer[0].add(leg);
  deer[1].add(leg.clone());
  const sync = batchTeam(root, deer, []);
  const batch = root.children.find(child => child.isInstancedMesh);
  assert.equal(batch.count, 2);
  deer[0].rotation.z = Math.PI / 2;
  sync();
  batch.getMatrixAt(0, matrix);
  assert.ok(new T.Vector3().setFromMatrixPosition(matrix).distanceTo(new T.Vector3(1, 1, -2)) < 1e-5);
  leg.visible = false;
  sync();
  assert.equal(batch.count, 1);
  console.log('Team shadows, lift, visibility and joint transforms passed');
} finally {
  await server.close();
}
