import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const snow = 0xb3c9df,
  iron = 0x20303b,
  brick = 0x673f37;
const timber = [0x29403a, 0x74312b, 0xbe976e, 0x263344];
const trim = [0x7d8174, 0xcac1ab, 0x785e48, 0x653f33];

// Local +Z faces the street. The atlas is cut at the door jambs to recess
// the whole doorway, with separate projecting bays, sills and cornices.
export function shop(id: number, upper: boolean) {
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
  // The mapped road can approach the back of a building too.
  panel(0, sill / 2, -front - 0.012, w, sill, Math.PI, 0, 1, 0.62, 1, 0.46);
  if (upper) {
    panel(0, (sill + h) / 2, -front - 0.012, w, h - sill, Math.PI, 0, 1, 0.62, 1, 0.48);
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
  // A continuous wind-shaped cornice replaces 19 overlapping spheres.
  const lip = new T.CylinderGeometry(1, 1, w + .84, 7, 37).rotateZ(Math.PI / 2);
  const edge = lip.getAttribute('position');
  for (let i = 0; i < edge.count; i++) {
    const x = edge.getX(i);
    const depth = .22 + .042*Math.sin(x*3.1 + id);
    const thickness = .16 + .044*Math.sin(x*5.2) + .026*Math.cos(x*7.9);
    edge.setXYZ(i, x, edge.getY(i)*thickness, edge.getZ(i)*depth);
  }
  lip.computeVertexNormals();
  lip.translate(0, h + .14 - .49 * Math.tan(pitch), front + .47);
  paint(lip, snow);
  // Recessed dormers with a snowy hood, timber cheeks and divided glass.
  // Sink their back edges into the roof plane, including steep gables.
  if (rise > 2) {
    for (const sign of [-1, 1]) {
      const x = sign * w * .245;
      const z = front * .62;
      const y = h + .31 + rise * .43;
      box(x, y + .44, z - .96, 1.52, 1.48, 1.94, timber[id]);
      box(x, y + .58, z + .03, 1.18, .98, .10, trim[id]);
      box(x, y + .58, z + .1, 1.02, .83, .06, sign < 0 || upper ? 0xffc073 : 0x3f5069);
      box(x, y + .58, z + .15, .06, .86, .06, iron);
      box(x, y + .65, z + .15, 1.04, .055, .06, iron);
      box(x, y + .09, z + .13, 1.38, .11, .33, snow);
      box(x, y + 1.2, z - .9, 1.82, .13, 2.45, iron, .12);
      box(x, y + 1.33, z - .9, 1.88, .18, 2.54, snow, .12);
    }
  }
  for (const sign of [-1, 1]) {
    const x = sign * 1.45;
    box(x, 3.32, front + .12, .09, .12, .38, iron);
    box(x, 3.3, front + .28, .23, .42, .24, 0xffc073);
    box(x, 3.55, front + .28, .4, .11, .39, iron);
    box(x, 3.63, front + .28, .42, .07, .42, snow);
    box(x, 3.06, front + .28, .31, .07, .31, iron);
    // Snow-covered awnings stop short of the entrance.
    const bayX = sign * w * .348;
    box(bayX, 3.5, front + .36, .29 * w, .15, .91, id % 2 ? 0x254033 : 0x8e2221, .32);
    box(bayX, 3.63, front + .36, .295 * w, .14, .95, snow, .32);
    box(bayX, 3.25, front + .76, .29 * w, .2, .08, id % 2 ? 0x254033 : 0x8e2221);
  }
  // Merge the spruce wreath, ribbon and brass ornaments into the existing detail batch.
  const wreath = new T.TorusGeometry(.44, .119, 5, 24);
  const needles = wreath.getAttribute('position');
  for (let i=0; i<needles.count; i++) {
    const angle=Math.atan2(needles.getY(i),needles.getX(i));
    const r=1+.07*Math.cos(12*angle);
    needles.setXY(i,needles.getX(i)*r,needles.getY(i)*r);
  }
  wreath.translate(0,3.54,front-.16);
  paint(wreath,0x32734a);
  for (let i=0; i<12; i++) {
    const angle=i*Math.PI/6;
    const bead=new T.OctahedronGeometry(i%2 ? .074 : .059);
    // Keep the entire batch indexed like the boxes and trim.
    bead.setIndex([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]);
    bead.translate(.46*Math.cos(angle),3.54+.46*Math.sin(angle),front-.042);
    paint(bead,i%2 ? 0xffcc66 : 0xec2726);
  }
  for(const sign of [-1,1]) {
    const bow=new T.ConeGeometry(.142,.25,6).rotateZ(sign*1.35);
    bow.translate(sign*.126,3.13,front+.02);
    paint(bow,0xed222a);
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
    eave: h + .08 - .49 * Math.tan(pitch),
    chimneyX,
    top: h + rise + 1.6,
  };
}
