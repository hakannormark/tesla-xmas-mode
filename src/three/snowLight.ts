import * as T from 'three';
import type { OsmPoint2D } from '../core/osmWorld';

// Two linear channels, warm bounce and occlusion. Bake in local map metres,
// not screen coordinates. A 384 x 384 RG8 texture covers 288 m in one lookup.
const size = 384;
const span = 288;
const pixelsPerMetre = size / span;

export class SnowLight {
  readonly pixels = new Uint8Array(size * size * 2);

  stamp(x: number, z: number, rx: number, rz: number, yaw: number, light: number, shade: number) {
    const radius = Math.max(rx, rz);
    if (Math.max(Math.abs(x), Math.abs(z)) >= span / 2 + radius || Math.min(rx, rz) <= 0) return;
    const cx = size / 2 + x * pixelsPerMetre - 0.5,
      cz = size / 2 + z * pixelsPerMetre - 0.5;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const r = radius * pixelsPerMetre;
    const endX = Math.min(size - 1, Math.floor(cx + r)),
      endZ = Math.min(size - 1, Math.floor(cz + r));
    const sx = 1 / (rx * pixelsPerMetre),
      sz = 1 / (rz * pixelsPerMetre);
    for (let j = Math.max(0, Math.ceil(cz - r)); j <= endZ; j++) {
      for (let i = Math.max(0, Math.ceil(cx - r)); i <= endX; i++) {
        const dx = i - cx,
          dz = j - cz;
        const u = (dx * c - dz * s) * sx,
          v = (dz * c + dx * s) * sz;
        const f = 1 - u * u - v * v;
        if (f <= 0) continue;
        const k = 2 * (j * size + i);
        const weight = 255 * f * f * f;
        // Saturating blend prevents a row of adjacent panes from clipping.
        const old = this.pixels[k];
        this.pixels[k] = Math.round(old + (1 - old / 255) * light * weight);
        this.pixels[k + 1] = Math.max(this.pixels[k + 1], Math.round(shade * weight));
      }
    }
  }

  building(ring: OsmPoint2D[], height: number, seed: number) {
    // Sweep each wall rather than filling an axis-aligned bounding box, which
    // would shadow the street at angled corners and in L-shaped courtyards.
    const reach = Math.min(4, height * 0.42);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.1) continue;
      const yaw = Math.atan2(-dz, dx);
      const n = Math.min(36, Math.ceil(length / 2.5));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        const x = a.x + dx * t,
          z = a.z + dz * t;
        this.stamp(x, z, 3.8, 2.6, yaw, 0, 0.84);
        this.stamp(x + reach * 0.56, z + reach * 0.38, 5.3, 4.7, yaw, 0, 0.44);
        if (length > 3 && Math.sin(seed * 91 + j * 2.7 + i * 17) > -0.35)
          this.stamp(x, z, 3.6, 6.6, yaw, 0.37, 0);
      }
    }
  }
}

function atlas() {
  const texture = new T.DataTexture(new Uint8Array(size * size * 2), size, size, T.RGFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const snowField = {
  atlas: { value: atlas() },
  shift: { value: new T.Vector2() },
  activate(bake: SnowLight) {
    this.atlas.value.image.data = bake.pixels;
    this.atlas.value.needsUpdate = true;
    this.shift.value.set(0, 0);
  },
};

export const snowLookup = /* glsl */ `
uniform sampler2D snowField;
uniform vec2 snowShift;
vec2 sampleSnow(vec2 pos){
  vec2 q=(pos-snowShift)/${span.toFixed(1)};
  float edge=max(abs(q.x),abs(q.y));
  return texture2D(snowField,q+.5).rg*(1.-smoothstep(.405,.50,edge));
}
`;
