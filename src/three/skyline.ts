import * as T from 'three';
import type { OsmBuilding, OsmMapSnapshot } from '../core/osmWorld';
import { buildingWallHeight, usesGigaFacade } from './christmasBuildingStyles';

// A single draw for the horizon and for homes waiting on a model. Keep
// building outlines in map coordinates, including concave street corners.
const material = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
material.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'varying vec2 panes;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    panes=uv;
  `,
    );
  shader.fragmentShader =
    'varying vec2 panes;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    if (panes.x < 0.) {
      diffuseColor.rgb+=vec3(1.,.026,.009)*smoothstep(-.16,-.065,panes.y);
    } else {
    vec2 d=abs(fract(panes)-.5);
    float lit=step(.36,fract(dot(floor(panes),vec2(.381,.731))));
    float windowMask=1.-smoothstep(.172,.25,max(d.x,d.y*.78));
    diffuseColor.rgb+=vec3(.94,.49,.136)*windowMask*lit;
    }
  `,
    );
};

export function skyline(snapshot: OsmMapSnapshot, elevation?: (x: number, z: number) => number) {
  const pos: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const spans = new Map<string, [number, number]>();
  const distant = snapshot.distantBuildings ?? [];
  function add(b: OsmBuilding) {
    const ring = b.footprint;
    if (ring.length < 3 || ring.length > 256 || pos.length > 180000) return;
    const start = indices.length;
    const base = elevation?.(b.centerX, b.centerZ) ?? 0;
    const height = buildingWallHeight(b);
    const giga = usesGigaFacade(b);
    const top = base + height + 0.55;
    const floors = Math.max(1, Math.round(height / 3.3));
    const offset = pos.length / 3;
    const contour = ring.map((p) => new T.Vector2(p.x, p.z));
    for (const p of ring) {
      pos.push(p.x, top, p.z);
      colors.push(0.37, 0.5, 0.68);
      uv.push(0, 0);
    }
    for (const [a, c, d] of T.ShapeUtils.triangulateShape(contour, []))
      indices.push(offset + a, offset + c, offset + d);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length];
      const dx = c.x - a.x,
        dz = c.z - a.z,
        len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      const j = pos.length / 3;
      const shade = (giga ? 0.19 : 0.064) + 0.044 * Math.abs(dx / len);
      const bays = Math.floor(len / 2.5);
      const seed = i * 7;
      for (const p of [a, c]) {
        pos.push(p.x, base - 3, p.z, p.x, top, p.z);
        colors.push(shade * 0.5, shade * 0.6, shade * 0.78, shade, shade * 1.04, shade * 1.23);
        const u = seed + (p === a ? 0 : bays);
        // Negative U encodes the factory parapet in the existing skyline batch.
        if (giga) uv.push(-1, -3, -1, 0);
        else uv.push(u, (-3 * floors) / (height + 0.55), u, floors);
      }
      indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
    spans.set(b.id, [start, indices.length]);
  }
  snapshot.buildings.forEach(add);
  distant.forEach(add);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Vinterstad';
  const index = geometry.index!;
  const source = index.array.slice();
  function show(ids: Iterable<string>) {
    let n = 0;
    for (const id of ids) {
      const span = spans.get(id);
      if (!span) continue;
      index.array.set(source.subarray(span[0], span[1]), n);
      n += span[1] - span[0];
    }
    geometry.setDrawRange(0, n);
    mesh.visible = n > 0;
    index.needsUpdate = true;
  }
  const waiting = new Set<string>();
  let active = false;
  const farIds = distant.map((b) => b.id);
  return {
    mesh,
    preview(previous?: OsmMapSnapshot) {
      const existing = new Set(
        [...(previous?.buildings ?? []), ...(previous?.distantBuildings ?? [])].map((b) => b.id),
      );
      show([...spans.keys()].filter((id) => !existing.has(id)));
    },
    activate() {
      active = true;
      show([...farIds, ...waiting]);
    },
    waitFor(id: string) {
      waiting.add(id);
      return () => {
        if (waiting.delete(id) && active) show([...farIds, ...waiting]);
      };
    },
  };
}
