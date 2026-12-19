import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Keep joints in their original hierarchy for the gait solver. Only rigid parts
// with shared geometry and material move to batches, never morph targets or FX.
export function batchTeam(root: T.Group, deer: T.Group[], reins: T.Mesh[]) {
  const sources = new Map<T.BufferGeometry, T.Mesh[]>();
  function collect(part: T.Object3D) {
    if (
      !(part instanceof T.Mesh) ||
      part.morphTargetInfluences ||
      part.children.length ||
      !(part.parent instanceof T.Group)
    )
      return;
    const list = sources.get(part.geometry) ?? [];
    list.push(part);
    sources.set(part.geometry, list);
  }
  deer.forEach((r) => r.traverse(collect));
  reins.forEach(collect);
  const updates: Array<() => void> = [];
  const tmp = new T.Matrix4();
  for (const [geo, list] of sources) {
    if (list.length < 2 || list.some((m) => m.material !== list[0].material)) continue;
    const instances = new T.InstancedMesh(geo, list[0].material, list.length);
    instances.instanceMatrix.setUsage(T.DynamicDrawUsage);
    instances.frustumCulled = false;
    const parts = list.map((mesh) => {
      const parent = mesh.parent!;
      parent.remove(mesh);
      return { parent, mesh };
    });
    root.add(instances);
    updates.push(() => {
      let n = 0;
      for (const { parent, mesh } of parts) {
        if (!mesh.visible) continue;
        mesh.updateMatrix();
        tmp.copy(mesh.matrix);
        for (let node = parent; node !== root; node = node.parent!) tmp.premultiply(node.matrix);
        instances.setMatrixAt(n++, tmp);
      }
      instances.count = n;
      instances.visible = n > 0;
      instances.instanceMatrix.needsUpdate = true;
    });
  }
  const joints: T.Group[] = [];
  for (const rig of deer)
    rig.traverse((node) => {
      if (node instanceof T.Group) joints.push(node);
    });
  function sync() {
    for (const node of joints) node.updateMatrix();
    for (const update of updates) update();
  }
  sync();
  return sync;
}

// Gilt beadwork, a six-armed snow crystal and brass bezels on the rear panel.
export function dressSleigh(body: T.Group, trim: T.Material, lamp: T.Material, snow: T.Material) {
  const brass: T.BufferGeometry[] = [];
  const bulbs: T.BufferGeometry[] = [];
  const rear = new T.Matrix4().makeRotationX(-0.24).setPosition(0, 1.08, 1.729);
  function stroke(x: number, y: number, u: number, v: number, r: number) {
    const rod = new T.CylinderGeometry(r, r, Math.hypot(u - x, v - y), 6);
    rod.rotateZ(Math.atan2(v - y, u - x) - Math.PI / 2);
    rod.translate((x + u) / 2, (y + v) / 2, 0.135);
    brass.push(rod.applyMatrix4(rear));
  }
  for (const sign of [-1, 1]) {
    stroke(-0.76, sign * 0.325, 0.76, sign * 0.325, 0.018);
    stroke(sign * 0.76, -0.325, sign * 0.76, 0.325, 0.018);
    for (let i = 0; i < 5; i++) {
      const x = sign * (0.26 + i * 0.078);
      const h = 0.048 + 0.065 * Math.sin(i * 0.72);
      stroke(x - 0.04, 0, x, h, 0.012);
      stroke(x, h, x + 0.04, 0, 0.012);
      stroke(x + 0.04, 0, x, -h, 0.012);
      stroke(x, -h, x - 0.04, 0, 0.012);
    }
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(sign * 0.925, 1.15, 1.91),
      new T.Vector3(sign * 0.925, 0.84, 1.57),
      new T.Vector3(sign * 0.925, 0.7, 0.54),
      new T.Vector3(sign * 0.925, 0.83, -0.28),
      new T.Vector3(sign * 0.925, 1.16, -0.52),
    ]);
    brass.push(new T.TubeGeometry(curve, 24, 0.023, 6, false));
    for (let i = 1; i < 12; i++) {
      const point = curve.getPointAt(i / 12);
      bulbs.push(
        new T.SphereGeometry(0.027, 7, 5).translate(point.x + sign * 0.012, point.y + 0.074, point.z),
      );
    }
    const bezel = new T.TorusGeometry(0.098, 0.023, 6, 16);
    brass.push(bezel.translate(sign * 0.74, 0.98, 1.945));
    const socket = new T.CylinderGeometry(0.11, 0.086, 0.16, 14).rotateX(Math.PI / 2);
    brass.push(socket.translate(sign * 0.74, 0.98, 1.85));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3,
      x = Math.sin(a),
      y = Math.cos(a);
    stroke(0, 0, x * 0.254, y * 0.254, 0.017);
    for (const sign of [-1, 1])
      stroke(x * 0.128, y * 0.128, x * 0.19 + sign * y * 0.068, y * 0.19 - sign * x * 0.068, 0.013);
  }
  for (let i = -6; i <= 6; i++) {
    const dot = new T.SphereGeometry(0.027, 7, 5).translate(i * 0.11, -0.326, 0.154);
    bulbs.push(dot.applyMatrix4(rear));
  }
  const ice = new T.SphereGeometry(1, 20, 8).scale(0.82, 0.061, 0.116).translate(0, 1.616, 1.818);
  body.add(
    new T.Mesh(mergeGeometries(brass)!, trim),
    new T.Mesh(mergeGeometries(bulbs)!, lamp),
    new T.Mesh(ice, snow),
  );
}

// Project soft footprints onto local terrain tangents. Use world coordinates so
// pitch and hover never rotate a decal into the air.
export function teamShadows(root: T.Group, deer: readonly T.Group[]) {
  const geo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const strength = new T.InstancedBufferAttribute(new Float32Array(3 + deer.length), 1).setUsage(
    T.DynamicDrawUsage,
  );
  geo.setAttribute('strength', strength);
  const mesh = new T.InstancedMesh(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      attribute float strength;
      varying vec2 offset;
      varying float fade;
      void main(){
        fade=strength;
        offset=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec2 offset;
      varying float fade;
      void main(){
        float r=dot(offset,offset);
        gl_FragColor=vec4(.023,.042,.083,fade*(1.-smoothstep(.0,1.,r))*exp(-1.65*r));
      }`,
    }),
    strength.count,
  );
  mesh.name = 'Sleigh and team ground shadows';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const pos = new T.Vector3(),
    m = new T.Matrix4();
  let terrain: ((x: number, z: number) => number) | undefined;
  let c = 1,
    s = 0;
  function place(
    index: number,
    x: number,
    y: number,
    z: number,
    width: number,
    length: number,
    opacity: number,
  ) {
    pos.set(x, y, z).applyMatrix4(root.matrixWorld);
    const ground = terrain?.(pos.x, pos.z) ?? 0;
    const altitude = Math.max(0, pos.y - ground);
    const spread = Math.min(2.8, altitude) * 0.43;
    const dx = terrain ? (terrain(pos.x + 1, pos.z) - terrain(pos.x - 1, pos.z)) * 0.5 : 0;
    const dz = terrain ? (terrain(pos.x, pos.z + 1) - terrain(pos.x, pos.z - 1)) * 0.5 : 0;
    const w = width + spread,
      l = length + spread;
    m.set(
      c * w,
      0,
      -s * l,
      pos.x,
      (dx * c + dz * s) * w,
      1,
      (dz * c - dx * s) * l,
      ground + 0.086,
      s * w,
      0,
      c * l,
      pos.z,
      0,
      0,
      0,
      1,
    );
    mesh.setMatrixAt(index, m);
    strength.setX(index, opacity / (1 + altitude * 0.6));
  }
  function update(heading: number, elevation?: (x: number, z: number) => number) {
    mesh.visible = root.visible;
    if (!root.visible) return;
    terrain = elevation;
    root.updateWorldMatrix(true, false);
    c = Math.cos(heading);
    s = Math.sin(heading);
    place(0, 0, 0.14, 0.53, 3.8, 5.55, 0.76);
    place(1, -0.82, 0.12, 0.58, 0.52, 3.9, 0.47);
    place(2, 0.82, 0.12, 0.58, 0.52, 3.9, 0.47);
    for (let i = 0; i < deer.length; i++) {
      const p = deer[i].position;
      place(3 + i, p.x, p.y - 0.72, p.z, 1.58, 2.7, 0.69);
    }
    strength.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}
