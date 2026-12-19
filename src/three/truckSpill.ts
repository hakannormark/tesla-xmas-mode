import { Vector4 } from 'three';
import type { Vector3 } from 'three';

// xy = headlight centre, zw = forward direction. No object allocation or
// shadow pass per frame. Actual convoy has priority over background traffic.
export class TruckSpill {
  readonly beams = [new Vector4(0, 0, 0, 0), new Vector4(0, 0, 0, 0)];
  private count = 0;

  reset() {
    this.count = 0;
    for (const beam of this.beams) beam.set(0, 0, 0, 0);
  }

  add(center: Vector3, x: number, z: number, dx: number, dz: number, front: number) {
    if (this.count === this.beams.length || (center.x - x) ** 2 + (center.z - z) ** 2 > 85 ** 2) return;
    this.beams[this.count++].set(x + dx * front, z + dz * front, dx, dz);
  }
}
export const truckSpill = new TruckSpill();

export const truckShader = /* glsl */ `
uniform vec4 truckBeams[2];
vec3 passingTruck(vec2 pos,float wet,float grain) {
  vec3 radiance=vec3(0.);
  for(int i=0;i<2;i++) {
    vec4 beam=truckBeams[i];
    vec2 d=pos-beam.xy;
    if(dot(beam.zw,beam.zw)<.5 || dot(d,d)>400.) continue;
    float f=dot(d,beam.zw);
    float lateral=abs(dot(d,vec2(-beam.w,beam.z)));
    float spread=.51+max(0.,f)*.16;
    float offset=(lateral-.84)/spread;
    float streak=(1.-smoothstep(2.,16.,f))*smoothstep(-.7,.8,f)/(1.+offset*offset);
    float skirt=smoothstep(-17.,-13.,f)*(1.-smoothstep(-6.,-1.,f));
    float side=lateral-1.42;
    radiance+=vec3(.69,.51,.32)*streak*(.32+.68*wet);
    radiance+=vec3(.24,.065,.028)*skirt/(1.+side*side*1.6);
  }
  return radiance*(.62+.6*grain);
}
`;
