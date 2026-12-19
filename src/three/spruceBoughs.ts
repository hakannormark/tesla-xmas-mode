import * as T from 'three';

// Warp narrow strips of the shared spruce atlas over hanging boughs.
// The ridge catches skylight, the folded edges shade the next layer.
export function spruceBoughs() {
  const pos: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    indices: number[] = [];
  for (let tier = 0; tier < 9; tier++) {
    const n = 9 - Math.floor(tier / 2);
    const t = tier / 9;
    for (let j = 0; j < n; j++) {
      const a = (j * 2 * Math.PI) / n + tier * 2.39;
      const x = Math.cos(a),
        z = Math.sin(a);
      const r = (1.61 - 1.42 * Math.pow(t, 1.22)) * (0.91 + 0.12 * Math.sin(13 * a + tier));
      const height = 1.02 + tier * 0.47 + 0.09 * Math.sin(4 * a);
      const start = pos.length / 3;
      for (let ring = 0; ring <= 2; ring++) {
        const f = [0.12, 0.62, 1][ring];
        const w = [0.16, 0.37, 0.21][ring] * r;
        for (let side = -1; side <= 1; side++) {
          const y =
            height -
            r * (0.29 * f + 0.06 * Math.sin(f * Math.PI)) -
            Math.abs(side) * w * 0.56 +
            0.065 * Math.sin(7 * a + side + ring);
          pos.push(x * r * f - z * w * side, y, z * r * f + x * w * side);
          // Two hanging branch samples from the snowier tree.
          const left = (j + tier) % 2 === 0;
          const u = (left ? 304 - 278 * f : 331 + 248 * f) + side * 30;
          const v = (left ? 1010 + 159 * f : 994 + 156 * f) + 30 * Math.sin(17 * a);
          uv.push(Math.max(4, u) / 1254, 1 - (v + side * 48) / 1254);
          const light = (side === 0 ? 1.06 : 0.54) * (0.66 + f * 0.42) * (0.91 + 0.14 * z);
          color.push(light * 0.59, light * 0.78, light);
          if (ring && side > -1) {
            const i = start + ring * 3 + side + 1;
            indices.push(i - 4, i - 1, i - 3, i - 3, i - 1, i);
          }
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geo.setIndex(indices);
  return geo;
}

export function stringSpruce(
  out: number[],
  x: number,
  y: number,
  z: number,
  scale: number,
  phase: number,
  branches?: T.BufferGeometry,
) {
  if (branches) {
    // Each bough has three rows of three vertices. Follow the actual centre
    // ridge near its tip, including the instance's rotation and scale.
    const pos = branches.attributes.position;
    const c = Math.cos(phase),
      s = Math.sin(phase);
    for (let i = 7; i < pos.count; i += 9) {
      const fx = 0.88 * pos.getX(i) + 0.12 * pos.getX(i - 3);
      const fz = 0.88 * pos.getZ(i) + 0.12 * pos.getZ(i - 3);
      out.push(
        x + scale * (c * fx + s * fz),
        y + scale * (pos.getY(i) + 0.046),
        z + scale * (c * fz - s * fx),
      );
    }
    return;
  }
  for (let i = 0; i < 78; i++) {
    const f = i / 77,
      a = phase + f * Math.PI * 10;
    const r = 1.34 - 1.09 * Math.pow(f, 1.24);
    out.push(
      x + scale * r * Math.cos(a),
      y + scale * (0.78 + f * 4.2 + 0.085 * Math.sin(3 * a)),
      z + scale * r * Math.sin(a),
    );
  }
}
