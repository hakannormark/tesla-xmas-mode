import * as T from 'three';
import { convoy, pool } from './snow';
import { pose } from './village';

import { crowdRenderer } from '../src/three/winterCrowd';
const { smoothstep } = T.MathUtils;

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
  const actors = crowdRenderer(scene, people.length, fabric);
  return (time: number, cameraZ: number) => {
    actors.begin();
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
      actors.draw(time, key, x, 0.116, footZ, yaw, scale, stride, phase, wave * turn);
    }
    actors.end();
  };
}
