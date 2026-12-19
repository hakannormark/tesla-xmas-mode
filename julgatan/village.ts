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
  private sparks: number[] = [];
  add(x: number, y: number, z: number, size: number, color = 0xffac50, spark = 0) {
    this.positions.push(x, y, z);
    this.sizes.push(size);
    this.sparks.push(spark);
    this.colors.push(...new T.Color(color).toArray());
  }
  mesh() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('spark', new T.Float32BufferAttribute(this.sparks, 1));
    geo.setAttribute('size', new T.Float32BufferAttribute(this.sizes, 1));
    geo.setAttribute('tint', new T.Float32BufferAttribute(this.colors, 3));
    return new T.Points(
      geo,
      new T.ShaderMaterial({
        uniforms: { convoy },
        vertexShader: `
        attribute float size;
        attribute float spark;
        attribute vec3 tint;
        varying vec3 hue;
        varying float fade;
        varying float sparkle;
        uniform float convoy;
        void main(){
          vec3 p=position;
          float age=convoy-position.z;
          float rise=clamp((age+5.-spark*8.)/23.,0.,1.);
          sparkle=step(.001,spark);
          if(sparkle>.5){
            float phi=spark*63.+rise*4.;
            p.x+=sin(phi)*(.25+rise*1.35);
            p.z+=cos(phi)*(.25+rise*1.35);
            p.y+=rise*3.65;
          }
          vec4 mv = modelViewMatrix*vec4(p,1.);
          float z = (modelMatrix*vec4(p,1.)).z;
          float delay=abs(position.x)>5.?position.y*.91:0.;
          float distanceToGlow=z-convoy+delay;
          float wave = exp(-.039*distanceToGlow*distanceToGlow);
          fade = (1.-smoothstep(30.,100.,-mv.z))*(.8+.7*wave);
          if(sparkle>.5)fade*=sin(3.14159*rise)*(.65+.35*sin(spark*91.+age*1.7));
          hue = tint;
          // Keep the halo centred on the bulb while clearing its opaque housing.
          mv.xyz *= 1.-min(.3,size*.18/max(1.,-mv.z));
          gl_Position = projectionMatrix*mv;
          gl_PointSize = clamp((700.+wave*220.)*size/max(1.,-mv.z),3.,210.);
        }`,
        fragmentShader: `
        varying vec3 hue;
        varying float fade;
        varying float sparkle;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          float haze=pow(max(0.,1.-r),3.)*.52;
          float core=1.-smoothstep(.015,.083,r);
          vec2 crossDist=abs(gl_PointCoord-.5);
          float rays=sparkle*exp(-min(crossDist.x,crossDist.y)*46.)*max(0.,1.-r);
          gl_FragColor=vec4((hue*(haze+rays)+mix(hue,vec3(1.),.61)*core)*fade,1.);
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
  const cables: T.Matrix4[] = [];
  const trees: T.Matrix4[][] = [[], []];
  const posts: T.Matrix4[] = [],
    iron: T.Matrix4[] = [],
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
      posts.push(pose(x, 0, lampZ, 0, 1));
      lantern.push(pose(x, 4.29, lampZ, 0, 1));
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3 + Math.PI / 6;
        const rail = new T.Matrix4();
        const tilt = new T.Matrix4().makeRotationX(0.156);
        rail
          .makeRotationY(angle)
          .multiply(tilt)
          .scale(new T.Vector3(0.025, 0.59, 0.025))
          .setPosition(x + 0.211 * Math.sin(angle), 4.29, lampZ + 0.211 * Math.cos(angle));
        iron.push(rail);
      }
      lights.add(x, 4.32, lampZ, 5.7);
      for (let j = 1; j <= 16; j++) lights.add(x, 4.31, lampZ, 0.24 + 0.26 * (j % 3), 0xffb358, j / 16);
      drifts.push(pose(x, 0.09, lampZ, 0, 0.48, 0.28, 0.66));
      if (z + 15 < 150 && (z + 183) % 60 !== 30) {
        // A shallow catenary between the collars of adjacent lamps.
        const height = (t: number) => 3.85 + 0.9 * (Math.cosh(2 * t - 1) - Math.cosh(1));
        for (let i = 0; i < 36; i++) {
          const a = height(i / 36),
            b = height((i + 1) / 36);
          const length = 15 / 36;
          const cable = new T.Matrix4().makeRotationX(-Math.atan2(b - a, length));
          cable.scale(new T.Vector3(0.018, 0.018, Math.hypot(length, b - a) + 0.006));
          cable.setPosition(x, (a + b) * 0.5, lampZ + (i + 0.5) * length);
          cables.push(cable);
          lights.add(
            x,
            (a + b) * 0.5 - 0.04,
            lampZ + (i + 0.5) * length,
            i % 3 === 0 ? 0.45 : 0.31,
            i % 8 === 0 ? 0xff4924 : 0xffb961,
          );
        }
      }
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
  // The cast iron base, stem, collar and pitched cap share one turned profile.
  const profile = [
    [0.24, 0.06],
    [0.24, 0.29],
    [0.18, 0.34],
    [0.14, 0.42],
    [0.115, 0.88],
    [0.15, 0.93],
    [0.14, 0.99],
    [0.078, 1.08],
    [0.055, 3.54],
    [0.088, 3.58],
    [0.084, 3.67],
    [0.054, 3.71],
    [0.08, 3.83],
    [0.205, 3.95],
    [0.21, 4.01],
    [0, 4.01],
    [0, 4.57],
    [0.315, 4.57],
    [0.32, 4.62],
    [0.26, 4.65],
    [0.105, 4.81],
    [0.056, 4.85],
    [0.08, 4.91],
    [0, 5.04],
  ].map(([radius, height]) => new T.Vector2(radius, height));
  const metal = new T.MeshStandardMaterial({ color: 0x39404a, metalness: 0.46, roughness: 0.36 });
  scene.add(
    instances(new T.BoxGeometry(), metal, cables),
    instances(new T.LatheGeometry(profile, 12), metal, posts),
    instances(new T.BoxGeometry(), metal, iron),
    instances(
      new T.CylinderGeometry(0.255, 0.165, 0.57, 6).rotateY(Math.PI / 6),
      new T.MeshBasicMaterial({ color: 0xffdd94, toneMapped: false }),
      lantern,
    ),
  );
}
