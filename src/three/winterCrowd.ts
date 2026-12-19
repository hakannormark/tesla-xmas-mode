import * as T from 'three';

const coats = [0x9c2025, 0x184545, 0xc2833b, 0x303f5b, 0x733747, 0x81765d];
const wool = [0xedd4ab, 0xc3342e, 0x25394a, 0xe2a348, 0xa6c0b9];
const skin = [0xb57451, 0xd29673, 0x83533d, 0xe3aa8b];
const leather = 0x251d1d;
const trousers = 0x222d3a;
const { lerp } = T.MathUtils;

function turned(profile: number[][], depth: number) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    10,
  ).scale(1, 1, depth);
}

// Reusable joint batches. Both worlds supply their own placement and animation timing.
export function crowdRenderer(scene: T.Object3D, maxPeople: number, fabric: T.MeshStandardMaterial) {
  const batches: T.InstancedMesh[] = [];
  function batch(geo: T.BufferGeometry, capacity: number, mat: T.Material = fabric) {
    const mesh = new T.InstancedMesh(geo, mat, maxPeople * capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.setColorAt(0, new T.Color());
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    scene.add(mesh);
    batches.push(mesh);
    return mesh;
  }
  const coat = batch(
    turned(
      [
        [0, 0.64],
        [0.252, 0.64],
        [0.25, 0.72],
        [0.205, 1.08],
        [0.239, 1.31],
        [0.209, 1.39],
        [0.11, 1.46],
        [0, 1.46],
      ],
      0.73,
    ),
    1,
  );
  const ball = batch(new T.SphereGeometry(1, 8, 6), 22);
  const limbs = batch(new T.CylinderGeometry(0.94, 1, 1, 7, 1, true), 8);
  const hats = batch(
    turned(
      [
        [0, 0],
        [0.138, 0],
        [0.138, 0.054],
        [0.122, 0.062],
        [0.113, 0.129],
        [0.075, 0.174],
        [0, 0.185],
      ],
      1.08,
    ),
    1,
  );
  const shadowMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 v;
      void main(){
        v=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      void main(){gl_FragColor=vec4(.008,.015,.04,.62*(1.-smoothstep(.06,.49,length(v))));}`,
  });
  const shadows = batch(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 1, shadowMat);
  const base = new T.Matrix4(),
    transform = new T.Matrix4();
  const color = new T.Color(),
    up = new T.Vector3(0, 1, 0);
  const direction = new T.Vector3(),
    rotation = new T.Quaternion(),
    dimensions = new T.Vector3();
  function emit(mesh: T.InstancedMesh, tint: number) {
    transform.premultiply(base);
    mesh.setMatrixAt(mesh.count, transform);
    mesh.setColorAt(mesh.count++, color.setHex(tint));
  }
  function part(mesh: T.InstancedMesh, tint: number, x: number, y: number, z: number, w = 1, h = 1, d = 1) {
    transform.makeScale(w, h, d).setPosition(x, y, z);
    emit(mesh, tint);
  }
  function bone(
    tint: number,
    r: number,
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
  ) {
    direction.set(tx - x, ty - y, tz - z);
    dimensions.set(r, direction.length() + 0.045, r);
    rotation.setFromUnitVectors(up, direction.normalize());
    transform
      .makeRotationFromQuaternion(rotation)
      .scale(dimensions)
      .setPosition((x + tx) / 2, (y + ty) / 2, (z + tz) / 2);
    emit(limbs, tint);
  }
  function begin() {
    for (const mesh of batches) mesh.count = 0;
  }
  function draw(
    time: number,
    key: number,
    x: number,
    y: number,
    footZ: number,
    yaw: number,
    scale: number,
    stride: number,
    phase: number,
    wave: number,
  ) {
    const bob = 0.03 * stride * Math.cos(phase * 2) + 0.005 * Math.sin(time * 2.7 + key);
    const jacket = coats[key % coats.length],
      scarf = wool[key % wool.length];
    base.makeRotationY(yaw).scale(dimensions.setScalar(scale)).setPosition(x, y, footZ);
    part(shadows, 0xffffff, 0, 0.015, -0.1, 1.32, 1, 1.7);
    part(coat, jacket, 0, bob, 0);
    part(ball, scarf, 0, 1.434 + bob, 0.015, 0.185, 0.092, 0.166);
    part(ball, scarf, -0.087, 1.257 + bob, 0.168, 0.061, 0.213, 0.032);
    part(ball, scarf, 0.082, 1.316 + bob, 0.165, 0.058, 0.141, 0.032);
    part(ball, 0x443028, 0, 1.561 + bob, -0.018, 0.123, 0.14, 0.121);
    part(ball, 0x382823, 0, 1.539 + bob, 0.146, 0.024, 0.005, 0.006);
    for (let j = 0; j < 3; j++) part(ball, 0xc09760, 0, 1.258 + bob - 0.152 * j, 0.168, 0.013, 0.013, 0.013);
    part(ball, skin[key % skin.length], 0, 1.565 + bob, 0.029, 0.114, 0.145, 0.12);
    part(ball, skin[key % skin.length], 0, 1.552 + bob, 0.145, 0.024, 0.027, 0.02);
    part(hats, scarf, 0, 1.605 + bob, 0.014);
    if (key % 3 !== 1) part(ball, scarf, 0, 1.802 + bob, -0.01, 0.058, 0.056, 0.058);
    for (const sign of [-1, 1]) {
      part(ball, leather, sign * 0.044, 1.579 + bob, 0.138, 0.011, 0.008, 0.009);
      const swing = sign * Math.cos(phase) * stride;
      const lift = 0.12 * stride * Math.max(0, -sign * Math.sin(phase));
      const hip = sign * 0.113;
      const ankleZ = 0.286 * swing + 0.04 * sign;
      const kneeZ = ankleZ * 0.46 + 0.046 + lift * 0.86;
      const kneeY = 0.47 + lift * 0.52;
      bone(trousers, 0.094, hip, 0.83 + bob, 0, hip, kneeY, kneeZ);
      bone(trousers, 0.079, hip, kneeY, kneeZ, hip, 0.108 + lift, ankleZ);
      part(ball, leather, hip, 0.083 + lift, ankleZ + 0.061, 0.095, 0.089, 0.169);
      const raised = sign === (key % 2 ? 1 : -1) ? wave : 0;
      const elbowX = sign * lerp(0.289, 0.487, raised);
      const elbowY = lerp(1.05, 1.365, raised) + bob;
      const elbowZ = -swing * 0.116 + 0.054;
      const handX = elbowX + sign * raised * 0.12 * Math.sin(time * 6.1 + key);
      const handY = elbowY + lerp(-0.246, 0.276, raised);
      const handZ = elbowZ + 0.125 - swing * 0.095;
      bone(jacket, 0.101, sign * 0.176, 1.341 + bob, 0, elbowX, elbowY, elbowZ);
      part(ball, jacket, elbowX, elbowY, elbowZ, 0.092, 0.091, 0.092);
      bone(jacket, 0.082, elbowX, elbowY, elbowZ, handX, handY, handZ);
      part(ball, leather, handX, handY, handZ, 0.069, 0.096, 0.071);
    }
  }
  function end() {
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
  function dispose() {
    for (const mesh of batches) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    shadowMat.dispose();
    fabric.dispose();
  }
  return { begin, draw, end, dispose };
}
