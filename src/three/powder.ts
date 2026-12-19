import * as T from 'three';

// Periodic height, two slopes and loose grains. Build once, then let the
// hardware mip chain filter the relief on distant roofs and snowy verges.
export function bakePowder() {
  const size = 128;
  const h = new Float32Array(size * size);
  const bytes = new Uint8Array(h.length * 4);
  let seed = 12024;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const fade = (t: number) => t * t * (3 - 2 * t);
  for (const n of [4, 8, 16, 32, 64]) {
    const grid = Float32Array.from({ length: n * n }, noise);
    const weight = 0.84 / Math.sqrt(n);
    for (let y = 0; y < size; y++) {
      const v = (y * n) / size,
        j = Math.floor(v),
        fy = fade(v - j);
      const a = j * n,
        b = ((j + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const u = (x * n) / size,
          i = Math.floor(u),
          fx = fade(u - i),
          k = (i + 1) % n;
        const top = grid[a + i] * (1 - fx) + grid[a + k] * fx;
        const bottom = grid[b + i] * (1 - fx) + grid[b + k] * fx;
        h[y * size + x] += weight * (top * (1 - fy) + bottom * fy - 0.5);
      }
    }
  }
  const sample = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  const pack = (x: number) => Math.round(255 * T.MathUtils.clamp(0.5 + x, 0, 1));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      bytes[i * 4] = pack(h[i] * 1.45);
      bytes[i * 4 + 1] = pack(2 * (sample(x - 1, y) - sample(x + 1, y)));
      bytes[i * 4 + 2] = pack(2 * (sample(x, y - 1) - sample(x, y + 1)));
      bytes[i * 4 + 3] = 256 * noise();
    }
  const texture = new T.DataTexture(bytes, size, size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const powderMap = bakePowder();
