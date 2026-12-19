import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// One shared thicket. Bake the cold skylight and darker undersides once.
export function winterShrub() {
  const parts: T.BufferGeometry[] = [];
  function paint(geometry: T.BufferGeometry, color: number) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    const c = new T.Color(color);
    const normal = geo.getAttribute('normal');
    const tint = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i++) {
      const sky = .49 + .34 * normal.getY(i) + .09 * normal.getX(i);
      tint.set([c.r * sky * .8, c.g * sky * .9, c.b * sky], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(tint, 3));
    parts.push(geo);
  }
  function twig(a: T.Vector3, b: T.Vector3, r: number) {
    const dir = b.clone().sub(a);
    const g = new T.CylinderGeometry(r*.4, r, dir.length(), 4, 1, true);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0), dir.normalize()));
    const m = a.clone().lerp(b,.5);
    paint(g.translate(m.x,m.y,m.z), 0x684039);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = .32 + .07 * (i % 5);
    const x = Math.cos(a)*r, z = Math.sin(a)*r;
    const h = 1.28 - r + .14 * Math.sin(i*3.4);
    const fork = new T.Vector3(x*.67, h*.59, z*.67);
    twig(new T.Vector3(x*.3,-.12,z*.3),fork,.037);
    twig(fork,new T.Vector3(x,h,z),.023);
    twig(fork,new T.Vector3(x-z*.42,h*.87,z+x*.42),.019);
    if (i % 2) {
      paint(new T.IcosahedronGeometry(1).scale(.21,.081,.17).translate(x,h,z),0xc7d9ee);
    } else {
      for (let j = 0; j < 3; j++) {
        paint(new T.OctahedronGeometry(.049).translate(x+.06*j-.06,h-.06*(j%2),z),0xf52c20);
      }
    }
  }
  return mergeGeometries(parts)!;
}
