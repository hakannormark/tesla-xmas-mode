import * as T from 'three';
import { convoy, pool } from './snow';
import { pose } from './village';

const coats = [0x9c2025, 0x184545, 0xc2833b, 0x303f5b, 0x733747, 0x81765d];
const wool = [0xedd4ab, 0xc3342e, 0x25394a, 0xe2a348, 0xa6c0b9];
const skin = [0xb57451, 0xd29673, 0x83533d, 0xe3aa8b];
const leather = 0x251d1d;
const trousers = 0x222d3a;
const { smoothstep, lerp } = T.MathUtils;

function turned(profile: number[][], depth: number) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    10,
  ).scale(1, 1, depth);
}

// Small wooden delivery sleds outside selected shops, in the space between trees.
function parcels(scene: T.Scene, stops: T.Vector3[]) {
  const matrices: T.Matrix4[] = [],
    colors: number[] = [];
  for (const stop of stops) {
    const base = pose(stop.x, 0.14, stop.z, stop.x > 0 ? 0.16 : -0.18, 1);
    pool(stop.x, stop.z, 0.85, 1.52, true);
    const plank = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      tint: number,
      tilt = 0,
    ) => {
      const local = new T.Matrix4().makeRotationX(tilt);
      local.scale(new T.Vector3(w, h, d)).setPosition(x, y, z);
      matrices.push(local.premultiply(base));
      colors.push(tint);
    };
    for (const sign of [-1, 1]) {
      plank(0.26 * sign, 0.048, 0, 0.052, 0.09, 1.56, 0x542a17);
      plank(0.26 * sign, 0.128, 0.86, 0.052, 0.083, 0.28, 0x76452c, -0.69);
      for (const end of [-1, 1]) plank(0.26 * sign, 0.183, end * 0.48, 0.065, 0.235, 0.09, 0x814728);
    }
    for (let i = -2; i <= 2; i++) plank(i * 0.138, 0.31, 0, 0.116, 0.062, 1.37, 0xaa6640);
    const gift = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => {
      plank(x, y, z, w, h, d, color);
      plank(x, y, z, w + 0.008, h + 0.008, 0.048, 0xf6c161);
      plank(x, y, z, 0.049, h + 0.013, d + 0.008, 0xffdb87);
      for (const side of [-1, 1])
        plank(x, y + h / 2 + 0.033, z + side * 0.059, 0.048, 0.03, 0.146, 0xffcb66, side * 0.4);
    };
    gift(0, 0.521, -0.28, 0.56, 0.36, 0.57, 0xa81924);
    gift(0.045, 0.502, 0.312, 0.42, 0.32, 0.49, 0x0e5245);
    gift(-0.039, 0.829, -0.268, 0.33, 0.25, 0.3, 0xe5cc9d);
  }
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.7 }),
    matrices.length,
  );
  const c = new T.Color();
  matrices.forEach((m, i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setHex(colors[i]));
  });
  scene.add(mesh);
}

// A small batch per silhouette, with colour and joint transforms per instance.
export function spectators(scene: T.Scene) {
  const stops: T.Vector3[] = [];
  const people: Array<{ side: number; x: number; z: number; scale: number; key: number; walking: boolean }> =
    [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 20; i++) {
      const block = i * 15 - 146;
      const key = i * 7 + (side === 1 ? 3 : 0);
      if (key % 5 === 1) continue;
      const walking = key % 3 === 0;
      const z = block + (walking ? 2.45 : Math.sin(key * 11) * 2.65);
      people.push({
        side,
        z,
        x: side * (7.04 + 0.53 * Math.cos(key * 6.71)),
        scale: 0.91 + 0.11 * Math.abs(Math.cos(key)),
        key,
        walking,
      });
      if (!walking && key % 4 !== 1) {
        stops.push(new T.Vector3(side * 7.75, 0, z - 1.09));
        people.push({
          side,
          z: z + 0.87,
          x: side * 6.68,
          scale: key % 2 === 0 ? 0.73 : 0.95,
          key: key + 5,
          walking: false,
        });
      }
    }
  }
  parcels(scene, stops);
  const batches: T.InstancedMesh[] = [];
  const fabric = new T.MeshStandardMaterial({ roughness: 0.89 });
  fabric.onBeforeCompile = (shader) => {
    shader.uniforms.convoy = convoy;
    shader.vertexShader =
      'varying vec3 pedestrian;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npedestrian=(instanceMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 pedestrian; uniform float convoy;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      float lamp=mod(pedestrian.z+176.2+7.5,15.)-7.5;
      float lead=pedestrian.z-convoy;
      float passing=exp(-.034*lead*lead);
      float warmth=.65*exp(-.19*lamp*lamp)+.46*passing;
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.51,.19)*warmth;
    `,
      );
  };
  function batch(geo: T.BufferGeometry, capacity: number, mat: T.Material = fabric) {
    const mesh = new T.InstancedMesh(geo, mat, people.length * capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.setColorAt(0, new T.Color());
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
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
  return (time: number, cameraZ: number) => {
    for (const mesh of batches) mesh.count = 0;
    for (const person of people) {
      const { x, z, side, key, scale, walking } = person;
      if (cameraZ - z > 65 || cameraZ - z < -6) continue;
      const approach = convoy.value - z;
      // Ease into a stop as the leading cab draws level, then follow it with the gaze.
      const progress = smoothstep(approach, -26, 10);
      const distance = walking ? progress * 4.68 : 0;
      const stride = walking ? Math.sin(progress * Math.PI) : 0;
      const phase = (distance * Math.PI) / 0.585;
      const footZ = z + distance - (walking ? 4.68 : 0);
      const turn = walking ? smoothstep(approach, 2, 14) : 1;
      const yaw = -side * turn * (Math.PI / 2 - 0.45 * Math.tanh(approach / 7));
      const nearest = approach - 24 * Math.max(0, Math.min(3, Math.round(approach / 24)));
      const wave = smoothstep(nearest, -10 + (key % 4), -1) * (1 - smoothstep(nearest, 5, 11));
      const bob = 0.03 * stride * Math.cos(phase * 2) + 0.005 * Math.sin(time * 2.7 + key);
      const jacket = coats[key % coats.length],
        scarf = wool[key % wool.length];
      base.makeRotationY(yaw).scale(dimensions.setScalar(scale)).setPosition(x, 0.116, footZ);
      part(shadows, 0xffffff, 0, 0.074, -0.1, 1.32, 1, 1.7);
      part(coat, jacket, 0, bob, 0);
      part(ball, scarf, 0, 1.434 + bob, 0.015, 0.185, 0.092, 0.166);
      part(ball, scarf, -0.087, 1.257 + bob, 0.168, 0.061, 0.213, 0.032);
      part(ball, scarf, 0.082, 1.316 + bob, 0.165, 0.058, 0.141, 0.032);
      part(ball, 0x443028, 0, 1.561 + bob, -0.018, 0.123, 0.14, 0.121);
      part(ball, 0x382823, 0, 1.539 + bob, 0.146, 0.024, 0.005, 0.006);
      for (let j = 0; j < 3; j++)
        part(ball, 0xc09760, 0, 1.258 + bob - 0.152 * j, 0.168, 0.013, 0.013, 0.013);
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
        const raised = sign === (key % 2 ? 1 : -1) ? wave * turn : 0;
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
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  };
}
