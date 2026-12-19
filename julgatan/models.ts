import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { instances, Lights, pose, random } from './village';
import { pool } from './snow';

const loader = new GLTFLoader();
const load = async (name: string) => (await loader.loadAsync('./models/' + name + '.glb')).scene;

export async function trucks() {
  const truck = await load('tesla-semi-julkaravan');
  truck.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const mat = node.material as T.MeshStandardMaterial;
    if (mat.name.includes('Pärlvit')) {
      mat.color.set('#ca1019');
      mat.metalness = 0.22;
      mat.roughness = 0.28;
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
            '#include <begin_vertex>\npane=(modelMatrix*vec4(position,1.)).xyz;',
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
  const rig = new T.Group();
  const lights = new Lights();
  for (let i = 0; i < 4; i++) {
    const z = -24 * i;
    const copy = truck.clone();
    copy.position.set(-2.18, 0.012, z);
    rig.add(copy);
    for (const side of [-1, 1]) {
      const x = -2.18 + side * 1.31;
      lights.add(-2.18 + side * 0.85, 1.39, z + 3.74, 2.85, 0xffe6bc);
      for (let j = 0; j < 36; j++) {
        for (const y of [1.47, 4.03]) lights.add(x, y, z - 1.08 - j * 0.337, 0.39);
      }
      for (let j = 0; j < 9; j++) lights.add(x, 1.61 + j * 0.27, z - 1.06, 0.36);
    }
    for (let k = -3; k <= 3; k++) lights.add(-2.18 + k * 0.32, 3.98, z - 1.02, 0.52);
  }
  rig.add(lights.mesh());
  return rig;
}

type Batch = { mesh: T.InstancedMesh; poses: T.Matrix4[] };
const batches: Batch[] = [];
export function selectHouses(cameraZ: number) {
  for (const { mesh, poses } of batches) {
    let count = 0;
    for (const matrix of poses) {
      const dz = cameraZ - matrix.elements[14];
      if (dz > -9 && dz < 104) mesh.setMatrixAt(count++, matrix);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }
}

// Flatten repeated parts inside one cottage before instancing the street.
function walls(model: T.Group, scene: T.Scene, poses: T.Matrix4[]) {
  const buckets = new Map<T.Material, T.BufferGeometry[]>();
  const wood = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const glass = new T.MeshStandardMaterial({ color: 0xffc972, emissive: 0xff8c32, emissiveIntensity: 1.55 });
  glass.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 windowPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nwindowPos=(instanceMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 windowPos;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      float shade=.68+.32*cos(windowPos.z*1.2+floor(windowPos.y/4.5));
      float curtains=.8+.2*sin(windowPos.z*24.);
      totalEmissiveRadiance*=shade*curtains;
      diffuseColor.rgb*=shade;
    `,
      );
  };
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const source = node.material as T.MeshStandardMaterial;
    const lit = source.emissive?.r > 0.05;
    const material = source.map ? source : lit ? glass : wood;
    const parts = buckets.get(material) ?? [];
    buckets.set(material, parts);
    const instanced = node instanceof T.InstancedMesh;
    const matrix = new T.Matrix4();
    for (let i = 0; i < (instanced ? node.count : 1); i++) {
      if (instanced) node.getMatrixAt(i, matrix);
      else matrix.identity();
      matrix.premultiply(node.matrixWorld);
      const geo = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
      geo.applyMatrix4(matrix);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      for (const key of Object.keys(geo.attributes)) {
        if (key !== 'position' && key !== 'normal' && !(source.map && key === 'uv')) geo.deleteAttribute(key);
      }
      if (material === wood) {
        const position = geo.attributes.position;
        const colors = new Float32Array(position.count * 3);
        for (let v = 0; v < position.count; v++) {
          const shade = 0.52 + 0.48 * T.MathUtils.smoothstep(position.getY(v), -0.1, 1.1);
          colors[v * 3] = source.color.r * shade;
          colors[v * 3 + 1] = source.color.g * shade;
          colors[v * 3 + 2] = source.color.b * shade;
        }
        geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      }
      parts.push(geo);
    }
  });
  for (const [mat, parts] of buckets) {
    const geometry = mergeGeometries(parts)!;
    const mesh = instances(geometry, mat, poses);
    mesh.computeBoundingSphere();
    batches.push({ mesh, poses });
    scene.add(mesh);
    parts.forEach((part) => part.dispose());
  }
}

export const chimneys: T.Vector3[] = [];
export async function houses(scene: T.Scene, lights: Lights) {
  const models = await Promise.all(
    ['julbokhandeln', 'kransvillan', 'midnattsvardshuset', 'mandelbageriet', 'lotshuset'].map(load),
  );
  const groups: T.Matrix4[][] = models.map(() => []);
  const bounds = models.map((model) => new T.Box3().setFromObject(model));
  const stacks: T.Matrix4[] = [];
  for (const side of [-1, 1]) {
    let index = side === 1 ? 2 : 0;
    for (let z = -176; z < 155; z += 15) {
      const id = index++ % models.length;
      const scale = 1.55 + random() * 0.2;
      const x = side * (14.2 + random() * 1.25);
      groups[id].push(pose(x, 0.16, z, (-side * Math.PI) / 2, scale));
      pool(x, z, 10, 11, true);
      pool(side * 9.15, z, 4.6, 6, false, 0.82);
      const box = bounds[id];
      const roof = box.max.y * scale;
      const chimneyX = x + side * 0.8;
      stacks.push(
        pose(chimneyX, roof - 2.2, z + 0.78, 0, 0.68, 6.1, 0.76),
        pose(chimneyX, roof + 0.86, z + 0.78, 0, 0.83, 0.23, 0.91),
      );
      chimneys.push(new T.Vector3(chimneyX, roof + 1, z + 0.78));
      if (index % 2 === 0) {
        for (let i = 0; i < 44; i++) {
          const t = i / 43;
          lights.add(side * 8.15, 5.48 - 1.48 * Math.sin(Math.PI * t), z - 7 + t * 14, 0.35);
        }
      }
    }
  }
  models.forEach((m, i) => walls(m, scene, groups[i]));
  const stackMesh = instances(new T.BoxGeometry(), new T.MeshStandardMaterial({ color: 0x684338 }), stacks);
  stackMesh.computeBoundingSphere();
  batches.push({ mesh: stackMesh, poses: stacks });
  scene.add(stackMesh);
}
