import * as T from 'three';

export function bootPrint() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  // A buried toe, raised snow on one edge and a separate heel.
  for (const [dy, color] of [[5, '#d6e5f1'], [0, '#243954'], [3, '#4e6a89']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(11, 12 + dy, 42, 61, [21, 21, 9, 9]);
    ctx.roundRect(15, 80 + dy, 34, 30, [5, 5, 12, 12]);
    ctx.fill();
  }
  ctx.fillStyle = '#354d6b';
  for (let i = 0; i < 5; i++) ctx.fillRect(15, 33 + 8*i, 34, 4);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map: texture, transparent: true, opacity: .63, depthWrite: false });
}

type Point = { x: number; z: number };
export function shopWalk(
  door: Point, street: Point, seed: number,
  clear: (point: Point, radius: number) => boolean,
  stamp: (x: number, z: number, yaw: number) => void,
) {
  const dx = street.x - door.x, dz = street.z - door.z;
  const length = Math.hypot(dx, dz);
  if (length < 1) return;
  const yaw = Math.atan2(-dx, -dz);
  const tx = dx / length, tz = dz / length;
  for (let i = 0, d = .48; d < Math.min(13, length); i++, d += .58 + .04 * Math.sin(seed + i)) {
    const side = i % 2 ? 1 : -1;
    const drift = side * .11 + .24 * Math.sin(d * .65 + seed);
    const x = door.x + d * tx + drift * tz;
    const z = door.z + d * tz - drift * tx;
    if (!clear({ x, z }, .3)) break;
    stamp(x, z, yaw + side * .11 + .12 * Math.cos(d * .65 + seed));
  }
}
