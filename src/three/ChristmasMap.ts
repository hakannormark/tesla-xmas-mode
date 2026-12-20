import { skyline } from './skyline';
import { facadeCost, facadeSlots } from './facadeBudget';
import { SnowLight, snowField } from './snowLight';
import { spruceBoughs, stringSpruce } from './spruceBoughs';
import { shopApproach, buildPromenades, festiveBulbs, intersectsWalk, pavementMat, planPromenades, type Promenade } from './winterPavement';
import { winterShrub } from './winterShrub';
import { bootPrint, shopWalk } from './snowWalk';
import { bakeBankLight, RoadLanterns } from './roadLanterns';
import { WinterStreet, winterHouse, type Walk } from './winterStreet';
import spruceUrl from "../../julgatan/textures/gran.webp";
import * as THREE from 'three';
import { updateHouseLod } from './houseLod';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isConstrainedGpu } from '../core/deviceProfile';
import type { HolidayThemeId } from '../core/environment';
import type { OsmMapSnapshot, OsmPoint2D, OsmRoadRibbon } from '../core/osmWorld';
import {
  createClapboardTextures,
  createGigaAtriumGlassTexture,
  createGigaRoofDeckTexture,
  createGigaSignTexture,
  createGigaSolarRoofTexture,
  createGigafactoryWallTexture,
  createPlasterBrickTextures,
  createShingleRoofTextures,
  createSnowTextures,
  createTimberWallTexture,
  getSoftGlowTexture,
} from './pixarMaterials';
import { streetGeometry, roadJunctions, junctionGeometry, snowbankGeometry } from './mappedRoads';
import { mapClearance } from './mapClearance';
import { createWinterGround, createWinterRoad, updateWinterGround, updateWinterRoad } from './winterSurfaces';
import { buildingWallHeight, usesGigaFacade, cottageModel, cottageStyles, roofProjection } from './christmasBuildingStyles';
import { buildCottageBay } from './cottageBay';
import { createAccurateSuperchargerPlaza, type SuperchargerPlazaHandle } from './teslaModels';
import { VillageLights } from './VillageLights';
import {
  CIVIC_LANDMARK_GLB_FILES,
  HOUSE_GLB_COUNT,
  IRREGULAR_VILLA_GLB_FILES,
  MID_VILLA_GLB_FILES,
  VINTERSTATION_GLB_FILE,
  VINTERVAXTHUS_GLB_FILE,
  WINDMILL_GLB_FILES,
  type GlbHousePlacement,
  mountFixedScaleGlbByFile,
  mountInstancedHouseGroup,
  preloadHouseGlbs,
  resolveHouseGlbFile,
} from './houseGlbLibrary';
import {
  MODULAR_STYLES,
  MODULAR_URBAN_STYLES,
  type ModularModuleName,
  type ModularStyleId,
  appendTransformedModularPart,
  getLoadedModularStyle,
  getModularKitRevision,
  preloadModularKit,
  updateModularKitAtmosphere,
} from './modularKitLibrary';

export type HouseModelMode = 'all_new' | 'compact_glb' | 'classic';

function hashBuildingUnit(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const roadLanterns = new RoadLanterns();
const asphalt = createWinterRoad(roadLanterns.slots);
asphalt.polygonOffset = true;
asphalt.polygonOffsetFactor = -1;
asphalt.polygonOffsetUnits = -1;
const verge = createWinterGround('#b6cbe8', 0.94);
verge.polygonOffset = true;
verge.polygonOffsetFactor = -0.5;
verge.polygonOffsetUnits = -0.5;
const snowTexture = createSnowTextures().bumpMap;
snowTexture.wrapS = snowTexture.wrapT = THREE.RepeatWrapping;
const snow = new THREE.MeshStandardMaterial({color: '#fff8f4', roughness: 0.83, bumpMap: snowTexture, bumpScale: 0.12});
const logBeam = new THREE.CylinderGeometry(0.5,0.5,1,8).rotateZ(Math.PI/2);
const logWood = new THREE.MeshStandardMaterial({color:'#925d3d',roughness:0.92});
const bayGeometry = buildCottageBay();
const bayWood = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.79});
const shingleTextures = createShingleRoofTextures();
const roofCap = new THREE.MeshStandardMaterial({
  color: '#e8eef8',
  map: shingleTextures.map,
  bumpMap: shingleTextures.bumpMap,
  bumpScale: 0.2,
  roughness: 0.78,
});
const marketRed = new THREE.MeshStandardMaterial({ color: '#9c202c', roughness: 0.78 });
const marketCream = new THREE.MeshStandardMaterial({ color: '#f5e8cc', roughness: 0.82 });
const timber = createTimberWallTexture('#d3b8ad');
timber.wrapS = timber.wrapT = THREE.RepeatWrapping;
const clapboardTex = createClapboardTextures();
const plasterTex = createPlasterBrickTextures();
const gigaWallTex = createGigafactoryWallTexture();
gigaWallTex.repeat.set(0.14, 0.22);
const gigaSolarTex = createGigaSolarRoofTexture();
gigaSolarTex.anisotropy = 8;
const gigaRoofDeckTex = createGigaRoofDeckTexture();
gigaRoofDeckTex.repeat.set(0.35, 0.35);
const gigaAtriumMat = new THREE.MeshBasicMaterial({ map: createGigaAtriumGlassTexture(), toneMapped: false });
const gigaSignMat = new THREE.MeshBasicMaterial({ map: createGigaSignTexture(), toneMapped: false });
const gigaRedLedMat = new THREE.MeshBasicMaterial({ color: '#ff1e3e', toneMapped: false });
const gigaParapetMat = new THREE.MeshStandardMaterial({ color: '#eef3fa', roughness: 0.42, metalness: 0.16 });
const gigaRibMat = new THREE.MeshStandardMaterial({ color: '#d5deeb', roughness: 0.45, metalness: 0.18 });
const gigaHvacMat = new THREE.MeshStandardMaterial({ color: '#2b374b', roughness: 0.62, metalness: 0.34, envMapIntensity: 0.38 });
const gigaDockMat = new THREE.MeshStandardMaterial({ color: '#141c2a', roughness: 0.58, metalness: 0.42, envMapIntensity: 0.35 });
const gigaCanopyDarkMat = new THREE.MeshStandardMaterial({ color: '#141d2c', roughness: 0.48, metalness: 0.38, envMapIntensity: 0.35 });
const gigaRoofDeckMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: gigaRoofDeckTex,
  roughness: 0.86,
  metalness: 0.08,
  envMapIntensity: 0.28,
});
const flatCommercialRoofMat = new THREE.MeshStandardMaterial({
  color: '#7a8ba4',
  map: gigaRoofDeckTex,
  roughness: 0.86,
  metalness: 0.08,
  envMapIntensity: 0.32,
});
const gigaSkylightMat = new THREE.MeshStandardMaterial({
  color: '#142640',
  emissive: new THREE.Color('#3578b8'),
  emissiveIntensity: 0.28,
  roughness: 0.38,
  metalness: 0.24,
  envMapIntensity: 0.35,
});
const cottageWalls = cottageStyles.map(style => new THREE.MeshStandardMaterial({
  color: style.color,
  map: style.finish === 'plaster' ? plasterTex.map : style.finish === 'boards' ? clapboardTex.map : timber,
  bumpMap: style.finish === 'plaster' ? plasterTex.bumpMap : clapboardTex.bumpMap,
  bumpScale: style.finish === 'plaster' ? 0.14 : 0.16,
  roughness: 0.84,
}));
const cottageTrimMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
const defaultTrimHex = '#f4d9af';
const foundationStone = new THREE.MeshStandardMaterial({color:'#6f667a', map: plasterTex.map, bumpMap: plasterTex.bumpMap, bumpScale: 0.16, roughness:0.94});
const factoryWall = new THREE.MeshStandardMaterial({
  color: '#f2f6fc',
  map: gigaWallTex,
  roughness: 0.46,
  metalness: 0.14,
});
const gigaSolarMat = new THREE.MeshStandardMaterial({
  map: gigaSolarTex,
  roughness: 0.44,
  metalness: 0.18,
  envMapIntensity: 0.35,
});
const largeBuildingWallColors = ['#c8885a', '#b65b4a', '#d4ad74', '#4d6f8c', '#8e6c64'] as const;
const largeWallPlasterMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  vertexColors: true,
  map: plasterTex.map,
  bumpMap: plasterTex.bumpMap,
  bumpScale: 0.16,
  roughness: 0.82,
});
const largeWallClapboardMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  vertexColors: true,
  map: clapboardTex.map,
  bumpMap: clapboardTex.bumpMap,
  bumpScale: 0.16,
  roughness: 0.82,
});
const churchWall = new THREE.MeshStandardMaterial({color:'#e4dccd', map: plasterTex.map, bumpMap: plasterTex.bumpMap, bumpScale: 0.14, roughness:0.84});
const spireMat = new THREE.MeshStandardMaterial({color:'#263550', roughness:0.55, metalness:0.28});
const graniteMat = new THREE.MeshStandardMaterial({color:'#4c5566', bumpMap: plasterTex.bumpMap, bumpScale: 0.22, roughness:0.90});
const fenceWoodMat = new THREE.MeshStandardMaterial({color:'#6d472e', roughness:0.90});
const shrub = winterShrub();
const shrubMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const graniteRock = new THREE.DodecahedronGeometry(1, 0);
const brick = new THREE.MeshStandardMaterial({color:'#683b43', map: plasterTex.map, bumpMap: plasterTex.bumpMap, bumpScale: 0.18, roughness:0.88});
const eave = new THREE.MeshStandardMaterial({color:'#402b39',roughness:0.83});
const roofSnow = new THREE.MeshStandardMaterial({color:'#f2edff',roughness:0.84});
const cedar = new THREE.MeshStandardMaterial({color:'#603a30',roughness:0.83});
const shutterMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  map: clapboardTex.map,
  roughness: 0.82,
});
const lightStringPalette = ['#fff4d4', '#fa4934', '#ffce80', '#ffe6ad', '#ffb44d'];
const lightStrings = lightStringPalette.map(color => new THREE.MeshBasicMaterial({color, toneMapped: false}));
const bankSnow = createWinterGround('#ccddf2', .86, true);
bankSnow.vertexColors = true;
const powder = createWinterGround('#ccddf2', 0.86);
const snowmanSnow = new THREE.MeshStandardMaterial({color:'#fff4ea',roughness:0.76});
const coal = new THREE.MeshStandardMaterial({color:'#342d3c',roughness:0.78});
const hat = coal.clone();
const carrot = new THREE.MeshStandardMaterial({color:'#eb7a43',roughness:0.68});
const scarfColors = ['#ba344a', '#3b8072', '#6c5593'] as const;
const scarfMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
const drift = new THREE.SphereGeometry(1,10,6);
const snowBall = new THREE.SphereGeometry(1,12,8);
const topHat = new THREE.CylinderGeometry(1,1,1,10);
const nose = new THREE.ConeGeometry(1,1,8).rotateX(Math.PI/2);
const scarf = new THREE.TorusGeometry(1,0.22,6,13).rotateX(Math.PI/2);
const spireCone = new THREE.ConeGeometry(0.68,1,6);
const smokeMaterial = new THREE.PointsMaterial({
  color:'#e2ebf5', size:2.0, map:getSoftGlowTexture(), transparent:true,
  opacity:0.2, depthWrite:false, sizeAttenuation:true,
});
// Four static points per chimney. The map transform carries them across GPS
// origin changes. Reuse the street clock and local viewer position.
smokeMaterial.onBeforeCompile = shader => {
  shader.uniforms.smokeTime = festiveBulbs.uniforms.clock;
  shader.uniforms.smokeCenter = festiveBulbs.uniforms.center;
  shader.vertexShader = 'uniform float smokeTime; uniform vec3 smokeCenter; varying float smokeAlpha;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 delta = position.xz-smokeCenter.xz;
      float sq = dot(delta,delta);
      if (sq > 24025.) {
        gl_Position = vec4(2.,2.,2.,1.);
        gl_PointSize = 1.;
        smokeAlpha = 0.;
        return;
      }
      float seed = floor(float(gl_VertexID)*.25)*2.71;
      float age = fract(smokeTime*.195 + float(gl_VertexID % 4)*.25 + seed);
      transformed += vec3(age*age*3.4,age*4.6,age*.63*sin(seed+age*3.8));
      smokeAlpha = smoothstep(0.,.13,age)*(1.-smoothstep(.26,1.,age))
        *(1.-smoothstep(8100.,24025.,sq));
    `).replace('gl_PointSize = size;', 'gl_PointSize = size * (.92 + 2.5*age);')
      .replace('#include <logdepthbuf_vertex>', 'gl_PointSize = min(gl_PointSize, 96.);\n#include <logdepthbuf_vertex>');
  shader.fragmentShader = 'varying float smokeAlpha;\n' +
    shader.fragmentShader.replace('#include <map_particle_fragment>', `
      #include <map_particle_fragment>
      diffuseColor.a *= smokeAlpha;
    `);
};
const boxUnit = new THREE.BoxGeometry(1,1,1);
const bulb = new THREE.IcosahedronGeometry(1,0);
const lightPool = new THREE.MeshBasicMaterial({
  map:getSoftGlowTexture(),color:'#ffab56',transparent:true,opacity:0.65,blending:THREE.AdditiveBlending,
  depthWrite:false,
});
const footprint = bootPrint();
const floorPlane = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
const aoShadowMat = new THREE.MeshBasicMaterial({
  map: getSoftGlowTexture(), color: '#050b1c', transparent: true, opacity: 0.74, depthWrite: false,
});
const zebraMat = new THREE.MeshBasicMaterial({
  color: '#dce7f5', transparent: true, opacity: 0.72, depthWrite: false,
});
const curbMat = new THREE.MeshStandardMaterial({
  color: '#a4b8cb',
  roughness: 0.82,
  polygonOffset: true,
  polygonOffsetFactor: -0.5,
  polygonOffsetUnits: -0.5,
});
const lampIronMat = new THREE.MeshStandardMaterial({ color: '#1b2638', metalness: 0.65, roughness: 0.42 });
const lampOrbMat = new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false });
const signalHousingMat = new THREE.MeshStandardMaterial({ color: '#17202d', metalness: 0.5, roughness: 0.45 });
const signalLensGeo = new THREE.SphereGeometry(0.11, 8, 8);
const signalLensMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const starShape = new THREE.Shape();
for (let i = 0; i < 10; i++) {
  const angle = Math.PI/2 + i*Math.PI/5;
  const radius = i%2 ? 0.42 : 1;
  const x = Math.cos(angle)*radius, y = Math.sin(angle)*radius;
  if (i === 0) starShape.moveTo(x,y);
  else starShape.lineTo(x,y);
}
starShape.closePath();
const starGeometry = new THREE.ExtrudeGeometry(starShape,{
  depth:0.09,bevelEnabled:true,bevelSegments:1,bevelSize:0.045,bevelThickness:0.045,
});
const starGold = new THREE.MeshBasicMaterial({color:'#ffe3a0', toneMapped: false});
const greenGarland = new THREE.MeshStandardMaterial({color:'#295645',roughness:0.92});
const firWreath = greenGarland.clone();
const fir = new THREE.TorusGeometry(1,0.29,7,16);
const berries = new THREE.MeshBasicMaterial({color:'#ef4658', toneMapped: false});
const canopyShape = new THREE.Shape();
canopyShape.moveTo(-0.5,-0.5);
canopyShape.lineTo(0.5,-0.5);
canopyShape.lineTo(0,0.5);
canopyShape.closePath();
const canopyGeometry = new THREE.ExtrudeGeometry(canopyShape,{
  depth:1,bevelEnabled:true,bevelSegments:2,bevelSize:0.035,bevelThickness:0.035,
}).translate(0,0,-0.5);
const canopyWood = cedar.clone();
const canopySnow = roofSnow.clone();


function illustratedDoorPanel(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.3,
    roughness: 0.65,
    metalness: 0.08,
  });
}

function illustratedWindowPanel(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, eCtx: CanvasRenderingContext2D) => void
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const emCanvas = document.createElement('canvas');
  emCanvas.width = width;
  emCanvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const eCtx = emCanvas.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, width, height);
  draw(ctx, eCtx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map,
    emissiveMap,
    emissive: new THREE.Color('#ffcf86'),
    emissiveIntensity: 1.0,
    transparent: true,
    alphaTest: 0.3,
    roughness: 0.18,
    metalness: 0.30,
  });
}

const cottageDoors = cottageStyles.map(style => illustratedDoorPanel(64, 96, ctx => {
  ctx.fillStyle = style.trim; ctx.fillRect(0, 0, 64, 96);
  ctx.fillStyle = style.door; ctx.fillRect(5, 5, 54, 91);
  ctx.fillStyle = 'rgba(10, 12, 18, 0.25)'; ctx.fillRect(5, 5, 54, 5); ctx.fillRect(5, 5, 4, 91);
  ctx.strokeStyle = '#a95c5a'; ctx.lineWidth = 2; ctx.strokeRect(10, 11, 44, 77);
  ctx.strokeRect(14, 15, 36, 34); ctx.strokeRect(14, 58, 36, 22);
  ctx.fillStyle = '#ffdc80'; ctx.beginPath(); ctx.arc(46, 63, 3, 0, Math.PI * 2); ctx.fill();
}));
const windowRound = illustratedWindowPanel(72, 72, (ctx, eCtx) => {
  ctx.fillStyle = '#eedbb9'; ctx.beginPath(); ctx.arc(36, 36, 35, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#25324a'; ctx.beginPath(); ctx.arc(36, 36, 27, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(165, 200, 238, 0.26)';
  ctx.beginPath(); ctx.arc(32, 30, 18, Math.PI * 1.05, Math.PI * 1.85); ctx.fill();
  eCtx.fillStyle = '#f2b866'; eCtx.beginPath(); eCtx.arc(36, 36, 25, 0, Math.PI * 2); eCtx.fill();
  for (const t of [ctx, eCtx]) {
    t.strokeStyle = t === ctx ? '#6a403a' : '#000000';
    t.lineWidth = 5;
    t.beginPath(); t.moveTo(36, 9); t.lineTo(36, 63); t.moveTo(9, 36); t.lineTo(63, 36); t.stroke();
  }
});
const windowArch = illustratedWindowPanel(72, 88, (ctx, eCtx) => {
  ctx.fillStyle = '#f2dbb3'; ctx.beginPath(); ctx.arc(36, 33, 34, Math.PI, 0); ctx.lineTo(70, 86); ctx.lineTo(2, 86); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#24324c'; ctx.beginPath(); ctx.arc(36, 36, 26, Math.PI, 0); ctx.lineTo(62, 78); ctx.lineTo(10, 78); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(165, 200, 238, 0.22)'; ctx.fillRect(14, 24, 18, 22);
  eCtx.fillStyle = '#ffd08b'; eCtx.beginPath(); eCtx.arc(36, 36, 25, Math.PI, 0); eCtx.lineTo(61, 77); eCtx.lineTo(11, 77); eCtx.closePath(); eCtx.fill();
  ctx.fillStyle = '#785049'; ctx.fillRect(33, 10, 6, 68); ctx.fillRect(10, 52, 52, 5);
  eCtx.fillStyle = '#000000'; eCtx.fillRect(33, 10, 6, 68); eCtx.fillRect(10, 52, 52, 5);
});
const roofLedge = new THREE.MeshStandardMaterial({color:'#b7becb',metalness:0.2,roughness:0.68});
const cable = new THREE.MeshStandardMaterial({color:'#353f3c', roughness:0.95});
function createFrozenLakeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#5a97cc');
  grad.addColorStop(0.5, '#76b5e4');
  grad.addColorStop(1, '#4b83b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(235, 248, 255, 0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(30 + (i * 23) % 80, 24 + (i * 37) % 80, 14 + (i % 3) * 8, 0.3, Math.PI * 1.4);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const lake = new THREE.MeshPhysicalMaterial({
  color: '#6ca8db',
  map: createFrozenLakeTexture(),
  roughness: 0.08,
  metalness: 0.16,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
});
const woodland = new THREE.MeshStandardMaterial({
  color: '#d4e4f6',
  bumpMap: snowTexture,
  bumpScale: 0.14,
  roughness: 0.88,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});
const walls = ['#ae4951','#e1a379','#4a7776','#9d756b','#d1b19a'].map(color =>
  new THREE.MeshStandardMaterial({color, map:timber, roughness: 0.84}));

function createFestiveWindowMaterial(ornament: 'plain' | 'star' | 'candles' | 'tree'): THREE.MeshStandardMaterial {
  const windowCanvas = document.createElement('canvas');
  windowCanvas.width = windowCanvas.height = 128;
  const paint = windowCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = emCanvas.height = 128;
  const ePaint = emCanvas.getContext('2d')!;
  ePaint.fillStyle = '#000000';
  ePaint.fillRect(0, 0, 128, 128);

  // Dark recessed exterior frame casing
  paint.fillStyle = '#2d1c22';
  paint.fillRect(0, 0, 128, 128);

  // Daytime dark reflective winter glass base (sky reflection diagonal streak)
  const dayGlass = paint.createLinearGradient(12, 12, 116, 116);
  dayGlass.addColorStop(0, '#2c4160');
  dayGlass.addColorStop(0.45, '#1b2b44');
  dayGlass.addColorStop(1, '#121c2e');
  paint.fillStyle = dayGlass;
  paint.fillRect(12, 12, 104, 104);
  paint.fillStyle = 'rgba(182, 214, 248, 0.16)';
  paint.beginPath();
  paint.moveTo(14, 14); paint.lineTo(66, 14); paint.lineTo(14, 72); paint.closePath();
  paint.fill();

  // Warm interior emissive glow (visible at twilight/night, dims in daytime)
  const glow = ePaint.createRadialGradient(64, 52, 8, 64, 62, 86);
  glow.addColorStop(0, '#fff9d8');
  glow.addColorStop(0.55, '#ffc86e');
  glow.addColorStop(1, '#b8501e');
  ePaint.fillStyle = glow;
  ePaint.fillRect(12, 12, 104, 104);

  // Cozy crimson draped curtains (visible in albedo, dark silhouette in emissive)
  for (const t of [paint, ePaint]) {
    t.fillStyle = t === paint ? '#8c1a2a' : '#2a070d';
    t.beginPath();
    t.moveTo(12, 12); t.lineTo(38, 12); t.quadraticCurveTo(34, 64, 12, 92);
    t.moveTo(116, 12); t.lineTo(90, 12); t.quadraticCurveTo(94, 64, 116, 92);
    t.fill();
  }

  // Subtle recessed inner frame shadow around top & sides for 3D depth
  paint.fillStyle = 'rgba(8, 10, 16, 0.55)';
  paint.fillRect(12, 12, 104, 7);
  paint.fillRect(12, 12, 6, 104);
  ePaint.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ePaint.fillRect(12, 12, 104, 7);
  ePaint.fillRect(12, 12, 6, 104);

  if (ornament === 'star') {
    for (const t of [paint, ePaint]) {
      t.fillStyle = t === paint ? '#e8d8b0' : '#fffef2';
      t.beginPath();
      for (let p = 0; p < 10; p++) {
        const ang = (p / 10) * Math.PI * 2 - Math.PI * 0.5;
        const rad = p % 2 === 0 ? 22 : 9.2;
        const px = 64 + Math.cos(ang) * rad;
        const py = 46 + Math.sin(ang) * rad;
        if (p === 0) t.moveTo(px, py);
        else t.lineTo(px, py);
      }
      t.closePath();
      t.fill();
    }
  } else if (ornament === 'candles') {
    for (const t of [paint, ePaint]) {
      t.fillStyle = t === paint ? '#7e1c28' : '#28080c';
      t.beginPath();
      t.moveTo(30, 110);
      t.lineTo(64, 68);
      t.lineTo(98, 110);
      t.closePath();
      t.fill();
    }
    for (let k = -3; k <= 3; k++) {
      const cx = 64 + k * 9.5;
      const cy = 104 - (3 - Math.abs(k)) * 10;
      paint.fillStyle = '#f2ebdc';
      paint.fillRect(cx - 2.4, cy - 6, 4.8, 11);
      ePaint.fillStyle = '#fff5cc';
      ePaint.fillRect(cx - 2.2, cy - 6, 4.4, 11);
      ePaint.fillStyle = '#fffcb8';
      ePaint.beginPath();
      ePaint.arc(cx, cy - 10, 4.4, 0, Math.PI * 2);
      ePaint.fill();
    }
  } else if (ornament === 'tree') {
    for (const t of [paint, ePaint]) {
      t.fillStyle = t === paint ? '#144c3a' : '#082018';
      t.beginPath();
      t.moveTo(64, 24); t.lineTo(94, 108); t.lineTo(34, 108);
      t.closePath();
      t.fill();
    }
    const dotCols = ['#ffe880', '#ff4058', '#68f0ff'];
    for (let d = 0; d < 7; d++) {
      ePaint.fillStyle = dotCols[d % 3];
      ePaint.beginPath();
      ePaint.arc(64 + ((d % 3) - 1) * 11, 46 + d * 8, 3.6, 0, Math.PI * 2);
      ePaint.fill();
    }
  }

  // Painted white timber mullions & snow-covered exterior sill
  paint.fillStyle = '#f5f2e8';
  paint.fillRect(60, 12, 8, 104);
  paint.fillRect(12, 62, 104, 8);
  paint.fillStyle = '#ffffff';
  paint.fillRect(0, 114, 128, 14);
  ePaint.fillStyle = '#000000';
  ePaint.fillRect(60, 12, 8, 104);
  ePaint.fillRect(12, 62, 104, 8);
  ePaint.fillRect(0, 114, 128, 14);

  const windowTexture = new THREE.CanvasTexture(windowCanvas);
  windowTexture.colorSpace = THREE.SRGBColorSpace;
  const emissiveTexture = new THREE.CanvasTexture(emCanvas);
  emissiveTexture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: windowTexture,
    emissiveMap: emissiveTexture,
    emissive: new THREE.Color('#ffcf86'),
    emissiveIntensity: 1.0,
    roughness: 0.14,
    metalness: 0.35,
  });
}

const glass = createFestiveWindowMaterial('plain');
const glassStar = createFestiveWindowMaterial('star');
const glassCandles = createFestiveWindowMaterial('candles');
const glassTree = createFestiveWindowMaterial('tree');
const festiveWindowMats: THREE.MeshStandardMaterial[] = [
  glass,
  glassStar,
  glassCandles,
  glassTree,
  windowRound,
  windowArch,
];
const pane = new THREE.PlaneGeometry(1, 1);
const icicle = new THREE.ConeGeometry(1,1,5).rotateZ(Math.PI);
const icicleMaterial = new THREE.MeshStandardMaterial({color:'#c6e7f1',roughness:0.32,metalness:0.06});
const lantern = new THREE.MeshBasicMaterial({color:'#ffbe66', toneMapped: false});

function createBirchBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#f4f7fb');
  grad.addColorStop(0.76, '#e7edf3');
  grad.addColorStop(0.92, '#5c6066');
  grad.addColorStop(1, '#2b2d32');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 28; i++) {
    const y = (i * 19 + 7) % 108;
    const x = (i * 23) % 52;
    const w = 8 + (i % 5) * 4;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(34, 38, 44, 0.78)' : 'rgba(72, 76, 84, 0.52)';
    ctx.fillRect(x, y, w, i % 4 === 0 ? 3 : 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const birchBarkMat = new THREE.MeshStandardMaterial({
  color: '#f2f5f8',
  map: createBirchBarkTexture(),
  roughness: 0.86,
});
const birchCrownMat = new THREE.MeshStandardMaterial({
  color: '#8497a4',
  roughness: 0.90,
});

function buildBirchTrunkGeometry(): THREE.BufferGeometry {
  const main = new THREE.CylinderGeometry(0.055, 0.145, 4.9, 6, 1, true).translate(0, 2.45, 0);
  const limbA = new THREE.CylinderGeometry(0.025, 0.055, 2.2, 5, 1, true)
    .rotateZ(-0.42)
    .translate(0.42, 3.85, 0.08);
  const limbB = new THREE.CylinderGeometry(0.024, 0.052, 2.0, 5, 1, true)
    .rotateZ(0.38)
    .rotateY(0.9)
    .translate(-0.34, 3.65, -0.18);
  const limbC = new THREE.CylinderGeometry(0.022, 0.044, 1.65, 5, 1, true)
    .rotateX(0.36)
    .translate(0.06, 4.35, 0.28);
  const merged = mergeGeometries([main, limbA, limbB, limbC])!;
  main.dispose();
  limbA.dispose();
  limbB.dispose();
  limbC.dispose();
  return merged;
}

function buildBirchCrownGeometry(): THREE.BufferGeometry {
  const branches: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const branch = (base: THREE.Vector3, angle: number, length: number, radius: number, depth: number) => {
    const direction = new THREE.Vector3(Math.cos(angle), 0.62 + depth * 0.36, Math.sin(angle)).normalize();
    const limb = new THREE.CylinderGeometry(radius * 0.27, radius, length, 4, 1, true);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction));
    const middle = base.clone().addScaledVector(direction, length / 2);
    branches.push(limb.translate(middle.x, middle.y, middle.z));
    if (!depth) return;
    for (const sign of [-1, 1]) {
      const fork = base.clone().addScaledVector(direction, length * (0.82 + sign * 0.16));
      branch(fork, angle + sign * 0.87, length * 0.65, radius * 0.58, depth - 1);
    }
  };
  for (let i = 0; i < 13; i++) {
    branch(new THREE.Vector3(0, 2.6 + i * 0.18, 0), i * 2.4, 1.28 + 0.21 * Math.sin(i), 0.042, 3);
  }
  const merged = mergeGeometries(branches)!;
  branches.forEach(part => part.dispose());
  return merged;
}

const birchTrunkGeo = buildBirchTrunkGeometry();
const birchCrownGeo = buildBirchCrownGeometry();

const GLB_HOUSES_STORAGE_KEY = 'tesla-xmas-glb-houses';
const HOUSE_MODE_STORAGE_KEY = 'tesla-xmas-house-mode';

function simplifyModularFootprint(points: OsmPoint2D[]): OsmPoint2D[] {
  const deduped: OsmPoint2D[] = [];
  for (const pt of points) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) >= 0.35) {
      deduped.push({ x: pt.x, z: pt.z });
    }
  }
  while (
    deduped.length > 3 &&
    Math.hypot(deduped[0].x - deduped[deduped.length - 1].x, deduped[0].z - deduped[deduped.length - 1].z) < 0.35
  ) {
    deduped.pop();
  }
  if (deduped.length < 3) return [];

  let pts = deduped;
  // Pass 1: collapse tiny noisy OSM micro-jogs (< 0.75 m) while keeping shape >= 4 vertices
  if (pts.length > 4) {
    const pruned: OsmPoint2D[] = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pruned[pruned.length - 1];
      if (prev && pruned.length + (pts.length - i) > 4 && Math.hypot(pts[i].x - prev.x, pts[i].z - prev.z) < 0.75) {
        continue;
      }
      pruned.push(pts[i]);
    }
    while (
      pruned.length > 4 &&
      Math.hypot(pruned[0].x - pruned[pruned.length - 1].x, pruned[0].z - pruned[pruned.length - 1].z) < 0.75
    ) {
      pruned.pop();
    }
    pts = pruned;
  }

  // Pass 2: drop nearly collinear vertices (turn < ~10°)
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    const next: OsmPoint2D[] = [];
    for (let i = 0; i < pts.length; i++) {
      if (pts.length - (i - next.length) <= 3 && next.length + (pts.length - i) <= 3) {
        next.push(pts[i]);
        continue;
      }
      const prev = next.length > 0 ? next[next.length - 1] : pts[pts.length - 1];
      const cur = pts[i];
      const nxt = pts[(i + 1) % pts.length];
      const uX = cur.x - prev.x;
      const uZ = cur.z - prev.z;
      const vX = nxt.x - cur.x;
      const vZ = nxt.z - cur.z;
      const uLen = Math.hypot(uX, uZ);
      const vLen = Math.hypot(vX, vZ);
      if (uLen < 1e-4 || vLen < 1e-4) {
        changed = true;
        continue;
      }
      const cos = (uX * vX + uZ * vZ) / (uLen * vLen);
      if (cos > 0.985 && next.length + (pts.length - 1 - i) >= 3) {
        changed = true;
        continue;
      }
      next.push(cur);
    }
    pts = next;
  }

  let perimeter = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    perimeter += Math.hypot(b.x - a.x, b.z - a.z);
  }
  if (pts.length < 3 || perimeter < 6) return [];

  // Enforce CCW in (x, -z) so tangent (tx, tz) maps to local +X and outward normal (-tz, tx) maps to local +Z
  if (THREE.ShapeUtils.isClockWise(outline(pts).getPoints())) {
    pts = [...pts].reverse();
  }
  return pts;
}

function pointInPolygonXZ(x: number, z: number, ring: OsmPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function polygonSignedAreaXZ(ring: OsmPoint2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

function insetPolygonSafe(ring: OsmPoint2D[], targetDist: number): { inset: OsmPoint2D[]; dist: number } | null {
  const n = ring.length;
  if (n < 3) return null;
  const origArea = polygonSignedAreaXZ(ring);
  const candidates = [targetDist, targetDist * 0.65, targetDist * 0.4, 0.35].filter((d) => d >= 0.3);

  for (const dist of candidates) {
    const inset: OsmPoint2D[] = [];
    for (let i = 0; i < n; i++) {
      const prev = ring[(i - 1 + n) % n];
      const cur = ring[i];
      const next = ring[(i + 1) % n];
      const e1x = cur.x - prev.x, e1z = cur.z - prev.z;
      const e2x = next.x - cur.x, e2z = next.z - cur.z;
      const l1 = Math.hypot(e1x, e1z) || 1;
      const l2 = Math.hypot(e2x, e2z) || 1;
      // CCW in (x,-z): outward normal is (-ez, ex), so inward normal is (ez, -ex)
      const in1x = e1z / l1, in1z = -e1x / l1;
      const in2x = e2z / l2, in2z = -e2x / l2;
      const mx = in1x + in2x, mz = in1z + in2z;
      const mLenSq = mx * mx + mz * mz;
      if (mLenSq < 0.2) {
        inset.push({ x: cur.x + in1x * dist, z: cur.z + in1z * dist });
      } else {
        const invDot = Math.min(2.2, Math.max(0.85, 2 / mLenSq));
        inset.push({
          x: cur.x + mx * dist * invDot,
          z: cur.z + mz * dist * invDot,
        });
      }
    }

    let valid = inset.every((p) => pointInPolygonXZ(p.x, p.z, ring));
    if (valid) {
      for (let i = 0; i < n; i++) {
        const oa = ring[i], ob = ring[(i + 1) % n];
        const ia = inset[i], ib = inset[(i + 1) % n];
        if ((ob.x - oa.x) * (ib.x - ia.x) + (ob.z - oa.z) * (ib.z - ia.z) <= 0.05) {
          valid = false;
          break;
        }
      }
    }
    const newArea = polygonSignedAreaXZ(inset);
    if (valid && Math.sign(newArea) === Math.sign(origArea) && Math.abs(newArea) > Math.abs(origArea) * 0.08) {
      return { inset, dist };
    }
  }
  return null;
}

function buildModularHippedRoof(
  ring: OsmPoint2D[],
  roofBaseY: number,
  rise: number,
  targetInsetDist: number
): { geometry: THREE.BufferGeometry; usedDist: number; heightAt: (x: number, z: number) => number } | null {
  const safe = insetPolygonSafe(ring, targetInsetDist);
  if (!safe) return null;
  const { inset, dist } = safe;
  const outer = expandPolygon(ring, 0.44);
  if (outer.length !== ring.length || inset.length !== ring.length) return null;

  const verts: number[] = [];
  const n = ring.length;
  const topY = roofBaseY + rise;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const oA = outer[i], oB = outer[j];
    const iA = inset[i], iB = inset[j];
    verts.push(
      oA.x, roofBaseY, oA.z, oB.x, roofBaseY, oB.z, iB.x, topY, iB.z,
      oA.x, roofBaseY, oA.z, iB.x, topY, iB.z, iA.x, topY, iA.z
    );
  }

  const deckPts = outline(inset).getPoints();
  const deckTris = THREE.ShapeUtils.triangulateShape(deckPts, []);
  for (const tri of deckTris) {
    const pA = deckPts[tri[0]], pB = deckPts[tri[1]], pC = deckPts[tri[2]];
    verts.push(pA.x, topY, -pA.y, pB.x, topY, -pB.y, pC.x, topY, -pC.y);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();

  const heightAt = (x: number, z: number): number => {
    let minD = Infinity;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz || 1;
      const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / lenSq, 0, 1);
      const px = a.x + dx * t, pz = a.z + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < minD) minD = d;
    }
    return roofBaseY + rise * Math.min(1, minD / Math.max(0.35, dist));
  };

  return { geometry: geo, usedDist: dist, heightAt };
}

function pointToRingEdgeDistXZ(x: number, z: number, ring: OsmPoint2D[]): number {
  let minD = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / lenSq, 0, 1);
    const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
    if (d < minD) minD = d;
  }
  return minD;
}

interface FootprintShapeInfo {
  polyArea: number;
  obbW: number;
  obbD: number;
  fillRatio: number;
  aspect: number;
}

function analyzeFootprintShape(footprint: OsmPoint2D[]): FootprintShapeInfo {
  const n = footprint.length;
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const a = footprint[i];
    const b = footprint[(i + 1) % n];
    signedArea += a.x * b.z - b.x * a.z;
  }
  const polyArea = Math.abs(signedArea) * 0.5;

  let minObbArea = Infinity;
  let bestW = 0;
  let bestD = 0;
  for (let i = 0; i < n; i++) {
    const a = footprint[i];
    const b = footprint[(i + 1) % n];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez);
    if (len < 1e-4) continue;
    const ux = ex / len;
    const uz = ez / len;
    const vx = -uz;
    const vz = ux;
    let minU = Infinity, maxU = -Infinity;
    let minV = Infinity, maxV = -Infinity;
    for (let j = 0; j < n; j++) {
      const p = footprint[j];
      const u = p.x * ux + p.z * uz;
      const v = p.x * vx + p.z * vz;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const w = maxU - minU;
    const d = maxV - minV;
    const obbArea = w * d;
    if (obbArea < minObbArea) {
      minObbArea = obbArea;
      bestW = w;
      bestD = d;
    }
  }
  if (!Number.isFinite(minObbArea) || bestW <= 0 || bestD <= 0) {
    return { polyArea, obbW: 0, obbD: 0, fillRatio: 0, aspect: 99 };
  }
  const fillRatio = polyArea / Math.max(0.1, bestW * bestD);
  const aspect = Math.max(bestW, bestD) / Math.max(0.1, Math.min(bestW, bestD));
  return { polyArea, obbW: bestW, obbD: bestD, fillRatio, aspect };
}

// Two textured silhouettes, shared across tile generations. Alpha testing
// lets the sky, wishes and event sprites show through between the branches.
const spruceAtlas = new THREE.TextureLoader().load(spruceUrl);
spruceAtlas.colorSpace = THREE.SRGBColorSpace;
const spruceMaterial = new THREE.MeshBasicMaterial({
  map: spruceAtlas, alphaTest: 0.39, side: THREE.DoubleSide, color: 0x96b6dc,
});
const branches = spruceBoughs();
const branchMat = new THREE.MeshBasicMaterial({
  map: spruceAtlas, alphaTest: .38, vertexColors: true, side: THREE.DoubleSide,
});
const sprucePlanes = [0, 1].map(column => {
  const geo = new THREE.PlaneGeometry();
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + column) / 2);
  return geo;
});

function expandPolygon(points: OsmPoint2D[], amount: number): OsmPoint2D[] {
  if (points.length < 3 || amount <= 0) return points;
  const shape = outline(points);
  const winding = THREE.ShapeUtils.isClockWise(shape.getPoints()) ? 1 : -1;
  const expanded: OsmPoint2D[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const e1x = cur.x - prev.x, e1z = cur.z - prev.z;
    const e2x = next.x - cur.x, e2z = next.z - cur.z;
    const l1 = Math.hypot(e1x, e1z) || 1;
    const l2 = Math.hypot(e2x, e2z) || 1;
    const n1x = (winding * e1z) / l1, n1z = (-winding * e1x) / l1;
    const n2x = (winding * e2z) / l2, n2z = (-winding * e2x) / l2;
    const mx = n1x + n2x, mz = n1z + n2z;
    const mLen = Math.hypot(mx, mz);
    if (mLen < 0.25) {
      expanded.push({ x: cur.x + n1x * amount, z: cur.z + n1z * amount });
    } else {
      const invDot = Math.min(1.5, Math.max(0.85, 2 / (mLen * mLen)));
      expanded.push({
        x: cur.x + mx * amount * invDot,
        z: cur.z + mz * amount * invDot,
      });
    }
  }
  const origArea = THREE.ShapeUtils.area(shape.getPoints());
  const expShape = outline(expanded);
  const expArea = THREE.ShapeUtils.area(expShape.getPoints());
  if (Math.sign(origArea) !== Math.sign(expArea) || Math.abs(expArea) < Math.abs(origArea)) {
    return points;
  }
  return expanded;
}

function outline(points: OsmPoint2D[]): THREE.Shape {
  return new THREE.Shape(points.map(p => new THREE.Vector2(p.x, -p.z)));
}

function roofGeometry(shape: THREE.Shape, profile: ReturnType<typeof roofProjection>): {snowCap: THREE.BufferGeometry; gables: THREE.BufferGeometry} {
  const points = shape.getPoints();
  const axis = (p: THREE.Vector2) => profile.widthAt({x:p.x,z:-p.y});
  let vertices: number[] = [];
  const add = (p: THREE.Vector2, y = profile.yAt(axis(p))) => vertices.push(p.x,y,-p.y);
  function clip(polygon: THREE.Vector2[], boundary: number, side: number): THREE.Vector2[] {
    return polygon.flatMap((a,i) => {
      const b = polygon[(i+1)%polygon.length];
      const ap = axis(a)-boundary, bp = axis(b)-boundary;
      const inside = ap*side >= 0;
      const crosses = ap*bp < 0;
      return [...(inside ? [a] : []), ...(crosses ? [a.clone().lerp(b,ap/(ap-bp))] : [])];
    });
  }
  for (const face of THREE.ShapeUtils.triangulateShape(points,[])) {
    const triangle = face.map(i => points[i]);
    for (let section = 1; section < profile.sections.length; section++) {
      const polygon = clip(clip(triangle,profile.sections[section-1],1),profile.sections[section],-1);
      for (let i = 1; i < polygon.length-1; i++) {
        add(polygon[0]); add(polygon[i]); add(polygon[i+1]);
      }
    }
  }
  const cap = vertices;
  vertices = [];
  const clockwise = THREE.ShapeUtils.isClockWise(points);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i+1)%points.length];
    const distance = axis(b)-axis(a);
    const stops = profile.sections.map(p => (p-axis(a))/distance).filter(t => t > 0 && t < 1).sort((x,y) => x-y);
    const edge = [a,...stops.map(t => a.clone().lerp(b,t)),b];
    // Outward winding for the vertical gables in X/Z coordinates.
    if (clockwise) edge.reverse();
    for (let j = 1; j < edge.length; j++) {
      const from = edge[j-1], to = edge[j];
      add(from,0); add(to,0); add(to);
      add(from,0); add(to); add(from);
    }
  }
  function build(positions: number[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.computeVertexNormals();
    return geometry;
  }
  return {snowCap:build(cap),gables:build(vertices)};
}

const cyberStringPalette = ['#5cf2ff', '#ff5cc8', '#ffe49e', '#74ffca', '#b88aff'];
const showStringPalette = ['#ff2442', '#ffd84d', '#24ff9c', '#4de8ff', '#ff5ce8'];
const workColor = new THREE.Color();
const lampOrbBaseColor = new THREE.Color('#ffd98a');
const lanternBaseColor = new THREE.Color('#ffbe66');
const windowEmissiveClassic = new THREE.Color('#ffcf86');
const windowEmissiveCyber = new THREE.Color('#ffd4a8');
const activeSuperchargerMaps = new Map<ChristmasMap, SuperchargerPlazaHandle[]>();

export function updateChristmasMapAtmosphere(
  time: number,
  daylight: number,
  vehiclePos: THREE.Vector3,
  heading: number,
  braking: number,
  headlight: number,
  theme: HolidayThemeId,
  beat: number,
  lightShow = 0
): void {
  updateWinterRoad(asphalt, time, daylight, vehiclePos, heading, braking, headlight, theme, beat);
  updateWinterGround(verge, time, daylight, vehiclePos, heading, headlight, theme);
  updateWinterGround(bankSnow, time, daylight, vehiclePos, heading, headlight, theme);
  updateWinterGround(powder, time, daylight, vehiclePos, heading, headlight, theme);

  const nightFactor = Math.max(0.06, 1 - daylight * 0.90);
  const windowEmissive = theme === 'cyber2099' ? windowEmissiveCyber : windowEmissiveClassic;
  const windowIntensity = (0.07 + nightFactor * 1.15) * (1 + beat * 0.14 + lightShow * 0.32);
  for (const wMat of festiveWindowMats) {
    wMat.emissive.copy(windowEmissive);
    wMat.emissiveIntensity = windowIntensity;
  }
  gigaSkylightMat.emissive.set(theme === 'cyber2099' ? '#1ec4dc' : '#3578b8');
  gigaSkylightMat.emissiveIntensity = (0.06 + nightFactor * 0.26) * (1 + beat * 0.12 + lightShow * 0.28);

  festiveBulbs.uniforms.night.value = nightFactor;
  lightPool.opacity = 0.035 + nightFactor * 0.50;
  const orbScale = 0.38 + nightFactor * 0.68 + lightShow * 0.25;
  lampOrbMat.color.copy(lampOrbBaseColor).multiplyScalar(orbScale);
  lantern.color.copy(lanternBaseColor).multiplyScalar(orbScale);

  const palette = lightShow > 0.05 ? showStringPalette : theme === 'cyber2099' ? cyberStringPalette : lightStringPalette;
  const shiftIdx = lightShow > 0.05 ? Math.floor(time * 5.5) : 0;
  const stringDayScale = 0.30 + nightFactor * 0.78;
  for (let i = 0; i < lightStrings.length; i++) {
    workColor.set(palette[(i + shiftIdx) % palette.length]);
    if (lightShow <= 0.05 && theme === 'nordic' && i === 1) workColor.set('#7fd8ff');
    const showPulse = lightShow > 0.01 ? lightShow * (0.8 + 0.9 * Math.sin(time * 14 + i * 1.4)) : 0;
    workColor.multiplyScalar(Math.max(0.28, stringDayScale * (1 + beat * 0.28) + showPulse));
    lightStrings[i].color.copy(workColor);
  }

  for (const plazas of activeSuperchargerMaps.values()) {
    for (const plaza of plazas) {
      plaza.update(time, lightShow, daylight);
    }
  }
  updateModularKitAtmosphere(nightFactor, beat, lightShow, theme);
}

export interface ChristmasBuildingTarget {
  id: string;
  x: number;
  roofY: number;
  z: number;
  isChurch: boolean;
}

export interface ChristmasMapData {
  snapshot?: OsmMapSnapshot;
  clearance?: ReturnType<typeof mapClearance>;
  churches: { x: number; z: number; name: string | null }[];
  lakes: { x: number; z: number; radius: number }[];
  woodlands: OsmPoint2D[];
  elevation?: (x: number, z: number) => number;
}

const subMidCache = new Map<number, number>();
const subVertsX: number[] = [];
const subVertsY: number[] = [];
const subVertsZ: number[] = [];
const subUvsU: number[] = [];
const subUvsV: number[] = [];
let subTrisA: number[] = [];
let subTrisB: number[] = [];

function subdivideForElevation(geometry: THREE.BufferGeometry, maxEdgeM = 16): THREE.BufferGeometry {
  const posAttr = geometry.attributes.position;
  if (!posAttr || posAttr.count < 3) return geometry;
  const uvAttr = geometry.attributes.uv;
  const indexAttr = geometry.index;

  const vertsX = subVertsX;
  const vertsY = subVertsY;
  const vertsZ = subVertsZ;
  vertsX.length = posAttr.count;
  vertsY.length = posAttr.count;
  vertsZ.length = posAttr.count;
  const uvsU = uvAttr ? subUvsU : null;
  const uvsV = uvAttr ? subUvsV : null;
  if (uvsU && uvsV) {
    uvsU.length = posAttr.count;
    uvsV.length = posAttr.count;
  }
  for (let i = 0; i < posAttr.count; i++) {
    vertsX[i] = posAttr.getX(i);
    vertsY[i] = posAttr.getY(i);
    vertsZ[i] = posAttr.getZ(i);
    if (uvAttr && uvsU && uvsV) {
      uvsU[i] = uvAttr.getX(i);
      uvsV[i] = uvAttr.getY(i);
    }
  }

  let tris = subTrisA;
  let nextTris = subTrisB;
  if (indexAttr) {
    tris.length = indexAttr.count;
    for (let i = 0; i < indexAttr.count; i++) tris[i] = indexAttr.getX(i);
  } else {
    tris.length = posAttr.count;
    for (let i = 0; i < posAttr.count; i++) tris[i] = i;
  }

  const maxEdgeSq = maxEdgeM * maxEdgeM;
  const MAX_PASSES = 4;
  const MAX_TRIS = 4096;
  const HARD_TRI_LIMIT = 8192;
  let subdivided = false;

  const edgeLenSq = (a: number, b: number): number => {
    const dx = vertsX[b] - vertsX[a];
    const dz = vertsZ[b] - vertsZ[a];
    return dx * dx + dz * dz;
  };

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    if (tris.length / 3 >= MAX_TRIS) break;
    subMidCache.clear();
    const getMid = (a: number, b: number): number => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const k = lo * 1048576 + hi;
      const cached = subMidCache.get(k);
      if (cached !== undefined) return cached;
      const idx = vertsX.length;
      vertsX.push((vertsX[a] + vertsX[b]) * 0.5);
      vertsY.push((vertsY[a] + vertsY[b]) * 0.5);
      vertsZ.push((vertsZ[a] + vertsZ[b]) * 0.5);
      if (uvsU && uvsV) {
        uvsU.push((uvsU[a] + uvsU[b]) * 0.5);
        uvsV.push((uvsV[a] + uvsV[b]) * 0.5);
      }
      subMidCache.set(k, idx);
      return idx;
    };

    nextTris.length = 0;
    let anySplit = false;

    for (let i = 0; i < tris.length; i += 3) {
      const v0 = tris[i];
      const v1 = tris[i + 1];
      const v2 = tris[i + 2];

      const s01 = edgeLenSq(v0, v1) > maxEdgeSq;
      const s12 = edgeLenSq(v1, v2) > maxEdgeSq;
      const s20 = edgeLenSq(v2, v0) > maxEdgeSq;
      const splitCount = (s01 ? 1 : 0) + (s12 ? 1 : 0) + (s20 ? 1 : 0);

      if (splitCount === 0 || (nextTris.length + (tris.length - i)) / 3 >= HARD_TRI_LIMIT) {
        nextTris.push(v0, v1, v2);
        continue;
      }

      anySplit = true;
      subdivided = true;

      if (splitCount === 3) {
        const m01 = getMid(v0, v1);
        const m12 = getMid(v1, v2);
        const m20 = getMid(v2, v0);
        nextTris.push(
          v0, m01, m20,
          m01, v1, m12,
          m20, m12, v2,
          m01, m12, m20
        );
      } else if (splitCount === 1) {
        let a = v0, b = v1, c = v2;
        if (s12) { a = v1; b = v2; c = v0; }
        else if (s20) { a = v2; b = v0; c = v1; }
        const mab = getMid(a, b);
        nextTris.push(a, mab, c, mab, b, c);
      } else {
        let a = v0, b = v1, c = v2;
        if (!s01) { a = v1; b = v2; c = v0; }
        else if (!s12) { a = v2; b = v0; c = v1; }
        const mab = getMid(a, b);
        const mbc = getMid(b, c);
        nextTris.push(mab, b, mbc);
        if (edgeLenSq(a, mbc) <= edgeLenSq(mab, c)) {
          nextTris.push(a, mab, mbc, a, mbc, c);
        } else {
          nextTris.push(a, mab, c, mab, mbc, c);
        }
      }
    }

    const tmp = tris;
    tris = nextTris;
    nextTris = tmp;
    if (!anySplit) break;
  }
  subTrisA = tris;
  subTrisB = nextTris;

  if (!subdivided) return geometry;

  const positions = new Float32Array(vertsX.length * 3);
  for (let i = 0; i < vertsX.length; i++) {
    positions[i * 3] = vertsX[i];
    positions[i * 3 + 1] = vertsY[i];
    positions[i * 3 + 2] = vertsZ[i];
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (uvsU && uvsV) {
    const uvs = new Float32Array(vertsX.length * 2);
    for (let i = 0; i < vertsX.length; i++) {
      uvs[i * 2] = uvsU[i];
      uvs[i * 2 + 1] = uvsV[i];
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  geometry.deleteAttribute('normal');
  geometry.setIndex(tris.slice());
  geometry.computeVertexNormals();
  return geometry;
}

function drapeElevation(geometry: THREE.BufferGeometry, offset: number, elevation?: (x: number, z: number) => number): void {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, (elevation?.(x, z) ?? 0) + offset);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

interface ResourceBag {
  geometries: THREE.BufferGeometry[];
  instances: THREE.InstancedMesh[];
  dynamicAssets: Array<{ geometry?: THREE.BufferGeometry; material: THREE.Material; texture?: THREE.Texture }>;
  superchargers: SuperchargerPlazaHandle[];
}

function createResourceBag(): ResourceBag {
  return { geometries: [], instances: [], dynamicAssets: [], superchargers: [] };
}

function disposeResourceBag(bag: ResourceBag): void {
  bag.geometries.forEach(g => g.dispose());
  bag.instances.forEach(mesh => mesh.dispose());
  for (const asset of bag.dynamicAssets) {
    asset.geometry?.dispose();
    asset.texture?.dispose();
    asset.material.dispose();
  }
  for (const plaza of bag.superchargers) {
    plaza.dispose();
  }
  bag.geometries = [];
  bag.instances = [];
  bag.dynamicAssets = [];
  bag.superchargers = [];
}

export interface GigaFacadeSlot {
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  yaw: number;
  width: number;
  height: number;
  isMainFace: boolean;
}

interface CrossingEntry {
  name: string;
  distance: number;
  roadDx: number;
  roadDz: number;
  branchDx: number;
  branchDz: number;
  isCross: boolean;
}

interface RoadSeg {
  road: OsmRoadRibbon;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dx: number;
  dz: number;
  len: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  widthM: number;
}

interface SignalLensEntry {
  matrix: THREE.Matrix4;
  role: 'red' | 'amber' | 'green';
  phase: number;
}

interface DetailBucket {
  matrices: THREE.Matrix4[];
  colors?: string[];
}

interface ModularBatchBuffer {
  pos: number[];
  norm: number[];
}

interface MapBuildJob {
  skyline: ReturnType<typeof skyline>;
  snowLight: SnowLight;
  key: string;
  snapshot: OsmMapSnapshot;
  elevation?: (x: number, z: number) => number;
  group: THREE.Group;
  resources: ResourceBag;
  phase: 0 | 1 | 2 | 3 | 4;
  phase0Step: number;
  phase0WaterIdx: number;
  phase0WoodIdx: number;
  junctions: ReturnType<typeof roadJunctions>;
  clearance?: ReturnType<typeof mapClearance>;
  roadSegs: RoadSeg[];
  crossings: Map<OsmRoadRibbon, CrossingEntry[]>;
  churches: ChristmasMapData['churches'];
  lakes: ChristmasMapData['lakes'];
  woodlands: OsmPoint2D[];
  yards: Array<{ x: number; z: number; yaw: number; index: number }>;
  treetops: THREE.Vector3[];
  roadLights: THREE.Vector3[];
  lanterns: THREE.Vector3[];
  vents: THREE.Vector3[];
  buildingTargets: ChristmasBuildingTarget[];
  signalLensEntries: SignalLensEntry[];
  signalLenses?: THREE.InstancedMesh;
  details: Map<THREE.Material, DetailBucket>;
  batches: Map<THREE.Material, THREE.BufferGeometry[]>;
  modularBatches: Map<THREE.Material, ModularBatchBuffer>;
  shops: Map<number, THREE.Matrix4[]>;
  walks: Walk[];
  paths: Promenade[];
  doors: {door:OsmPoint2D;street:OsmPoint2D;id:number}[];
  pathPlanner?: Generator<void>;
  lamps: {x:number; z:number; yaw:number}[];
  glbPlacements: Map<string, GlbHousePlacement[]>;
  buildingIndex: number;
  gigaCount: number;
  heroHouseCount: number;
  facadeVerticesLeft: number;
  greenhouseCount: number;
  phase2Step: number;
  batchKeys?: THREE.Material[];
  batchMergeIdx: number;
  modularBatchKeys?: THREE.Material[];
  modularBatchIdx: number;
  phase3Step: number;
  phase3ChargerPois?: OsmMapSnapshot['pois'];
  phase3PoiIdx: number;
  phase3Planted?: OsmPoint2D[];
  phase3PlazaSpots?: OsmPoint2D[];
  phase3Birches?: OsmPoint2D[];
  phase4Step: number;
  detailKeys?: THREE.Material[];
  detailIdx: number;
  phase4GlbEntries?: Array<[string, GlbHousePlacement[]]>;
  phase4GlbIdx: number;
  superchargers: SuperchargerPlazaHandle[];
  superchargerSpots: Array<{ x: number; z: number; radius: number }>;
  gigaFacadeSlots: GigaFacadeSlot[];
}

const detailTransform = new THREE.Object3D();
const batchTintColor = new THREE.Color();
const sigGreenOn = new THREE.Color(0x38f28c);
const sigGreenOff = new THREE.Color(0x0a2e1a);
const sigAmberOn = new THREE.Color(0xffb838);
const sigAmberOff = new THREE.Color(0x332008);
const sigRedOn = new THREE.Color(0xff3b52);
const sigRedOff = new THREE.Color(0x320c13);

const EMPTY_GIGA_SLOTS: GigaFacadeSlot[] = [];

export class ChristmasMap {
  readonly group = new THREE.Group();
  private readonly street = new WinterStreet();
  readonly villageLights = new VillageLights();
  readonly mapData: ChristmasMapData = { churches: [], lakes: [], woodlands: [] };
  private activeContent = new THREE.Group();
  private activeResources: ResourceBag = createResourceBag();
  private retiringResources: ResourceBag = createResourceBag();
  private pendingJob: MapBuildJob | null = null;
  private readonly celebrationGroup = new THREE.Group();
  private readonly animCenter = new THREE.Vector3();
  private celebrationNodes: Array<{ star: THREE.Mesh; halo: THREE.Sprite; baseY: number; phase: number }> = [];
  private celebrated = new Set<string>();
  private buildingTargets: ChristmasBuildingTarget[] = [];
  private readonly roofHeights = new Map<string, number>();
  private buildKey?: string;
  private buildHouseMode?: HouseModelMode;
  private crossings = new Map<OsmRoadRibbon, CrossingEntry[]>();
  private signalLenses?: THREE.InstancedMesh;
  private signalLensMeta: Array<{ role: 'red' | 'amber' | 'green'; phase: number }> = [];
  private signalLensStates: Int8Array = new Int8Array(0);
  private gigaFacadeSlots: GigaFacadeSlot[] = [];
  private readonly gigaSlotPool: GigaFacadeSlot[] = [];
  private readonly gigaSlotOut: GigaFacadeSlot[] = [];
  private houseMode: HouseModelMode = (() => {
    try {
      if (typeof localStorage === 'undefined') return 'all_new';
      const saved = localStorage.getItem(HOUSE_MODE_STORAGE_KEY);
      if (saved === 'all_new' || saved === 'compact_glb' || saved === 'classic') return saved;
      if (localStorage.getItem(GLB_HOUSES_STORAGE_KEY) === '0') return 'classic';
      return 'all_new';
    } catch {
      return 'all_new';
    }
  })();

  constructor() {
    if (this.houseMode !== 'classic') {
      preloadHouseGlbs();
    }
    if (this.houseMode === 'all_new') {
      preloadModularKit();
    }
    this.activeContent.add(this.celebrationGroup);
    this.group.add(this.activeContent, this.villageLights.group);
  }

  getHouseMode(): HouseModelMode {
    return this.houseMode;
  }

  setHouseMode(mode: HouseModelMode): void {
    this.houseMode = mode;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(HOUSE_MODE_STORAGE_KEY, mode);
        localStorage.setItem(GLB_HOUSES_STORAGE_KEY, mode === 'classic' ? '0' : '1');
      }
    } catch {
      // Ignore storage errors in restricted browser contexts
    }
    if (mode !== 'classic') {
      preloadHouseGlbs();
    }
    if (mode === 'all_new') {
      preloadModularKit();
    }
  }

  shiftActiveContent(offset: THREE.Vector3): void {
    this.activeContent.position.add(offset);
    snowField.shift.value.set(this.activeContent.position.x,this.activeContent.position.z);
    this.villageLights.group.position.add(offset);
  }

  private retireResourceBag(bag: ResourceBag): void {
    const r = this.retiringResources;
    for (let i = 0; i < bag.geometries.length; i++) r.geometries.push(bag.geometries[i]);
    for (let i = 0; i < bag.instances.length; i++) r.instances.push(bag.instances[i]);
    for (let i = 0; i < bag.dynamicAssets.length; i++) r.dynamicAssets.push(bag.dynamicAssets[i]);
    for (let i = 0; i < bag.superchargers.length; i++) r.superchargers.push(bag.superchargers[i]);
    bag.geometries = [];
    bag.instances = [];
    bag.dynamicAssets = [];
    bag.superchargers = [];
  }

  private stepRetiringDisposal(maxItems = 4): void {
    const r = this.retiringResources;
    let ops = 0;
    while (ops < maxItems && r.geometries.length > 0) {
      r.geometries.pop()!.dispose();
      ops++;
    }
    while (ops < maxItems && r.instances.length > 0) {
      r.instances.pop()!.dispose();
      ops++;
    }
    while (ops < maxItems && r.dynamicAssets.length > 0) {
      const asset = r.dynamicAssets.pop()!;
      asset.geometry?.dispose();
      asset.texture?.dispose();
      asset.material.dispose();
      ops++;
    }
    if (ops < maxItems && r.superchargers.length > 0) {
      r.superchargers.pop()!.dispose();
    }
  }

  private flushRetiringResources(): void {
    disposeResourceBag(this.retiringResources);
  }

  animate(time: number, center: THREE.Vector3, passing: boolean): void {
    this.animCenter.copy(center).sub(this.activeContent.position);
    this.street.update(time, this.animCenter);
    festiveBulbs.uniforms.center.value.copy(this.animCenter);
    festiveBulbs.uniforms.clock.value = time;
    festiveBulbs.uniforms.magic.value = passing ? 1 : 0;
    updateHouseLod(this.activeContent, this.animCenter);
    roadLanterns.update(this.animCenter, this.activeContent.position);
    this.villageLights.update(time, this.animCenter, passing);
    for (let i = 0; i < this.celebrationNodes.length; i++) {
      const node = this.celebrationNodes[i];
      node.star.rotation.y = time * 2.2 + node.phase;
      node.star.position.y = node.baseY + Math.sin(time * 3.4 + node.phase) * 0.16;
      node.halo.material.opacity = 0.62 + 0.18 * Math.sin(time * 4.0 + node.phase);
    }
    if (this.signalLenses && this.signalLensMeta.length) {
      let colorDirty = false;
      for (let i = 0; i < this.signalLensMeta.length; i++) {
        const meta = this.signalLensMeta[i];
        const cyc = (time + meta.phase) % 12;
        if (meta.role === 'green') {
          const on = cyc < 5.5 ? 1 : 0;
          if (this.signalLensStates[i] !== on) {
            this.signalLensStates[i] = on;
            this.signalLenses.setColorAt(i, on ? sigGreenOn : sigGreenOff);
            colorDirty = true;
          }
        } else if (meta.role === 'amber') {
          const on = cyc >= 5.5 && cyc < 7.0 ? 1 : 0;
          if (this.signalLensStates[i] !== on) {
            this.signalLensStates[i] = on;
            this.signalLenses.setColorAt(i, on ? sigAmberOn : sigAmberOff);
            colorDirty = true;
          }
        } else {
          const on = cyc >= 7.0 ? 1 : 0;
          if (this.signalLensStates[i] !== on) {
            this.signalLensStates[i] = on;
            this.signalLenses.setColorAt(i, on ? sigRedOn : sigRedOff);
            colorDirty = true;
          }
        }
      }
      if (colorDirty && this.signalLenses.instanceColor) this.signalLenses.instanceColor.needsUpdate = true;
    }
  }

  celebrateBuilding(id: string, x: number, roofY: number, z: number): boolean {
    const firstTime = !this.celebrated.has(id);
    if (!firstTime) return false;
    this.celebrated.add(id);
    this.spawnCelebrationStar(x - this.activeContent.position.x, roofY, z - this.activeContent.position.z);
    return true;
  }

  private spawnCelebrationStar(x: number, roofY: number, z: number): void {
    const star = new THREE.Mesh(starGeometry, starGold);
    star.scale.setScalar(0.68);
    star.position.set(x, roofY + 0.9, z);
    const haloMat = new THREE.SpriteMaterial({
      map: getSoftGlowTexture(),
      color: '#ffe07d',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(6.4, 6.4, 1);
    halo.position.set(x, roofY + 0.65, z);
    this.celebrationGroup.add(star, halo);
    this.activeResources.dynamicAssets.push({ material: haloMat });
    this.celebrationNodes.push({ star, halo, baseY: roofY + 0.9, phase: x * 0.37 + z * 0.21 });
  }

  // DOM labels have no depth buffer. Test the sightline against the active
  // OSM footprints, accounting for the previous tile during a GPS rebase.
  blocksFlight(eye: THREE.Vector3, plane: THREE.Vector3, centerHeight: number): boolean {
    const buildings = this.mapData.snapshot?.buildings;
    if (!buildings) return false;
    const x = eye.x - this.activeContent.position.x, z = eye.z - this.activeContent.position.z;
    const dx = plane.x - eye.x, dz = plane.z - eye.z;
    const dy = plane.y + centerHeight - eye.y;
    for (const b of buildings) {
      const roof = this.roofHeights.get(b.id);
      if (roof === undefined || roof <= eye.y) continue;
      const end = Math.min(1, (roof - eye.y) / dy);
      const reach = Math.abs(dx * end) + b.widthM;
      if (Math.abs(b.centerX - x) > reach || Math.abs(b.centerZ - z) > Math.abs(dz * end) + b.depthM) continue;
      const ring = b.footprint;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length];
        const ex = c.x - a.x, ez = c.z - a.z;
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-6) continue;
        const t = ((a.x - x) * ez - (a.z - z) * ex) / det;
        if (t <= 0 || t >= end) continue;
        const u = ((a.x - x) * dz - (a.z - z) * dx) / det;
        if (u >= 0 && u <= 1) return true;
      }
    }
    return false;
  }

  getGiftTargets(center: OsmPoint2D, heading: number, preferSide?: -1 | 1): ChristmasBuildingTarget[] {
    const east = Math.sin(heading), north = Math.cos(heading);
    const ox = this.activeContent.position.x, oz = this.activeContent.position.z;
    const scored: Array<{ target: ChristmasBuildingTarget; dist: number; sideMatch: boolean }> = [];
    for (const target of this.buildingTargets) {
      const wx = target.x + ox, wz = target.z + oz;
      const dx = wx - center.x, dz = wz - center.z;
      const ahead = dx * east - dz * north;
      const dist = Math.hypot(dx, dz);
      if (ahead < 6 || dist > 92) continue;
      const lateral = dx * north + dz * east;
      const sideMatch = preferSide === undefined || (preferSide < 0 ? lateral <= 2 : lateral >= -2);
      scored.push({ target: { ...target, x: wx, z: wz }, dist, sideMatch });
    }
    scored.sort((a, b) => {
      if (a.sideMatch !== b.sideMatch) return a.sideMatch ? -1 : 1;
      const aLit = this.celebrated.has(a.target.id) ? 1 : 0;
      const bLit = this.celebrated.has(b.target.id) ? 1 : 0;
      if (aLit !== bLit) return aLit - bLit;
      return a.dist - b.dist;
    });
    return scored.map(entry => entry.target);
  }

  getGigaFacadeSlots(center: OsmPoint2D, maxDist = 200): GigaFacadeSlot[] {
    if (this.gigaFacadeSlots.length === 0) return EMPTY_GIGA_SLOTS;
    const ox = this.activeContent.position.x;
    const oz = this.activeContent.position.z;
    const out = this.gigaSlotOut;
    out.length = 0;
    let poolIdx = 0;
    for (let i = 0; i < this.gigaFacadeSlots.length; i++) {
      const slot = this.gigaFacadeSlots[i];
      const wx = slot.x + ox;
      const wz = slot.z + oz;
      if (Math.hypot(wx - center.x, wz - center.z) <= maxDist) {
        let entry = this.gigaSlotPool[poolIdx];
        if (!entry) {
          entry = { ...slot, x: wx, z: wz };
          this.gigaSlotPool[poolIdx] = entry;
        } else {
          entry.id = slot.id;
          entry.x = wx;
          entry.y = slot.y;
          entry.z = wz;
          entry.nx = slot.nx;
          entry.nz = slot.nz;
          entry.yaw = slot.yaw;
          entry.width = slot.width;
          entry.height = slot.height;
          entry.isMainFace = slot.isMainFace;
        }
        out.push(entry);
        poolIdx++;
      }
    }
    return out;
  }

  private addJobSurface(job: MapBuildJob, geometry: THREE.BufferGeometry, material: THREE.Material, height = 0, castShadow = false): void {
    job.resources.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = height;
    mesh.receiveShadow = true;
    mesh.castShadow = castShadow;
    job.group.add(mesh);
  }

  private discardPendingJob(immediate = false): void {
    const job = this.pendingJob;
    if (!job) return;
    job.skyline.mesh.removeFromParent();
    if (immediate) {
      disposeResourceBag(job.resources);
    } else {
      this.retireResourceBag(job.resources);
    }
    for (const parts of job.batches.values()) {
      parts.forEach(part => part.dispose());
    }
    job.batches.clear();
    job.modularBatches.clear();
    job.group.traverse((obj) => {
      obj.userData = { ...obj.userData, disposed: true };
    });
    job.group.clear();
    this.pendingJob = null;
  }

  dispose(): void {
    activeSuperchargerMaps.delete(this);
    this.discardPendingJob(true);
    this.flushRetiringResources();
    disposeResourceBag(this.activeResources);
    this.celebrationNodes = [];
    this.signalLenses = undefined;
    this.signalLensMeta = [];
    this.signalLensStates = new Int8Array(0);
    this.celebrationGroup.clear();
    this.activeContent.userData.disposed = true;
    this.villageLights.dispose();
    this.street.dispose();
    snowField.atlas.value.dispose();
    this.activeContent.clear();
    this.group.clear();
  }

  private jobAddGlbHouse(job: MapBuildJob, placement: GlbHousePlacement): void {
    let list = job.glbPlacements.get(placement.file);
    if (!list) {
      list = [];
      job.glbPlacements.set(placement.file, list);
    }
    const ready = job.skyline.waitFor(job.snapshot.buildings[job.buildingIndex - 1].id);
    const mounted = placement.onMounted;
    placement.onMounted = height => { mounted?.(height); ready(); };
    list.push(placement);
  }

  private jobAddDetail(
    job: MapBuildJob,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    yaw: number,
    width: number,
    height: number,
    depth = 1,
    tilt = 0,
    base?: number,
    color?: string
  ): void {
    if (material === lightPool)
      job.snowLight.stamp(x,z,Math.min(11,width*.81),Math.min(11,height*.85),yaw,.51,0);
    const gy = base ?? (job.elevation?.(x, z) ?? 0);
    detailTransform.position.set(x, y + gy, z);
    detailTransform.rotation.set(0, yaw, tilt, 'YXZ');
    if (material === footprint || material === lightPool || material === aoShadowMat || material === zebraMat) detailTransform.scale.set(width, 1, height);
    else detailTransform.scale.set(width, height, depth);
    detailTransform.updateMatrix();
    let bucket = job.details.get(material);
    if (!bucket) {
      bucket = { matrices: [] };
      job.details.set(material, bucket);
    }
    if (color !== undefined) {
      if (!bucket.colors) {
        bucket.colors = new Array(bucket.matrices.length).fill('#ffffff');
      }
      bucket.colors.push(color);
    } else if (bucket.colors) {
      bucket.colors.push('#ffffff');
    }
    // Match the local terrain tangent once per decal, avoiding hard clipping on slopes.
    if (job.elevation && (material === footprint || material === lightPool || material === aoShadowMat)) {
      const m = detailTransform.matrix.elements;
      const ex = (job.elevation(x+1,z)-job.elevation(x-1,z))*.5;
      const ez = (job.elevation(x,z+1)-job.elevation(x,z-1))*.5;
      m[1] = ex*m[0] + ez*m[2];
      m[9] = ex*m[8] + ez*m[10];
    }
    bucket.matrices.push(detailTransform.matrix.clone());
  }

  private jobBatchGeometry(job: MapBuildJob, geometry: THREE.BufferGeometry, material: THREE.Material, tintHex?: string): void {
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const count = position.count;
    const uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      uv[i * 2] = Math.abs(normal.getX(i)) > 0.65 ? z * 0.48 : x * 0.48;
      uv[i * 2 + 1] = Math.abs(normal.getY(i)) > 0.55 ? z * 0.48 : y * 0.48;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (tintHex !== undefined) {
      batchTintColor.set(tintHex);
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = batchTintColor.r;
        colors[i * 3 + 1] = batchTintColor.g;
        colors[i * 3 + 2] = batchTintColor.b;
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    let geometries = job.batches.get(material);
    if (!geometries) {
      geometries = [];
      job.batches.set(material, geometries);
    }
    geometries.push(geometry);
  }

  private getModularBatch(job: MapBuildJob, material: THREE.Material): ModularBatchBuffer {
    let bucket = job.modularBatches.get(material);
    if (!bucket) {
      bucket = { pos: [], norm: [] };
      job.modularBatches.set(material, bucket);
    }
    return bucket;
  }

  private jobAppendRawModularGeometry(job: MapBuildJob, geometry: THREE.BufferGeometry, material: THREE.Material): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const pos = g.attributes.position;
    if (!pos || pos.count === 0) {
      g.dispose();
      if (g !== geometry) geometry.dispose();
      return;
    }
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const norm = g.attributes.normal;
    const bucket = this.getModularBatch(job, material);
    for (let i = 0; i < pos.count; i++) {
      bucket.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      bucket.norm.push(norm.getX(i), norm.getY(i), norm.getZ(i));
    }
    g.dispose();
    if (g !== geometry) geometry.dispose();
  }

  private stepPhase0Surfaces(job: MapBuildJob, tStart: number, budgetMs: number): boolean {
    const { snapshot, elevation } = job;
    if (job.phase0Step === 0) {
      const nodes = new Map<string, Set<OsmRoadRibbon>>();
      const key = (p: OsmPoint2D) => p.x.toFixed(2) + ',' + p.z.toFixed(2);
      for (const road of snapshot.roads) {
        for (const p of road.points) {
          const id = key(p);
          let set = nodes.get(id);
          if (!set) {
            set = new Set();
            nodes.set(id, set);
          }
          set.add(road);
        }
      }
      for (const road of snapshot.roads) {
        let distance = 0;
        job.crossings.set(road, road.points.flatMap((point, i) => {
          const prev = road.points[i - 1];
          const next = road.points[i + 1];
          if (prev) distance += Math.hypot(point.x - prev.x, point.z - prev.z);
          const other = [...(nodes.get(key(point)) ?? [])].find(r => r !== road && r.name && r.name !== road.name);
          if (!other?.name) return [];
          const rA = prev ?? point;
          const rB = next ?? point;
          const rLen = Math.hypot(rB.x - rA.x, rB.z - rA.z) || 1;
          const roadDx = (rB.x - rA.x) / rLen;
          const roadDz = (rB.z - rA.z) / rLen;
          const oi = other.points.findIndex(op => key(op) === key(point));
          const hasPrev = oi > 0;
          const hasNext = oi >= 0 && oi < other.points.length - 1;
          const isCross = hasPrev && hasNext;
          const targetPt = hasNext ? other.points[oi + 1] : hasPrev ? other.points[oi - 1] : point;
          const bLen = Math.hypot(targetPt.x - point.x, targetPt.z - point.z) || 1;
          return [{
            name: other.name,
            distance,
            roadDx,
            roadDz,
            branchDx: (targetPt.x - point.x) / bLen,
            branchDz: (targetPt.z - point.z) / bLen,
            isCross,
          }];
        }));
      }
      this.addJobSurface(job, streetGeometry(snapshot.roads.map(r => ({ ...r, widthM: r.widthM + 1.6 })), elevation), verge, -0.012);
      job.phase0Step = 1;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase0Step === 1) {
      const junctions = roadJunctions(snapshot.roads);
      job.junctions = junctions;
      this.addJobSurface(job, streetGeometry(snapshot.roads.map(r => ({ ...r, widthM: r.widthM + 0.36 })), elevation, junctions), curbMat, -0.006);
      job.phase0Step = 2;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase0Step === 2) {
      this.addJobSurface(job, streetGeometry(snapshot.roads, elevation, job.junctions), asphalt);
      job.phase0Step = 3;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase0Step === 3) {
      if (job.junctions.size) {
        this.addJobSurface(job, junctionGeometry(job.junctions, elevation, 0.8), verge, -0.038);
        this.addJobSurface(job, junctionGeometry(job.junctions, elevation, 0.18), curbMat, -0.019);
        this.addJobSurface(job, junctionGeometry(job.junctions, elevation), asphalt);
      }
      job.phase0Step = 4;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase0Step === 4) {
      while (job.phase0WaterIdx < snapshot.waters.length) {
        const water = snapshot.waters[job.phase0WaterIdx++];
        if (water.isPolygon) {
          const rawGeo = new THREE.ShapeGeometry(outline(water.points)).rotateX(-Math.PI / 2);
          const geometry = elevation ? subdivideForElevation(rawGeo, 16) : rawGeo;
          drapeElevation(geometry, 0.018, elevation);
          this.addJobSurface(job, geometry, lake, 0);
          const xs = water.points.map(p => p.x), zs = water.points.map(p => p.z);
          const cx = (Math.min(...xs) + Math.max(...xs)) * 0.5;
          const cz = (Math.min(...zs) + Math.max(...zs)) * 0.5;
          const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
          if (span >= 14) job.lakes.push({ x: cx, z: cz, radius: span * 0.35 });
        } else {
          this.addJobSurface(job, streetGeometry([{ ...water, isMajor: false }], elevation), lake, -0.029);
        }
        if (performance.now() - tStart >= budgetMs) return false;
      }
      job.phase0Step = 5;
    }

    if (job.phase0Step === 5) {
      const rings = snapshot.woodland ?? [];
      while (job.phase0WoodIdx < rings.length) {
        const ring = rings[job.phase0WoodIdx++];
        const rawGeo = new THREE.ShapeGeometry(outline(ring)).rotateX(-Math.PI / 2);
        const geometry = elevation ? subdivideForElevation(rawGeo, 16) : rawGeo;
        drapeElevation(geometry, elevation ? -0.045 : 0.004, elevation);
        this.addJobSurface(job, geometry, woodland, 0);
        if (performance.now() - tStart >= budgetMs) return false;
      }
      job.phase0Step = 6;
    }

    job.clearance = mapClearance(snapshot);
    job.roadSegs = snapshot.roads.flatMap(road =>
      road.points.slice(1).flatMap((b, i) => {
        const a = road.points[i];
        const dx = b.x - a.x, dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) return [];
        const tx = dx / len, tz = dz / len;
        return [{ road, ax: a.x, az: a.z, bx: b.x, bz: b.z, dx, dz, len, tx, tz, nx: -tz, nz: tx, widthM: road.widthM }];
      }),
    );
    this.crossings = job.crossings;
    this.mapData.clearance = job.clearance;
    this.mapData.elevation = elevation;
    job.phase = 1;
    return performance.now() - tStart < budgetMs;
  }

  private stepPhase1Buildings(job: MapBuildJob, tStart: number, budgetMs: number): boolean {
    const { snapshot, elevation } = job;
    const clearance = job.clearance!;
    const groundY = (x: number, z: number) => elevation?.(x, z) ?? 0;

    const constrained = isConstrainedGpu();

    while (job.buildingIndex < snapshot.buildings.length) {
      const b = snapshot.buildings[job.buildingIndex++];
      const heroHash = hashBuildingUnit(b.id);
      const cottage = cottageModel(b);
      const home = !!cottage;
      const church = b.kind === 'church';
      const isGiga = usesGigaFacade(b);
      if (isGiga) job.gigaCount++;
      const factory = !isGiga && b.kind === 'large_building';
      const height = church
        ? Math.max(6.5, Math.min(13, buildingWallHeight(b)))
        : factory ? Math.min(11, buildingWallHeight(b)) : buildingWallHeight(b);
      const shape = outline(b.footprint);
      const levels = b.footprint.flatMap((a, i) => {
        const bNext = b.footprint[(i + 1) % b.footprint.length];
        return [groundY(a.x, a.z), groundY((a.x + bNext.x) / 2, (a.z + bNext.z) / 2)];
      }).sort((x, y) => x - y);
      const highest = levels[levels.length - 1];
      const base = Math.max(levels[Math.floor(levels.length / 2)], highest - 0.8);
      const foundation = levels[0] - 0.3;
      const nearDetail = b.centerX * b.centerX + b.centerZ * b.centerZ <= 140 * 140;

      if (nearDetail) job.snowLight.building(b.footprint, height, heroHash);
      const shapeInfo = b.footprint.length >= 3
        ? analyzeFootprintShape(b.footprint)
        : {
            polyArea: b.areaM2,
            obbW: b.widthM,
            obbD: b.depthM,
            fillRatio: 1,
            aspect: Math.max(b.widthM, b.depthM) / Math.max(0.1, Math.min(b.widthM, b.depthM)),
          };
      const obbMin = Math.min(shapeInfo.obbW, shapeInfo.obbD);
      const obbMax = Math.max(shapeInfo.obbW, shapeInfo.obbD);

      // Compute primary street-facing direction when placing whole GLB buildings
      const computeStreetAlignedFit = () => {
        const heroShape = outline(b.footprint);
        const heroWinding = THREE.ShapeUtils.isClockWise(heroShape.getPoints()) ? 1 : -1;
        const heroLengths = b.footprint.map((a, idx) => {
          const c = b.footprint[(idx + 1) % b.footprint.length];
          return Math.hypot(c.x - a.x, c.z - a.z);
        });
        const heroLongest = Math.max(...heroLengths);
        const heroStreet = clearance.nearestStreet({ x: b.centerX, z: b.centerZ });
        const heroScores = b.footprint.map((a, idx) => {
          const len = heroLengths[idx];
          if (!heroStreet || len < 3) return len;
          const c = b.footprint[(idx + 1) % b.footprint.length];
          const sx = heroStreet.x - (a.x + c.x) / 2;
          const sz = heroStreet.z - (a.z + c.z) / 2;
          const facing = (heroWinding * ((c.z - a.z) * sx - (c.x - a.x) * sz)) / (len * (Math.hypot(sx, sz) || 1));
          return len + facing * Math.min(25, heroLongest * 1.6);
        });
        const heroFaceIdx = heroScores.indexOf(Math.max(...heroScores));
        const ha = b.footprint[heroFaceIdx];
        const hc = b.footprint[(heroFaceIdx + 1) % b.footprint.length];
        const hLen = heroLengths[heroFaceIdx] || 1;
        const hnx = (heroWinding * (hc.z - ha.z)) / hLen;
        const hnz = (-heroWinding * (hc.x - ha.x)) / hLen;
        const streetYaw = Math.atan2(hnx, hnz);
        const fitWidthM = Math.abs(hLen - obbMax) <= Math.abs(hLen - obbMin) ? obbMax : obbMin;
        const fitDepthM = fitWidthM === obbMax ? obbMin : obbMax;
        return { streetYaw, fitWidthM, fitDepthM };
      };

      const isGreenhouse =
        this.houseMode !== 'classic' &&
        !church &&
        !isGiga &&
        !b.tesla &&
        b.kind === 'greenhouse' && obbMin >= 3.1 && obbMax >= 5.1 && shapeInfo.fillRatio >= 0.8;

      if (isGreenhouse) {
        const { streetYaw, fitWidthM, fitDepthM } = computeStreetAlignedFit();
        const target: ChristmasBuildingTarget = {
          id: b.id,
          x: b.centerX,
          roofY: base + 4.4,
          z: b.centerZ,
          isChurch: false,
        };
        job.buildingTargets.push(target);
        this.jobAddGlbHouse(job, {
          file: VINTERVAXTHUS_GLB_FILE,
          x: b.centerX,
          y: base,
          z: b.centerZ,
          yaw: streetYaw,
          fitWidthM,
          fitDepthM,
          minScale: 0.72,
          maxScale: 1.35,
          onMounted: (topH) => {
            target.roofY = base + topH;
          },
        });
        this.jobAddDetail(
          job,
          aoShadowMat,
          b.centerX,
          0.022,
          b.centerZ,
          streetYaw,
          Math.max(4, fitWidthM * 1.8),
          Math.max(4, fitDepthM * 1.8),
          1,
          0,
          base
        );
        job.greenhouseCount++;
        if (job.buildingIndex % 6 === 0 && performance.now() - tStart >= budgetMs) {
          return false;
        }
        continue;
      }

      const isCompactGlb =
        this.houseMode !== 'classic' &&
        !church &&
        !isGiga &&
        !b.tesla &&
        (home || (b.kind === 'large_building' && shapeInfo.polyArea < 340)) &&
        obbMin >= 4.5 &&
        obbMax <= 22 &&
        shapeInfo.aspect <= 1.85 &&
        shapeInfo.fillRatio >= 0.68;

      const isIrregularVillaGlb =
        this.houseMode === 'all_new' &&
        !isCompactGlb &&
        home &&
        shapeInfo.fillRatio >= 0.52 &&
        shapeInfo.fillRatio < 0.68 &&
        obbMin >= 6.5 &&
        obbMax <= 20 &&
        shapeInfo.aspect <= 1.75;

      const isCivicLandmarkGlb =
        !constrained &&
        this.houseMode === 'all_new' &&
        !isCompactGlb &&
        !isIrregularVillaGlb &&
        !home &&
        !church &&
        !isGiga &&
        !b.tesla &&
        shapeInfo.polyArea >= 360 &&
        shapeInfo.polyArea <= 1150 &&
        shapeInfo.fillRatio >= 0.55 &&
        obbMax <= 44;

      if (isCompactGlb || isIrregularVillaGlb || isCivicLandmarkGlb) {
        const { streetYaw, fitWidthM, fitDepthM } = computeStreetAlignedFit();
        const target: ChristmasBuildingTarget = {
          id: b.id,
          x: b.centerX,
          roofY: base + height + 1.8,
          z: b.centerZ,
          isChurch: false,
        };
        job.buildingTargets.push(target);

        if (isCompactGlb) {
          const isRareWindmill = home && Math.floor(heroHash * 997) % 45 === 0;
          const useMidVilla =
            !isRareWindmill &&
            this.houseMode === 'all_new' &&
            shapeInfo.polyArea >= 105 &&
            shapeInfo.polyArea <= 260 &&
            (Math.floor(heroHash * 100) % 5) < 2;
          const festiveFront = this.houseMode === 'all_new' && !isRareWindmill && nearDetail &&
            fitWidthM >= 7 && fitDepthM >= 6 && shapeInfo.fillRatio >= .78 &&
            heroHash < .61 && clearance.nearestStreet({x:b.centerX,z:b.centerZ}, 32);
          if (festiveFront) {
            const upper = b.levels !== undefined ? b.levels > 1 : height > 4.9 || b.heightM > 7.5;
            const id = Math.floor(heroHash * 997) % 4 + (upper ? 0 : 4);
            const unit = winterHouse(id);
            const sx = fitWidthM / (unit.w + .9);
            const sz = fitDepthM / (unit.front * 2 + 1.5);
            const sy = THREE.MathUtils.clamp(height / unit.h, .82, 1.19);
            const pose = new THREE.Matrix4().makeRotationY(streetYaw)
              .scale(new THREE.Vector3(sx, sy, sz)).setPosition(b.centerX, base, b.centerZ);
            let poses = job.shops.get(id);
            if (!poses) job.shops.set(id, poses = []);
            poses.push(pose);
            const local = (x:number,y:number,z:number) => new THREE.Vector3(x,y,z).applyMatrix4(pose);
            target.roofY = base + (unit.top - 1.6) * sy;
            job.vents.push(local(unit.chimneyX, unit.top, -.84));
            this.jobAddDetail(job, brick, b.centerX, (foundation+base)/2, b.centerZ, streetYaw,
              sx*unit.w, base-foundation+.02, sz*unit.front*2, 0, 0);
            for (const sign of [-1,1]) {
              job.lanterns.push(local(sign*1.45,3.3,unit.front+.25));
              const foot = local(sign*unit.w*.28,0,unit.front+.55);
              this.jobAddDetail(job, lightPool, foot.x,.07,foot.z,streetYaw,5.6,6.2);
            }
            if (Math.hypot(b.centerX, b.centerZ) < 90) {
              const door = local(0, 0, unit.front + 1.16);
              const street = clearance.nearestStreet(door, 19);
              if (street) job.doors.push({door,street,id});
              for (let i=0; i<12; i++) {
                const px = (i / 12 - .46) * unit.w;
                const drop = .12 + .32 * Math.pow(Math.sin(i * 5.3 + id), 2);
                const tip = local(px, unit.eave - drop / 2, unit.front + .5);
                this.jobAddDetail(job, icicleMaterial, tip.x, tip.y, tip.z, 0, .04, drop*sy, .04, 0, 0);
              }
            }
            for(let k=0;k<=24;k++){
              const t=k/24;
              const bulb=local((t-.5)*unit.w,4.14-.36*Math.abs(Math.sin(t*Math.PI*3)),unit.front+.52);
              this.jobAddDetail(job,lightStrings[k%7===0?1:0],bulb.x,bulb.y,bulb.z,0,.065,.065,.065,0,0);
            }
          } else if (isRareWindmill) {
            const windmillFile = constrained
              ? WINDMILL_GLB_FILES[0]
              : WINDMILL_GLB_FILES[Math.floor(heroHash * 1009) % WINDMILL_GLB_FILES.length];
            this.jobAddGlbHouse(job, {
              file: windmillFile,
              x: b.centerX,
              y: base,
              z: b.centerZ,
              yaw: streetYaw,
              fitWidthM,
              fitDepthM,
              onMounted: (topH) => {
                target.roofY = base + topH;
              },
            });
          } else if (useMidVilla) {
            const midPool = constrained
              ? (['paronlunden.glb', 'granbacken.glb'] as const)
              : MID_VILLA_GLB_FILES;
            const midFile = midPool[Math.floor(heroHash * 997) % midPool.length];
            this.jobAddGlbHouse(job, {
              file: midFile,
              x: b.centerX,
              y: base,
              z: b.centerZ,
              yaw: streetYaw,
              fitWidthM,
              fitDepthM,
              minScale: 0.72,
              maxScale: 1.45,
              onMounted: (topH) => {
                target.roofY = base + topH;
              },
            });
          } else {
            const modelIdx = Math.floor(heroHash * HOUSE_GLB_COUNT) % HOUSE_GLB_COUNT;
            this.jobAddGlbHouse(job, {
              file: resolveHouseGlbFile(modelIdx),
              x: b.centerX,
              y: base,
              z: b.centerZ,
              yaw: streetYaw,
              fitWidthM,
              fitDepthM,
              onMounted: (topH) => {
                target.roofY = base + topH;
              },
            });
          }
        } else if (isIrregularVillaGlb) {
          const villaPool = constrained
            ? (['lingonflygeln.glb', 'tallbacken.glb', 'paronlunden.glb'] as const)
            : ([...IRREGULAR_VILLA_GLB_FILES, ...MID_VILLA_GLB_FILES] as const);
          const villaFile =
            villaPool[Math.floor(heroHash * 997) % villaPool.length];
          this.jobAddGlbHouse(job, {
            file: villaFile,
            x: b.centerX,
            y: base,
            z: b.centerZ,
            yaw: streetYaw,
            fitWidthM,
            fitDepthM,
            minScale: 0.65,
            maxScale: 1.35,
            onMounted: (topH) => {
              target.roofY = base + topH;
            },
          });
        } else {
          const civicFile =
            shapeInfo.aspect >= 1.75
              ? CIVIC_LANDMARK_GLB_FILES[1] // polarsaluhallen.glb
              : shapeInfo.fillRatio < 0.78
                ? CIVIC_LANDMARK_GLB_FILES[0] // fjallgarden.glb
                : CIVIC_LANDMARK_GLB_FILES[2]; // vinterpalatset.glb
          this.jobAddGlbHouse(job, {
            file: civicFile,
            x: b.centerX,
            y: base,
            z: b.centerZ,
            yaw: streetYaw,
            fitWidthM,
            fitDepthM,
            minScale: 0.55,
            maxScale: 1.25,
            onMounted: (topH) => {
              target.roofY = base + topH;
            },
          });
        }

        this.jobAddDetail(
          job,
          aoShadowMat,
          b.centerX,
          0.022,
          b.centerZ,
          streetYaw,
          Math.max(4, fitWidthM * 1.8),
          Math.max(4, fitDepthM * 1.8),
          1,
          0,
          base
        );
        this.jobAddDetail(
          job,
          lightPool,
          b.centerX,
          0.065,
          b.centerZ,
          streetYaw,
          Math.max(5.5, fitWidthM * 0.9),
          Math.max(5.5, fitDepthM * 0.9),
          1,
          0,
          base
        );
        const front = fitDepthM * 0.43;
        const doorX = b.centerX + Math.sin(streetYaw) * front;
        const doorZ = b.centerZ + Math.cos(streetYaw) * front;
        this.jobAddDetail(job, lightPool, doorX, 0.074, doorZ, streetYaw, fitWidthM * 1.25, 7.5);
        job.heroHouseCount++;
        if (job.buildingIndex % 6 === 0 && performance.now() - tStart >= budgetMs) {
          return false;
        }
        continue;
      }

      if (
        this.houseMode === 'all_new' &&
        !church &&
        !isGiga &&
        !b.tesla &&
        job.facadeVerticesLeft > 0 &&
        b.centerX ** 2 + b.centerZ ** 2 <= (constrained ? 100 : 180) ** 2 &&
        (!constrained || Math.floor(heroHash * 100) % 2 === 0) &&
        b.footprint.length >= 3
      ) {
        const rawStories = THREE.MathUtils.clamp(
          Math.round(height / 3.2),
          1,
          constrained ? 3 : shapeInfo.polyArea > 1800 ? 4 : 6
        );
        const isResidential = home || (rawStories <= 2 && shapeInfo.polyArea < 280);
        const stories = isResidential ? Math.min(2, rawStories) : rawStories;
        const residentialStyles: readonly ModularStyleId[] = ['nordic_timber', 'alpine_frame', 'snowdrop_jugend'];
        const stylePool = isResidential
          ? residentialStyles
          : stories >= 3 || shapeInfo.polyArea >= 280
            ? MODULAR_URBAN_STYLES
            : MODULAR_STYLES;
        const preferredStyle = stylePool[Math.floor(heroHash * 997) % stylePool.length];
        const styleData = getLoadedModularStyle(preferredStyle);
        const modRing = styleData ? simplifyModularFootprint(b.footprint) : [];

        const cost = styleData ? facadeCost(styleData, modRing, stories) : Infinity;
        if (styleData && modRing.length >= 3 && cost <= job.facadeVerticesLeft) {
          job.facadeVerticesLeft -= cost;
          const modHeight = stories * 3.2;
          const modShape = outline(modRing);
          if (elevation) {
            const skirt = new THREE.ExtrudeGeometry(modShape, {
              depth: base - foundation + 0.06,
              bevelEnabled: false,
            });
            this.jobBatchGeometry(
              job,
              skirt.rotateX(-Math.PI / 2).translate(0, foundation, 0),
              foundationStone
            );
          }

          const n = modRing.length;
          const edgeVecs: Array<{ dx: number; dz: number; len: number; tx: number; tz: number; nx: number; nz: number; yaw: number }> = [];
          let longestEdge = 0;
          for (let i = 0; i < n; i++) {
            const a = modRing[i];
            const c = modRing[(i + 1) % n];
            const dx = c.x - a.x;
            const dz = c.z - a.z;
            const len = Math.hypot(dx, dz) || 0.001;
            const tx = dx / len;
            const tz = dz / len;
            const nx = -tz;
            const nz = tx;
            if (len > longestEdge) longestEdge = len;
            edgeVecs.push({ dx, dz, len, tx, tz, nx, nz, yaw: Math.atan2(nx, nz) });
          }

          const modStreet = clearance.nearestStreet({ x: b.centerX, z: b.centerZ });
          let mainEdgeIdx = 0;
          let bestEdgeScore = -Infinity;
          for (let i = 0; i < n; i++) {
            const a = modRing[i];
            const c = modRing[(i + 1) % n];
            const ev = edgeVecs[i];
            let score = ev.len;
            if (modStreet && ev.len >= 3) {
              const sx = modStreet.x - (a.x + c.x) * 0.5;
              const sz = modStreet.z - (a.z + c.z) * 0.5;
              const facing = (ev.nx * sx + ev.nz * sz) / (Math.hypot(sx, sz) || 1);
              score += facing * Math.min(25, longestEdge * 1.6);
            }
            if (score > bestEdgeScore) {
              bestEdgeScore = score;
              mainEdgeIdx = i;
            }
          }

          const cornerHalfTurns = modRing.map((_, i) => {
            const u = edgeVecs[(i - 1 + n) % n];
            const v = edgeVecs[i];
            const cross = u.tz * v.tx - u.tx * v.tz;
            const dot = u.tx * v.tx + u.tz * v.tz;
            return THREE.MathUtils.clamp(Math.tan(0.5 * Math.atan2(cross, dot)), -2.0, 2.0);
          });

          const placeModular = (
            modName: ModularModuleName,
            x: number,
            y: number,
            z: number,
            yaw: number,
            scaleX = 1
          ) => {
            const parts = styleData.modules[modName];
            if (!parts) return;
            for (const part of parts) {
              const bucket = this.getModularBatch(job, part.material);
              appendTransformedModularPart(part.geometry, bucket.pos, bucket.norm, x, y, z, yaw, scaleX);
            }
          };

          const hasArcade = Boolean(styleData.modules.ground_arcade_4m?.length);
          const hasHall = Boolean(styleData.modules.upper_hall_4m?.length);
          const urbanUpperVariants: ModularModuleName[] = hasHall
            ? ['upper_hall_4m', 'upper_window_4m', 'upper_balcony_4m', 'upper_bay_4m']
            : ['upper_window_4m', 'upper_balcony_4m', 'upper_bay_4m'];

          for (let i = 0; i < n; i++) {
            const p0 = modRing[i];
            const ev = edgeVecs[i];
            if (ev.len < 0.7) continue;

            // Symmetric equal-width wall division matching villor.py
            const slotCount = facadeSlots(ev.len);
            const slotW = ev.len / slotCount;
            const use2m = slotW < 2.85;
            const modBaseW = use2m ? 2 : 4;
            const scaleX = slotW / modBaseW;
            const midSlot = Math.floor(slotCount / 2);

            const prevLen = edgeVecs[(i - 1 + n) % n].len;
            const placeCornerPillar =
              Math.abs(cornerHalfTurns[i]) >= 0.14 && ev.len >= 1.1 && prevLen >= 1.1;

            for (let floor = 0; floor < stories; floor++) {
              const floorY = base + floor * 3.2;
              if (placeCornerPillar) {
                placeModular(floor === 0 ? 'corner_ground' : 'corner_upper', p0.x, floorY, p0.z, ev.yaw, 1);
              }
              for (let j = 0; j < slotCount; j++) {
                const dist = (j + 0.5) * slotW;
                const cx = p0.x + ev.tx * dist;
                const cz = p0.z + ev.tz * dist;

                if (use2m) {
                  placeModular(floor === 0 ? 'filler_ground_2m' : 'filler_upper_2m', cx, floorY, cz, ev.yaw, scaleX);
                } else if (floor === 0) {
                  if (isResidential) {
                    const modName: ModularModuleName =
                      i === mainEdgeIdx && j === midSlot ? 'ground_entrance_4m' : 'ground_window_4m';
                    placeModular(modName, cx, floorY, cz, ev.yaw, scaleX);
                  } else if (i === mainEdgeIdx && j === midSlot) {
                    placeModular('ground_entrance_4m', cx, floorY, cz, ev.yaw, scaleX);
                  } else if (
                    i === mainEdgeIdx &&
                    hasArcade &&
                    slotCount >= 3 &&
                    pointInPolygonXZ(cx - ev.nx * 1.75, cz - ev.nz * 1.75, modRing)
                  ) {
                    placeModular('ground_arcade_4m', cx, floorY, cz, ev.yaw, scaleX);
                    placeModular('ground_shop_4m', cx - ev.nx * 1.35, floorY, cz - ev.nz * 1.35, ev.yaw, scaleX);
                  } else {
                    const modName: ModularModuleName =
                      (i + j) % 2 === 0 ? 'ground_shop_4m' : 'ground_window_4m';
                    placeModular(modName, cx, floorY, cz, ev.yaw, scaleX);
                  }
                } else if (isResidential) {
                  const modName: ModularModuleName =
                    i === mainEdgeIdx && floor === 1 && j === midSlot ? 'upper_balcony_4m' : 'upper_window_4m';
                  placeModular(modName, cx, floorY, cz, ev.yaw, scaleX);
                } else {
                  const modName =
                    urbanUpperVariants[(i + j + floor + Math.floor(heroHash * 7)) % urbanUpperVariants.length];
                  placeModular(modName, cx, floorY, cz, ev.yaw, scaleX);
                }

                if (floor === stories - 1) {
                  const eaveName: ModularModuleName = use2m ? 'eave_2m' : 'eave_4m';
                  const startTurn = j === 0 ? cornerHalfTurns[i] : 0;
                  const endTurn = j === slotCount - 1 ? cornerHalfTurns[(i + 1) % n] : 0;
                  const eaveParts = styleData.modules[eaveName] ?? [];
                  for (const part of eaveParts) {
                    const bucket = this.getModularBatch(job, part.material);
                    appendTransformedModularPart(
                      part.geometry,
                      bucket.pos,
                      bucket.norm,
                      cx,
                      base + modHeight,
                      cz,
                      ev.yaw,
                      scaleX,
                      modBaseW,
                      startTurn,
                      endTurn
                    );
                  }
                }
              }
            }
          }

          const modRoofPitch = b.widthM < 44 && b.depthM < 44 ? (stories >= 3 ? 0.32 : 0.40) : 0;
          const roofBaseY = base + modHeight + 0.12;
          const useHippedSnowRoof = modRing.length > 4 || shapeInfo.fillRatio < 0.85 || !isResidential;
          const hipRise = modRoofPitch > 0 ? THREE.MathUtils.clamp(obbMin * modRoofPitch * 0.45, 1.4, 3.2) : 0.25;
          const targetInset = Math.min(2.2, Math.max(0.75, obbMin * 0.34));
          const hipped = useHippedSnowRoof
            ? buildModularHippedRoof(modRing, roofBaseY, hipRise, targetInset)
            : null;

          let modTopY = roofBaseY + hipRise;
          let evalRoofY: (x: number, z: number) => number;

          if (hipped) {
            this.jobBatchGeometry(
              job,
              hipped.geometry,
              modRoofPitch > 0 ? roofCap : flatCommercialRoofMat
            );
            evalRoofY = hipped.heightAt;
          } else {
            const modRoofShape =
              stories >= 3
                ? ([[0, 0], [0.22, 0.72], [0.5, 1], [0.78, 0.72], [1, 0]] as const)
                : cottage
                  ? cottage.roof
                  : ([[0, 0], [0.5, 1], [1, 0]] as const);
            const modRoofFootprint = expandPolygon(modRing, 0.42);
            const modRoofShapePoly = outline(modRoofFootprint);
            const modProfile = roofProjection(modRoofFootprint, modRoofShape, modRoofPitch, 5.8);
            const modRoof = roofGeometry(modRoofShapePoly, modProfile);
            const modRoofMat = modRoofPitch > 0 ? roofCap : flatCommercialRoofMat;
            this.jobBatchGeometry(job, modRoof.snowCap.translate(0, roofBaseY, 0), modRoofMat);
            if (modRoof.gables.attributes.position.count > 0) {
              if (styleData.gableMaterial) {
                this.jobAppendRawModularGeometry(job, modRoof.gables.translate(0, roofBaseY, 0), styleData.gableMaterial);
              } else {
                this.jobBatchGeometry(job, modRoof.gables.translate(0, roofBaseY, 0), largeWallPlasterMat);
              }
            } else {
              modRoof.gables.dispose();
            }
            modTopY = roofBaseY + modProfile.rise;
            evalRoofY = (x: number, z: number) =>
              roofBaseY + modProfile.yAt(modProfile.widthAt({ x, z }));
          }

          if (shapeInfo.polyArea <= 2600) {
            const modCorners = modShape.getPoints();
            const tris = THREE.ShapeUtils.triangulateShape(modCorners, []);
            let bestTri: number[] | undefined;
            let bestTriArea = -1;
            for (const tri of tris) {
              const pA = modCorners[tri[0]], pB = modCorners[tri[1]], pC = modCorners[tri[2]];
              const area = Math.abs((pB.x - pA.x) * (pC.y - pA.y) - (pC.x - pA.x) * (pB.y - pA.y)) * 0.5;
              if (area > bestTriArea) {
                bestTriArea = area;
                bestTri = tri;
              }
            }
            const mainEv = edgeVecs[mainEdgeIdx];
            if (bestTri) {
              const centroid = bestTri
                .reduce((acc, idx) => acc.add(modCorners[idx]), new THREE.Vector2())
                .divideScalar(3);
              const cx = centroid.x;
              const cz = -centroid.y;
              if (pointInPolygonXZ(cx, cz, modRing)) {
                const chRoofY = evalRoofY(cx, cz) - 0.22;
                placeModular('chimney', cx, chRoofY, cz, mainEv.yaw, 1);
                if (heroHash < 0.55) {
                  job.vents.push(new THREE.Vector3(cx, chRoofY + 2.35, cz));
                }
                modTopY = Math.max(modTopY, chRoofY + 2.4);

                const inRadius = pointToRingEdgeDistXZ(cx, cz, modRing);
                const cupX = cx + mainEv.tx * 1.4;
                const cupZ = cz + mainEv.tz * 1.4;
                if (
                  modRoofPitch > 0 &&
                  stories >= 2 &&
                  inRadius >= 2.4 &&
                  pointInPolygonXZ(cupX, cupZ, modRing) &&
                  pointToRingEdgeDistXZ(cupX, cupZ, modRing) >= 1.8
                ) {
                  const cupY = evalRoofY(cupX, cupZ) - 0.20;
                  placeModular('roof_cupola', cupX, cupY, cupZ, mainEv.yaw, 1);
                  modTopY = Math.max(modTopY, cupY + 2.7);
                }
              }
            }

            if (modRoofPitch > 0 && mainEv.len >= 8) {
              const dormerCount = mainEv.len >= 15 ? 2 : 1;
              const ma = modRing[mainEdgeIdx];
              const mc = modRing[(mainEdgeIdx + 1) % n];
              for (let d = 0; d < dormerCount; d++) {
                const frac = (d + 1) / (dormerCount + 1);
                const dx = ma.x + (mc.x - ma.x) * frac - mainEv.nx * 1.05;
                const dz = ma.z + (mc.z - ma.z) * frac - mainEv.nz * 1.05;
                if (!pointInPolygonXZ(dx, dz, modRing)) continue;
                const dy = Math.min(roofBaseY + 1.05, Math.max(roofBaseY + 0.15, evalRoofY(dx, dz) - 0.26));
                placeModular('dormer', dx, dy, dz, mainEv.yaw, 1);
              }
            }
          }

          this.jobAddDetail(
            job,
            aoShadowMat,
            b.centerX,
            0.022,
            b.centerZ,
            edgeVecs[mainEdgeIdx].yaw,
            Math.max(4, b.widthM * 1.24),
            Math.max(4, b.depthM * 1.24),
            1,
            0,
            base
          );
          this.jobAddDetail(
            job,
            lightPool,
            b.centerX,
            0.065,
            b.centerZ,
            edgeVecs[mainEdgeIdx].yaw,
            Math.max(5.5, b.widthM * 0.9),
            Math.max(5.5, b.depthM * 0.9),
            1,
            0,
            base
          );
          job.buildingTargets.push({ id: b.id, x: b.centerX, roofY: modTopY, z: b.centerZ, isChurch: false });
          if (job.buildingIndex % 4 === 0 && performance.now() - tStart >= budgetMs) {
            return false;
          }
          continue;
        }
      }

      const largeWallIdx = Math.abs(Math.round(b.centerX * 3 + b.centerZ * 5)) % largeBuildingWallColors.length;
      const wall = cottage
        ? cottageWalls[cottage.index]
        : church
          ? churchWall
          : isGiga
            ? factoryWall
            : factory
              ? largeWallIdx % 2 === 0
                ? largeWallPlasterMat
                : largeWallClapboardMat
              : walls[0];
      const wallTint = factory ? largeBuildingWallColors[largeWallIdx] : undefined;
      const frame = cottageTrimMat;
      const frameColor = cottage ? cottage.style.trim : defaultTrimHex;
      if (elevation) {
        const stone = new THREE.ExtrudeGeometry(shape, { depth: base - foundation + 0.06, bevelEnabled: false });
        this.jobBatchGeometry(job, stone.rotateX(-Math.PI / 2).translate(0, foundation, 0), foundationStone);
      }
      const body = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
      this.jobBatchGeometry(job, body.rotateX(-Math.PI / 2).translate(0, base, 0), wall, wallTint);
      const gambrelLarge = [[0, 0], [0.22, 0.72], [0.5, 1], [0.78, 0.72], [1, 0]] as const;
      const roofShape = church ? ([[0, 0], [0.5, 1], [1, 0]] as const) : cottage ? cottage.roof : (!isGiga && b.widthM < 42 && b.depthM < 42 ? gambrelLarge : [[0, 0], [1, 0]] as const);
      const roofPitch = church ? 0.48 : cottage ? cottage.style.pitch : (!isGiga && b.widthM < 42 && b.depthM < 42 ? 0.34 : 0);
      const roofFootprint = expandPolygon(b.footprint, isGiga ? 0.08 : 0.54);
      const roofExpanded = roofFootprint !== b.footprint;
      const roofShapePoly = roofExpanded ? outline(roofFootprint) : shape;
      const profile = roofProjection(roofFootprint, roofShape, roofPitch, church ? 6.5 : 5.8);
      const roof = roofGeometry(roofShapePoly, profile);
      const roofSurfaceMat = isGiga ? gigaRoofDeckMat : home || church || roofPitch > 0 ? roofCap : flatCommercialRoofMat;
      this.jobBatchGeometry(job, roof.snowCap.translate(0, height + base, 0), roofSurfaceMat);
      this.jobBatchGeometry(job, roof.gables.translate(0, height + base, 0), wall, wallTint);

      let buildingTopY = base + height + profile.rise;
      const corners = shape.getPoints();
      const interiorFace = THREE.ShapeUtils.triangulateShape(corners, [])[0];

      if (home && interiorFace) {
        const center = interiorFace.reduce((point, i) => point.add(corners[i]), new THREE.Vector2()).divideScalar(3);
        const size = Math.min(0.85, b.widthM * 0.12, b.depthM * 0.12);
        const stackTop = height + profile.yAt(profile.widthAt({ x: center.x, z: -center.y })) + 0.64;
        this.jobAddDetail(job, brick, center.x, (height + stackTop) / 2, -center.y, 0, size, stackTop - height, size, 0, base);
        this.jobAddDetail(job, eave, center.x, stackTop, -center.y, 0, size * 1.17, 0.16, size * 1.17, 0, base);
        this.jobAddDetail(job, snow, center.x, stackTop + 0.12, -center.y, 0, size * 1.28, 0.12, size * 1.28, 0, base);
        if (cottage.variation < 0.57) job.vents.push(new THREE.Vector3(center.x, base + stackTop + 0.18, -center.y));
        buildingTopY = Math.max(buildingTopY, base + stackTop + 0.25);
      }

      if (church) {
        job.churches.push({ x: b.centerX, z: b.centerZ, name: b.name });
        const tc = interiorFace
          ? interiorFace.reduce((pt, idx) => pt.add(corners[idx]), new THREE.Vector2()).divideScalar(3)
          : new THREE.Vector2(b.centerX, -b.centerZ);
        const cx = tc.x, cz = -tc.y;
        const tw = THREE.MathUtils.clamp(Math.min(b.widthM, b.depthM) * 0.42, 2.5, 4.8);
        const towerH = Math.max(4.4, height * 0.46);
        const spireH = Math.min(11.5, height * 0.72 + 2.5);
        const towerStart = height + profile.rise * 0.4;
        this.jobAddDetail(job, churchWall, cx, towerStart + towerH * 0.5, cz, 0, tw, towerH, tw, 0, base);
        for (let f = 0; f < 4; f++) {
          const ang = f * Math.PI * 0.5;
          this.jobAddDetail(
            job,
            windowArch,
            cx + Math.sin(ang) * (tw * 0.51),
            towerStart + towerH * 0.58,
            cz + Math.cos(ang) * (tw * 0.51),
            ang,
            tw * 0.42,
            towerH * 0.45,
            1,
            0,
            base
          );
        }
        const spireBase = towerStart + towerH;
        this.jobAddDetail(job, spireMat, cx, spireBase + spireH * 0.5, cz, 0, tw * 0.78, spireH, tw * 0.78, 0, base);
        this.jobAddDetail(job, starGold, cx, spireBase + spireH + 0.55, cz, 0, 0.55, 0.55, 0.55, 0, base);
        this.jobAddDetail(job, starGold, cx, spireBase + spireH + 0.55, cz, Math.PI * 0.5, 0.55, 0.55, 0.55, 0, base);
        job.lanterns.push(new THREE.Vector3(cx, base + towerStart + towerH * 0.5, cz));
        buildingTopY = base + spireBase + spireH + 1.1;
      }

      if (isGiga && b.widthM >= 5 && b.depthM >= 5) {
        let bestLen = 0;
        let uX = 1;
        let uZ = 0;
        for (let i = 0; i < b.footprint.length; i++) {
          const p0 = b.footprint[i], p1 = b.footprint[(i + 1) % b.footprint.length];
          const dx = p1.x - p0.x, dz = p1.z - p0.z;
          const len = Math.hypot(dx, dz);
          if (len > bestLen) {
            bestLen = len;
            uX = dx / len;
            uZ = dz / len;
          }
        }
        let vX = -uZ;
        let vZ = uX;
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (const pt of b.footprint) {
          const pu = pt.x * uX + pt.z * uZ;
          const pv = pt.x * vX + pt.z * vZ;
          if (pu < minU) minU = pu;
          if (pu > maxU) maxU = pu;
          if (pv < minV) minV = pv;
          if (pv > maxV) maxV = pv;
        }
        let spanU = maxU - minU;
        let spanV = maxV - minV;
        // Keep uAxis as the longest roof span so TESLA solar lettering reads along the primary axis
        if (spanV > spanU) {
          const tmpX = uX, tmpZ = uZ, tmpMin = minU, tmpMax = maxU, tmpSpan = spanU;
          uX = vX; uZ = vZ; minU = minV; maxU = maxV; spanU = spanV;
          vX = -tmpX; vZ = -tmpZ; minV = -tmpMax; maxV = -tmpMin; spanV = tmpSpan;
        }
        const midU = (minU + maxU) * 0.5;
        const midV = (minV + maxV) * 0.5;
        const obbCx = midU * uX + midV * vX;
        const obbCz = midU * uZ + midV * vZ;
        const roofYaw = Math.atan2(-uZ, uX);
        const roofDeckY = height + 0.24;

        const rectInside = (cx: number, cz: number, hw: number, hd: number) => {
          if (!clearance.inside({ x: cx, z: cz }, b.footprint)) return false;
          for (const su of [-1, 0, 1]) {
            for (const sv of [-1, 0, 1]) {
              if (su === 0 && sv === 0) continue;
              const px = cx + uX * (su * hw) + vX * (sv * hd);
              const pz = cz + uZ * (su * hw) + vZ * (sv * hd);
              if (!clearance.inside({ x: px, z: pz }, b.footprint)) return false;
            }
          }
          return true;
        };

        // Build candidate centers: OBB center, footprint center, largest interior triangles & 3x3 OBB grid (for L/U/concave roofs)
        const candidateCenters: OsmPoint2D[] = [];
        if (clearance.inside({ x: obbCx, z: obbCz }, b.footprint)) candidateCenters.push({ x: obbCx, z: obbCz });
        if (clearance.inside({ x: b.centerX, z: b.centerZ }, b.footprint)) candidateCenters.push({ x: b.centerX, z: b.centerZ });
        const triFaces = THREE.ShapeUtils.triangulateShape(corners, []);
        const triScored = triFaces.map(tri => {
          const p0 = corners[tri[0]], p1 = corners[tri[1]], p2 = corners[tri[2]];
          const area = Math.abs((p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y)) * 0.5;
          return { x: (p0.x + p1.x + p2.x) / 3, z: -(p0.y + p1.y + p2.y) / 3, area };
        }).sort((a, c) => c.area - a.area);
        for (let t = 0; t < Math.min(4, triScored.length); t++) {
          if (clearance.inside(triScored[t], b.footprint)) candidateCenters.push(triScored[t]);
        }
        for (const fu of [0.28, 0.5, 0.72]) {
          for (const fv of [0.28, 0.5, 0.72]) {
            const gu = minU + spanU * fu;
            const gv = minV + spanV * fv;
            const gx = gu * uX + gv * vX;
            const gz = gu * uZ + gv * vZ;
            if (clearance.inside({ x: gx, z: gz }, b.footprint)) candidateCenters.push({ x: gx, z: gz });
          }
        }

        // Pick largest clean inset solar array fitting completely inside the OSM roof polygon
        // Reserve a dark mechanical service apron at the ends on larger roofs for 3D gunmetal HVAC chillers
        let solarW = 0;
        let solarD = 0;
        let centerPt: OsmPoint2D = candidateCenters[0] ?? { x: b.centerX, z: b.centerZ };
        const endMargin = spanU >= 15 ? 3.2 : 1.1;
        const sideMargin = spanV >= 12 ? 1.8 : 1.1;
        const maxSolarW = Math.min(72, Math.max(3.8, spanU - endMargin));
        const maxSolarD = Math.min(40, Math.max(2.4, spanV - sideMargin));
        const fracs = [0.94, 0.86, 0.78, 0.70, 0.62, 0.54, 0.46, 0.38, 0.30];
        for (const cand of candidateCenters) {
          for (const frac of fracs) {
            const candW = Math.max(3.8, maxSolarW * frac);
            const candD = Math.max(2.4, maxSolarD * frac);
            if (candW * candD <= solarW * solarD) break;
            if (rectInside(cand.x, cand.z, candW * 0.5 + 0.18, candD * 0.5 + 0.18)) {
              solarW = candW;
              solarD = candD;
              centerPt = cand;
              break;
            }
          }
          // Fast exit if primary center already fits >= 78% of full span
          if (solarW >= maxSolarW * 0.78 && solarD >= maxSolarD * 0.78) break;
        }
        // Final compact fallback so even narrow or highly irregular Gigafactories still get a crisp PV array
        if (solarW === 0 && candidateCenters.length > 0) {
          const fallbackPt = candidateCenters[0];
          for (const side of [6.0, 4.4, 3.2, 2.2]) {
            if (rectInside(fallbackPt.x, fallbackPt.z, side * 0.5, side * 0.34)) {
              solarW = side;
              solarD = side * 0.68;
              centerPt = fallbackPt;
              break;
            }
          }
        }

        if (solarW > 0 && solarD > 0) {
          // Elevated dark anodized racking plinth + glare-controlled photovoltaic solar array proud of parapet rim
          this.jobAddDetail(job, gigaCanopyDarkMat, centerPt.x, roofDeckY + 0.14, centerPt.z, roofYaw, solarW + 0.42, 0.28, solarD + 0.42, 0, base);
          const solarGeo = new THREE.PlaneGeometry(solarW, solarD).rotateX(-Math.PI * 0.5);
          const solarMesh = new THREE.Mesh(solarGeo, gigaSolarMat);
          solarMesh.position.set(centerPt.x, base + roofDeckY + 0.30, centerPt.z);
          solarMesh.rotation.y = roofYaw;
          solarMesh.receiveShadow = true;
          job.group.add(solarMesh);
          job.resources.geometries.push(solarGeo);

          // Linear architectural rooftop skylight clerestory strips flanking the solar array (tinted glass, never blown-out white)
          const skylightOffsetV = solarD * 0.5 + 0.78;
          const skylightLen = Math.min(solarW * 0.68, 22);
          if (skylightLen >= 4.2) {
            for (const side of [-1, 1]) {
              const skX = centerPt.x + vX * (side * skylightOffsetV);
              const skZ = centerPt.z + vZ * (side * skylightOffsetV);
              if (rectInside(skX, skZ, skylightLen * 0.5, 0.42)) {
                this.jobAddDetail(job, gigaCanopyDarkMat, skX, roofDeckY + 0.22, skZ, roofYaw, skylightLen + 0.20, 0.34, 0.68, 0, base);
                this.jobAddDetail(job, gigaSkylightMat, skX, roofDeckY + 0.41, skZ, roofYaw, skylightLen, 0.06, 0.48, 0, base);
              }
            }
          }

          // Dark gunmetal industrial HVAC chiller banks & mechanical penthouse tucked along solar array ends
          const mechOffsetU = solarW * 0.5 + 1.05;
          let starX = centerPt.x;
          let starZ = centerPt.z;
          for (const endSign of [-1, 1]) {
            const bankX = centerPt.x + uX * (endSign * mechOffsetU);
            const bankZ = centerPt.z + uZ * (endSign * mechOffsetU);
            if (rectInside(bankX, bankZ, 0.78, Math.min(3.2, solarD * 0.40))) {
              const unitCount = solarD >= 9.5 ? 3 : 2;
              for (let u = 0; u < unitCount; u++) {
                const vOff = THREE.MathUtils.lerp(-solarD * 0.28, solarD * 0.28, u / (unitCount - 1));
                const ux = bankX + vX * vOff;
                const uz = bankZ + vZ * vOff;
                if (!clearance.inside({ x: ux, z: uz }, b.footprint)) continue;
                this.jobAddDetail(job, gigaHvacMat, ux, roofDeckY + 0.48, uz, roofYaw, 1.32, 0.92, 1.18, 0, base);
                this.jobAddDetail(job, gigaDockMat, ux, roofDeckY + 0.98, uz, roofYaw, 1.06, 0.08, 0.92, 0, base);
              }
              // Subtle crimson LED status strip on primary mechanical penthouse side
              if (endSign === 1) {
                this.jobAddDetail(job, gigaRedLedMat, bankX, roofDeckY + 0.78, bankZ, roofYaw, 1.38, 0.08, 0.10, 0, base);
                starX = bankX;
                starZ = bankZ;
              }
            }
          }

          this.jobAddDetail(job, starGold, starX, roofDeckY + 1.85, starZ, 0, 0.78, 0.78, 0.78, 0, base);
          this.jobAddDetail(job, starGold, starX, roofDeckY + 1.85, starZ, Math.PI * 0.5, 0.78, 0.78, 0.78, 0, base);
          buildingTopY = Math.max(buildingTopY, base + roofDeckY + 2.45);
        }
      }

      this.jobAddDetail(job, aoShadowMat, b.centerX, 0.022, b.centerZ, 0, Math.max(4, b.widthM * 1.24), Math.max(4, b.depthM * 1.24));
      job.buildingTargets.push({ id: b.id, x: b.centerX, roofY: buildingTopY, z: b.centerZ, isChurch: church });

      const winding = THREE.ShapeUtils.isClockWise(shape.getPoints()) ? 1 : -1;
      const lengths = b.footprint.map((a, i) => {
        const c = b.footprint[(i + 1) % b.footprint.length];
        return Math.hypot(c.x - a.x, c.z - a.z);
      });
      const longest = Math.max(...lengths);
      const street = clearance.nearestStreet({ x: b.centerX, z: b.centerZ });
      const scores = b.footprint.map((a, i) => {
        const length = lengths[i];
        if (!street || length < 3) return length;
        const c = b.footprint[(i + 1) % b.footprint.length];
        const x = street.x - (a.x + c.x) / 2, z = street.z - (a.z + c.z) / 2;
        const facing = winding * ((c.z - a.z) * x - (c.x - a.x) * z) / (length * (Math.hypot(x, z) || 1));
        return length + facing * Math.min(25, longest * 1.6);
      });
      const mainFace = scores.indexOf(Math.max(...scores));
      const roofY = (value: number) => height + profile.yAt(value);

      for (let i = 0; i < b.footprint.length; i++) {
        const a = b.footprint[i], c = b.footprint[(i + 1) % b.footprint.length];
        const dx = c.x - a.x, dz = c.z - a.z;
        const length = lengths[i];
        if (length < 0.3) continue;
        const nx = winding * dz / length, nz = -winding * dx / length;
        const yaw = Math.atan2(nx, nz);
        const detail = (material: THREE.Material, t: number, y: number, width: number, tall: number, depth = 1, inset = 0.05, color?: string) => {
          const resolvedColor = color ?? (material === frame ? frameColor : undefined);
          this.jobAddDetail(job, material, a.x + dx * t + nx * inset, y, a.z + dz * t + nz * inset, yaw, width, tall, depth, 0,
            material === lightPool ? undefined : base, resolvedColor);
        };
        if (!home && !isGiga) {
          detail(eave, 0.5, height - 0.14, length + 0.4, 0.34, 0.32);
          detail(snow, 0.5, height + 0.06, length + 0.6, 0.22, 0.44);
        }
        if (!isGiga) {
          detail(home && cottage.style.finish === 'plaster' ? cedar : frame, 0.015, height / 2, 0.22, height, 0.20);
        }
        if (home) detail(cottage.style.finish === 'plaster' ? cedar : frame, 0.985, height / 2, 0.22, height, 0.20);
        if (nearDetail && cottage?.style.finish === 'logs' && length > 1) {
          const courses = Math.round(height / 0.29);
          for (let k = 0; k < courses; k++) {
            detail(logWood, 0.5, height * (k + 0.5) / courses, length + (k % 2 ? 0.15 : 0.05),
              height / courses * 1.04, 0.24, -0.075);
          }
        }
        if (isGiga && length >= 3.5) {
          // Authentic minimalist white Giga Texas facade + bold dark anodized parapet coping + crimson LED line (no tall white roof rim)
          detail(gigaDockMat, 0.5, 0.45, length + 0.10, 0.90, 0.22, 0.04);
          detail(gigaParapetMat, 0.5, height + 0.16, length + 0.22, 0.36, 0.28, 0.05);
          detail(gigaCanopyDarkMat, 0.5, height + 0.41, length + 0.30, 0.16, 0.38, 0.06);
          detail(gigaRedLedMat, 0.5, height - 0.16, length + 0.28, 0.24, 0.14, 0.16);
          if (i === mainFace) {
            detail(gigaRedLedMat, 0.5, height + 0.43, length * 0.64, 0.08, 0.10, 0.23);
          }
          if (length >= 6) {
            detail(lightPool, 0.5, 0.07, Math.min(length, 28), 8.5, 1, 2.8);
          }

          if (i === mainFace && length >= 7) {
            // Giga Texas West Main Entrance: smoked floor-to-ceiling Cyber-Atrium glass + white cantilever canopy + TESLA sign + Megapack gifts
            const atriumW = Math.min(11.5, Math.max(4.4, length * 0.42));
            const atriumH = Math.max(4.4, height - 2.15);
            const atriumHalfT = (atriumW * 0.5 + 0.4) / length;

            detail(gigaAtriumMat, 0.5, atriumH * 0.5, atriumW, atriumH, 1, 0.09);
            for (const side of [-1, 1]) {
              detail(gigaCanopyDarkMat, 0.5 + side * (atriumW * 0.5 + 0.14) / length, atriumH * 0.5, 0.28, atriumH, 0.24, 0.08);
            }
            detail(gigaCanopyDarkMat, 0.5, atriumH + 0.12, atriumW + 0.56, 0.24, 0.26, 0.08);

            const signW = Math.min(9.0, Math.max(4.4, length * 0.36));
            const signY = height - 1.15;
            detail(gigaCanopyDarkMat, 0.5, signY, signW + 0.16, 1.24, 0.16, 0.08);
            detail(gigaSignMat, 0.5, signY, signW, 1.18, 1, 0.17);

            // Angular Cybertruck-inspired cantilevered overhang with glowing crimson LED leading lip & festive garland
            const canopyW = atriumW + 1.4;
            detail(gigaCanopyDarkMat, 0.5, 4.16, canopyW, 0.14, 2.55, 1.30);
            detail(gigaParapetMat, 0.5, 4.30, canopyW + 0.18, 0.22, 2.68, 1.34);
            detail(roofSnow, 0.5, 4.44, canopyW + 0.26, 0.12, 2.74, 1.34);
            detail(gigaRedLedMat, 0.5, 4.26, canopyW + 0.20, 0.12, 0.08, 2.69);
            detail(greenGarland, 0.5, 4.08, canopyW * 0.92, 0.14, 0.16, 2.52);

            // Precast panel pilasters on windowless outer wings
            const wingRibCount = Math.max(2, Math.floor(length / 6.5));
            for (let r = 1; r < wingRibCount; r++) {
              const rt = r / wingRibCount;
              if (Math.abs(rt - 0.5) < atriumHalfT) continue;
              detail(gigaRibMat, rt, (height - 0.4) * 0.5, 0.24, height - 0.5, 0.16, 0.07);
            }

            // Flanking holiday-wrapped Tesla Megapack battery gift crates on entrance plaza
            if (length >= atriumW + 4.4) {
              for (const side of [-1, 1]) {
                const mpT = 0.5 + side * (atriumW * 0.5 + 1.45) / length;
                detail(gigaParapetMat, mpT, 0.86, 1.25, 1.72, 0.86, 1.05);
                detail(marketRed, mpT, 0.86, 1.30, 0.22, 0.90, 1.05);
                detail(marketRed, mpT, 0.86, 0.22, 1.76, 0.90, 1.05);
                detail(starGold, mpT, 1.88, 0.26, 0.26, 0.26, 1.05);
              }
            }
          } else {
            // Identify the factory from passing streets even when the entrance faces away.
            if (length >= 11 && height >= 9.5) {
              detail(gigaSignMat, 0.5, height - 1.37, Math.min(8.4, length * 0.7), 1.55, 1, 0.20);
            }
            // Windowless structural precast panel ribs + dark industrial loading dock bays on side/back elevations
            const ribCount = Math.max(2, Math.min(12, Math.floor(length / 6.5)));
            const dockPositions: number[] = [];
            if (length >= 10) {
              const dockCount = Math.min(5, Math.floor((length - 4) / 8.5));
              for (let d = 0; d < dockCount; d++) {
                dockPositions.push((d + 0.5) / dockCount);
              }
            }
            for (let d = 0; d < dockPositions.length; d++) {
              const dtPos = dockPositions[d];
              detail(gigaDockMat, dtPos, 1.50, 2.6, 3.0, 0.14, 0.06);
              detail(gigaCanopyDarkMat, dtPos, 3.12, 3.0, 0.18, 1.15, 0.62);
              detail(roofSnow, dtPos, 3.24, 3.1, 0.12, 1.22, 0.62);
              if (nearDetail && d % 2 === 0 && height >= 4.5) {
                detail(firWreath, dtPos, 3.65, 0.28, 0.28, 0.18, 0.14);
                detail(berries, dtPos, 3.44, 0.10, 0.08, 0.06, 0.19);
              }
            }
            for (let r = 1; r < ribCount; r++) {
              const rt = r / ribCount;
              if (dockPositions.some(dtPos => Math.abs(rt - dtPos) * length < 2.2)) continue;
              detail(gigaRibMat, rt, (height - 0.4) * 0.5, 0.24, height - 0.5, 0.16, 0.07);
            }
          }

          if (height >= 6.2) {
            const slotInset = 0.24;
            if (i !== mainFace && length >= 6.8) {
              const minY = length >= 10 ? 3.88 : 1.85;
              const maxY = height - (length >= 11 && height >= 9.5 ? 2.48 : 0.56);
              const availH = maxY - minY;
              const availW = length - 1.5;
              const screenH = Math.min(availH, availW / 1.778, 8.4);
              const screenW = screenH * 1.778;
              if (screenW >= 3.8 && screenH >= 2.1) {
                job.gigaFacadeSlots.push({
                  id: `${b.id}-f${i}`,
                  x: a.x + dx * 0.5 + nx * slotInset,
                  y: base + minY + availH * 0.5,
                  z: a.z + dz * 0.5 + nz * slotInset,
                  nx,
                  nz,
                  yaw,
                  width: screenW,
                  height: screenH,
                  isMainFace: false,
                });
              }
            } else if (i === mainFace && length >= 7.0) {
              const atriumW = Math.min(11.5, Math.max(4.4, length * 0.42));
              const wingW = (length - atriumW) * 0.5;
              if (wingW >= 4.2) {
                const availW = wingW - 1.0;
                const minY = 2.45;
                const maxY = height - 0.65;
                const availH = maxY - minY;
                const screenH = Math.min(availH, availW / 1.778, 6.2);
                const screenW = screenH * 1.778;
                if (screenW >= 3.2 && screenH >= 1.8) {
                  for (const side of [-1, 1]) {
                    const wingT = 0.5 + (side * (atriumW * 0.5 + wingW * 0.5)) / length;
                    job.gigaFacadeSlots.push({
                      id: `${b.id}-f${i}-w${side > 0 ? 'r' : 'l'}`,
                      x: a.x + dx * wingT + nx * slotInset,
                      y: base + minY + availH * 0.5,
                      z: a.z + dz * wingT + nz * slotInset,
                      nx,
                      nz,
                      yaw,
                      width: screenW,
                      height: screenH,
                      isMainFace: true,
                    });
                  }
                }
              }
            }
          }
        } else if (factory && length >= 6) {
          detail(frame, 0.5, Math.min(3.55, height * 0.52), length + 0.16, 0.18, 0.26);
          detail(roofLedge, 0.5, height - 0.24, length + 0.34, 0.46, 0.38);
          detail(lightPool, 0.5, 0.07, Math.min(length, 30), 9, 1, 2.8);
          const bays = Math.max(2, Math.min(14, Math.floor(length / 4.4)));
          const festivePanes = [glass, glassStar, glassCandles, glassTree];
          for (let bay = 0; bay < bays; bay++) {
            const t = (bay + 0.5) / bays;
            if (height > 5 && i === mainFace) {
              const wide = Math.min(2.8, length / bays * 0.64);
              detail(canopyWood, t, 3.4, wide + 0.5, 0.85, 0.8, 0.26);
              detail(canopySnow, t, 3.52, wide + 0.64, 0.85, 0.92, 0.26);
            }
            detail(frame, t - 0.46 / bays, height * 0.5, 0.20, height, 0.22);
            const paneMat = festivePanes[(i + bay) % festivePanes.length];
            detail(paneMat, t, Math.min(2.0, height * 0.3), Math.min(2.5, length / bays * 0.62), Math.min(2.3, height * 0.42), 1, 0.08);
            detail(frame, t, Math.min(2.0, height * 0.3) - Math.min(1.18, height * 0.22), Math.min(2.7, length / bays * 0.66), 0.14, 0.22, 0.11);
            if (height >= 6.8) {
              const upperPane = festivePanes[(i + bay + 2) % festivePanes.length];
              detail(upperPane, t, 5.3, Math.min(2.1, length / bays * 0.54), 1.75, 1, 0.08);
              detail(frame, t, 4.38, Math.min(2.3, length / bays * 0.58), 0.12, 0.20, 0.11);
            }
            if (height >= 10.2) {
              const topPane = festivePanes[(i + bay + 1) % festivePanes.length];
              detail(topPane, t, 8.3, Math.min(2.0, length / bays * 0.52), 1.65, 1, 0.08);
            }
          }
        }
        const hasDoor = !!cottage && i === mainFace && length > 2.8;
        const doorT = cottage && length > 5 ? (cottage.variation < 0.48 ? 0.24 : 0.74) : 0.5;
        if (hasDoor && cottage) {
          detail(frame, doorT, 0.99, 1.3, 1.99, 0.16);
          detail(cottageDoors[cottage.index], doorT, 0.96, 1.14, 1.88, 1, 0.093);
          const porch = cottage.style.porch;
          const depth = porch === 'porch' ? 0.98 : porch === 'awning' ? 0.65 : 0.42;
          detail(foundationStone, doorT, 0.075, 1.65, 0.15, depth + 0.32, (depth + 0.32) * 0.43);
          detail(cedar, doorT, 0.17, 1.38, 0.13, depth, depth * 0.4);
          {
            const pitch = porch === 'awning' ? 0.31 : 0.53;
            detail(canopyWood, doorT, 2.13 + pitch / 2, 1.65, pitch, depth, depth * 0.46);
            detail(canopySnow, doorT, 2.23 + pitch / 2, 1.78, pitch, depth + 0.13, depth * 0.46);
            detail(greenGarland, doorT, 2.03, 1.56, 0.14, 0.22, depth * 0.82);
            if (nearDetail) {
              for (let k = -3; k <= 3; k++) {
                detail(lightStrings[k % 2 ? 1 : 0], doorT + k * 0.21 / length, 2.01, 0.065, 0.078, 0.065, depth + 0.03);
              }
            }
          }
          if (porch === 'porch') {
            for (const side of [-1, 1]) {
              detail(frame, doorT + side * 0.72 / length, 1.05, 0.15, 1.98, 0.15, 0.85);
            }
          }
          detail(lightPool, doorT, 0.073, 5.6, 4.2, 1, 1.25);
          detail(firWreath, doorT, 1.26, 0.19, 0.19, 0.15, 0.15);
          if (nearDetail) detail(berries, doorT, 1.06, 0.095, 0.06, 0.044, 0.19);
          const lampT = doorT + 0.82 / length;
          detail(cedar, lampT, 1.74, 0.26, 0.36, 0.24, 0.16);
          detail(lantern, lampT, 1.74, 0.2, 0.23, 0.23, 0.19);
          detail(cedar, lampT, 1.93, 0.34, 0.065, 0.34, 0.17);
          job.lanterns.push(new THREE.Vector3(a.x + dx * lampT + nx * 0.43, base + 1.74, a.z + dz * lampT + nz * 0.43));
          const yard = doorT < 0.5 ? 0.76 : 0.24;
          job.yards.push({ x: a.x + dx * yard + nx * 2.3, z: a.z + dz * yard + nz * 2.3, yaw, index: cottage.index });
        }
        if (cottage) {
          const eaveOut = roofExpanded ? 0.50 : 0.11;
          const axisA = profile.widthAt(a), axisB = profile.widthAt(c);
          const ridgeStops = profile.sections.map(p => (p - axisA) / (axisB - axisA)).filter(t => t > 0 && t < 1).sort((a, c) => a - c);
          const stops = [0, ...ridgeStops, 1];
          for (let j = 1; j < stops.length; j++) {
            const from = stops[j - 1], to = stops[j], t = (from + to) * 0.5;
            const y1 = roofY(THREE.MathUtils.lerp(axisA, axisB, from));
            const y2 = roofY(THREE.MathUtils.lerp(axisA, axisB, to));
            const run = (to - from) * length, dy = y2 - y1;
            const edgeLength = Math.hypot(run, dy);
            const slope = -winding * Math.atan2(dy, run);
            const x = a.x + dx * t, z = a.z + dz * t, y = (y1 + y2) * 0.5;
            this.jobAddDetail(job, cedar, x + nx * eaveOut, y - 0.14, z + nz * eaveOut, yaw, edgeLength + 0.55, 0.26, 0.44, slope, base);
            this.jobAddDetail(job, frame, x + nx * (eaveOut + 0.16), y - 0.15, z + nz * (eaveOut + 0.16), yaw, edgeLength + 0.58, 0.14, 0.12, slope, base, frameColor);
            this.jobAddDetail(job, roofSnow, x + nx * eaveOut, y + 0.06, z + nz * eaveOut, yaw, edgeLength + 0.68, 0.28, 0.52, slope, base);
            if (length < 2.5) continue;
            if (i === mainFace || Math.abs(dy) > 0.3) {
              this.jobAddDetail(job, greenGarland, x + nx * (eaveOut + 0.18), y - 0.29, z + nz * (eaveOut + 0.18), yaw, edgeLength + 0.3, 0.17, 0.17, slope, base);
            }
            if (!nearDetail) continue;
            const lamps = Math.min(12, Math.ceil(edgeLength * 1.15));
            for (let k = 0; k < lamps; k++) {
              const u = (k + 0.5) / lamps;
              const position = THREE.MathUtils.lerp(from, to, u);
              const edgeY = THREE.MathUtils.lerp(y1, y2, u);
              detail(lightStrings[(k + cottage.index) % 7 < 4 ? 0 : (k + cottage.index) % lightStrings.length],
                position, edgeY - 0.32, 0.08, 0.105, 0.08, eaveOut + 0.24);
              if (k % 3 === 0) {
                const drop = 0.22 + (k * 7 + j * 3) % 8 * 0.032;
                detail(icicleMaterial, position, edgeY - drop / 2, 0.052, drop, 0.054, eaveOut + 0.19);
                detail(powder, position, edgeY + 0.10, Math.min(0.85, run / lamps * 1.5), 0.18, 0.28, eaveOut + 0.15);
              }
            }
          }
          const gableHeight = roofY((axisA + axisB) * 0.5) - height;
          if (length > 3 && Math.abs(axisA - axisB) > 0.55 && gableHeight > 1.05) {
            const framed = cottage.style.finish === 'plaster';
            if (framed) {
              detail(cedar, 0.5, height + 0.12, length, 0.15, 0.13);
              for (const t of [0.28, 0.72]) {
                const h = roofY(THREE.MathUtils.lerp(axisA, axisB, t)) - height - 0.28;
                if (h > 0.2) detail(cedar, t, height + 0.18 + h / 2, 0.14, h, 0.13);
              }
            }
            if (cottage.style.attic) detail(windowRound, 0.5, height + gableHeight * 0.48, 0.71, 0.71, 1, 0.10);
          }
          if (cottage.style.attic && profile.rise > 1 && length > 6 && Math.abs(axisA - axisB) < 0.15 &&
            scores[i] > longest * 0.35) {
            const count = length >= 9.5 && cottage.style.windows === 2 ? 2 : 1;
            for (let dormer = 0; dormer < count; dormer++) {
              const t = count === 2 ? 0.32 + dormer * 0.36 : 0.5;
              const x = a.x + dx * t, z = a.z + dz * t;
              const width = Math.min(1.4, length * 0.17);
              const slopePoint = (depth: number, side = 0) => ({
                x: x - nx * depth + dx / length * side, z: z - nz * depth + dz / length * side,
              });
              const fits = [0.42, 1.78].every(depth => [-width * 0.58, width * 0.58].every(side =>
                clearance.inside(slopePoint(depth, side), b.footprint)));
              if (!fits) continue;
              const front = roofY(profile.widthAt(slopePoint(0.45)));
              const back = roofY(profile.widthAt(slopePoint(1.75)));
              const top = Math.max(front + 0.88, back + 0.29);
              detail(wall, t, (height + top) * 0.5, width, top - height, 1.28, -1.1);
              detail(canopyWood, t, top + 0.19, width + 0.2, 0.42, 1.31, -1.08);
              detail(canopySnow, t, top + 0.28, width + 0.34, 0.42, 1.4, -1.08);
              detail(windowRound, t, top - 0.37, 0.61, 0.61, 1, -0.434);
              detail(frame, t, top - 0.7, 0.78, 0.1, 0.19, -0.42);
            }
          }
        }
        if (cottage) {
          const count = length >= 5.8 ? Math.max(2, cottage.style.windows) : 1;
          const wide = cottage.style.finish === 'plaster' ? 1.48 : 1.18;
          const festivePanes = [glass, glassStar, glassCandles, glassTree];
          if (height >= 3.45) {
            detail(frame, 0.5, height * 0.52, length + 0.08, 0.10, 0.16);
          }
          for (let j = 0; j < count; j++) {
            const paneMat = festivePanes[(cottage.index + i + j) % festivePanes.length];
            const window = cottage.style.finish === 'plaster' ? windowArch : paneMat;
            const t = hasDoor
              ? THREE.MathUtils.lerp(doorT < 0.5 ? 0.48 : 0.08, doorT < 0.5 ? 0.92 : 0.52, (j + 0.5) / count)
              : (j + 0.5) / count;
            if (length < wide + 0.8 || (hasDoor && Math.abs(t - doorT) * length < 1.28)) continue;
            const y = 1.45;
            if (i === mainFace && j === 0 && length >= 6 && cottage.style.finish !== 'logs' &&
              cottage.variation > 0.24 && (!hasDoor || Math.abs(t - doorT) * length > 1.85)) {
              detail(bayWood, t, 0, 1, 1, 1, 0.03);
              detail(paneMat, t, 1.37, 0.94, 1.04, 1, 0.48);
              for (const side of [-1, 1]) {
                const angle = side * Math.atan2(0.46, 0.35);
                const offset = side * 0.71;
                this.jobAddDetail(job, glass, a.x + dx * t + Math.cos(yaw) * offset + nx * 0.26, 1.37,
                  a.z + dz * t - Math.sin(yaw) * offset + nz * 0.26, yaw + angle, 0.47, 1.02, 1, 0, base);
              }
              detail(greenGarland, t, 0.74, 1.12, 0.17, 0.19, 0.50);
              detail(lightPool, t, 0.064, 4.4, 3.4, 1, 1.4);
            } else {
              detail(window, t, y, wide, 1.12, 1, 0.09);
              detail(frame, t, y + 0.58, wide + 0.20, 0.11, 0.18, 0.10);
              detail(frame, t, y - 0.56, wide + 0.22, 0.14, 0.26, 0.13);
              detail(powder, t, y - 0.46, (wide + 0.18) / 2, 0.08, 0.18, 0.15);
              if (cottage.style.finish !== 'plaster') {
                for (const side of [-1, 1]) {
                  detail(frame, t + side * (wide * 0.5 + 0.06) / length, y, 0.12, 1.22, 0.14);
                  if (nearDetail && cottage.style.finish === 'boards' && length > 4.5) {
                    const offset = t + side * (wide * 0.5 + 0.26) / length;
                    detail(shutterMat, offset, y, 0.30, 0.98, 0.11, 0.095, cottage.style.door);
                    for (const yOffset of [-0.25, 0.25]) {
                      detail(frame, offset, y + yOffset, 0.26, 0.044, 0.034, 0.16);
                    }
                  }
                }
              }
              if (i === mainFace || (cottage.style.finish === 'plaster' && length > 4)) {
                if (nearDetail) {
                  detail(cedar, t, y - 0.70, wide * 0.92, 0.18, 0.28, 0.19);
                  detail(greenGarland, t, y - 0.59, wide * 0.91, 0.16, 0.25, 0.28);
                  for (const offset of [-0.28, 0, 0.28]) {
                    detail(berries, t + offset * wide / length, y - 0.54, 0.056, 0.06, 0.056, 0.39);
                  }
                }
                detail(lightPool, t, 0.063, 4.2, 3.4, 1, 1.25);
              }
            }
            if (height >= 3.55 && (!hasDoor || Math.abs(t - doorT) * length > 1.35)) {
              const upperMat = festivePanes[(cottage.index + i + j + 1) % festivePanes.length];
              const uy = height - 0.92;
              detail(upperMat, t, uy, wide * 0.86, 0.92, 1, 0.085);
              detail(frame, t, uy - 0.48, wide * 0.86 + 0.18, 0.11, 0.22, 0.12);
              for (const side of [-1, 1]) {
                detail(frame, t + side * (wide * 0.43 + 0.05) / length, uy, 0.10, 0.98, 0.12);
              }
            }
          }
        } else if (!factory && !isGiga && !home && !church && length > 3.6) {
          detail(windowArch, 0.5, height * 0.43, 1.5, Math.min(3, height * 0.39));
        }
        if (home) {
          detail(foundationStone, 0.5, 0.24, length + 0.12, 0.48, 0.20);
          continue;
        }
        if (isGiga || !nearDetail) continue;
        if (length > 1) detail(cable, 0.5, height - 0.27, length, 0.03, 0.03, 0.14);
        const ornaments = Math.min(20, Math.floor(length / 0.85));
        for (let j = 0; j < ornaments; j++) {
          const t = (j + 0.5) / ornaments;
          const dip = Math.sin(Math.PI * t) * 0.28;
          detail(lightStrings[(j + i) % lightStrings.length], t, height - 0.23 - dip, 0.085, 0.105, 0.085, 0.14);
        }
      }

      if (job.buildingIndex % 6 === 0 && performance.now() - tStart >= budgetMs) {
        return false;
      }
    }

    job.phase = 2;
    return performance.now() - tStart < budgetMs;
  }

  private stepPhase2RoadPropsAndMerge(job: MapBuildJob, tStart: number, budgetMs: number): boolean {
    const { snapshot, elevation, junctions, roadSegs } = job;
    const clearance = job.clearance!;
    const groundY = (x: number, z: number) => elevation?.(x, z) ?? 0;
    const nearestRoadSeg = (x: number, z: number, maxDist = 20) => {
      let best: { seg: RoadSeg; cx: number; cz: number; dist: number } | undefined;
      let bestDist = maxDist;
      for (const seg of roadSegs) {
        const t = THREE.MathUtils.clamp(((x - seg.ax) * seg.dx + (z - seg.az) * seg.dz) / (seg.len * seg.len), 0, 1);
        const cx = seg.ax + seg.dx * t;
        const cz = seg.az + seg.dz * t;
        const dist = Math.hypot(x - cx, z - cz);
        if (dist < bestDist) {
          bestDist = dist;
          best = { seg, cx, cz, dist };
        }
      }
      return best;
    };

    if (job.phase2Step === 0) {
      const lampSpots: OsmPoint2D[] = [];
      const placeLamp = (px: number, pz: number, toRoadX: number, toRoadZ: number, armReach = 1.12, minDistSq = 0.22) => {
        if (lampSpots.length >= 88 || Math.hypot(px, pz) > 280) return;
        if (lampSpots.some(q => Math.hypot(q.x - px, q.z - pz) < 16)) return;
        if (!clearance.clear({ x: px, z: pz }, minDistSq)) return;
        lampSpots.push({ x: px, z: pz });
        if (px * px + pz * pz < 175 ** 2) {
          for (let k = 0; k < 18; k++) {
            const angle = k * 1.15;
            this.jobAddDetail(job, lightStrings[k % 3], px + 0.105 * Math.cos(angle),
              0.74 + k * 0.16, pz + 0.105 * Math.sin(angle), 0, 0.046, 0.046, 0.046);
          }
        }
        const rLen = Math.hypot(toRoadX, toRoadZ) || 1;
        const ax = toRoadX / rLen, az = toRoadZ / rLen;
        const yaw = Math.atan2(ax, az);
        job.lamps.push({x:px,z:pz,yaw});
        this.jobAddDetail(job, aoShadowMat, px, 0.021, pz, 0, 1.35, 1.35);
        this.jobAddDetail(job, lampIronMat, px, 0.25, pz, 0, 0.24, 0.50, 0.24);
        this.jobAddDetail(job, lampIronMat, px, 2.35, pz, 0, 0.11, 4.7, 0.11);
        this.jobAddDetail(job, lampIronMat, px + ax * (armReach * 0.5), 4.62, pz + az * (armReach * 0.5), yaw, 0.09, 0.09, armReach + 0.08);
        this.jobAddDetail(job, lampIronMat, px + ax * armReach, 4.57, pz + az * armReach, yaw, 0.44, 0.11, 0.44, 0, groundY(px,pz));
        const lampX = px + ax * armReach, lampZ = pz + az * armReach;
        const lampBase = groundY(px, pz);
        this.jobAddDetail(job, lampOrbMat, lampX, 4.35, lampZ, yaw, .19, .26, .19, 0, lampBase);
        this.jobAddDetail(job, lampIronMat, lampX, 4.10, lampZ, yaw, .30, .065, .30, 0, lampBase);
        this.jobAddDetail(job, lampIronMat, lampX, 4.02, lampZ, yaw, .085, .14, .085, 0, lampBase);
        for (const sign of [-1,1]) {
          this.jobAddDetail(job, lampIronMat, lampX + az*.16*sign, 4.33, lampZ - ax*.16*sign,
            yaw, .026, .43, .026, 0, lampBase);
        }
        this.jobAddDetail(job, firWreath, px + ax * 0.11, 3.72, pz + az * 0.11, yaw, 0.22, 0.22, 0.22);
        this.jobAddDetail(job, berries, px + ax * 0.18, 3.92, pz + az * 0.18, 0, 0.06, 0.06, 0.06);
        this.jobAddDetail(job, lightPool, px + ax * (armReach * 0.92), 0.042, pz + az * (armReach * 0.92), yaw, 12.2, 14.8);
        const source = new THREE.Vector3(lampX, lampBase + 4.35, lampZ);
        job.lanterns.push(source);
        job.roadLights.push(source);
      };
      for (const lamp of snapshot.streetLamps ?? []) {
        const hit = nearestRoadSeg(lamp.x, lamp.z, 12);
        let lx = lamp.x, lz = lamp.z;
        if (hit && hit.dist < hit.seg.widthM * 0.5 + 1.45) {
          const outX = lamp.x - hit.cx, outZ = lamp.z - hit.cz;
          const outLen = Math.hypot(outX, outZ) || 1;
          const targetOut = hit.seg.widthM * 0.5 + 1.90;
          lx = hit.cx + (outX / outLen) * targetOut;
          lz = hit.cz + (outZ / outLen) * targetOut;
        }
        placeLamp(lx, lz, hit ? hit.cx - lx : 0, hit ? hit.cz - lz : 1, 1.12, 0.08);
      }
      const orderedRoads = snapshot.roads.map(road => {
        let distance = Infinity;
        for (const p of road.points) distance = Math.min(distance, p.x*p.x + p.z*p.z);
        return { road, distance };
      }).sort((a,b) => a.distance - b.distance);
      for (const { road } of orderedRoads) {
        let lampSideIdx = 0;
        let nextMark = 14;
        let traveled = 0;
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1], b = road.points[i];
          const dx = b.x - a.x, dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 1) continue;
          const nx = -dz / len, nz = dx / len;
          while (traveled + len >= nextMark && lampSpots.length < 88) {
            const f = (nextMark - traveled) / len;
            const cx = a.x + dx * f, cz = a.z + dz * f;
            const side = lampSideIdx++ % 2 === 0 ? 1 : -1;
            const shoulder = road.widthM * 0.5 + 1.95;
            placeLamp(cx + nx * side * shoulder, cz + nz * side * shoulder, -nx * side, -nz * side, 1.12);
            nextMark += 34;
          }
          traveled += len;
        }
      }
      job.phase2Step = 1;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase2Step === 1) {
      const zebraSpots: OsmPoint2D[] = [];
      const zebraCandidates: OsmPoint2D[] = [...(snapshot.crossings ?? [])];
      for (const j of junctions.values()) {
        for (const seg of roadSegs) {
          if (seg.len < j.radius + 4.5) continue;
          const dA = Math.hypot(seg.ax - j.point.x, seg.az - j.point.z);
          const dB = Math.hypot(seg.bx - j.point.x, seg.bz - j.point.z);
          if (dA < 1.2) {
            zebraCandidates.push({ x: seg.ax + seg.tx * (j.radius + 2.4), z: seg.az + seg.tz * (j.radius + 2.4) });
          } else if (dB < 1.2) {
            zebraCandidates.push({ x: seg.bx - seg.tx * (j.radius + 2.4), z: seg.bz - seg.tz * (j.radius + 2.4) });
          }
        }
      }
      for (const cand of zebraCandidates) {
        if (zebraSpots.length >= 36 || Math.hypot(cand.x, cand.z) > 265) continue;
        const hit = nearestRoadSeg(cand.x, cand.z, 6.5);
        if (!hit) continue;
        if (zebraSpots.some(q => Math.hypot(q.x - hit.cx, q.z - hit.cz) < 16)) continue;
        zebraSpots.push({ x: hit.cx, z: hit.cz });
        const { seg, cx, cz } = hit;
        const yaw = Math.atan2(seg.tx, seg.tz);
        const halfSpan = Math.max(1.6, seg.widthM * 0.5 - 0.72);
        const stripes = Math.max(4, Math.min(7, Math.floor((halfSpan * 2) / 0.85)));
        for (let s = 0; s < stripes; s++) {
          const lat = THREE.MathUtils.lerp(-halfSpan, halfSpan, (s + 0.5) / stripes);
          this.jobAddDetail(job, zebraMat, cx + seg.nx * lat, 0.060, cz + seg.nz * lat, yaw, 0.42, 2.45);
        }
      }
      const banks = snowbankGeometry(snapshot.roads,elevation,junctions,zebraSpots);
      bakeBankLight(banks,job.roadLights);
      this.addJobSurface(job,banks,bankSnow);
      job.phase2Step = 2;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase2Step === 2) {
      const signalSpots: OsmPoint2D[] = [];
      const signalCandidates: OsmPoint2D[] = [
        ...(snapshot.trafficSignals ?? []),
        ...[...junctions.values()].sort((a, b) => b.radius - a.radius).map(j => j.point),
      ];
      for (const sc of signalCandidates) {
        if (signalSpots.length >= 6 || Math.hypot(sc.x, sc.z) > 255) continue;
        if (signalSpots.some(q => Math.hypot(q.x - sc.x, q.z - sc.z) < 48)) continue;
        const hit = nearestRoadSeg(sc.x, sc.z, 14);
        if (!hit) continue;
        const { seg } = hit;
        let px = sc.x, pz = sc.z;
        let valid = hit.dist >= seg.widthM * 0.5 + 1.4 && clearance.clear({ x: px, z: pz }, 0.25);
        if (!valid) {
          for (const side of [1, -1]) {
            const tx = hit.cx + seg.nx * side * (seg.widthM * 0.5 + 1.85);
            const tz = hit.cz + seg.nz * side * (seg.widthM * 0.5 + 1.85);
            if (clearance.clear({ x: tx, z: tz }, 0.22)) {
              px = tx;
              pz = tz;
              valid = true;
              break;
            }
          }
        }
        if (!valid) continue;
        signalSpots.push({ x: px, z: pz });
        const inX = hit.cx - px, inZ = hit.cz - pz;
        const inLen = Math.hypot(inX, inZ) || 1;
        const dirX = inX / inLen, dirZ = inZ / inLen;
        const yaw = Math.atan2(dirX, dirZ);
        const gy = groundY(px, pz);
        this.jobAddDetail(job, lampIronMat, px, 2.35, pz, yaw, 0.14, 4.7, 0.14, 0, gy);
        this.jobAddDetail(job, lampIronMat, px + dirX * 0.87, 4.58, pz + dirZ * 0.87, yaw, 0.10, 0.10, 1.85, 0, gy);
        this.jobAddDetail(job, signalHousingMat, px + dirX * 1.72, 4.35, pz + dirZ * 1.72, yaw, 0.32, 0.94, 0.28, 0, gy);
        this.jobAddDetail(job, firWreath, px + dirX * 0.08, 3.25, pz + dirZ * 0.08, yaw, 0.24, 0.24, 0.24, 0, gy);
        this.jobAddDetail(job, starGold, px + dirX * 0.12, 3.49, pz + dirZ * 0.12, yaw, 0.14, 0.14, 0.14, 0, gy);
        const sigPhase = (signalSpots.length - 1) * 6.0;
        const lensDefs: Array<['red' | 'amber' | 'green', number]> = [['red', 4.63], ['amber', 4.35], ['green', 4.07]];
        for (const [role, ly] of lensDefs) {
          for (const sideZ of [-0.145, 0.145]) {
            const dist = 1.72 + sideZ;
            detailTransform.position.set(px + dirX * dist, gy + ly, pz + dirZ * dist);
            detailTransform.rotation.set(0, yaw, 0, 'YXZ');
            detailTransform.scale.set(1, 1, 1);
            detailTransform.updateMatrix();
            job.signalLensEntries.push({ matrix: detailTransform.matrix.clone(), role, phase: sigPhase });
          }
        }
      }
      job.batchKeys = [...job.batches.keys()];
      job.batchMergeIdx = 0;
      job.modularBatchKeys = [...job.modularBatches.keys()];
      job.modularBatchIdx = 0;
      job.phase2Step = 3;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    const keys = job.batchKeys ?? [];
    while (job.batchMergeIdx < keys.length) {
      const material = keys[job.batchMergeIdx++];
      const parts = job.batches.get(material);
      if (parts) {
        const geometry = mergeGeometries(parts);
        if (geometry) {
          this.addJobSurface(job, geometry, material);
          job.group.children.at(-1)!.castShadow = true;
        }
        parts.forEach(part => part.dispose());
        job.batches.delete(material);
      }
      if (performance.now() - tStart >= budgetMs) return false;
    }

    const modKeys = job.modularBatchKeys ?? [];
    while (job.modularBatchIdx < modKeys.length) {
      const material = modKeys[job.modularBatchIdx++];
      const bucket = job.modularBatches.get(material);
      if (bucket && bucket.pos.length > 0) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bucket.pos), 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bucket.norm), 3));
        this.addJobSurface(job, geometry, material);
        job.group.children.at(-1)!.castShadow = true;
      }
      job.modularBatches.delete(material);
      if (performance.now() - tStart >= budgetMs) return false;
    }

    job.phase = 3;
    return performance.now() - tStart < budgetMs;
  }

  private stepPhase3Nature(job: MapBuildJob, tStart: number, budgetMs: number): boolean {
    const { snapshot, elevation, roadSegs, yards } = job;
    const clearance = job.clearance!;
    const groundY = (x: number, z: number) => elevation?.(x, z) ?? 0;
    const nearestRoadSeg = (x: number, z: number, maxDist = 60) => {
      let best: { seg: RoadSeg; cx: number; cz: number; dist: number } | undefined;
      let bestDist = maxDist;
      for (const seg of roadSegs) {
        const t = THREE.MathUtils.clamp(((x - seg.ax) * seg.dx + (z - seg.az) * seg.dz) / (seg.len * seg.len), 0, 1);
        const cx = seg.ax + seg.dx * t;
        const cz = seg.az + seg.dz * t;
        const dist = Math.hypot(x - cx, z - cz);
        if (dist < bestDist) {
          bestDist = dist;
          best = { seg, cx, cz, dist };
        }
      }
      return best;
    };

    const nearSupercharger = (p: OsmPoint2D, extra = 0) =>
      job.superchargerSpots.some(sc => Math.hypot(sc.x - p.x, sc.z - p.z) < sc.radius + extra);

    if (job.phase3Step === 0) {
      if (!job.phase3ChargerPois) {
        job.phase3ChargerPois = snapshot.pois
          .filter(p => p.kind === 'charger' && p.chargerSource === 'charging_station' && p.tesla === true)
          .sort((a, b) => (a.x * a.x + a.z * a.z) - (b.x * b.x + b.z * b.z));
      }

      const isPlazaFootprintClear = (
        cx: number,
        cz: number,
        parX: number,
        parZ: number,
        faceX: number,
        faceZ: number
      ): boolean => {
        for (const u of [-6.8, -3.4, 0, 3.4, 6.8]) {
          for (const v of [-3.4, 0, 3.4]) {
            const px = cx + parX * u + faceX * v;
            const pz = cz + parZ * u + faceZ * v;
            if (!clearance.clear({ x: px, z: pz }, 0.85)) return false;
          }
        }
        return true;
      };

      const plazaOffsets: ReadonlyArray<readonly [number, number]> = [
        [0, 0],
        [2.4, 0],
        [5.0, 0],
        [8.0, 0],
        [0, 4.5],
        [0, -4.5],
        [2.8, 4.5],
        [2.8, -4.5],
        [5.5, 6.0],
        [5.5, -6.0],
        [11.0, 0],
      ];

      const chargerPois = job.phase3ChargerPois;
      while (job.phase3PoiIdx < chargerPois.length) {
        if (job.superchargerSpots.length >= 5) break;
        const poi = chargerPois[job.phase3PoiIdx++];
        if (Math.hypot(poi.x, poi.z) > 340) continue;
        const minSpacing = 36;
        if (job.superchargerSpots.some(s => Math.hypot(s.x - poi.x, s.z - poi.z) < minSpacing)) continue;

        const streetPt = clearance.nearestStreet(poi, 95);
        if (!streetPt) continue;
        const hit = nearestRoadSeg(streetPt.x, streetPt.z, 25);
        if (!hit) continue;

        const { seg } = hit;
        const sideDot = (poi.x - streetPt.x) * seg.nx + (poi.z - streetPt.z) * seg.nz;
        const primarySign = sideDot >= 0 ? 1 : -1;
        const rawLat = Math.abs(sideDot);
        const minLat = seg.widthM * 0.5 + 3.9 + 2.0;
        const baseLat = Math.max(rawLat, minLat);

        let placed: { x: number; z: number; yaw: number } | null = null;
        const trySides = rawLat < minLat ? [primarySign, -primarySign] : [primarySign];
        for (const sign of trySides) {
          const outX = seg.nx * sign;
          const outZ = seg.nz * sign;
          const faceX = -outX;
          const faceZ = -outZ;
          const parX = faceZ;
          const parZ = -faceX;
          const yaw = Math.atan2(faceX, faceZ);
          const startLat = sign === primarySign ? baseLat : minLat + 0.6;

          for (const [outAdd, slide] of plazaOffsets) {
            const cx = streetPt.x + outX * (startLat + outAdd) + seg.tx * slide;
            const cz = streetPt.z + outZ * (startLat + outAdd) + seg.tz * slide;
            if (job.superchargerSpots.some(s => Math.hypot(s.x - cx, s.z - cz) < minSpacing)) continue;
            if (Math.hypot(cx - poi.x, cz - poi.z) < 14 && isPlazaFootprintClear(cx, cz, parX, parZ, faceX, faceZ)) {
              placed = { x: cx, z: cz, yaw };
              break;
            }
          }
          if (placed) break;
        }

        if (!placed) continue;
        const gy = groundY(placed.x, placed.z);
        if (this.houseMode !== 'classic') {
          const stationAnchor = new THREE.Group();
          stationAnchor.position.set(placed.x, gy, placed.z);
          stationAnchor.rotation.y = placed.yaw;
          job.group.add(stationAnchor);
          mountFixedScaleGlbByFile(VINTERSTATION_GLB_FILE, stationAnchor, 1.0, undefined, job.resources.instances);

          job.superchargerSpots.push({ x: placed.x, z: placed.z, radius: 9.6 });
        } else {
          const plaza = createAccurateSuperchargerPlaza();
          plaza.group.position.set(placed.x, gy, placed.z);
          plaza.group.rotation.y = placed.yaw;
          job.group.add(plaza.group);
          job.superchargers.push(plaza);
          job.resources.superchargers.push(plaza);
          job.superchargerSpots.push({ x: placed.x, z: placed.z, radius: 9.4 });
        }
        if (performance.now() - tStart >= budgetMs) return false;
      }
      job.phase3Step = 10;
    }

    if (job.phase3Step === 10) {
      job.pathPlanner ??= planPromenades(roadSegs, snapshot.buildings, (p,r) =>
        !nearSupercharger(p,r) && clearance.clear(p,r) &&
        !snapshot.trees?.some(t => (t.x-p.x)**2 + (t.z-p.z)**2 < (r+.24)**2),
        job.paths, isConstrainedGpu());
      while (!job.pathPlanner.next().done) {
        if (performance.now() - tStart >= budgetMs) return false;
      }
      job.pathPlanner = undefined;
      const approaches: Promenade[]=[];
      for (const {door,street,id} of job.doors) {
        const path=shopApproach(door,street,job.paths,(p,r) =>
          !nearSupercharger(p,r) && clearance.clear(p,r) &&
          !snapshot.trees?.some(t => (t.x-p.x)**2 + (t.z-p.z)**2 < (r+.24)**2));
        if (path) approaches.push(path);
        else shopWalk(door, street, id, clearance.clear, (x,z,angle) =>
          this.jobAddDetail(job, footprint, x, .038, z, angle, .22, .42));
      }
      if (job.paths.length) {
        const {geo, lights} = buildPromenades(job.paths, groundY, p => {
          this.jobAddDetail(job, lampIronMat, p.x, 1.86, p.z, 0, .09, 3.72, .09);
          this.jobAddDetail(job, lampIronMat, p.x, .28, p.z, 0, .18, .56, .18);
          this.jobAddDetail(job, lampOrbMat, p.x, 3.78, p.z, 0, .11, .13, .11);
        }, job.walks, approaches);
        job.paths.push(...approaches);
        this.addJobSurface(job, geo, pavementMat);
        job.resources.geometries.push(lights);
        if (lights.attributes.position.count) job.group.add(new THREE.Points(lights, festiveBulbs));
      }
      job.phase3Step = 1;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    const onPath = (p: OsmPoint2D,r: number) => job.paths.some(run => intersectsWalk(run,p,r));
    if (job.phase3Step === 1) {
      const planted: OsmPoint2D[] = [];
      const plant = (p: OsmPoint2D) => {
        if (
          !nearSupercharger(p, 1.4) && !onPath(p, .62) &&
          clearance.clear(p, 2.12) &&
          !planted.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 4.4)
        ) {
          planted.push(p);
        }
      };
      for (const p of snapshot.trees ?? []) plant(p);
      for (const ring of snapshot.woodland ?? []) {
        const minX = Math.min(...ring.map(p => p.x)), maxX = Math.max(...ring.map(p => p.x));
        const minZ = Math.min(...ring.map(p => p.z)), maxZ = Math.max(...ring.map(p => p.z));
        for (let i = 1; i <= 27; i++) {
          const x = THREE.MathUtils.lerp(minX, maxX, i * 0.618034 % 1);
          const z = THREE.MathUtils.lerp(minZ, maxZ, i * 0.414214 % 1);
          if (Math.hypot(x, z) < 280 && clearance.inside({ x, z }, ring)) {
            plant({ x, z });
            if (clearance.clear({ x, z }, 1.8) && job.woodlands.length < 12) {
              job.woodlands.push({ x, z });
            }
          }
        }
      }
      if (!job.woodlands.length && snapshot.forests.length) {
        for (const patch of snapshot.forests.slice(0, 6)) {
          const pt = { x: patch.centerX + 3.2, z: patch.centerZ - 2.4 };
          if (clearance.clear(pt, 1.8)) job.woodlands.push(pt);
        }
      }

      // Decorative evergreens on clear verges, independent of mapped forest polygons.
      let remaining = isConstrainedGpu() ? 54 : 96;
      const verges = roadSegs.slice().sort((a,b) =>
        a.ax*a.ax + a.az*a.az - b.ax*b.ax - b.az*b.az);
      for (const seg of verges) {
        if (!remaining) break;
        if (seg.road.tunnel || seg.road.bridge || seg.len < 6) continue;
        for (let d = Math.min(9, seg.len * 0.5); d < seg.len && remaining; d += 19) {
          const side = Math.sin(seg.tx * 4 + seg.tz * 7 + d) > 0 ? 1 : -1;
          const offset = side * (seg.widthM * 0.5 + 4.6 + Math.abs(Math.sin(d + seg.tx)) * 2);
          const x = seg.ax + d * seg.tx + seg.nx * offset;
          const z = seg.az + d * seg.tz + seg.nz * offset;
          if (x * x + z * z > 175 ** 2) continue;
          const count = planted.length;
          plant({ x, z });
          if (planted.length > count) remaining--;
        }
      }

      let marketStalls = 0;
      let snowLanterns = 0;
      const plazaSpots: OsmPoint2D[] = [];
      for (const [wIdx, spot] of job.woodlands.entries()) {
        if (onPath(spot, 1.8)) continue;
        const hit = nearestRoadSeg(spot.x, spot.z, 60);
        const faceYaw = hit ? Math.atan2(hit.cx - spot.x, hit.cz - spot.z) : wIdx * 0.8;
        if (wIdx % 2 === 0 && marketStalls < 8 && !nearSupercharger(spot, 2.0) && clearance.clear(spot, 1.8) &&
          !planted.some(t => Math.hypot(t.x - spot.x, t.z - spot.z) < 3.2)) {
          marketStalls++;
          plazaSpots.push({ x: spot.x, z: spot.z });
          const sx = spot.x, sz = spot.z;
          const cosY = Math.cos(faceYaw), sinY = Math.sin(faceYaw);
          this.jobAddDetail(job, aoShadowMat, sx, 0.021, sz, faceYaw, 3.6, 2.5);
          this.jobAddDetail(job, cedar, sx, 0.50, sz, faceYaw, 2.35, 1.0, 1.05);
          for (const px of [-1.05, 1.05]) {
            for (const pz of [-0.45, 0.45]) {
              this.jobAddDetail(job, cedar, sx + cosY * px + sinY * pz, 1.15, sz - sinY * px + cosY * pz, faceYaw, 0.11, 2.3, 0.11);
            }
          }
          for (let b = -1; b <= 1; b++) {
            const matStripe = (b + 1) % 2 === 0 ? marketRed : marketCream;
            this.jobAddDetail(job, matStripe, sx + cosY * (b * 0.78), 2.32, sz - sinY * (b * 0.78), faceYaw, 0.78, 0.16, 1.55);
          }
          this.jobAddDetail(job, roofSnow, sx, 2.45, sz, faceYaw, 2.65, 0.14, 1.75);
          this.jobAddDetail(job, lampOrbMat, sx, 1.98, sz + cosY * 0.35, 0, 0.16, 0.16, 0.16);
          this.jobAddDetail(job, lightPool, sx, 0.068, sz, 0, 6.2, 6.2);
          this.jobAddDetail(job, firWreath, sx + sinY * 0.56, 0.58, sz + cosY * 0.56, faceYaw, 0.24, 0.24, 0.24);
        } else if (snowLanterns < 12 && clearance.clear(spot, 0.85)) {
          snowLanterns++;
          this.jobAddDetail(job, aoShadowMat, spot.x, 0.021, spot.z, 0, 1.4, 1.4);
          for (let a = 0; a < 5; a++) {
            const ang = (a / 5) * Math.PI * 2;
            this.jobAddDetail(job, snowmanSnow, spot.x + Math.cos(ang) * 0.32, 0.17, spot.z + Math.sin(ang) * 0.32, 0, 0.22, 0.22, 0.22);
            this.jobAddDetail(job, snowmanSnow, spot.x + Math.cos(ang + 0.3) * 0.19, 0.41, spot.z + Math.sin(ang + 0.3) * 0.19, 0, 0.16, 0.16, 0.16);
          }
          this.jobAddDetail(job, lampOrbMat, spot.x, 0.32, spot.z, 0, 0.16, 0.18, 0.16);
          this.jobAddDetail(job, lightPool, spot.x, 0.066, spot.z, 0, 3.8, 3.8);
        }
      }
      planted.sort((a,b) => a.x*a.x + a.z*a.z - b.x*b.x - b.z*b.z);
      job.phase3Planted = planted;
      job.phase3PlazaSpots = plazaSpots;
      job.phase3Step = 2;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    const planted = job.phase3Planted!;
    const plazaSpots = job.phase3PlazaSpots!;

    if (job.phase3Step === 2) {
      const ornaments: { x: number; z: number; radius: number }[] = [];
      const available = (p: OsmPoint2D, radius: number) =>
        !nearSupercharger(p, radius) && !onPath(p,radius) &&
        clearance.clear(p, radius) &&
        !planted.some(tree => Math.hypot(p.x - tree.x, p.z - tree.z) < radius + 2.12) &&
        !ornaments.some(q => Math.hypot(p.x - q.x, p.z - q.z) < radius + q.radius);
      // Reserve a clear disc around the entire walk, including arms and boots.
      for (const [key, lamp] of job.lamps.entries()) {
        if (Math.hypot(lamp.x,lamp.z)>150) continue;
        const yaw=lamp.yaw, tx=Math.cos(yaw), tz=-Math.sin(yaw);
        for (const side of [1,-1]) {
          const x=lamp.x+side*tx*2.7+tz*.64, z=lamp.z+side*tz*2.7-tx*.64;
          if (!available({x,z},.83) || plazaSpots.some(p=>Math.hypot(x-p.x,z-p.z)<4)) continue;
          const y=groundY(x,z);
          const span=key%3===0 && available({x,z},1.95) ? 1.1 : 0;
          const slope=span ? (groundY(x+tx*span,z+tz*span)-groundY(x-tx*span,z-tz*span))/(2*span) : 0;
          const halfSpan=Math.abs(slope)<.12 ? span : 0;
          job.walks.push({x,y,z,yaw,key,halfSpan,slope,phase:key,distance2:Infinity});
          ornaments.push({x,z,radius:halfSpan+.83});
          break;
        }
      }
      for (const [i, yard] of yards.entries()) {
        const { x, z, yaw, index } = yard;
        if (i % 3 !== 1 || ornaments.length - job.walks.length >= 22 || !available(yard, 0.83)) continue;
        ornaments.push({ x, z, radius: 0.83 });
        const scale = 0.73 + (index % 4) * 0.09;
        const frontX = Math.sin(yaw), frontZ = Math.cos(yaw);
        this.jobAddDetail(job, aoShadowMat, x, 0.048, z, yaw, 2.45 * scale, 2.13 * scale);
        this.jobAddDetail(job, powder, x, -.042, z, yaw, .94 * scale, .19 * scale, .75 * scale);
        this.jobAddDetail(job, snowmanSnow, x, 0.39 * scale, z, yaw, 0.48 * scale, 0.49 * scale, 0.46 * scale);
        this.jobAddDetail(job, snowmanSnow, x, 0.99 * scale, z, yaw, 0.34 * scale, 0.36 * scale, 0.34 * scale);
        this.jobAddDetail(job, snowmanSnow, x, 1.46 * scale, z, yaw, 0.28 * scale, 0.27 * scale, 0.28 * scale);
        this.jobAddDetail(job, scarfMat, x, 1.25 * scale, z, yaw, 0.26 * scale, 0.19 * scale, 0.26 * scale, 0, undefined, scarfColors[index % scarfColors.length]);
        this.jobAddDetail(job, hat, x, 1.67 * scale, z, yaw, 0.34 * scale, 0.07 * scale, 0.32 * scale);
        this.jobAddDetail(job, hat, x, 1.81 * scale, z, yaw, 0.21 * scale, 0.29 * scale, 0.21 * scale);
        this.jobAddDetail(job, carrot, x + frontX * 0.32 * scale, 1.44 * scale, z + frontZ * 0.32 * scale, yaw, 0.063 * scale, 0.23 * scale, 0.063 * scale);
        for (const side of [-1, 1]) {
          this.jobAddDetail(job, coal, x + (frontX * 0.248 + frontZ * side * 0.085) * scale, 1.52 * scale,
            z + (frontZ * 0.248 - frontX * side * 0.085) * scale, yaw, 0.032 * scale, 0.042 * scale, 0.032 * scale);
        }
      }

      let drifts = 0;
      for (const [i, yard] of yards.entries()) {
        if (drifts >= 62) break;
        const side = i % 2 === 0 ? 1 : -1;
        const distance = 3.1 + i % 4;
        const x = yard.x + Math.cos(yard.yaw) * side * distance + Math.sin(yard.yaw) * 1.1;
        const z = yard.z - Math.sin(yard.yaw) * side * distance + Math.cos(yard.yaw) * 1.1;
        const radius = 1.7 + i % 5 * 0.24;
        if (!available({ x, z }, radius)) continue;
        ornaments.push({ x, z, radius });
        this.jobAddDetail(job, powder, x, -0.03, z, yard.yaw + i * 0.7, radius, 0.21 + i % 5 * 0.065, radius * 0.62);
        drifts++;
      }

      const landscapeOccupied: OsmPoint2D[] = [...planted];
      const landscapeClear = (pt: OsmPoint2D, r: number) =>
        Math.hypot(pt.x, pt.z) < 255 &&
        !nearSupercharger(pt, r + 1.0) && !onPath(pt,r) &&
        clearance.clear(pt, r) &&
        !landscapeOccupied.some(q => Math.hypot(q.x - pt.x, q.z - pt.z) < r + 2.4) &&
        !ornaments.some(q => Math.hypot(q.x - pt.x, q.z - pt.z) < r + q.radius);

      let fenceRuns = 0;
      for (let rIdx = 0; rIdx < snapshot.roads.length && fenceRuns < 18; rIdx++) {
        const road = snapshot.roads[rIdx];
        for (let i = 1; i < road.points.length && fenceRuns < 18; i++) {
          const a = road.points[i - 1], b = road.points[i];
          const dx = b.x - a.x, dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 12) continue;
          const tx = dx / len, tz = dz / len;
          const nx = -tz, nz = tx;
          const side = (rIdx + i) % 2 === 0 ? 1 : -1;
          const fx = (a.x + b.x) * 0.5 + nx * side * (road.widthM * 0.5 + 3.4);
          const fz = (a.z + b.z) * 0.5 + nz * side * (road.widthM * 0.5 + 3.4);
          if (!landscapeClear({ x: fx, z: fz }, 2.6)) continue;
          landscapeOccupied.push({ x: fx, z: fz });
          fenceRuns++;
          const yaw = Math.atan2(tx, tz);
          const posts = 4;
          const span = 8.4;
          for (let p = 0; p < posts; p++) {
            const u = (p / (posts - 1) - 0.5) * span;
            this.jobAddDetail(job, fenceWoodMat, fx + tx * u, 0.52, fz + tz * u, yaw, 0.14, 1.04, 0.14);
          }
          this.jobAddDetail(job, fenceWoodMat, fx, 0.42, fz, yaw, 0.10, 0.10, span);
          this.jobAddDetail(job, fenceWoodMat, fx, 0.80, fz, yaw, 0.10, 0.10, span);
          this.jobAddDetail(job, roofSnow, fx, 0.88, fz, yaw, 0.14, 0.08, span);
        }
      }

      let boulderClusters = 0;
      const birches: OsmPoint2D[] = [];
      let gazebos = 0;
      for (let ring = 14; ring <= 215 && (boulderClusters < 28 || birches.length < 32); ring += 18) {
        for (let step = 0; step < 12; step++) {
          const ang = (step / 12) * Math.PI * 2 + ring * 0.17;
          const px = Math.cos(ang) * ring;
          const pz = Math.sin(ang) * ring;
          if (!landscapeClear({ x: px, z: pz }, 2.4)) continue;
          const hash = Math.abs(Math.sin(px * 12.9898 + pz * 78.233));

          if (gazebos < 4 && ring >= 26 && ring <= 145 && hash > 0.84) {
            gazebos++;
            plazaSpots.push({ x: px, z: pz });
            landscapeOccupied.push({ x: px, z: pz });
            this.jobAddDetail(job, aoShadowMat, px, 0.022, pz, 0, 5.2, 5.2);
            for (const [cx, cz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
              this.jobAddDetail(job, cedar, px + cx, 1.35, pz + cz, 0, 0.18, 2.7, 0.18);
            }
            this.jobAddDetail(job, cedar, px, 2.95, pz, 0, 3.2, 0.65, 3.2);
            this.jobAddDetail(job, snow, px, 3.28, pz, 0, 3.4, 0.24, 3.4);
            this.jobAddDetail(job, lampOrbMat, px, 2.42, pz, 0, 0.24, 0.24, 0.24);
            this.jobAddDetail(job, lightPool, px, 0.068, pz, 0, 7.2, 7.2);
            this.jobAddDetail(job, starGold, px, 3.68, pz, 0, 0.42, 0.42, 0.42);
          } else if (birches.length < 28 && hash > 0.45) {
            landscapeOccupied.push({ x: px, z: pz });
            birches.push({ x: px, z: pz });
          } else if (boulderClusters < 24) {
            boulderClusters++;
            landscapeOccupied.push({ x: px, z: pz });
            const sc = 0.72 + (hash % 0.65);
            this.jobAddDetail(job, aoShadowMat, px, 0.021, pz, 0, 2.8 * sc, 2.4 * sc);
            this.jobAddDetail(job, graniteMat, px, 0.38 * sc, pz, hash * 5.0, 1.15 * sc, 0.72 * sc, 0.92 * sc);
            this.jobAddDetail(job, powder, px, .87 * sc, pz, hash * 5, 1.07 * sc, .34 * sc, .85 * sc);
            this.jobAddDetail(job, powder, px + .95 * sc, .59 * sc, pz + .45 * sc, hash * 2.1, .61 * sc, .21 * sc, .53 * sc);
            if (ring < 95) {
              this.jobAddDetail(job, shrubMat, px - 1.04, 0, pz + .63, ang, sc, sc, sc);
              this.jobAddDetail(job, powder, px - .74, -.06, pz + .45, ang, 1.32, .39, .87);
            }
            this.jobAddDetail(job, graniteMat, px + 0.95 * sc, 0.26 * sc, pz + 0.45 * sc, hash * 2.1, 0.65 * sc, 0.46 * sc, 0.58 * sc);
          }
        }
      }
      job.phase3Birches = birches;
      job.phase3Step = 3;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    const castTreeShadow = !isConstrainedGpu();
    if (job.phase3Step === 3) {
      const tiers = [{ y: 0.84, r: 1.75, h: 2.05 }, { y: 1.79, r: 1.43, h: 1.87 },
        { y: 2.74, r: 1.07, h: 1.6 }, { y: 3.62, r: 0.74, h: 1.49 }];
      const treeScale = (p: OsmPoint2D) => 0.78 + Math.abs(Math.sin(p.x * 16.84 + p.z * 9.15)) * 0.49;
      const trees = sprucePlanes.map((geo, column) => {
        const mesh = new THREE.InstancedMesh(geo, spruceMaterial, Math.ceil(planted.length / 2) * 3);
        mesh.count = 0;
        mesh.castShadow = castTreeShadow;
        mesh.name = 'Winter spruce ' + column;
        return mesh;
      });
      const nearTrees = new Set(planted.filter(p => p.x*p.x+p.z*p.z < 72**2)
        .sort((a,b) => a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z).slice(0,32));
      const closeTrees = new THREE.InstancedMesh(branches,branchMat, nearTrees.size);
      closeTrees.count=0;
      const fairyLights:number[]=[];
      let festiveTrees = 0;
      planted.forEach((p, i) => {
        const scale = treeScale(p);
        const yaw = (p.x + p.z) * 0.7;
        const gy = groundY(p.x, p.z);
        this.jobAddDetail(job, aoShadowMat, p.x, 0.021, p.z, 0, 6.2 * scale, 6.2 * scale);
        const mesh = trees[i % 2];
        const dist2=p.x*p.x+p.z*p.z;
        job.snowLight.stamp(p.x+1.12*scale,p.z+.82*scale,5.3*scale,2.7*scale,-.64,0,.85);
        const detailed=nearTrees.has(p);
        const planes = detailed || dist2 > 95 * 95 ? 2 : 3;
        if (detailed) {
          detailTransform.position.set(p.x,gy,p.z);
          detailTransform.rotation.set(0,yaw,0);
          detailTransform.scale.setScalar(scale);
          detailTransform.updateMatrix();
          closeTrees.setMatrixAt(closeTrees.count++,detailTransform.matrix);
          this.jobAddDetail(job, powder, p.x, -.155, p.z, yaw, 1.67*scale,.27*scale,1.27*scale);
        }
        detailTransform.position.set(p.x, gy + 2.7 * scale, p.z);
        detailTransform.scale.set(3.2 * scale, 5.42 * scale, 1);
        for (let j = 0; j < planes; j++) {
          detailTransform.rotation.set(0, yaw + j * Math.PI / planes, 0);
          detailTransform.updateMatrix();
          mesh.setMatrixAt(mesh.count++, detailTransform.matrix);
        }
        const nearRoad = !!clearance.nearestStreet(p, 18);
        const nearPlaza = plazaSpots.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 22);
        const festive = (nearRoad || nearPlaza) && i % 2 === 0 && festiveTrees < 28;
        if (festive) {
          festiveTrees++;
          const stars = dist2 < 100**2 ? job.treetops : job.lanterns;
          stars.push(new THREE.Vector3(p.x, gy + 5.38 * scale, p.z));
          this.jobAddDetail(job, starGold, p.x, 5.38 * scale, p.z, 0, 0.42 * scale, 0.42 * scale);
          this.jobAddDetail(job, starGold, p.x, 5.38 * scale, p.z, Math.PI / 2, 0.42 * scale, 0.42 * scale);
          this.jobAddDetail(job, lightPool, p.x, 0.068, p.z, 0, 7.5 * scale, 7.5 * scale);
          if (p.x * p.x + p.z * p.z <= 140 * 140) {
            this.jobAddDetail(job, marketRed, p.x + 0.9 * scale, 0.26, p.z + 0.6 * scale, yaw + 0.4, 0.48, 0.46, 0.48);
            this.jobAddDetail(job, marketCream, p.x - 0.85 * scale, 0.22, p.z + 0.75 * scale, yaw - 0.3, 0.42, 0.38, 0.42);
            if (dist2 < 100**2) {
              stringSpruce(fairyLights,p.x,gy,p.z,scale,yaw,detailed ? branches : undefined);
              fairyLights.push(p.x,gy+5.38*scale,p.z);
            }
            else for (const [tier, { y, r }] of tiers.entries()) {
              const bulbs = 11 - tier * 2;
              for (let k = 0; k < bulbs; k++) {
                const angle = k / bulbs * Math.PI * 2 + yaw + tier * 0.24;
                const width = (k % 3 === 0 ? 0.093 : 0.062) * scale;
                this.jobAddDetail(job, lightStrings[(k + tier) % lightStrings.length],
                  p.x + Math.cos(angle) * r * scale * 0.76, (y + 0.36 + 0.13 * Math.sin(angle * 3)) * scale,
                  p.z + Math.sin(angle) * r * scale * 0.76, 0, width, width, width);
              }
            }
          }
        }
      });
      if (fairyLights.length) {
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(fairyLights,3));
        job.resources.geometries.push(geo);
        geo.setAttribute('bulbScale',new THREE.BufferAttribute(new Float32Array(fairyLights.length/3).fill(.55),1));
        job.group.add(new THREE.Points(geo,festiveBulbs));
      }
      job.resources.instances.push(closeTrees);
      if (closeTrees.count) job.group.add(closeTrees);
      for (const mesh of trees) {
        job.resources.instances.push(mesh);
        job.group.add(mesh);
      }
      job.phase3Step = 4;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    const birches = job.phase3Birches ?? [];
    if (birches.length) {
      const birchTrunks = new THREE.InstancedMesh(birchTrunkGeo, birchBarkMat, birches.length);
      const birchCrowns = new THREE.InstancedMesh(birchCrownGeo, birchCrownMat, birches.length);
      birches.forEach((p, i) => {
        const scale = 0.85 + Math.abs(Math.sin(p.x * 11.3 + p.z * 7.7)) * 0.42;
        const yaw = (p.x * 0.5 + p.z * 0.9);
        const gy = groundY(p.x, p.z);
        this.jobAddDetail(job, aoShadowMat, p.x, 0.021, p.z, 0, 2.6 * scale, 2.6 * scale);
        detailTransform.position.set(p.x, gy, p.z);
        detailTransform.rotation.set(0, yaw, Math.sin(p.x + p.z) * 0.04);
        detailTransform.scale.set(scale, scale * 1.08, scale);
        detailTransform.updateMatrix();
        birchTrunks.setMatrixAt(i, detailTransform.matrix);
        birchCrowns.setMatrixAt(i, detailTransform.matrix);
        if (p.x*p.x + p.z*p.z < 95**2 && i % 3 !== 2) {
          const x = p.x + Math.cos(yaw)*.84, z = p.z + Math.sin(yaw)*.84;
          this.jobAddDetail(job, shrubMat, x, 0, z, yaw, scale, scale, scale);
          this.jobAddDetail(job, powder, x, -.07, z, yaw, 1.23, .36, .76);
        }
      });
      birchTrunks.castShadow = castTreeShadow;
      birchTrunks.receiveShadow = true;
      birchCrowns.castShadow = false;
      birchCrowns.receiveShadow = true;
      job.resources.instances.push(birchTrunks, birchCrowns);
      job.group.add(birchTrunks, birchCrowns);
    }

    job.detailKeys = [...job.details.keys()];
    job.detailIdx = 0;
    job.phase = 4;
    return performance.now() - tStart < budgetMs;
  }

  private stepPhase4Finalize(job: MapBuildJob, tStart: number, budgetMs: number): boolean {
    if (job.phase4Step === 0) {
      const keys = job.detailKeys ?? [];
      while (job.detailIdx < keys.length) {
        const material = keys[job.detailIdx++];
        const bucket = job.details.get(material);
        if (bucket?.matrices.length) {
          const geometry = material === shrubMat ? shrub : material === logWood ? logBeam : material === bayWood ? bayGeometry : material === powder ? drift : material === hat ? topHat : material === graniteMat ? graniteRock : material === snowmanSnow || material === coal ? snowBall :
            material === carrot ? nose : material === scarfMat ? scarf : material === starGold ? starGeometry : [footprint, lightPool, aoShadowMat, zebraMat].includes(material as THREE.MeshBasicMaterial) ? floorPlane :
            material === canopyWood || material === canopySnow ? canopyGeometry : material === firWreath ? fir :
            material === spireMat ? spireCone :
            material === icicleMaterial ? icicle : [lampOrbMat, berries, ...lightStrings].includes(material as THREE.MeshBasicMaterial) ? bulb :
            ([glass, glassStar, glassCandles, glassTree, windowRound, windowArch, gigaAtriumMat, gigaSignMat, ...cottageDoors] as THREE.Material[]).includes(material) ? pane : boxUnit;
          const mesh = new THREE.InstancedMesh(geometry, material, bucket.matrices.length);
          bucket.matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
          if (bucket.colors) {
            for (let index = 0; index < bucket.colors.length; index++) {
              mesh.setColorAt(index, workColor.set(bucket.colors[index]));
            }
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          }
          mesh.castShadow = [churchWall, spireMat, gigaParapetMat, gigaCanopyDarkMat, gigaHvacMat].includes(material as THREE.MeshStandardMaterial);
          mesh.receiveShadow = material !== aoShadowMat && material !== lightPool && material !== zebraMat &&
            (mesh.castShadow || [powder, snowmanSnow, hat, lampIronMat, marketRed, graniteMat, fenceWoodMat, cottageTrimMat, shutterMat, scarfMat, gigaDockMat].includes(material as THREE.MeshStandardMaterial));
          job.resources.instances.push(mesh);
          job.group.add(mesh);
        }
        if ((job.detailIdx % 3 === 0 || (bucket?.matrices.length ?? 0) > 400) && performance.now() - tStart >= budgetMs) {
          return false;
        }
      }
      job.phase4Step = 1;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase4Step === 1) {
      if (job.signalLensEntries.length) {
        const lenses = new THREE.InstancedMesh(signalLensGeo, signalLensMat, job.signalLensEntries.length);
        for (let i = 0; i < job.signalLensEntries.length; i++) {
          lenses.setMatrixAt(i, job.signalLensEntries[i].matrix);
          lenses.setColorAt(i, sigGreenOff);
        }
        if (lenses.instanceColor) lenses.instanceColor.needsUpdate = true;
        job.resources.instances.push(lenses);
        job.group.add(lenses);
        job.signalLenses = lenses;
      }

      if (job.vents.length) {
        const geometry = new THREE.BufferGeometry();
        const attribute = new THREE.BufferAttribute(new Float32Array(job.vents.length * 12), 3);
        job.vents.forEach((v, i) => {
          for (let k = 0; k < 4; k++) attribute.setXYZ(4 * i + k, v.x, v.y, v.z);
        });
        geometry.setAttribute('position', attribute);
        job.resources.geometries.push(geometry);
        const smoke = new THREE.Points(geometry, smokeMaterial);
        smoke.frustumCulled = false;
        job.group.add(smoke);
      }

      this.street.mount(job.shops, job.group, job.resources.instances);
      job.phase4GlbEntries = [...job.glbPlacements.entries()];
      job.phase4GlbIdx = 0;
      job.glbPlacements.clear();
      job.phase4Step = 2;
      if (performance.now() - tStart >= budgetMs) return false;
    }

    if (job.phase4Step === 2) {
      const glbEntries = job.phase4GlbEntries ?? [];
      while (job.phase4GlbIdx < glbEntries.length) {
        const [file, placements] = glbEntries[job.phase4GlbIdx++];
        mountInstancedHouseGroup(file, placements, job.group, job.resources.instances);
        if (performance.now() - tStart >= budgetMs) return false;
      }
      job.phase4Step = 3;
    }

    // Atomic double-buffered swap into the scene with amortized disposal of retired GPU resources
    const oldContent = this.activeContent;
    oldContent.remove(this.celebrationGroup, this.street.group);
    this.group.remove(oldContent);
    oldContent.traverse((obj) => {
      obj.userData = { ...obj.userData, disposed: true };
    });
    oldContent.clear();

    this.retireResourceBag(this.activeResources);

    this.celebrationGroup.clear();
    this.celebrationNodes = [];
    this.celebrationGroup.position.set(0, 0, 0);
    this.street.setWalks(job.walks);
    job.group.add(this.celebrationGroup, this.street.group);
    job.group.position.set(0, 0, 0);
    job.skyline.activate();
    job.group.add(job.skyline.mesh);
    this.activeContent = job.group;
    snowField.activate(job.snowLight);
    this.group.add(this.activeContent);

    this.villageLights.group.position.set(0, 0, 0);
    this.activeResources = job.resources;
    activeSuperchargerMaps.set(this, job.superchargers);
    this.crossings = job.crossings;
    this.buildingTargets = job.buildingTargets;
    this.roofHeights.clear();
    for (const target of this.buildingTargets) this.roofHeights.set(target.id, target.roofY);
    this.signalLenses = job.signalLenses;
    this.signalLensMeta = job.signalLensEntries.map(({ role, phase }) => ({ role, phase }));
    this.signalLensStates = new Int8Array(this.signalLensMeta.length);
    this.signalLensStates.fill(-1);
    this.gigaFacadeSlots = job.gigaFacadeSlots;
    this.mapData.snapshot = job.snapshot;
    this.mapData.clearance = job.clearance;
    this.mapData.churches = job.churches;
    this.mapData.lakes = job.lakes;
    this.mapData.woodlands = job.woodlands;
    this.mapData.elevation = job.elevation;

    for (const target of this.buildingTargets) {
      if (this.celebrated.has(target.id)) {
        this.spawnCelebrationStar(target.x, target.roofY, target.z);
      }
    }
    roadLanterns.reset(job.roadLights);
    this.villageLights.setLanterns(job.lanterns, job.treetops);
    this.pendingJob = null;
    return true;
  }

  private stepPendingJob(budgetMs: number): void {
    const job = this.pendingJob;
    if (!job) return;
    const tStart = performance.now();
    if (job.phase === 0) {
      if (!this.stepPhase0Surfaces(job, tStart, budgetMs)) return;
    }
    if (job.phase === 1) {
      if (!this.stepPhase1Buildings(job, tStart, budgetMs)) return;
    }
    if (job.phase === 2) {
      if (!this.stepPhase2RoadPropsAndMerge(job, tStart, budgetMs)) return;
    }
    if (job.phase === 3) {
      if (!this.stepPhase3Nature(job, tStart, budgetMs)) return;
    }
    if (job.phase === 4) {
      this.stepPhase4Finalize(job, tStart, budgetMs);
    }
  }

  update(snapshot: OsmMapSnapshot, elevation?: (x: number, z: number) => number, elevationVersion = 0): void {
    const kitRev = this.houseMode === 'all_new' ? getModularKitRevision() : 0;
    const nextKey = `${snapshot.version}:${elevation ? elevationVersion : 'flat'}:${this.houseMode}:${kitRev}`;
    if (this.buildKey !== nextKey) {
      const canDeferRestart =
        this.pendingJob !== null &&
        this.pendingJob.snapshot.version === snapshot.version &&
        this.buildHouseMode === this.houseMode;
      if (!canDeferRestart) {
        this.buildKey = nextKey;
        this.buildHouseMode = this.houseMode;
        this.discardPendingJob();
        const horizon = skyline(snapshot, elevation);
        horizon.preview(this.mapData.snapshot);
        this.group.add(horizon.mesh);
        const resources = createResourceBag();
        resources.geometries.push(horizon.mesh.geometry);
        this.pendingJob = {
          skyline: horizon,
          snowLight: new SnowLight(),
          key: nextKey,
          snapshot,
          elevation,
          group: new THREE.Group(),
          resources,
          phase: 0,
          phase0Step: 0,
          phase0WaterIdx: 0,
          phase0WoodIdx: 0,
          junctions: new Map(),
          roadSegs: [],
          crossings: new Map(),
          churches: [],
          lakes: [],
          woodlands: [],
          yards: [],
          shops: new Map(), walks: [], lamps: [], paths: [], doors: [],
          treetops: [], roadLights: [], lanterns: [],
          vents: [],
          buildingTargets: [],
          signalLensEntries: [],
          details: new Map(),
          batches: new Map(),
          modularBatches: new Map(),
          glbPlacements: new Map(),
          buildingIndex: 0,
          gigaCount: 0,
          heroHouseCount: 0,
          facadeVerticesLeft: isConstrainedGpu() ? 180_000 : 650_000,
          greenhouseCount: 0,
          phase2Step: 0,
          batchMergeIdx: 0,
          modularBatchIdx: 0,
          phase3Step: 0,
          phase3PoiIdx: 0,
          phase4Step: 0,
          detailIdx: 0,
          phase4GlbIdx: 0,
          superchargers: [],
          superchargerSpots: [],
          gigaFacadeSlots: [],
        };
      }
    }

    const r = this.retiringResources;
    const retiringCount =
      r.geometries.length + r.instances.length + r.dynamicAssets.length + r.superchargers.length;
    if (this.pendingJob) {
      // Keep frame pacing silky smooth on constrained GPUs during incremental chunk builds
      const budgetMs = this.activeContent.children.length <= 1 ? 32 : isConstrainedGpu() ? 3.5 : 9.0;
      this.stepPendingJob(budgetMs);
      this.stepRetiringDisposal(retiringCount > 50 ? 6 : 3);
    } else {
      this.stepRetiringDisposal(retiringCount > 30 ? 8 : 4);
    }
  }

  isBuildIdle(): boolean {
    return this.pendingJob === null;
  }

  nextStreet(road: OsmRoadRibbon, car: OsmPoint2D, heading: number): {name: string; meters: number; turn?: 'left' | 'right' | 'straight'} | undefined {
    let nearest = Infinity, along = 0, direction = 1, total = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i-1], b = road.points[i];
      const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
      if (!length) continue;
      const t = THREE.MathUtils.clamp(((car.x-a.x)*dx+(car.z-a.z)*dz)/(length*length),0,1);
      const distance = Math.hypot(car.x-a.x-t*dx,car.z-a.z-t*dz);
      if (distance < nearest) {
        nearest = distance;
        along = total + t*length;
        direction = dx*Math.sin(heading)-dz*Math.cos(heading) >= 0 ? 1 : -1;
      }
      total += length;
    }
    const list = this.crossings.get(road);
    if (!list || list.length === 0) return undefined;
    let bestEntry: CrossingEntry | undefined;
    let bestMeters = Infinity;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const meters = (c.distance - along) * direction;
      if (meters >= 4 && meters <= 250 && meters < bestMeters) {
        bestMeters = meters;
        bestEntry = c;
      }
    }
    if (!bestEntry) return undefined;
    let turn: 'left' | 'right' | 'straight' = 'straight';
    if (!bestEntry.isCross) {
      const fwdX = bestEntry.roadDx * direction;
      const fwdZ = bestEntry.roadDz * direction;
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const dot = bestEntry.branchDx * rightX + bestEntry.branchDz * rightZ;
      if (dot > 0.35) turn = 'right';
      else if (dot < -0.35) turn = 'left';
    }
    return { name: bestEntry.name, meters: Math.round(bestMeters / 5) * 5, turn };
  }
}
