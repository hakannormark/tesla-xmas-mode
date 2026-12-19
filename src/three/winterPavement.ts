import * as T from 'three';
import type { OsmPoint2D as Point, OsmRoadRibbon } from '../core/osmWorld';
import type { Walk } from './winterStreet';

type Segment = {
  road: OsmRoadRibbon;
  ax: number;
  az: number;
  tx: number;
  tz: number;
  len: number;
};
export type Promenade = {
  start: Point;
  tx: number;
  tz: number;
  length: number;
  side: number;
};

function at(run: Promenade, along: number, across = 0) {
  return {
    x: run.start.x + run.tx * along - run.tz * across * run.side,
    z: run.start.z + run.tz * along + run.tx * across * run.side,
  };
}

export function intersectsWalk(run: Promenade, p: Point, radius: number) {
  const d = (p.x - run.start.x) * run.tx + (p.z - run.start.z) * run.tz;
  const q = at(run, T.MathUtils.clamp(d, 0, run.length));
  return (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < (radius + 1) ** 2;
}

// Work in OSM way order. In east/south coordinates +normal is the right side.
// Test a disc enclosing each whole strip, including its corners, before joining.
export function* planPromenades(
  segments: Segment[],
  buildings: { centerX: number; centerZ: number }[],
  clear: (point: Point, radius: number) => boolean,
  runs: Promenade[],
  eco: boolean,
) {
  const radius = eco ? 115 : 155;
  let budget = eco ? 220 : 370;
  // Merge straight OSM subdivisions before testing clearance, so a change
  // in node density does not create gaps or duplicate pairs of posts.
  const straight: Segment[] = [];
  for (const seg of segments) {
    const prev = straight[straight.length - 1];
    if (
      prev &&
      prev.road === seg.road &&
      Math.hypot(prev.ax + prev.tx * prev.len - seg.ax, prev.az + prev.tz * prev.len - seg.az) < 0.01 &&
      Math.hypot(prev.tx - seg.tx, prev.tz - seg.tz) * seg.len < 0.025
    ) {
      prev.len += seg.len;
    } else straight.push({ ...seg });
  }
  const near = straight
    .flatMap((seg) => {
      const { ax, az, tx, tz, len, road } = seg;
      if (
        len < 5 ||
        road.tunnel ||
        road.bridge ||
        road.isMajor ||
        road.widthM < 4 ||
        !['residential', 'living_street', 'tertiary', 'unclassified', 'road'].includes(road.highway ?? 'road')
      )
        return [];
      const d = T.MathUtils.clamp(-ax * tx - az * tz, 0, len);
      const dist = (ax + d * tx) ** 2 + (az + d * tz) ** 2;
      return dist < radius ** 2 ? [{ seg, dist, d }] : [];
    })
    .sort((a, b) => a.dist - b.dist);

  for (const { seg, d } of near) {
    const { ax, az, tx, tz, len, road } = seg;
    const start = Math.max(0, d - radius);
    const length = Math.min(len, d + radius) - start;
    const count = Math.ceil(length / 2.5),
      step = length / count;
    for (const side of [-1, 1]) {
      const explicit = side === 1 ? road.sidewalk?.right : road.sidewalk?.left;
      if (explicit === false) continue;
      const offset = (road.widthM / 2 + 3.03) * side;
      const path = {
        start: { x: ax + start * tx - tz * offset, z: az + start * tz + tx * offset },
        tx,
        tz,
        length,
        side,
      };
      let first = -1;
      for (let i = 0; i <= count; i++) {
        const p = at(path, (i + 0.5) * step);
        const ok =
          i < count &&
          p.x * p.x + p.z * p.z < radius * radius &&
          (explicit || buildings.some((b) => (b.centerX - p.x) ** 2 + (b.centerZ - p.z) ** 2 < 27 ** 2)) &&
          clear(p, Math.hypot(step / 2, 1.03)) &&
          !runs.some((r) => intersectsWalk(r, p, 0.03));
        if (ok && first < 0) first = i;
        if (!ok && first >= 0) {
          if ((i - first) * step >= 4.9)
            runs.push({ ...path, start: at(path, first * step), length: (i - first) * step });
          first = -1;
        }
        if (--budget <= 0) {
          if (first >= 0 && (i + 1 - first) * step >= 4.9)
            runs.push({ ...path, start: at(path, first * step), length: (i + 1 - first) * step });
          return;
        }
        if (budget % 16 === 0) yield;
      }
    }
  }
}

// A single repeating, linear-light tile. Bake grit, curb joints and the
// staggered footprints into the tile to avoid transparent layers on mobile.
function packedSnow() {
  const width = 128,
    height = 256;
  const lanes = [38, 83];
  const pixels = new Uint8Array(width * height * 4);
  let seed = 217;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      const edge = Math.min(x, width - x);
      const powder = Math.max(0, 1 - edge / 23);
      let value =
        0.72 + 0.21 * rand() + 0.04 * Math.sin(x * 0.17 + Math.sin((y * Math.PI) / 32)) + 0.06 * powder;
      const line = x < 12 ? 32 : 64;
      if ((y + ((x >> 5) % 2) * 32) % line === 0) value *= x < 12 ? 0.44 : 0.81;
      if (x % 32 === 0 && x > 12) value *= 0.87;
      for (const lane of lanes) {
        const step = Math.floor(y / 32);
        const dx = (x - lane - 6 * (step % 2 ? 1 : -1) - 4 * Math.sin(step * 0.785 + lane)) / 4;
        const dz = ((y % 32) - 16) / 8;
        const r = dx * dx + dz * dz;
        if (r < 1.6) value *= r < 1 ? 0.67 + 0.23 * rand() : 1.07;
      }
      pixels.fill(Math.min(255, Math.round(value * 255)), i, i + 3);
      pixels[i + 3] = 255;
    }
  }
  const texture = new T.DataTexture(pixels, width, height);
  texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  return texture;
}

export const pavementMat = new T.MeshBasicMaterial({
  map: packedSnow(),
  vertexColors: true,
  side: T.DoubleSide,
});
export const festiveBulbs = new T.ShaderMaterial({
  uniforms: {
    center: { value: new T.Vector3() },
    night: { value: 1 },
    clock: { value: 0 },
    magic: { value: 0 },
  },
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  vertexShader: `
    attribute float bulbScale;
    uniform vec3 center;
    uniform float night, clock, magic;
    varying float power;
    varying vec3 tint;
    void main() {
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      float d=max(1.,-eye.z);
      float r=distance(position.xz,center.xz);
      float flare=(1.-smoothstep(5.,23.,r))*magic;
      float seed=dot(position.xz,vec2(12.54,8.35));
      power=(.3+night*.9+flare*.6)*(1.-smoothstep(58.,110.,d));
      power*=(.92+.08*sin(clock*2.+seed))*sqrt(bulbScale);
      tint=mix(vec3(1.,.68,.3),vec3(1.,.26,.08),step(.88,fract(seed)));
      gl_PointSize=clamp((340.+flare*175.)*bulbScale/d,3.,70.*bulbScale);
    }`,
  fragmentShader: `
    varying float power;
    varying vec3 tint;
    void main() {
      vec2 p=gl_PointCoord*2.-1.;
      float q=dot(p,p);
      float core=1.-smoothstep(.006,.038,q);
      gl_FragColor=vec4(mix(tint,vec3(1.,.91,.64),core),power*(core+.46*exp(-q*6.)));
    }`,
});

// Pick a point on the outward curb, away from the support posts. A
// conservative swept disc keeps the shovelled approach off roads and water.
export function shopApproach(
  door: Point,
  street: Point,
  runs: Promenade[],
  clear: (p: Point, r: number) => boolean,
): Promenade | undefined {
  const aimX = street.x - door.x,
    aimZ = street.z - door.z;
  let best: Promenade | undefined;
  for (const run of runs) {
    const d = (door.x - run.start.x) * run.tx + (door.z - run.start.z) * run.tz;
    const interval = (run.length - 1) / Math.ceil((run.length - 1) / 14);
    for (const delta of [0, 1.3, -1.3]) {
      const along = T.MathUtils.clamp(d + delta, 1.5, run.length - 1.5);
      const nearest = 0.5 + Math.round((along - 0.5) / interval) * interval;
      if (run.length >= 8 && Math.abs(along - nearest) < 0.98) continue;
      const end = at(run, along, 0.76);
      const dx = end.x - door.x,
        dz = end.z - door.z;
      const length = Math.hypot(dx, dz);
      if (length < 1.25 || length > 12 || (best && length >= best.length)) continue;
      if (dx * aimX + dz * aimZ < 0.72 * length * Math.hypot(aimX, aimZ)) continue;
      if ((dx * run.tz - dz * run.tx) * run.side < 0.55 * length) continue;
      const candidate = { start: door, tx: dx / length, tz: dz / length, length, side: 1 };
      const count = Math.ceil(length / 0.7);
      let valid = true;
      for (let j = 0; j < count; j++) {
        // A single wide disc at the doorstep would extend backwards into
        // the shop itself. Split the first metre into smaller checks.
        const along = ((j + 0.5) * length) / count;
        const blocked =
          j < 2
            ? [-0.62, -0.21, 0.21, 0.62].some((l) => !clear(at(candidate, along, l), 0.42))
            : !clear(at(candidate, along), 0.91);
        if (blocked) {
          valid = false;
          break;
        }
      }
      if (valid) best = candidate;
    }
  }
  return best;
}

export function buildPromenades(
  runs: Promenade[],
  ground: (x: number, z: number) => number,
  post: (p: Point) => void,
  walks: Walk[],
  approaches: Promenade[] = [],
) {
  const uv: number[] = [];
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    bulbs: number[] = [];
  function vertex(p: Point, h: number, tone: number, u = 0, v = 0, warm = 0) {
    uv.push(u, v);
    pos.push(p.x, h, p.z);
    colors.push(tone * 0.33 + warm, tone * 0.61 + warm * 0.53, tone + warm * 0.16);
  }
  function quad(a: number, b: number) {
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // Share the edge of two almost tangent strips at a slight bend.
  function join(run: Promenade, start: boolean) {
    const end = at(run, start ? 0 : run.length);
    return runs.find((other) => {
      if (run === other || run.side !== other.side || run.tx * other.tx + run.tz * other.tz < 0.98)
        return false;
      const p = at(other, start ? other.length : 0);
      return (p.x - end.x) ** 2 + (p.z - end.z) ** 2 < 0.42 ** 2;
    });
  }
  let spans = 0;
  for (const [key, run] of runs.entries()) {
    const before = join(run, true),
      after = join(run, false);
    const n = Math.ceil(run.length / 1.25);
    const sections = Math.ceil((run.length - 1) / 14);
    const interval = (run.length - 1) / sections;
    // Snow-crusted curb, packed walking surface and windblown outer edge.
    const profile = [
      [-1, -0.03, 0.09],
      [-0.98, 0.14, 0.23],
      [-0.87, 0.15, 0.57],
      [-0.74, 0.11, 0.31],
      [-0.23, 0.11, 0.22],
      [0.42, 0.11, 0.25],
      [0.82, 0.13, 0.42],
      [1, -0.03, 0.21],
    ];
    for (let i = 0; i <= n; i++) {
      const d = (run.length * i) / n;
      const start = pos.length / 3;
      for (const [j, [l, h, color]] of profile.entries()) {
        const p = at(run, d, l);
        const other = i === 0 ? before : i === n ? after : undefined;
        if (other) {
          const seam = at(other, i === 0 ? other.length : 0, l);
          p.x = (p.x + seam.x) / 2;
          p.z = (p.z + seam.z) / 2;
        }
        const ramp = Math.min(1, before ? 1 : d, after ? 1 : run.length - d);
        const behind = Math.abs(d - 0.5 - Math.round((d - 0.5) / interval) * interval);
        const warm =
          run.length >= 8 && spans < 24 ? 0.26 * Math.exp(-behind * behind * 0.37) * (0.62 + 0.38 * l) : 0;
        vertex(
          p,
          ground(p.x, p.z) + Math.min(0.016, h) + Math.max(0, h - 0.016) * ramp,
          color * (0.93 + 0.065 * Math.sin(1.7 * i + j)),
          (l + 1) / 2,
          d / 4,
          warm,
        );
        if (i && j) quad(start + j - 1 - profile.length, start + j - 1);
      }
    }
    const walkers = Math.min(5, Math.ceil(run.length / 18));
    for (let j = 0; run.length > 6 && j < walkers && walks.length < 30; j++) {
      const d = ((j + 0.5) * run.length) / walkers;
      const mid = at(run, d);
      const halfSpan = Math.min(2.4, (run.length / walkers) * 0.5 - 1.6);
      const a = at(run, d - halfSpan),
        b = at(run, d + halfSpan);
      const slope = ((ground(a.x, a.z) - ground(b.x, b.z)) * run.side) / (2 * halfSpan);
      const yaw = Math.atan2(run.tz * run.side, -run.tx * run.side);
      walks.push({
        ...mid,
        y: ground(mid.x, mid.z) + 0.09,
        yaw,
        key: key * 5 + j + 40,
        halfSpan: Math.abs(slope) < 0.14 ? halfSpan : 0,
        slope,
        phase: key * 1.52 + j * 2.35,
        distance2: Infinity,
      });
    }
    if (run.length < 8 || spans >= 24) continue;
    for (let k = 0; k < sections && spans < 24; k++, spans++) {
      const from = 0.5 + k * interval;
      const a = at(run, from, 0.84),
        b = at(run, from + interval, 0.84);
      const ya = ground(a.x, a.z) + 3.62,
        yb = ground(b.x, b.z) + 3.62;
      if (!k) post(a);
      post(b);
      const count = Math.ceil(interval / 0.48);
      for (let j = 0; j <= count; j++) {
        const t = j / count;
        const p = at(run, from + t * interval, 0.84);
        const y = ya + (yb - ya) * t - 2.9 * t * (1 - t);
        const idx = pos.length / 3;
        vertex(p, y, 0.018);
        vertex(p, y - 0.04, 0.022);
        if (j) quad(idx - 2, idx);
        if (j && j < count) bulbs.push(p.x, y - 0.064, p.z);
      }
    }
  }
  // Shallow packed-snow tracks with raised shovel ridges and reflected
  // window light. These share the sidewalk draw, texture and terrain datum.
  for (const path of approaches) {
    const count = Math.ceil(path.length / 0.72);
    for (let i = 0; i <= count; i++) {
      const d = (path.length * i) / count;
      const start = pos.length / 3;
      for (let j = 0; j < 7; j++) {
        const edge = Math.abs(j - 3);
        const lateral = (j - 3) * (0.26 + 0.015 * Math.sin(d * 3.1 + j));
        const p = at(path, d, lateral);
        const crest = edge === 2 ? 0.14 + 0.054 * Math.sin(i * 1.9 + j) : edge === 3 ? -0.05 : 0.026;
        const height = T.MathUtils.lerp(
          crest,
          edge === 3 ? -0.02 : 0.104,
          T.MathUtils.smoothstep(d, path.length - 0.7, path.length),
        );
        vertex(
          p,
          ground(p.x, p.z) + height,
          edge === 2 ? 0.56 : edge === 3 ? 0.24 : 0.34,
          0.16 + j * 0.11,
          d / 4,
          0.44 * Math.exp(-d * 0.65),
        );
        if (i && j) quad(start + j - 8, start + j - 1);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const lights = new T.BufferGeometry();
  lights.setAttribute('position', new T.Float32BufferAttribute(bulbs, 3));
  lights.setAttribute('bulbScale', new T.BufferAttribute(new Float32Array(bulbs.length / 3).fill(1), 1));
  return { geo, lights };
}
