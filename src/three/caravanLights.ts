import * as T from 'three';

// Local coordinates from the existing julkaravan GLB. Keep each row on its
// articulated parent. The opaque bulbs stay visible when the halos fade.
export function lightCaravan(model: T.Group) {
  const trailer = model.getObjectByName('Släp');
  const cab = model.getObjectByName('Dragbil');
  if (!trailer || !cab) return;
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      attribute float power;
      varying float strength;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        float d = max(1., -eye.z);
        strength = power * (1.-smoothstep(34.,76.,d)) * smoothstep(1.,3.,d);
        eye.xyz *= 1. - .07/d;
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp((240.+power*205.)/d, 2., 110.);
      }`,
    fragmentShader: `
      varying float strength;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float r2 = dot(p,p);
        float core = exp(-r2*108.);
        float mist = max(0.,1.-r2);
        float glow = core + .32*exp(-r2*11.) + .085*mist*mist;
        gl_FragColor = vec4(mix(vec3(1.,.51,.15), vec3(1.,.96,.79), core), glow*strength);
      }`,
  });
  material.userData.shared = true;
  function row(parent: T.Object3D, positions: number[], power: number) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('power', new T.BufferAttribute(new Float32Array(positions.length / 3).fill(power), 1));
    geo.userData.shared = true;
    const points = new T.Points(geo, material);
    points.name = 'Karavanljus';
    parent.add(points);
  }
  const bulbs: number[] = [];
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 26; i++) {
      const z = 1.1 - i * .467;
      for (const y of [1.42, 4.025]) bulbs.push(sign * 1.325, y, z);
    }
  }
  for (let i = -5; i <= 5; i++) {
    for (const y of [1.43, 4.025]) bulbs.push(i * .2, y, -10.78);
  }
  row(trailer, bulbs, .95);
  row(cab, [-.78,1.41,3.65, .78,1.41,3.65], 1.85);
}
