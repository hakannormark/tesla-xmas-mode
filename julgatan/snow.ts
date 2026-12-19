import * as T from 'three';
import roadUrl from './textures/spar.webp';

const width = 64,
  length = 400;
const canvas = document.createElement('canvas');
canvas.width = 512;
canvas.height = 4096;
const ctx = canvas.getContext('2d')!;
ctx.scale(canvas.width / width, canvas.height / length);
ctx.translate(width / 2, length / 2);
ctx.fillStyle = '#ffffff';
ctx.fillRect(-32, -200, 64, 400);

// Red holds occlusion. Blue encodes the streetlight and window spill.
export function pool(x: number, z: number, rx: number, rz: number, shadow = false, strength = 1) {
  ctx.save();
  ctx.translate(x, z);
  ctx.scale(rx, rz);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  const color = shadow ? '0,255,255' : '255,255,0';
  grad.addColorStop(0, 'rgba(' + color + ',' + strength + ')');
  grad.addColorStop(0.45, 'rgba(' + color + ',' + strength * 0.52 + ')');
  grad.addColorStop(1, 'rgba(' + color + ',0)');
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = grad;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

export const convoy = { value: 0 };
export const snowGrain = new T.TextureLoader().loadAsync(roadUrl);
export async function makeSnow() {
  const tracks = await snowGrain;
  tracks.wrapS = tracks.wrapT = T.MirroredRepeatWrapping;
  tracks.anisotropy = 4;
  const lighting = new T.CanvasTexture(canvas);
  lighting.flipY = false;
  const ground = new T.PlaneGeometry(width, length, 192, 390).rotateX(-Math.PI / 2);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const drift =
      Math.sin(z * 1.35 + x) * 0.065 + Math.cos(z * 0.64 - x * 3) * 0.055 + Math.sin(x * 17 + z * 13) * 0.04;
    const bank = Math.exp(-(((Math.abs(x) - 5.05 + drift) * 1.6) ** 2));
    const shoulder = T.MathUtils.smoothstep(Math.abs(x), 4.12, 5.75);
    pos.setY(i, bank * (0.56 + drift + 0.12 * Math.sin(z * 0.37 + x)) + shoulder * (0.13 + drift * 0.38));
  }
  ground.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ roughness: 0.93 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tracks: { value: tracks }, lighting: { value: lighting }, convoy });
    shader.vertexShader =
      'varying vec3 world;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nworld=position;');
    shader.fragmentShader =
      `
      varying vec3 world;
      uniform sampler2D tracks, lighting;
      uniform float convoy;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      vec2 p = world.xz;
      vec3 baked = texture2D(lighting,p/vec2(64.,400.)+.5).rgb;
      float road = 1.-smoothstep(3.92,4.58,abs(p.x));
      vec2 st = p/vec2(9.,10.)+vec2(.5,0.);
      st.x += .009*sin(p.y*.63)+.005*sin(p.y*1.32);
      float ice = texture2D(tracks,st).r;
      float grain = texture2D(tracks,p*.42).r;
      float powder = texture2D(tracks,p.yx*.125+vec2(.13,.41)).r;
      float snow = mix(.77+.12*grain+.11*powder,ice,road);
      float rut = road*(1.-smoothstep(.31,.77,ice));
      float ao = .12+.88*baked.r;
      float amber = 1.-baked.b;
      float lampZ = mod(p.y+176.2+7.5,15.)-7.5;
      float lampX = abs(p.x)-5.96;
      float wake = exp(-.023*(p.y-convoy+3.)*(p.y-convoy+3.));
      amber += (.22+.38*wake)*exp(-.15*lampX*lampX-.09*lampZ*lampZ);
      ao *= 1.-.94*exp(-lampX*lampX*3.-lampZ*lampZ*1.7);
      float verge = smoothstep(7.5,12.,abs(p.x));
      ao *= 1.-verge*.64;
      float beam = 0.;
      float red = 0.;
      for(int i=0;i<4;i++){
        vec2 d = p-vec2(-2.18,convoy-float(i)*24.);
        float front = d.y-3.6;
        float shade = smoothstep(-13.7,-11.8,d.y)*(1.-smoothstep(2.7,4.2,d.y));
        ao *= 1.-.96*shade*(1.-smoothstep(1.05,2.35,abs(d.x)));
        float axle = min(abs(d.y-2.14),min(abs(d.y+1.57),abs(d.y+2.87)));
        axle = min(axle,min(abs(d.y+10.31),abs(d.y+11.57)));
        float wheel = abs(d.x)-1.04;
        ao *= 1.-.98*exp(-wheel*wheel*6.-axle*axle*1.6);
        float spread = .66+max(front,0.)*.22;
        float lateral = (abs(d.x)-.88)/spread;
        beam += exp(-lateral*lateral)*smoothstep(-.4,.7,front)*(1.-smoothstep(1.,13.,front));
        float side = abs(d.x)-1.21;
        amber += .23*shade*exp(-side*side*.48);
        red += exp(-.28*(d.y+13.)*(d.y+13.)-d.x*d.x*.47);
      }
      diffuseColor.rgb = vec3(.34,.48,.68)*snow*snow*ao;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor = .92-.57*rut;
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      normal = normalize(normal + vec3(dFdx(snow),dFdy(snow),0.)*.36);
    `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
      #include <emissivemap_fragment>
      vec3 bounce = vec3(1.,.46,.15)*amber*.47 + vec3(.94,.88,.69)*beam*.86 + vec3(.5,.015,.006)*red;
      totalEmissiveRadiance += bounce*(.48+grain*.42+rut*.33)*ao;
    `,
        );
  };
  return new T.Mesh(ground, mat);
}
