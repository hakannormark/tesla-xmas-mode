import * as THREE from 'three';
import { getSoftGlowTexture } from './pixarMaterials';

function makeSparkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(32,32,0,32,32,31);
  glow.addColorStop(0,'#ffeab1');
  glow.addColorStop(0.23,'rgba(255,179,91,0.43)');
  glow.addColorStop(1,'rgba(255,149,78,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0,0,64,64);
  ctx.fillStyle = '#fff8d8';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = i*Math.PI/4;
    const radius = i%2 ? 4 : i%4 ? 22 : 14;
    ctx.lineTo(32+Math.cos(angle)*radius,32+Math.sin(angle)*radius);
  }
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class VillageLights {
  readonly group = new THREE.Group();
  private lanterns: THREE.Vector3[] = [];
  private closest: THREE.Vector3[] = [];
  private nextLightUpdate = 0;
  private wave: THREE.Vector3[] = [];
  private waveSources: THREE.Vector3[] = [];
  private waveStart = -Infinity;
  private readonly pools = Array.from({length:2},() => new THREE.PointLight('#ffb96e',0,10,2));
  private readonly halos = this.pools.map(() => new THREE.Sprite(new THREE.SpriteMaterial({
    map:getSoftGlowTexture(),color:'#ffac65',transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
  })));
  private readonly sparks = Array.from({length:14},(_,i) => new THREE.Sprite(new THREE.SpriteMaterial({
    color:i%4 === 0 ? '#ffd8ac' : '#fff2ca',transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
  })));

  // One additive draw for lamps, treetops and windows. Keep the last pass
  // timestamp per anchor so the glow trails the sleigh as it drives away.
  private readonly glow = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    vertexShader: `
      attribute float passage;
      uniform float clock;
      varying float flash;
      varying float fade;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        // Bring the glow just in front of its opaque lamp housing.
        eye.xyz *= 1. - min(.12, .32 / max(1., -eye.z));
        gl_Position = projectionMatrix * eye;
        float age = clock - passage;
        flash = (1. - smoothstep(0., 4.2, age)) * (0.84 + 0.16 * sin(age * 8.));
        fade = smoothstep(1., 5., -eye.z) * (1. - smoothstep(65., 155., -eye.z));
        gl_PointSize = clamp((2380. + flash * 1450.) / max(1., -eye.z), 3., 248.);
      }`,
    fragmentShader: `
      varying float flash;
      varying float fade;
      void main() {
        vec2 p = gl_PointCoord * 2. - 1.;
        float r = length(p);
        float halo = exp(-r*r*5.) * (1. - smoothstep(.7,1.,r));
        float core = exp(-r*r*68.);
        float rays = exp(-min(abs(p.x),abs(p.y))*60.) * halo;
        gl_FragColor = vec4(mix(vec3(1.,.50,.19),vec3(1.,.83,.56),core), fade * (halo * (.22 + flash*.30) + core*.55 + rays * flash*.65));
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));

  constructor() {
    this.glow.visible = false;
    this.group.add(this.glow);
    const spark = makeSparkTexture();
    for (const sprite of this.sparks) sprite.material.map = spark;
    for (const sprite of [...this.halos,...this.sparks]) sprite.visible = false;
    this.group.add(...this.pools,...this.halos,...this.sparks);
  }

  dispose(): void {
    this.glow.geometry.dispose();
    this.glow.material.dispose();
    this.sparks[0].material.map?.dispose();
    for (const sprite of [...this.halos, ...this.sparks]) sprite.material.dispose();
  }

  setLanterns(lanterns: THREE.Vector3[], treetops: THREE.Vector3[] = []): void {
    // Nearby spruce stars already have a halo in the fairy-light batch.
    // Keep them in the moving celebration wave without doubling the bloom.
    this.waveSources = lanterns.concat(treetops);
    // Rematch a running wave to the refreshed map and drop anchors outside it.
    this.wave = this.wave.flatMap(anchor => {
      const current = this.waveSources.find(lantern => lantern.distanceToSquared(anchor) < 0.04);
      return current ? [current] : [];
    });
    this.glow.geometry.dispose();
    this.glow.geometry = new THREE.BufferGeometry().setFromPoints(lanterns);
    const times = new THREE.BufferAttribute(new Float32Array(lanterns.length).fill(-100), 1);
    times.setUsage(THREE.DynamicDrawUsage);
    this.glow.geometry.setAttribute('passage', times);
    this.glow.visible = lanterns.length > 0;
    this.lanterns = lanterns;
    this.nextLightUpdate = 0;
  }

  startWave(time: number, center: THREE.Vector3, heading: number): boolean {
    const x = Math.sin(heading), z = -Math.cos(heading);
    const candidates = this.waveSources.flatMap(anchor => {
      const along = (anchor.x-center.x)*x+(anchor.z-center.z)*z;
      const distance = anchor.distanceToSquared(center);
      return distance < 115**2 && along > -15 ? [{anchor,along,distance}] : [];
    });
    if (!candidates.length) return false;
    this.wave = candidates.sort((a,b) => a.distance-b.distance).slice(0,7)
      .sort((a,b) => a.along-b.along).map(entry => entry.anchor);
    this.waveStart = time;
    return true;
  }

  update(time: number, center: THREE.Vector3, passing: boolean): void {
    this.glow.material.uniforms.clock.value = time;
    if (passing && this.glow.visible && time >= this.nextLightUpdate) {
      const times = this.glow.geometry.getAttribute('passage');
      for (let i = 0; i < this.lanterns.length; i++) {
        if (this.lanterns[i].distanceToSquared(center) < 14 ** 2) {
          times.setX(i, time);
          times.needsUpdate = true;
        }
      }
    }
    if (time >= this.nextLightUpdate) {
      this.nextLightUpdate = time+0.24;
      this.closest = this.lanterns.map(anchor => ({anchor,distance:anchor.distanceToSquared(center)}))
        .filter(entry => entry.distance < 46**2).sort((a,b) => a.distance-b.distance)
        .slice(0,this.pools.length).map(entry => entry.anchor);
    }
    const age = time-this.waveStart;
    for (const [i,light] of this.pools.entries()) {
      const anchor = this.closest[i];
      const halo = this.halos[i];
      halo.visible = !!anchor;
      if (!anchor) {
        light.intensity = 0;
        continue;
      }
      const waveIndex = this.wave.indexOf(anchor);
      const local = age-waveIndex*0.54;
      const flare = waveIndex >= 0 && local >= 0 && local < 2 ? Math.sin(local*Math.PI/2) : 0;
      const flicker = Math.sin(time*5+i)*0.07+Math.sin(time*11+i*4)*0.045;
      light.position.copy(anchor);
      light.intensity = 10 + flare * 20 + flicker * 10;
      halo.position.copy(anchor);
      halo.scale.setScalar(1.9 + flare * 2.3);
      halo.material.opacity = Math.min(1, 0.45 + flare * 0.52 + flicker);
    }
    for (const [i,spark] of this.sparks.entries()) {
      const anchor = this.wave[Math.floor(i/2)];
      const phase = (age-Math.floor(i/2)*0.54-(i%2)*0.23)/2.2;
      spark.visible = !!anchor && phase >= 0 && phase < 1;
      if (!spark.visible) continue;
      const angle = i*2.4+phase*4;
      const radius = 0.2+phase*2.6;
      spark.position.copy(anchor);
      spark.position.x += Math.cos(angle)*radius;
      spark.position.z += Math.sin(angle)*radius;
      spark.position.y += 0.5 + phase * 8.5;
      const glow = Math.sin(Math.PI*phase);
      spark.scale.setScalar((1.0 + i % 3 * 0.25) + glow * 1.1);
      spark.material.rotation = phase*0.8+i;
      spark.material.opacity = glow*0.95;
    }
  }
}
