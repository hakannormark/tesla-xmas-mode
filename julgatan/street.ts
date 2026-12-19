import * as T from 'three';
import skyUrl from './textures/dal.webp';
import { isConstrainedGpu } from '../src/core/deviceProfile';
import { makeSnow, convoy } from './snow';
import { Lights, landscape, random } from './village';
import { spectators } from './spectators';
import { trucks } from './models';
import { chimneys, houses } from './shops';

const loading = document.querySelector<HTMLElement>('#loading')!;
const nav = document.querySelector('nav')!;
const output = document.querySelector('output')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(42, 1, 0.12, 500);
const limited = isConstrainedGpu();
let shot = 0,
  paused = false,
  scale = 1;

function weather() {
  const geo = new T.BufferGeometry();
  const positions = new Float32Array((limited ? 950 : 2000) * 3);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = random() * 38 - 19;
    positions[i + 1] = random() * 17;
    positions[i + 2] = random() * 46 - 42;
  }
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  const clock = { value: 0 };
  const flakes = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: { clock },
      vertexShader: `
      uniform float clock;
      varying float opacity;
      void main(){
        vec3 p=position;
        p.y=mod(p.y-clock*(1.3+.38*sin(p.x*25.)),17.);
        p.x+=sin(clock*.76+p.z)*.65;
        p.z=mod(p.z-cameraPosition.z+42.,46.)-42.+cameraPosition.z;
        vec4 mv=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(34./max(1.,-mv.z),1.,15.);
        opacity=smoothstep(.55,3.,-mv.z)*(1.-smoothstep(21.,41.,-mv.z));
      }`,
      fragmentShader: `
      varying float opacity;
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.9,.95,1.,opacity*.78*(1.-smoothstep(.05,.5,d)));
      }`,
      depthWrite: false,
      transparent: true,
    }),
  );
  flakes.frustumCulled = false;
  scene.add(flakes);
  const smoke = new T.BufferGeometry();
  smoke.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      chimneys.flatMap((p) => Array.from({ length: 9 }, () => p.toArray()).flat()),
      3,
    ),
  );
  scene.add(
    new T.Points(
      smoke,
      new T.ShaderMaterial({
        uniforms: { clock },
        depthWrite: false,
        transparent: true,
        vertexShader: `
      uniform float clock;
      varying float opacity;
      void main(){
        float t=fract(clock*.135+float(gl_VertexID)*.11111+position.z);
        vec3 p=position+vec3(t*t*4.+sin(13.*t+position.z)*.19,t*5.,t);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((590.+2300.*t)/max(1.,-mv.z),1.,220.);
        opacity=.24*(1.-t)*(1.-smoothstep(42.,86.,-mv.z));
      }`,
        fragmentShader: `
      varying float opacity;
      void main(){gl_FragColor=vec4(.68,.75,.83,opacity*(1.-smoothstep(.02,.5,length(gl_PointCoord-.5))));}
    `,
      }),
    ),
  );
  return clock;
}

async function start() {
  const renderer = new T.WebGLRenderer({ antialias: !limited, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  document.body.prepend(renderer.domElement);
  let dirty = true;
  function resize() {
    dirty = true;
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    const budget = limited ? 921600 : 2304000;
    renderer.setPixelRatio(
      scale * Math.min(devicePixelRatio, Math.sqrt(budget / (innerWidth * innerHeight))),
    );
    renderer.setSize(innerWidth, innerHeight);
  }
  resize();
  addEventListener('resize', resize);
  scene.fog = new T.FogExp2(0x344c67, 0.019);
  scene.background = new T.Color(0x183253);
  const moon = new T.DirectionalLight(0xa2c8ff, 1.15);
  moon.position.set(-15, 25, -20);
  scene.add(moon, new T.HemisphereLight(0xa6c8ff, 0x514f68, 1.04));
  const lights = new Lights();
  const [rig, sky] = await Promise.all([
    trucks(),
    new T.TextureLoader().loadAsync(skyUrl),
    landscape(scene, lights),
    houses(scene, lights),
  ]);
  sky.colorSpace = T.SRGBColorSpace;
  const reflections = sky.clone();
  reflections.mapping = T.EquirectangularReflectionMapping;
  reflections.needsUpdate = true;
  scene.environment = reflections;
  scene.environmentIntensity = 0.68;
  const fill = new T.DirectionalLight(0xffcc9a, 1.08);
  fill.position.set(6, 5, 8);
  scene.add(fill);
  const horizon = new T.Mesh(
    new T.PlaneGeometry(770, 308),
    new T.MeshBasicMaterial({ map: sky, fog: false, toneMapped: false }),
  );
  const updateCrowd = spectators(scene);
  scene.add(rig, horizon, lights.mesh(), await makeSnow());
  const clock = weather();
  let roadsideZ = 0;
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-shot]');
  buttons.forEach(
    (button) =>
      (button.onclick = () => {
        dirty = true;
        shot = Number(button.dataset.shot);
        if (shot === 3) roadsideZ = convoy.value + 21;
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      }),
  );
  play.onclick = () => {
    dirty = true;
    paused = !paused;
    play.textContent = paused ? '▶' : 'Ⅱ';
    play.setAttribute('aria-label', paused ? 'Spela' : 'Pausa');
  };
  output.hidden = !new URLSearchParams(location.search).has('stats');
  let previous = performance.now(),
    time = 0;
  let frames = 0,
    elapsed = 0,
    fast = 0;
  function frame(now: number) {
    const delta = Math.max(0, (now - previous) / 1000);
    previous = now;
    if (paused && !dirty) {
      requestAnimationFrame(frame);
      return;
    }
    dirty = false;
    if (!paused) time += Math.min(0.06, delta);
    clock.value = time;
    const z = (convoy.value = -80 + ((time * 7.5) % 200));
    rig.position.z = z;
    const toCut = Math.min(z + 80, 120 - z);
    renderer.domElement.style.opacity =
      time < 1 || paused ? '1' : String(0.06 + 0.94 * T.MathUtils.smoothstep(toCut, 0, 3.8));
    const sway = 0.48 * Math.sin(time * 0.49);
    const portrait = Math.max(0, 1 - camera.aspect);
    if (shot === 0)
      camera.position.set(4.12 + sway, 4.95 + 0.42 * Math.cos(time * 0.4), z + 13.6 + portrait * 11);
    if (shot === 1) camera.position.set(2.46, 1.52, z + 13 + portrait * 8);
    if (shot === 2) camera.position.set(5.65, 11.4, z + 20 + portrait * 10);
    if (shot === 3) {
      // Cut to the next fixed vantage after the last trailer enters the frame.
      if (z - roadsideZ > 60 || roadsideZ - z > 26) roadsideZ = z + 21;
      camera.position.set(4.44, 1.86, roadsideZ);
      camera.lookAt(-2.18, 1.91, roadsideZ - 12);
    } else {
      camera.lookAt(-1.75, shot === 1 ? 1.87 : 2.08, z - (shot === 2 ? 10 : 4));
    }
    horizon.position.set(0, 106, camera.position.z - 265);
    updateCrowd(time, camera.position.z);
    renderer.render(scene, camera);
    if (delta > 0 && delta < 0.5 && !paused) {
      frames++;
      elapsed += delta;
    }
    if (elapsed > 2) {
      const fps = frames / elapsed;
      fast = fps > 48 ? fast + 1 : 0;
      const next = fps < 29 ? Math.max(0.7, scale - 0.15) : fast >= 4 ? Math.min(1, scale + 0.15) : scale;
      if (next !== scale) {
        scale = next;
        fast = 0;
        resize();
      }
      output.value =
        Math.round(fps) +
        ' fps · ' +
        renderer.info.render.calls +
        ' anrop · ' +
        Math.round(renderer.info.render.triangles / 1000) +
        'k △ · ' +
        renderer.domElement.width +
        '×' +
        renderer.domElement.height;
      frames = elapsed = 0;
    }
    requestAnimationFrame(frame);
  }
  frame(previous);
  loading.hidden = true;
  nav.hidden = false;
}
start().catch((error) => {
  console.error(error);
  loading.textContent = 'Gatan kunde inte laddas. Ladda om sidan för att försöka igen.';
});
