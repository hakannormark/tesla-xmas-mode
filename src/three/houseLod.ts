import * as THREE from 'three';
import type { GlbHousePlacement } from './houseGlbLibrary';
import { isConstrainedGpu } from '../core/deviceProfile';

const distantMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
const distantGeometry = new WeakMap<THREE.Group, THREE.BufferGeometry>();

// Bake the actual roof, facade and glazing into a single distant mesh per
// template. Tiny bevels, railings and individual bulbs disappear in the haze.
function bakeHouse(template: THREE.Group): THREE.BufferGeometry {
  const cached = distantGeometry.get(template);
  if (cached) return cached;
  const vertices: number[] = [];
  const colors: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const normal = new THREE.Vector3(), edge = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  for (const child of template.children) {
    const mesh = child as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (!mesh.isMesh || !mesh.material.color) continue;
    const { index, attributes } = mesh.geometry;
    const position = attributes.position;
    const count = index?.count ?? position.count;
    const material = mesh.material;
    const lit = material.emissive && material.emissive.r > 0.08;
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(instance, matrix);
        matrix.premultiply(mesh.matrix);
      } else matrix.copy(mesh.matrix);
      for (let i = 0; i < count; i += 3) {
        a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
        b.fromBufferAttribute(position, index ? index.getX(i+1) : i+1).applyMatrix4(matrix);
        c.fromBufferAttribute(position, index ? index.getX(i+2) : i+2).applyMatrix4(matrix);
        normal.subVectors(b,a).cross(edge.subVectors(c,a));
        if (normal.lengthSq() < (lit ? 0.0004 : 0.0036)) continue;
        normal.normalize();
        tint.copy(material.color).multiplyScalar(0.35 + 0.4 * Math.max(0, normal.y) + 0.12 * normal.x);
        if (lit) tint.set('#ffc784');
        vertices.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
        for (let j = 0; j < 3; j++) colors.push(tint.r,tint.g,tint.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  distantGeometry.set(template, geometry);
  return geometry;
}

const batches = new WeakMap<THREE.Group, Array<(center: THREE.Vector3) => void>>();

export function registerHouseLod(parent: THREE.Group, template: THREE.Group,
  placements: readonly GlbHousePlacement[], transforms: THREE.Matrix4[],
  instances: THREE.InstancedMesh[], start: number): void {
  const geometry = bakeHouse(template);
  if (!geometry.attributes.position.count) return;
  const parts = instances.slice(start).map(mesh => ({
    mesh, stride: mesh.count / placements.length, original: mesh.instanceMatrix.array.slice(),
  }));
  const far = new THREE.InstancedMesh(geometry, distantMaterial, placements.length);
  const matrices = transforms.slice(0, placements.length).map(matrix => matrix.clone());
  matrices.forEach((matrix, i) => far.setMatrixAt(i, matrix));
  far.computeBoundingSphere();
  far.visible = false;
  parent.add(far);
  instances.push(far);

  const near = placements.map(() => true);
  const radius = isConstrainedGpu() ? 82 : 130;
  const group = batches.get(parent) ?? [];
  batches.set(parent, group);
  group.push(center => {
    let changed = false;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const distanceSq = (p.x-center.x)**2 + (p.z-center.z)**2;
      const detailed = distanceSq < (radius + (near[i] ? 6 : -6))**2;
      if (near[i] !== detailed) changed = true;
      near[i] = detailed;
    }
    if (!changed) return;
    // Keep the original bounds conservative and compact only on LOD crossings.
    far.count = 0;
    for (let i = 0; i < near.length; i++) {
      if (!near[i]) far.setMatrixAt(far.count++, matrices[i]);
    }
    far.visible = far.count > 0;
    far.instanceMatrix.needsUpdate = true;
    for (const {mesh, stride, original} of parts) {
      mesh.count = 0;
      for (let i = 0; i < near.length; i++) {
        if (!near[i]) continue;
        const offset = i * stride * 16;
        mesh.instanceMatrix.array.set(original.subarray(offset, offset + stride * 16), mesh.count * 16);
        mesh.count += stride;
      }
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
}

export function updateHouseLod(parent: THREE.Group, center: THREE.Vector3): void {
  const group = batches.get(parent);
  if (group) for (const update of group) update(center);
}
