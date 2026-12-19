import { powderMap } from './powder';
import * as T from 'three';
import atlasUrl from '../../julgatan/textures/butiker.webp';
import { shop } from './winterShop';
import { crowdRenderer } from './winterCrowd';
import { isConstrainedGpu } from '../core/deviceProfile';

const variants = new Map<number, ReturnType<typeof shop>>();
export function winterHouse(id: number) {
  let unit = variants.get(id);
  if (!unit) {
    unit = shop(id % 4, id < 4);
    // Bake ambient light into the shared details once, including the attic panes.
    const tint = unit.details.getAttribute('color');
    const normal = unit.details.getAttribute('normal');
    const pos = unit.details.getAttribute('position');
    for (let i = 0; i < tint.count; i++) {
      const red = tint.getX(i),
        green = tint.getY(i),
        blue = tint.getZ(i);
      const sky = 0.35 + 0.33 * Math.max(0, normal.getY(i)) + 0.06 * normal.getX(i);
      const grain = 0.96 + 0.04 * Math.sin(pos.getX(i) * 3.1 + pos.getZ(i) * 9.4);
      if (red > 0.95 && green > 0.4) tint.setXYZ(i, 1.8, 0.89, 0.24);
      else tint.setXYZ(i, red * sky * grain * 0.79, green * sky * grain * 0.91, blue * sky * grain);
    }
    variants.set(id, unit);
  }
  return unit;
}

export interface Walk {
  x: number;
  z: number;
  y: number;
  yaw: number;
  key: number;
  halfSpan: number;
  slope: number;
  phase: number;
  distance2: number;
}

export class WinterStreet {
  readonly group = new T.Group();
  private readonly limit = isConstrainedGpu() ? 8 : 14;
  private readonly actors = crowdRenderer(
    this.group,
    this.limit,
    new T.MeshStandardMaterial({ roughness: 0.88 }),
  );
  private readonly structure = new T.MeshBasicMaterial({ vertexColors: true });
  private readonly front: T.MeshBasicMaterial;
  private readonly center = new T.Vector3();
  private walks: Walk[] = [];
  private nextFrame = -Infinity;
  private readonly nearby: Walk[] = [];
  private lastFrame = 0;

  dispose() {
    this.front.map?.dispose();
    this.front.dispose();
    this.structure.dispose();
    this.actors.dispose();
    this.group.clear();
  }

  constructor() {
    this.structure.onBeforeCompile = (shader) => {
      shader.uniforms.powderMap = { value: powderMap };
      shader.vertexShader = 'varying vec2 driftUV; varying float snowCap;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          driftUV = position.xz * .19 + instanceMatrix[3].xz * .037;
          snowCap = smoothstep(.18,.37,color.b)*smoothstep(.2,.8,normal.y);
        `);
      shader.fragmentShader = 'uniform sampler2D powderMap; varying vec2 driftUV; varying float snowCap;\n' +
        shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          vec3 relief = texture2D(powderMap,driftUV).rgb-.5;
          diffuseColor.rgb *= 1.+snowCap*dot(relief,vec3(.53,.36,-.28));
        `);
    };
    const atlas = new T.TextureLoader().load(atlasUrl);
    atlas.colorSpace = T.SRGBColorSpace;
    atlas.anisotropy = isConstrainedGpu() ? 2 : 8;
    this.front = new T.MeshBasicMaterial({ map: atlas, vertexColors: true, side: T.DoubleSide });
    this.front.onBeforeCompile = (shader) => {
      shader.uniforms.streetCenter = { value: this.center };
      shader.vertexShader =
        'uniform vec3 streetCenter; varying float approach; varying vec3 localShop;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        localShop=position;
        vec3 delta=(instanceMatrix*vec4(position,1.)).xyz-streetCenter;
        approach=1.-smoothstep(6.,24.,length(delta.xz));`,
        );
      shader.fragmentShader =
        'varying float approach; varying vec3 localShop;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec3 texel=diffuseColor.rgb;
        float windowLight=smoothstep(.026,.245,texel.r-texel.b);
        vec3 lit=texel*vec3(3.1,2.36,1.39)*(1.+approach*.48);
        lit+=vec3(.225,.093,.027)*(.68+.32*approach);
        // Project the two entrance lanterns onto the recessed jamb and shopfront.
        vec3 offset=vec3(abs(localShop.x)-1.45,localShop.y-3.3,localShop.z-4.98);
        float lantern=1./(1.+dot(offset,offset)*2.8);
        float footing=smoothstep(.0,.84,localShop.y);
        vec3 wall=texel*vec3(.67,.79,1.04)*(.54+.46*footing);
        diffuseColor.rgb=mix(wall,lit,windowLight)
          +vec3(1.,.44,.115)*lantern*(.45+approach*.34+texel.r);`,
        );
    };
  }

  mount(placements: Map<number, T.Matrix4[]>, parent: T.Group, resources: T.InstancedMesh[]) {
    for (const [id, poses] of placements) {
      const unit = winterHouse(id);
      for (const [geo, mat] of [
        [unit.panels, this.front],
        [unit.details, this.structure],
      ] as const) {
        const mesh = new T.InstancedMesh(geo, mat, poses.length);
        poses.forEach((pose, i) => mesh.setMatrixAt(i, pose));
        mesh.name = 'Julgatan ' + id;
        mesh.receiveShadow = true;
        resources.push(mesh);
        parent.add(mesh);
      }
    }
  }

  setWalks(walks: Walk[]) {
    this.walks = walks;
    this.nextFrame = -Infinity;
    this.group.visible = false;
  }

  update(time: number, center: T.Vector3) {
    this.center.copy(center);
    if (time < this.nextFrame) return;
    const dt = T.MathUtils.clamp(time - this.lastFrame, 0, 0.1);
    this.lastFrame = time;
    this.nextFrame = time + 1 / 30;
    this.nearby.length = 0;
    for (const walk of this.walks) {
      walk.distance2 = (walk.x - center.x) ** 2 + (walk.z - center.z) ** 2;
      if (walk.distance2 < 49 * 49) this.nearby.push(walk);
    }
    if (this.nearby.length > this.limit) this.nearby.sort((a, b) => a.distance2 - b.distance2);
    this.actors.begin();
    let count = 0;
    for (const walk of this.nearby) {
      const { x, y, z, yaw, key, halfSpan, slope, distance2 } = walk;
      const wave = 1 - T.MathUtils.smoothstep(distance2, 9 * 9, 19 * 19);
      // Pause the gait before turning to wave, then resume at the same spot.
      walk.phase += dt * 0.98 * (1 - wave);
      const t = walk.phase;
      const along = halfSpan * Math.sin(t);
      const velocity = halfSpan * Math.cos(t);
      const face = yaw + Math.tanh(velocity * 3) * Math.PI * 0.5 * (1 - wave);
      const stride = Math.min(1, Math.abs(velocity)) * (1 - wave);
      this.actors.draw(
        time,
        key,
        x + along * Math.cos(yaw),
        y + slope * along + 0.034,
        z - along * Math.sin(yaw),
        face,
        0.91 + (key % 5) * 0.032,
        stride,
        (Math.PI * along * Math.sign(velocity)) / 0.585,
        wave,
      );
      if (++count === this.limit) break;
    }
    this.actors.end();
    this.group.visible = count > 0;
  }
}
