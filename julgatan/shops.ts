import * as T from 'three';
import { shop } from '../src/three/winterShop';
import atlasUrl from './textures/butiker.webp';
import { instances, Lights, pose } from './village';
import { convoy, pool, snowGrain } from './snow';

export const chimneys: T.Vector3[] = [];
function shopMaterial(atlas: T.Texture) {
  const mat = new T.MeshBasicMaterial({ map: atlas, vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.convoy = convoy;
    shader.vertexShader =
      'varying vec3 facade;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfacade=(instanceMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 facade; uniform float convoy;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 texel=diffuseColor.rgb;
      float warm=smoothstep(.04,.31,texel.r-texel.b);
      float pulse=1.-smoothstep(0.,13.,abs(facade.z-convoy));
      vec3 lit=texel*vec3(2.5,2.1,1.35)*(1.+pulse*.42);
      vec3 shade=texel*vec3(.54,.72,1.05);
      diffuseColor.rgb=mix(shade,lit,warm);
    `,
      );
  };
  return mat;
}

export async function houses(scene: T.Scene, lights: Lights) {
  const atlas = await new T.TextureLoader().loadAsync(atlasUrl);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  const material = shopMaterial(atlas);
  const structure = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const grain = await snowGrain;
  structure.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: grain };
    shader.vertexShader =
      'varying vec3 local;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocal=position;');
    shader.fragmentShader =
      'varying vec3 local; uniform sampler2D grain;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 uvSnow=local.xz*.19;
      float dust=texture2D(grain,uvSnow).r;
      float ridge=texture2D(grain,uvSnow.yx*2.7).r;
      diffuseColor.rgb*=.71+.26*dust+.19*ridge;
    `,
      );
  };
  const variants = Array.from({ length: 8 }, (_, i) => shop(i % 4, i < 4));
  const groups: T.Matrix4[][] = variants.map(() => []);
  for (const side of [-1, 1]) {
    let block = side === 1 ? 4 : 0;
    for (let z = -176; z < 155; z += 15) {
      const id = [1, 4, 3, 2, 0, 5, 2, 7, 1, 3, 6, 0][block++ % 12];
      const unit = variants[id];
      const x = side * (14.45 + 0.53 * Math.cos(z * 0.18));
      const matrix = pose(x, 0.13, z, (-side * Math.PI) / 2, 1);
      groups[id].push(matrix);
      const point = (u: number, y: number, v: number) => new T.Vector3(u, y, v).applyMatrix4(matrix);
      chimneys.push(point(unit.chimneyX, unit.top, -0.84));
      pool(x, z, 9, unit.w * 0.82, true);
      for (const sign of [-1, 1]) {
        pool(x - side * 5.7, z + sign * unit.w * 0.29, 4.5, 3.7, false, 0.93);
        const bulb = point(sign * 1.35, 3.36, unit.front + 0.12);
        lights.add(bulb.x, bulb.y, bulb.z, 1.15);
      }
      for (let i = 0; i <= 42; i++) {
        const t = i / 42;
        const bulb = point(
          (t - 0.5) * unit.w,
          4.23 - 0.39 * Math.abs(Math.sin(t * Math.PI * 3)),
          unit.front + 0.51,
        );
        lights.add(bulb.x, bulb.y, bulb.z, i % 5 === 0 ? 0.52 : 0.29, i % 7 === 0 ? 0xff5427 : 0xffb662);
      }
    }
  }
  variants.forEach((unit, i) => {
    scene.add(instances(unit.panels, material, groups[i]), instances(unit.details, structure, groups[i]));
  });
}
