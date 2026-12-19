import { BufferAttribute, type BufferGeometry, Vector3, Vector4 } from 'three';

// Four shader slots, no extra scene lights. Keep anchors in map coordinates
// until upload so a GPS origin shift does not move highlights off their lamps.
export class RoadLanterns {
  readonly slots = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0));
  private anchors: Vector3[] = [];
  private readonly nearest: Vector3[] = [];
  private readonly distances = new Float32Array(4);

  reset(anchors: Vector3[]) {
    this.anchors = anchors;
    this.nearest.length = 0;
    for (const slot of this.slots) slot.w = 0;
  }

  update(center: Vector3, offset: Vector3) {
    this.distances.fill(42 ** 2);
    let cutoff = 42;
    for (const p of this.anchors) {
      const d = center.distanceToSquared(p);
      if (d >= this.distances[3]) {
        if (d < cutoff * cutoff) cutoff = Math.sqrt(d);
        continue;
      }
      cutoff = Math.sqrt(this.distances[3]);
      let i = 3;
      while (i > 0 && d < this.distances[i - 1]) {
        this.distances[i] = this.distances[i - 1];
        this.nearest[i] = this.nearest[i - 1];
        i--;
      }
      this.nearest[i] = p;
      this.distances[i] = d;
    }
    for (let i = 0; i < 4; i++) {
      const p = this.nearest[i];
      const slot = this.slots[i];
      if (!p || this.distances[i] >= 42 ** 2) {
        slot.w = 0;
        continue;
      }
      // Fade as the next lamp approaches the cutoff in a dense intersection.
      const fade = Math.min(1, Math.max(0, cutoff - Math.sqrt(this.distances[i])) / 8);
      slot.set(p.x + offset.x, p.y + offset.y, p.z + offset.z, fade);
    }
  }
}

// Bake a single scalar per snowbank vertex at map build time. Register each
// lamp in every 8 m cell it touches so even a long street needs one lookup per vertex.
export function bakeBankLight(geometry: BufferGeometry, lamps: Vector3[]) {
  const cells = new Map<number, Vector3[]>();
  const key = (x: number, z: number) => x * 65536 + z;
  for (const lamp of lamps) {
    const cx = Math.floor(lamp.x / 8), cz = Math.floor(lamp.z / 8);
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let z = cz - 1; z <= cz + 1; z++) {
        const id = key(x, z);
        const bucket = cells.get(id);
        if (bucket) bucket.push(lamp);
        else cells.set(id, [lamp]);
      }
    }
  }
  const pos = geometry.getAttribute('position');
  if (!pos) return;
  const light = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const nearby = cells.get(key(Math.floor(x / 8), Math.floor(z / 8)));
    if (!nearby) continue;
    let intensity = 0;
    for (const lamp of nearby) {
      const d2 = (lamp.x-x)**2 + (lamp.z-z)**2;
      if (d2 >= 64) continue;
      const height = lamp.y - pos.getY(i);
      if (height <= 0) continue;
      intensity += (1 - d2 / 64)**2 * 18 / (d2 + height * height);
    }
    light[i] = Math.round(255 * Math.min(1, intensity));
  }
  geometry.setAttribute('lampLight', new BufferAttribute(light, 1, true));
}
