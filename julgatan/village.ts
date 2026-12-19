import * as T from 'three';
import treeUrl from './textures/gran.webp';
import { pool, convoy } from './snow';

let seed = 1342;
export function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

export class Lights {
  private positions: number[] = [];
  private sizes: number[] = [];
  private colors: number[] = [];
  add(x: number, y: number, z: number, size: number, color = 0xffac50) {
    this.positions.push(x, y, z);
    this.sizes.push(size);
    this.colors.push(...new T.Color(color).toArray());
  }
  mesh() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('size', new T.Float32BufferAttribute(this.sizes, 1));
    geo.setAttribute('tint', new T.Float32BufferAttribute(this.colors, 3));
    return new T.Points(
      geo,
      new T.ShaderMaterial({
        uniforms: { convoy },
        vertexShader: `
        attribute float size;
        attribute vec3 tint;
        varying vec3 hue;
        varying float fade;
        uniform float convoy;
        void main(){
          vec4 mv = modelViewMatrix*vec4(position,1.);
          float z = (modelMatrix*vec4(position,1.)).z;
          float wave = exp(-.035*(z-convoy)*(z-convoy));
          fade = (1.-smoothstep(30.,115.,-mv.z))*(.8+.55*wave);
          hue = tint;
          // Keep the halo centred on the bulb while clearing its opaque housing.
          mv.xyz *= 1.-min(.3,size*.18/max(1.,-mv.z));
          gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp((700.+wave*220.)*size/max(1.,-mv.z),3.,210.);
        }`,
        fragmentShader: `
        varying vec3 hue;
        varying float fade;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          float haze=pow(max(0.,1.-r),3.)*.52;
          float core=1.-smoothstep(.015,.083,r);
          gl_FragColor=vec4((hue*haze+mix(hue,vec3(1.),.61)*core)*fade,1.);
        }`,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
  }
}

export function instances(geo: T.BufferGeometry, mat: T.Material, poses: T.Matrix4[]) {
  const mesh = new T.InstancedMesh(geo, mat, poses.length);
  poses.forEach((p, i) => mesh.setMatrixAt(i, p));
  return mesh;
}

export function pose(x: number, y: number, z: number, yaw: number, sx: number, sy = sx, sz = sx) {
  return new T.Matrix4()
    .makeRotationY(yaw)
    .scale(new T.Vector3(sx, sy, sz))
    .setPosition(x, y, z);
}

export async function landscape(scene: T.Scene, lights: Lights) {
  const atlas = await new T.TextureLoader().loadAsync(treeUrl);
  atlas.colorSpace = T.SRGBColorSpace;
  const trees: T.Matrix4[][] = [[], []];
  const iron: T.Matrix4[] = [],
    lantern: T.Matrix4[] = [],
    drifts: T.Matrix4[] = [];
  function spruce(x: number, z: number, h: number, lit: boolean) {
    const list = trees[random() < 0.68 ? 0 : 1];
    const yaw = random() * Math.PI;
    for (let i = 0; i < 3; i++)
      list.push(pose(x, h * 0.5 + 0.08, z, yaw + (i * Math.PI) / 3, h * 0.52, h, 1));
    pool(x, z, h * 0.52, h * 0.5, true, 0.99);
    if (Math.abs(x) < 10) {
      iron.push(pose(x, 0.54, z, 0, 0.18, 1.05, 0.18));
      drifts.push(pose(x, 0.08, z, yaw, 1.18, 0.34, 1.27));
    }
    if (!lit) return;
    pool(x, z, 3.8, 3.8, false, 0.55);
    for (let i = 0; i < 128; i++) {
      const t = 0.1 + (0.84 * i) / 128;
      const angle = 44 * t + random() * 0.35;
      const r = h * (0.244 * (1 - t) + 0.014);
      lights.add(
        x + Math.sin(angle) * r,
        h * t + 0.13 * random(),
        z + Math.cos(angle) * r,
        0.24 + random() * 0.33,
        i % 9 === 0 ? 0xff4924 : 0xffb955,
      );
    }
  }
  for (const side of [-1, 1]) {
    for (let z = -183; z < 150; z += 15) {
      spruce(side * (7.3 + random() * 0.85), z + random() * 1.5, 4.7 + random() * 3.5, random() > 0.32);
      for (let j = 0; j < 4; j++)
        spruce(side * (20 + random() * 8), z + random() * 15, 8 + random() * 11, false);
      const x = side * 5.96,
        lampZ = z + 6.8;
      iron.push(
        pose(x, 2.1, lampZ, 0, 0.115, 4.12, 0.115),
        pose(x, 0.44, lampZ, 0, 0.31, 0.8, 0.31),
        pose(x, 3.96, lampZ, 0, 0.47, 0.12, 0.47),
        pose(x, 4.65, lampZ, 0, 0.66, 0.13, 0.66),
        pose(x, 4.75, lampZ, 0, 0.38, 0.16, 0.38),
        pose(x, 4.9, lampZ, 0, 0.12, 0.24, 0.12),
      );
      lantern.push(pose(x, 4.31, lampZ, 0, 0.38, 0.58, 0.38));
      for (const dx of [-0.2, 0.2])
        for (const dz of [-0.2, 0.2]) iron.push(pose(x + dx, 4.3, lampZ + dz, 0, 0.04, 0.62, 0.04));
      lights.add(x, 4.32, lampZ, 5.7);
      drifts.push(pose(x, 0.09, lampZ, 0, 0.48, 0.28, 0.66));
      pool(x, lampZ, 5.4, 6.3, false, 0.87);
      pool(x, lampZ, 1.7, 1.9, true);
      for (let k = 0; k < 25; k++)
        lights.add(x + 0.11 * Math.cos(k), 0.82 + k * 0.115, lampZ + 0.11 * Math.sin(k), 0.23);
    }
  }
  for (let i = 0; i < 54; i++) spruce(random() * 48 - 24, -174 - random() * 15, 8 + random() * 12, false);
  for (let i = 0; i < 2; i++) {
    const geo = new T.PlaneGeometry();
    const uv = geo.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setX(j, (uv.getX(j) + i) * 0.5);
    scene.add(
      instances(
        geo,
        new T.MeshBasicMaterial({ map: atlas, alphaTest: 0.39, side: T.DoubleSide, color: 0x7197c4 }),
        trees[i],
      ),
    );
  }
  scene.add(
    instances(new T.SphereGeometry(1, 10, 6), new T.MeshStandardMaterial({ color: 0x9db3d1 }), drifts),
  );
  scene.add(
    instances(new T.BoxGeometry(), new T.MeshStandardMaterial({ color: 0x172435, metalness: 0.45 }), iron),
    instances(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xffdfa0, toneMapped: false }), lantern),
  );
}
