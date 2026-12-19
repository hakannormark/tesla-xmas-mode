import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import atlasUrl from './textures/butiker.webp';
import { instances, Lights, pose } from './village';
import { convoy, pool, snowGrain } from './snow';

export const chimneys: T.Vector3[] = [];
const snow = 0xb3c9df,
  iron = 0x20303b,
  brick = 0x673f37;
const timber = [0x29403a, 0x74312b, 0xbe976e, 0x263344];
const trim = [0x7d8174, 0xcac1ab, 0x785e48, 0x653f33];

function shopMaterial(atlas: T.Texture) {
  const mat = new T.MeshBasicMaterial({ map: atlas, vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.convoy = convoy;
    shader.vertexShader =
      'varying vec3 facade;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfacade=(instanceMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 facade; uniform float convoy;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 texel=diffuseColor.rgb;
      float warm=smoothstep(.04,.31,texel.r-texel.b);
      float pulse=1.-smoothstep(0.,13.,abs(facade.z-convoy));
      vec3 lit=texel*vec3(2.5,2.1,1.35)*(1.+pulse*.42);
      vec3 shade=texel*vec3(.54,.72,1.05);
      diffuseColor.rgb=mix(shade,lit,warm);
    `,
      );
  };
  return mat;
}

// Local +Z faces the street. The atlas is cut at the door jambs to recess
// the whole doorway, with separate projecting bays, sills and cornices.
function shop(id: number, upper: boolean) {
  const panels: T.BufferGeometry[] = [];
  const details: T.BufferGeometry[] = [];
  const w = [10.4, 9.3, 12.2, 10.8][id],
    d = 9.4;
  const h = upper ? 7.25 : 4.48;
  const rise = [2.5, 3.8, 1.4, 3.1][id];
  const front = d / 2;
  const column = id % 2;
  const row = Math.floor(id / 2);
  function paint(geo: T.BufferGeometry, color: number) {
    const attr = geo.attributes.position;
    const c = new T.Color(color);
    const colors = new Float32Array(attr.count * 3);
    for (let i = 0; i < attr.count; i++) c.toArray(colors, 3 * i);
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    geo.deleteAttribute('uv');
    details.push(geo);
  }
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: number,
    tilt = 0,
  ) {
    const g = new T.BoxGeometry(width, height, depth);
    g.rotateX(tilt);
    g.translate(x, y, z);
    paint(g, color);
  }
  function panel(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    angle: number,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    brightness = 1,
  ) {
    const g = new T.PlaneGeometry(width, height);
    const uv = g.attributes.uv;
    const colors = new Float32Array(12);
    for (let i = 0; i < 4; i++) {
      const u = T.MathUtils.lerp(u0, u1, uv.getX(i));
      const v = T.MathUtils.lerp(v0, v1, uv.getY(i));
      colors.fill(brightness * (uv.getY(i) > 0.5 ? 0.79 : 1), i * 3, i * 3 + 3);
      uv.setXY(i, (column + 0.006 + 0.988 * u) / 2, (1 - row + 0.006 + 0.988 * v) / 2);
    }
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    g.rotateY(angle);
    g.translate(x, y, z);
    panels.push(g);
  }
  const sill = 4.46;
  const left = [0.401, 0.41, 0.391, 0.405][id],
    right = [0.596, 0.614, 0.61, 0.593][id];
  box(0, h / 2, -0.25, w - 0.05, h, d - 0.5, timber[id]);
  panel(
    ((left + right - 1) * w) / 2,
    sill / 2,
    front - 0.32,
    (right - left) * w,
    sill,
    0,
    left,
    right,
    0,
    0.62,
  );
  for (const sign of [-1, 1]) {
    const a = sign < 0 ? 0 : right,
      b = sign < 0 ? left : 1;
    const x = ((a + b - 1) * w) / 2;
    panel(x, sill / 2, front, (b - a) * w, sill, 0, a, b, 0, 0.62);
    box((sign < 0 ? left - 0.5 : right - 0.5) * w, 2.22, front - 0.145, 0.14, 4.44, 0.45, trim[id]);
    box(sign * w * 0.495, 2.22, front - 0.2, 0.15, 4.44, 0.55, trim[id]);
    box(x, 1.35, front + 0.075, (b - a) * w, 0.12, 0.24, trim[id]);
    box(x, 1.43, front + 0.08, (b - a) * w, 0.065, 0.28, snow);
    // Upper-storey windows continue around the corner at residential scale.
    panel((sign * w) / 2, sill / 2, 0, d, sill, (sign * Math.PI) / 2, 0, 1, 0.62, 1, 0.52);
    if (upper)
      panel((sign * w) / 2, (sill + h) / 2, 0, d, h - sill, (sign * Math.PI) / 2, 0, 1, 0.62, 1, 0.62);
    box(sign * (w / 2 + 0.03), sill, 0, 0.24, 0.14, d, trim[id]);
  }
  if (upper) {
    panel(0, (sill + h) / 2, front, w, h - sill, 0, 0, 1, 0.62, 1);
    for (const n of [-1, 0, 1]) {
      const x = n * w * 0.312;
      box(x, 4.99, front + 0.08, w * 0.221, 0.115, 0.26, trim[id]);
      box(x, 5.08, front + 0.11, w * 0.224, 0.09, 0.28, snow);
      box(x, h - 0.22, front + 0.08, w * 0.216, 0.095, 0.2, trim[id]);
    }
  }
  box(0, 0.14, front + 0.14, w * 0.23, 0.28, 1.08, iron);
  box(0, 0.29, front + 0.14, w * 0.23, 0.06, 1.1, snow);
  box(0, sill - 0.08, front + 0.15, w + 0.18, 0.22, 0.61, timber[id]);
  box(0, sill + 0.06, front + 0.16, w + 0.24, 0.095, 0.65, snow);
  box(0, h - 0.06, 0, w + 0.57, 0.25, d + 0.88, trim[id]);
  const pitch = Math.atan2(rise, d / 2);
  const slope = Math.hypot(d / 2, rise);
  for (const sign of [-1, 1]) {
    const tilt = sign * pitch;
    const z = sign * (d / 4 + 0.21);
    box(0, h + rise / 2 - 0.06, z, w + 0.85, 0.25, slope + 0.62, iron, tilt);
    box(0, h + rise / 2 + 0.16, z, w + 0.9, 0.28, slope + 0.68, snow, tilt);
    const gable = new T.BufferGeometry();
    gable.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [(sign * w) / 2, h - 0.1, -front, (sign * w) / 2, h + rise, 0, (sign * w) / 2, h - 0.1, front],
        3,
      ),
    );
    gable.setIndex(sign > 0 ? [0, 1, 2] : [2, 1, 0]);
    gable.computeVertexNormals();
    paint(gable, timber[id]);
    if (rise > 2) {
      const y = h + rise * 0.37;
      const frame = new T.TorusGeometry(0.44, 0.07, 6, 20).rotateY(Math.PI / 2);
      frame.translate(sign * (w / 2 + 0.065), y, 0);
      paint(frame, trim[id]);
      const pane = new T.CircleGeometry(0.425, 20).rotateY((sign * Math.PI) / 2);
      pane.translate(sign * (w / 2 + 0.045), y, 0);
      paint(pane, 0xffc073);
      box(sign * (w / 2 + 0.09), y, 0, 0.065, 0.065, 0.86, trim[id]);
      box(sign * (w / 2 + 0.09), y, 0, 0.065, 0.86, 0.065, trim[id]);
    }
  }
  for (let i = 0; i < 19; i++) {
    const x = (i / 18 - 0.5) * w;
    const lip = new T.SphereGeometry(1, 8, 5);
    lip.scale(0.63, 0.135 + 0.055 * Math.sin(i * 2.7), 0.26);
    lip.translate(x, h + 0.14 - 0.49 * Math.tan(pitch), front + 0.47);
    paint(lip, snow);
  }
  const chimneyX = w * 0.26;
  box(chimneyX, h + rise + 0.12, -0.84, 0.76, 2.7, 0.78, brick);
  box(chimneyX, h + rise + 1.39, -0.84, 0.95, 0.18, 0.98, iron);
  box(chimneyX, h + rise + 1.53, -0.84, 0.97, 0.13, 1, snow);
  return {
    panels: mergeGeometries(panels)!,
    details: mergeGeometries(details)!,
    w,
    h,
    front,
    chimneyX,
    top: h + rise + 1.6,
  };
}

export async function houses(scene: T.Scene, lights: Lights) {
  const atlas = await new T.TextureLoader().loadAsync(atlasUrl);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  const material = shopMaterial(atlas);
  const structure = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const grain = await snowGrain;
  structure.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: grain };
    shader.vertexShader =
      'varying vec3 local;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocal=position;');
    shader.fragmentShader =
      'varying vec3 local; uniform sampler2D grain;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 uvSnow=local.xz*.19;
      float dust=texture2D(grain,uvSnow).r;
      float ridge=texture2D(grain,uvSnow.yx*2.7).r;
      diffuseColor.rgb*=.71+.26*dust+.19*ridge;
    `,
      );
  };
  const variants = Array.from({ length: 8 }, (_, i) => shop(i % 4, i < 4));
  const groups: T.Matrix4[][] = variants.map(() => []);
  for (const side of [-1, 1]) {
    let block = side === 1 ? 4 : 0;
    for (let z = -176; z < 155; z += 15) {
      const id = [1, 4, 3, 2, 0, 5, 2, 7, 1, 3, 6, 0][block++ % 12];
      const unit = variants[id];
      const x = side * (14.45 + 0.53 * Math.cos(z * 0.18));
      const matrix = pose(x, 0.13, z, (-side * Math.PI) / 2, 1);
      groups[id].push(matrix);
      const point = (u: number, y: number, v: number) => new T.Vector3(u, y, v).applyMatrix4(matrix);
      chimneys.push(point(unit.chimneyX, unit.top, -0.84));
      pool(x, z, 9, unit.w * 0.82, true);
      for (const sign of [-1, 1]) {
        pool(x - side * 5.7, z + sign * unit.w * 0.29, 4.5, 3.7, false, 0.93);
        const bulb = point(sign * 1.35, 3.36, unit.front + 0.12);
        lights.add(bulb.x, bulb.y, bulb.z, 1.15);
      }
      for (let i = 0; i <= 42; i++) {
        const t = i / 42;
        const bulb = point(
          (t - 0.5) * unit.w,
          4.23 - 0.39 * Math.abs(Math.sin(t * Math.PI * 3)),
          unit.front + 0.51,
        );
        lights.add(bulb.x, bulb.y, bulb.z, i % 5 === 0 ? 0.52 : 0.29, i % 7 === 0 ? 0xff5427 : 0xffb662);
      }
    }
  }
  variants.forEach((unit, i) => {
    scene.add(instances(unit.panels, material, groups[i]), instances(unit.details, structure, groups[i]));
  });
}
