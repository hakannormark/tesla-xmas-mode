import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Lights, instances, pose } from './village';
import { convoy } from './snow';

// Axles are measured in metres from the tractor origin of the caravan GLB.
const axles = [2.14, -1.57, -2.87, -10.31, -11.57];
function animateWheels(geo: T.BufferGeometry, mat: T.MeshStandardMaterial) {
  const pos = geo.attributes.position;
  const pivots = new Float32Array(pos.count * 2);
  const tire = mat.name.includes('Däckgummi');
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)),
      y = pos.getY(i),
      z = pos.getZ(i);
    const axle = axles.find((center) => Math.abs(center - z) < 0.55);
    if (axle === undefined) continue;
    const radius = axle < -5 ? 0.485 : 0.51;
    if (!tire && (x < 1.21 || Math.hypot(y - radius, z - axle) > 0.405)) continue;
    pivots[i * 2] = radius;
    pivots[i * 2 + 1] = axle;
  }
  geo.setAttribute('axle', new T.BufferAttribute(pivots, 2));
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.convoy = convoy;
    shader.vertexShader =
      'attribute vec2 axle; uniform float convoy;\n' +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        float angle=axle.x>0. ? convoy/axle.x : 0.;
        mat2 spin=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        objectNormal.yz=spin*objectNormal.yz;
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        transformed.yz=spin*(transformed.yz-axle)+axle;
      `,
        );
  };
}

function powderTrail() {
  const positions: number[] = [];
  for (let i = 0; i < 4; i++)
    for (const axle of axles)
      for (const side of [-1, 1]) {
        for (let n = 0; n < 11; n++) positions.push(side * 1.12, 0.08, axle - 24 * i);
      }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const trail = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: { convoy },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float convoy;
      varying float opacity;
      void main(){
        float id=float(gl_VertexID);
        float t=fract(convoy*.29+id*.618);
        vec3 p=position;
        p.x+=sign(p.x)*t*(.3+.38*sin(id*3.1))-2.18;
        p.z-=.16+t*2.7;
        p.y+=sin(t*3.14)*(.2+.17*sin(id));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((92.+t*580.)/max(1.,-mv.z),1.,85.);
        opacity=(1.-t)*.18*(1.-smoothstep(20.,72.,-mv.z));
      }`,
      fragmentShader: `
      varying float opacity;
      void main(){
        gl_FragColor=vec4(.71,.81,.94,opacity*(1.-smoothstep(.0,.5,length(gl_PointCoord-.5))));
      }`,
    }),
  );
  trail.frustumCulled = false;
  return trail;
}

const loader = new GLTFLoader();
const load = async (name: string) => (await loader.loadAsync('./models/' + name + '.glb')).scene;

export async function trucks() {
  const truck = await load('tesla-semi-julkaravan');
  const rig = new T.Group();
  const poses = Array.from({ length: 4 }, (_, i) => pose(-2.18, -0.008, -24 * i, 0, 1));
  truck.updateMatrixWorld(true);
  truck.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const mat = node.material as T.MeshStandardMaterial;
    const geo = node.geometry.clone().applyMatrix4(node.matrixWorld);
    rig.add(instances(geo, mat, poses));
    if (/Däckgummi|Borstat stål|Grafit/.test(mat.name)) animateWheels(geo, mat);
    if (mat.name.includes('Pärlvit')) {
      mat.color.set('#ca1019');
      mat.metalness = 0.22;
      mat.roughness = 0.28;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 cab; varying vec3 paintPos;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\ncab=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; paintPos=(instanceMatrix*vec4(position,1.)).xyz;',
          );
        shader.fragmentShader =
          'varying vec3 cab; varying vec3 paintPos;\n' +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `
          #include <emissivemap_fragment>
          float lamp=mod(cab.z+176.2+7.5,15.)-7.5;
          float d=length(vec3(cab.x+5.96,cab.y-4.3,lamp));
          totalEmissiveRadiance+=vec3(.39,.072,.012)*exp(-d*d*.057);
          float seam=smoothstep(.19,1.3,cab.y);
          diffuseColor.rgb*=.46+.54*seam;
          vec2 uvIce=vec2(paintPos.x,mod(paintPos.z+12.,24.));
          float crust=.045*sin(uvIce.x*21.)+.03*sin(uvIce.y*13.+uvIce.x*7.)+.013*cos(uvIce.x*88.);
          float frost=smoothstep(3.83,3.90,cab.y+crust);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.78,.9),frost);
        `,
          );
      };
    }
    if (mat.name.includes('panoramaglas')) {
      mat.color.set('#345472');
      mat.metalness = 0.6;
      mat.roughness = 0.16;
      mat.envMapIntensity = 2.2;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 pane;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\npane=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;',
          );
        shader.fragmentShader =
          'varying vec3 pane;\n' +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `
          #include <emissivemap_fragment>
          vec3 ray=reflect(-normalize(vViewPosition),normal);
          vec3 skyRay=inverseTransformDirection(ray,viewMatrix);
          float angle=atan(skyRay.x,skyRay.z);
          float treeline=.13+.067*sin(24.*angle)+.024*sin(97.*angle);
          float skyLight=smoothstep(treeline-.06,treeline+.06,skyRay.y);
          totalEmissiveRadiance+=vec3(.023,.055,.095)*skyLight*(.3+.7*smoothstep(1.95,3.8,pane.y));
          float dz=mod(pane.z+7.5+11.*skyRay.z+176.-6.8,15.)-7.5;
          float shine=exp(-dz*dz*1.6-22.*pow(abs(skyRay.y-.12),2.));
          totalEmissiveRadiance+=vec3(.57,.24,.059)*shine;
        `,
          );
      };
    }
    if (mat.map) mat.map.anisotropy = 8;
    if (mat.name.includes('langskylt')) mat.emissiveIntensity = 0.85;
    if (mat.name.includes('karavanljus')) mat.emissiveIntensity = 3;
  });
  rig.add(powderTrail());
  const lights = new Lights();
  for (let i = 0; i < 4; i++) {
    const z = -24 * i;
    for (const side of [-1, 1]) {
      const x = -2.18 + side * 1.31;
      lights.add(-2.18 + side * 0.85, 1.39, z + 3.74, 2.85, 0xffe6bc);
      for (let j = 0; j < 36; j++) {
        for (const y of [1.47, 4.03]) lights.add(x, y, z - 1.08 - j * 0.337, 0.39);
      }
      for (let j = 0; j < 9; j++) lights.add(x, 1.61 + j * 0.27, z - 1.06, 0.36);
    }
    for (let k = -3; k <= 3; k++) {
      lights.add(-2.18 + k * 0.32, 3.98, z - 1.02, 0.52);
      lights.add(-2.18 + k * 0.285, 3.815 - 0.004 * k * k, z + 1.35, 0.49, 0xff9632);
    }
  }
  rig.add(lights.mesh());
  return rig;
}
