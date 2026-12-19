import * as THREE from 'three';
import { batchTeam, dressSleigh } from './winterTeam';
import { HolidayThemeId } from '../core/environment';
import {
  addMorphTargets,
  evaluateReindeerGait,
  SpringDamper,
  WindChain,
} from './pixarAnimation';
import {
  createSparklingSnowMaterial,
  createTimberWallTexture,
  createVolumetricBeamMaterial,
  createWarmWindowTexture,
  getAnamorphicFlareTexture,
  getSoftGlowTexture,
} from './pixarMaterials';
import {
  createAccurateCybertruck,
  createAccurateOptimusGen2,
  createAccurateTeslaSemi,
  SemiLivery,
} from './teslaModels';

let timberWallTex: THREE.CanvasTexture | null = null;
let warmWinTex: THREE.CanvasTexture | null = null;

function getTimberTex(): THREE.CanvasTexture {
  if (!timberWallTex) timberWallTex = createTimberWallTexture('#7a1826');
  return timberWallTex;
}

function getWinTex(): THREE.CanvasTexture {
  if (!warmWinTex) warmWinTex = createWarmWindowTexture();
  return warmWinTex;
}

export interface PixarSleighStyleOptions {
  goldenSleigh: boolean;
  cyberReindeer: boolean;
}

export interface PixarSleighHandle {
  readonly team: readonly THREE.Group[];
  group: THREE.Group;
  update(dt: number, speedKmh: number, turnRate: number, accel: number, time: number): void;
  triggerReaction(kind: 'hohoho' | 'landmark' | 'gift'): void;
  setStoppedMode(stoppedSec: number): void;
  setTheme(theme: HolidayThemeId): void;
  setStyle(opts: PixarSleighStyleOptions): void;
  getTrailOrigin(out: THREE.Vector3): THREE.Vector3;
}

interface ReindeerAnim {
  group: THREE.Group;
  slotX: number;
  slotZ: number;
  row: number;
  isRudolph: boolean;
  torsoMesh: THREE.Mesh;
  craniumMesh: THREE.Mesh;
  eyes: THREE.Mesh[];
  catchlights: THREE.Mesh[];
  cyberVisor: THREE.Mesh;
  ears: THREE.Mesh[];
  fl: THREE.Group;
  flShin: THREE.Group;
  fr: THREE.Group;
  frShin: THREE.Group;
  bl: THREE.Group;
  blShin: THREE.Group;
  br: THREE.Group;
  brShin: THREE.Group;
  headGroup: THREE.Group;
  phaseOffset: number;
  blinkTimer: number;
  blinkVal: number;
  breathPuffs: THREE.Sprite[];
}

interface ReinSpan {
  segA: THREE.Mesh;
  segB: THREE.Mesh;
  fromIdx: number; // -1 for Santa's mitten
  toIdx: number;
  side: -1 | 1;
  sagBase: number;
  sagSpeed: number;
}

const _segDir = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

function orientSegmentBetween(
  mesh: THREE.Mesh,
  a: THREE.Vector3,
  b: THREE.Vector3
): void {
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  _segDir.subVectors(b, a);
  const len = _segDir.length();
  mesh.scale.set(1, 1, Math.max(0.01, len));
  if (len > 0.0001) {
    _segDir.multiplyScalar(1 / len);
    mesh.quaternion.setFromUnitVectors(_zAxis, _segDir);
  }
}

export function createPixarSantaSleigh(winter = false): PixarSleighHandle {
  const root = new THREE.Group();

  const crimsonPaint = new THREE.MeshPhysicalMaterial({
    color: '#c80e2b',
    metalness: 0.35,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });

  const sleighHullMat = crimsonPaint.clone();

  const velvetMat = new THREE.MeshPhysicalMaterial({
    color: '#8f0a20',
    roughness: 0.85,
    sheen: 0.85,
    sheenColor: new THREE.Color('#ff5e73'),
    sheenRoughness: 0.45,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: '#ffd166',
    metalness: 0.88,
    roughness: 0.2,
  });

  const runnerTrimMat = goldMat.clone();

  if(winter){
    runnerTrimMat.emissive.set('#cf8726');
    runnerTrimMat.emissiveIntensity=.33;
  }

  const snowFurMat = new THREE.MeshPhysicalMaterial({
    color: '#f8f5ef',
    roughness: 0.85,
    sheen: 0.65,
    sheenColor: new THREE.Color('#ffffff'),
  });

  const sleighBodyGroup = new THREE.Group();
  root.add(sleighBodyGroup);

  // Sculpted Baroque / Disney side profiles using THREE.Shape + beveled ExtrudeGeometry
  const sideShape = new THREE.Shape();
  sideShape.moveTo(-1.35, 0.35);
  sideShape.bezierCurveTo(-1.45, 0.95, -1.25, 1.48, -0.78, 1.48);
  sideShape.bezierCurveTo(-0.45, 1.48, -0.25, 0.95, 0.05, 0.92);
  sideShape.bezierCurveTo(0.45, 0.88, 0.78, 1.12, 1.18, 1.24);
  sideShape.bezierCurveTo(1.42, 1.3, 1.48, 0.95, 1.24, 0.62);
  sideShape.bezierCurveTo(0.95, 0.32, 0.35, 0.3, -1.35, 0.35);

  const sideGeo = new THREE.ExtrudeGeometry(sideShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 18,
  });
  sideGeo.rotateY(Math.PI * 0.5);

  for (const sx of [-0.88, 0.76]) {
    const sideMesh = new THREE.Mesh(sideGeo, sleighHullMat);
    sideMesh.position.set(sx, 0.15, 0.65);
    sleighBodyGroup.add(sideMesh);
  }

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.18, 2.35), sleighHullMat);
  floorMesh.position.set(0, 0.56, 0.62);
  sleighBodyGroup.add(floorMesh);

  const backrestMesh = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.82, 0.24), sleighHullMat);
  backrestMesh.position.set(0, 1.08, 1.72);
  backrestMesh.rotation.x = -0.24;
  const backrestTrim = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 1.46, 6, 10), goldMat);
  backrestTrim.rotation.z = Math.PI * 0.5;
  backrestTrim.position.set(0, 1.50, 1.82);
  sleighBodyGroup.add(backrestMesh, backrestTrim);

  // Warm Crimson/Gold Rear Sleigh Tail Lanterns + Front Golden Bow Emblem
  const rearSleighLampMat = new THREE.MeshBasicMaterial({ color: '#ff364c', toneMapped: false });
  for (const side of [-0.74, 0.74]) {
    const rLamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), rearSleighLampMat);
    rLamp.position.set(side, 0.98, 1.92);
    sleighBodyGroup.add(rLamp);
  }
  if (winter) {
    dressSleigh(sleighBodyGroup,runnerTrimMat,new THREE.MeshBasicMaterial({color:'#fff1ab',toneMapped:false}),snowFurMat);
    for(const side of [-1,1]){
      const light=new THREE.Sprite(new THREE.SpriteMaterial({map:getSoftGlowTexture(),color:'#ff5625',
        transparent:true,blending:THREE.AdditiveBlending,opacity:.81,depthWrite:false}));
      light.position.set(side*.74,.98,2.025);
      light.scale.set(.55,.55,1);
      sleighBodyGroup.add(light);
    }
  }
  const bowOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
  bowOrb.position.set(0, 1.24, -0.78);
  sleighBodyGroup.add(bowOrb);

  const seatCushion = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.92, 8, 12), velvetMat);
  seatCushion.rotation.z = Math.PI * 0.5;
  seatCushion.position.set(0, 0.85, 0.88);
  sleighBodyGroup.add(seatCushion);

  const frontCowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.84, 0.55, 16, 1, false, 0, Math.PI),
    sleighHullMat
  );
  frontCowl.rotation.z = Math.PI * 0.5;
  frontCowl.rotation.x = -0.35;
  frontCowl.position.set(0, 1.05, -0.38);
  sleighBodyGroup.add(frontCowl);

  // Curved Golden Runners via TubeGeometry splines + ornate curled tips & filigree side rails
  for (const rx of [-0.82, 0.82]) {
    const runnerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx, 0.18, 2.08),
      new THREE.Vector3(rx, 0.12, 0.95),
      new THREE.Vector3(rx, 0.12, -0.45),
      new THREE.Vector3(rx, 0.44, -1.08),
      new THREE.Vector3(rx, 0.90, -1.20),
      new THREE.Vector3(rx, 1.04, -0.90),
    ]);
    sleighBodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(runnerCurve, 30, 0.058, 8, false), runnerTrimMat));
    const curlTip = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), runnerTrimMat);
    curlTip.position.set(rx, 1.04, -0.90);
    sleighBodyGroup.add(curlTip);

    for (const sz of [1.4, 0.35, -0.45]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.46, 8), runnerTrimMat);
      strut.position.set(rx, 0.34, sz);
      sleighBodyGroup.add(strut);
    }

    const trimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx * 1.06, 1.62, 1.45),
      new THREE.Vector3(rx * 1.06, 1.08, 0.65),
      new THREE.Vector3(rx * 1.06, 1.4, -0.48),
    ]);
    sleighBodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(trimCurve, 20, 0.035, 6, false), runnerTrimMat));
  }

  // Spring-Physics Swinging Brass Bow Lantern
  const lanternArm = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 6, 12, Math.PI), goldMat);
  lanternArm.rotation.y = Math.PI * 0.5;
  lanternArm.position.set(0, 1.38, -0.78);
  sleighBodyGroup.add(lanternArm);

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(0, 1.36, -0.98);
  const lanternBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshBasicMaterial({ color: '#fff3c4', toneMapped: false })
  );
  lanternBulb.position.y = -0.14;
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.16, 6), goldMat);
  lanternCap.position.y = -0.02;
  const sleighLight = new THREE.PointLight('#ffcc75', 6.0, 18);
  sleighLight.position.set(0, -0.05, -0.15);
  lanternPivot.add(lanternBulb, lanternCap, sleighLight);
  sleighBodyGroup.add(lanternPivot);

  // Overflowing Burlap Gift Sack + Spring-Damped G-Force Gift Pack!
  const sack = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 14, 12),
    new THREE.MeshStandardMaterial({ color: '#8a5d3b', roughness: 0.92 })
  );
  sack.scale.set(1.05, 0.92, 0.85);
  sack.position.set(0, 1.26, winter ? 1.19 : 1.35);
  sleighBodyGroup.add(sack);

  const giftPackGroup = new THREE.Group();
  giftPackGroup.position.set(0, 1.56, 1.28);
  const giftSpecs = [
    { x: -0.36, y: 0.1, z: -0.03, col: '#1f8a52', rib: '#ffd166', s: 0.42 },
    { x: 0.34, y: 0.16, z: 0.1, col: '#e62e3d', rib: '#fff6e0', s: 0.38 },
    { x: 0.02, y: 0.28, z: -0.08, col: '#2c68c9', rib: '#ffd166', s: 0.35 },
  ];
  for (const gp of giftSpecs) {
    const gift = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(gp.s, gp.s, gp.s),
      new THREE.MeshPhysicalMaterial({ color: gp.col, roughness: 0.35, clearcoat: 0.5 })
    );
    const ribMat = new THREE.MeshStandardMaterial({ color: gp.rib, metalness: 0.6, roughness: 0.25 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(gp.s * 1.05, gp.s * 1.05, gp.s * 0.18), ribMat);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(gp.s * 0.18, gp.s * 1.05, gp.s * 1.05), ribMat);
    gift.add(box, r1, r2);
    gift.position.set(gp.x, gp.y, gp.z);
    gift.rotation.set(0.2, gp.x, -0.15);
    giftPackGroup.add(gift);
  }
  sleighBodyGroup.add(giftPackGroup);

  // --- Expressive Pixar Santa with GPU Blend Shapes (Morph Targets!) ---
  const santa = new THREE.Group();
  santa.position.set(0, 1.05, 0.52);

  const santaTorsoPivot = new THREE.Group();
  santa.add(santaTorsoPivot);

  const bellyGeo = new THREE.SphereGeometry(0.42, 20, 16);
  addMorphTargets(bellyGeo, {
    laughJiggle: (x, y, z, out) => {
      if (y < 0.1) {
        const w = (0.1 - y) * 1.6;
        out.set(x * (1 + w * 0.14), y - w * 0.05, z * (1 + w * 0.14) - w * 0.05);
      }
    },
  });
  const santaBelly = new THREE.Mesh(bellyGeo, crimsonPaint);
  santaBelly.scale.set(1.05, 1.15, 0.95);
  santaBelly.position.y = 0.32;
  santaBelly.updateMorphTargets();
  santaTorsoPivot.add(santaBelly);

  const furHem = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.08, 8, 16), snowFurMat);
  furHem.rotation.x = Math.PI * 0.5;
  furHem.position.y = 0.05;
  santaTorsoPivot.add(furHem);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.43, 0.43, 0.11, 16),
    new THREE.MeshStandardMaterial({ color: '#17171f', roughness: 0.4 })
  );
  belt.position.y = 0.26;
  santaTorsoPivot.add(belt);

  const buckle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.024, 6, 4), goldMat);
  buckle.rotation.z = Math.PI * 0.25;
  buckle.position.set(0, 0.26, -0.43);
  santaTorsoPivot.add(buckle);

  // Articulated Santa Head Group + 5 GPU Blend Shapes
  const santaHeadPivot = new THREE.Group();
  santaHeadPivot.position.set(0, 0.88, -0.02);
  santaTorsoPivot.add(santaHeadPivot);

  const headGeo = new THREE.SphereGeometry(0.28, 22, 18);
  addMorphTargets(headGeo, {
    smile: (x, y, z, out) => {
      if (z < -0.1 && Math.abs(x) > 0.06 && y < 0.03) {
        out.y += 0.026;
        out.z -= 0.016;
      }
    },
    hoHoHo: (x, y, z, out) => {
      if (z < -0.15 && Math.abs(x) < 0.095 && y < -0.02) {
        out.z += 0.048;
        out.y -= 0.032;
      }
      if (z < -0.1 && Math.abs(x) > 0.07) {
        out.y += 0.022;
        out.x *= 1.07;
      }
    },
    blink: (x, y, z, out) => {
      if (z < -0.15 && y > 0.01 && y < 0.1 && Math.abs(x) > 0.035) {
        out.y -= 0.018;
      }
    },
    windSquint: (x, y, z, out) => {
      if (z < -0.14 && Math.abs(x) > 0.05 && y > -0.03 && y < 0.05) {
        out.y += 0.022;
        out.z -= 0.014;
      }
    },
    surprise: (_x, y, z, out) => {
      if (z < -0.12 && y > 0.07) out.y += 0.028;
      if (z < -0.14 && y < -0.08) out.y -= 0.024;
    },
  });

  const skinMat = new THREE.MeshPhysicalMaterial({ color: '#f7c8ae', roughness: 0.6, sheen: 0.3 });
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.updateMorphTargets();
  santaHeadPivot.add(headMesh);

  const cheekMat = new THREE.MeshStandardMaterial({ color: '#ef767a', roughness: 0.55 });
  const santaCheeks: THREE.Mesh[] = [];
  const santaEyes: THREE.Mesh[] = [];
  for (const cx of [-0.14, 0.14]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), cheekMat);
    cheek.position.set(cx, -0.04, -0.23);
    santaHeadPivot.add(cheek);
    santaCheeks.push(cheek);

    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 10, 10),
      new THREE.MeshPhysicalMaterial({ color: '#14141d', roughness: 0.08, clearcoat: 1 })
    );
    eye.position.set(cx * 0.68, 0.05, -0.255);
    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.013, 6, 6),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    glint.position.set(0.01, 0.014, -0.032);
    eye.add(glint);
    santaHeadPivot.add(eye);
    santaEyes.push(eye);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), cheekMat);
  nose.position.set(0, 0.01, -0.29);
  santaHeadPivot.add(nose);

  const beardSpheres = [
    [0, -0.16, -0.21, 0.2],
    [-0.12, -0.11, -0.17, 0.14],
    [0.12, -0.11, -0.17, 0.14],
    [0, -0.28, -0.19, 0.15],
  ];
  for (const [bx, by, bz, br] of beardSpheres) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(br, 10, 10), snowFurMat);
    b.position.set(bx, by, bz);
    santaHeadPivot.add(b);
  }
  for (const mx of [-0.08, 0.08]) {
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.07, 4, 8), snowFurMat);
    stache.rotation.z = mx < 0 ? 1.2 : -1.2;
    stache.position.set(mx, -0.05, -0.27);
    santaHeadPivot.add(stache);
  }

  // Dynamic WindChain Floppy Hat Tail + Pom-Pom!
  const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.068, 8, 16), snowFurMat);
  hatBrim.rotation.x = Math.PI * 0.5;
  hatBrim.position.y = 0.19;
  santaHeadPivot.add(hatBrim);

  const hatWindChain = new WindChain(5, 0.16, new THREE.Vector3(0, 0.22, 0));
  const hatSegs: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const r0 = 0.22 - i * 0.045;
    const r1 = 0.17 - i * 0.04;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 10), crimsonPaint);
    seg.geometry.rotateX(Math.PI * 0.5);
    santaHeadPivot.add(seg);
    hatSegs.push(seg);
  }
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), snowFurMat);
  santaHeadPivot.add(pom);

  // Dynamic WindChain Flowing Scarf!
  const scarfWindChain = new WindChain(6, 0.22, new THREE.Vector3(0.16, 0.65, 0.06));
  const scarfSegs: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.055 - i * 0.005, 0.06 - i * 0.005, 1, 8), goldMat);
    seg.geometry.rotateX(Math.PI * 0.5);
    santaTorsoPivot.add(seg);
    scarfSegs.push(seg);
  }

  // Arms + Mittens (Right arm articulated to raise a steaming glögg mug & wave at red lights!)
  const leftMittenPos = new THREE.Vector3(-0.31, 0.44, -0.48);
  const rightMittenPos = new THREE.Vector3(0.31, 0.44, -0.48);

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 8), crimsonPaint);
  leftArm.position.set(-0.36, 0.52, -0.24);
  leftArm.rotation.x = -0.95;
  leftArm.rotation.z = 0.25;
  const leftMitten = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), velvetMat);
  leftMitten.position.set(-0.31, 0.44, -0.48);
  santaTorsoPivot.add(leftArm, leftMitten);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.36, 0.64, -0.1);
  const rightArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 8), crimsonPaint);
  rightArmMesh.position.set(0, -0.12, -0.14);
  rightArmMesh.rotation.x = -0.95;
  rightArmMesh.rotation.z = -0.25;
  const rightMitten = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), velvetMat);
  rightMitten.position.set(-0.05, -0.2, -0.38);

  const gloggMug = new THREE.Group();
  gloggMug.position.set(-0.04, -0.12, -0.46);
  const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.16, 10), crimsonPaint);
  const mugTrim = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.016, 6, 10), goldMat);
  mugTrim.rotation.x = Math.PI * 0.5;
  mugTrim.position.y = 0.08;
  const steamSprites: THREE.Sprite[] = [];
  const softGlowTex = getSoftGlowTexture();
  for (let s = 0; s < 2; s++) {
    const wisp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: softGlowTex,
        color: '#eef7ff',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    wisp.scale.set(0.18, 0.18, 1);
    wisp.position.y = 0.16 + s * 0.08;
    gloggMug.add(wisp);
    steamSprites.push(wisp);
  }
  gloggMug.add(mugBody, mugTrim);
  gloggMug.visible = false;
  rightArmPivot.add(rightArmMesh, rightMitten, gloggMug);
  santaTorsoPivot.add(rightArmPivot);
  sleighBodyGroup.add(santa);

  // --- Sculpted 7-Reindeer Team (3 Pairs + Centered Front Lead Rudolph) with GPU Blend Shapes & Dynamic Live Reins ---
  const furMat = new THREE.MeshPhysicalMaterial({
    color: '#8c5330',
    metalness: 0.0,
    roughness: 0.72,
    sheen: 0.55,
    sheenColor: new THREE.Color('#c9956b'),
  });
  const muzzleMat = new THREE.MeshPhysicalMaterial({ color: '#d8b490', metalness: 0.0, roughness: 0.75 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: '#e6caa2', metalness: 0.0, roughness: 0.55 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: '#1b1614', metalness: 0.0, roughness: 0.35 });
  const reindeerTailMat = new THREE.MeshPhysicalMaterial({
    color: '#f8f5ef',
    metalness: 0.0,
    roughness: 0.85,
    sheen: 0.65,
    sheenColor: new THREE.Color('#ffffff'),
  });
  const reindeerCollarMat = crimsonPaint.clone();
  const reindeerEyeMat = new THREE.MeshPhysicalMaterial({
    color: '#121218',
    roughness: 0.05,
    clearcoat: 1,
  });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const cyberVisorMat = new THREE.MeshBasicMaterial({
    color: '#3cf4ff',
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const rudolphNoseMat = new THREE.MeshBasicMaterial({ color: '#ff2b3d', toneMapped: false });
  const reinMat = goldMat.clone();

  // Shared geometries across all 7 reindeer (each Mesh retains independent morphTargetInfluences)
  const torsoGeo = new THREE.CapsuleGeometry(0.24, 0.68, 10, 16);
  if (winter) {
    // Capsule +Y points to the rump, -Z is the back once the mesh is rotated.
    const pos = torsoGeo.attributes.position;
    const tones = new Float32Array(pos.count*3);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
      const waist=Math.exp(-((y-.13)**2)*36);
      const shoulder=Math.exp(-((y+.31)**2)*39);
      const rump=Math.exp(-((y-.35)**2)*49);
      pos.setXYZ(i,x*(1-.18*waist+.15*rump),y,z*(1.12+.17*shoulder-.19*waist)-.031*shoulder);
      const belly=THREE.MathUtils.smoothstep(z,.08,.23);
      const bib=1-THREE.MathUtils.smoothstep(y,-.55,-.26);
      const tone=.62+.5*THREE.MathUtils.smoothstep(z,-.22,.06);
      tones.set([tone+belly*.48+bib*.45,tone+belly*.92+bib*.86,tone+belly*1.6+bib*1.6],3*i);
    }
    torsoGeo.setAttribute('color',new THREE.BufferAttribute(tones,3));
    torsoGeo.computeVertexNormals();
    furMat.vertexColors=true;
  }
  addMorphTargets(torsoGeo, {
    archSpine: (_x, y, z, out) => {
      const mid = Math.max(0, 1 - Math.abs(y) * 2.2);
      out.z = z - mid * 0.075; // lifts spine upward after +90deg X rotation!
    },
    extendSpine: (x, y, z, out) => {
      out.y = y * 1.1;
      out.x = x * 0.94;
      out.z = z * 0.96;
    },
    breathe: (x, y, z, out) => {
      if (y < 0.05) {
        out.x = x * 1.07;
        out.z = z * 1.07;
      }
    },
  });

  const craniumGeo = new THREE.SphereGeometry(0.18, 16, 14);
  addMorphTargets(craniumGeo, {
    blink: (_x, y, z, out) => {
      if (z < -0.05 && y > 0.01 && y < 0.09) out.y -= 0.016;
    },
    earPerk: (_x, y, z, out) => {
      if (y > 0.06) out.z = z - 0.025;
    },
    snoutFlare: (x, y, z, out) => {
      if (z < -0.1 && y < 0) {
        out.x = x * 1.1;
        out.z = z - 0.018;
      }
    },
  });

  const chestFluffGeo = new THREE.SphereGeometry(0.22, 10, 10);
  const tailGeo = winter ? new THREE.SphereGeometry(.084,8,6).scale(1,1.52,.83) : new THREE.ConeGeometry(0.08, 0.24, 8);
  const breastBand = new THREE.TorusGeometry(.261,.026,6,16).scale(1,1.13,1);
  const sideStrap = new THREE.CylinderGeometry(.021,.021,.72,6).rotateX(Math.PI/2);
  const browTine = new THREE.CylinderGeometry(.005,.021,.215,6);
  const browSpur = new THREE.CylinderGeometry(.004,.016,.18,6);
  const collarGeo = new THREE.TorusGeometry(0.25, 0.045, 8, 14);
  const bellGeo = new THREE.SphereGeometry(0.048, 8, 8);
  const neckGeo = new THREE.CapsuleGeometry(0.13, 0.32, 6, 10);
  const snoutGeo = new THREE.CapsuleGeometry(0.11, 0.16, 6, 10);
  const eyeGeo = new THREE.SphereGeometry(0.042, 8, 8);
  const catchlightGeo = new THREE.SphereGeometry(0.015, 6, 6);
  const earGeo = new THREE.ConeGeometry(0.06, 0.18, 6);
  const darkNoseGeo = new THREE.SphereGeometry(0.055, 8, 8);
  const rudolphNoseGeo = new THREE.SphereGeometry(0.098, 12, 12);
  const cyberVisorGeo = new THREE.CylinderGeometry(
    0.165,
    0.165,
    0.052,
    14,
    1,
    true,
    Math.PI * 0.68,
    Math.PI * 0.64
  );
  const upperLegGeo = new THREE.CapsuleGeometry(0.058, 0.28, 4, 8);
  const shinLegGeo = new THREE.CapsuleGeometry(0.044, 0.26, 4, 8);
  const hoofGeo = new THREE.CylinderGeometry(0.05, 0.062, 0.07, 8);

  if (winter) {
    // All geometry using the shared coat shader must supply a colour attribute.
    for (const geo of [craniumGeo, earGeo, neckGeo, upperLegGeo, shinLegGeo]) {
      const pos=geo.attributes.position;
      const tones=new Float32Array(pos.count*3);
      for(let i=0;i<pos.count;i++){
        const y=pos.getY(i);
        const tone=geo===shinLegGeo ? .31+.36*THREE.MathUtils.smoothstep(y,-.16,.16)
          : geo===upperLegGeo ? .7+y : geo===neckGeo ? 1.26-y : .92+y;
        tones.fill(tone,i*3,i*3+3);
      }
      geo.setAttribute('color',new THREE.BufferAttribute(tones,3));
    }
  }

  const antlerGeos = [-1, 1].map((side) => {
    const mainAntlerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.07, 0.5, -0.16),
      new THREE.Vector3(side * 0.19, 0.72, -0.12),
      new THREE.Vector3(side * 0.24, 0.92, -0.02),
    ]);
    const tineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.17, 0.68, -0.13),
      new THREE.Vector3(side * 0.11, 0.84, -0.25),
    ]);
    return {
      main: new THREE.TubeGeometry(mainAntlerCurve, 10, 0.024, 6, false),
      tine: new THREE.TubeGeometry(tineCurve, 6, 0.018, 5, false),
    };
  });

  const reinSegGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 5);
  reinSegGeo.rotateX(Math.PI * 0.5);

  // 7 Reindeer: 3 symmetric pairs (6) behind + 1 centered lead Rudolph at the very front (x = 0, -Z forward)
  const deerSlots = [
    { x: -0.80, z: -2.55, row: 0, phase: 0.45, rudolph: false },
    { x: 0.80, z: -2.55, row: 0, phase: 1.55, rudolph: false },
    { x: -0.78, z: -4.85, row: 1, phase: 2.65, rudolph: false },
    { x: 0.78, z: -4.85, row: 1, phase: 3.75, rudolph: false },
    { x: -0.76, z: -7.15, row: 2, phase: 4.85, rudolph: false },
    { x: 0.76, z: -7.15, row: 2, phase: 5.75, rudolph: false },
    { x: 0.0, z: -9.45, row: 3, phase: 0.0, rudolph: true },
  ];

  const reindeerRigs: ReindeerAnim[] = [];
  let rudolphNoseHalo: THREE.Sprite | null = null;
  let rudolphGroundGlow: THREE.Mesh | null = null;
  let rudolphGroundGlowMat: THREE.MeshBasicMaterial | null = null;
  const hoofSparkles: THREE.Sprite[] = [];

  for (const slot of deerSlots) {
    const dg = new THREE.Group();
    dg.position.set(slot.x, 0.82, slot.z);

    const torsoMesh = new THREE.Mesh(torsoGeo, furMat);
    torsoMesh.rotation.x = Math.PI * 0.5;
    torsoMesh.updateMorphTargets();
    dg.add(torsoMesh);

    const chestFluff = new THREE.Mesh(chestFluffGeo, muzzleMat);
    chestFluff.position.set(0, -0.02, -0.34);
    dg.add(chestFluff);

    const tail = new THREE.Mesh(tailGeo, reindeerTailMat);
    tail.rotation.x = 0.85;
    tail.position.set(0, 0.14, 0.52);
    dg.add(tail);

    const collar = new THREE.Mesh(collarGeo, reindeerCollarMat);
    collar.rotation.x = 0.35;
    collar.position.set(0, 0.1, -0.32);
    dg.add(collar);
    if(winter){
      const strap=new THREE.Mesh(breastBand,reindeerCollarMat);
      strap.position.z=-.167;
      dg.add(strap);
      for(const side of [-1,1]){
        const trace=new THREE.Mesh(sideStrap,reindeerCollarMat);
        trace.position.set(.248*side,.026,.007);
        trace.rotation.x=.085;
        dg.add(trace);
        const buckle=new THREE.Mesh(bellGeo,goldMat);
        buckle.position.set(side*.259,.04,-.17);
        dg.add(buckle);
      }
    }

    for (const bx of [-0.12, 0, 0.12]) {
      const bell = new THREE.Mesh(bellGeo, goldMat);
      bell.position.set(bx, -0.08, -0.45);
      dg.add(bell);
    }

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.24, -0.38);

    const neck = new THREE.Mesh(neckGeo, furMat);
    neck.rotation.x = -0.45;
    neck.position.set(0, 0.14, -0.08);
    headGroup.add(neck);

    const craniumMesh = new THREE.Mesh(craniumGeo, furMat);
    craniumMesh.position.set(0, 0.36, -0.2);
    craniumMesh.updateMorphTargets();
    headGroup.add(craniumMesh);

    const snout = new THREE.Mesh(snoutGeo, muzzleMat);
    snout.rotation.x = Math.PI * 0.5;
    snout.position.set(0, 0.31, -0.36);
    headGroup.add(snout);

    const eyes: THREE.Mesh[] = [];
    const catchlights: THREE.Mesh[] = [];
    const ears: THREE.Mesh[] = [];
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const side = sIdx === 0 ? -1 : 1;
      const eye = new THREE.Mesh(eyeGeo, reindeerEyeMat);
      eye.position.set(side * 0.12, 0.41, -0.31);
      const catchlight = new THREE.Mesh(catchlightGeo, catchlightMat);
      catchlight.position.set(0.012, 0.015, -0.035);
      eye.add(catchlight);
      headGroup.add(eye);
      eyes.push(eye);
      catchlights.push(catchlight);

      const ear = new THREE.Mesh(earGeo, furMat);
      ear.rotation.z = side * -1.1;
      ear.rotation.x = 0.25;
      ear.position.set(side * 0.19, 0.45, -0.14);
      headGroup.add(ear);
      ears.push(ear);

      if(winter){
        const branch=new THREE.Mesh(browTine,antlerMat);
        branch.position.set(side*.293,.852,-.038);
        branch.rotation.set(.34,0,-side*.75);
        const spur=new THREE.Mesh(browSpur,antlerMat);
        spur.position.set(side*.215,.91,-.098);
        spur.rotation.set(-.61,0,side*.18);
        headGroup.add(branch,spur);
      }
      headGroup.add(new THREE.Mesh(antlerGeos[sIdx].main, antlerMat));
      headGroup.add(new THREE.Mesh(antlerGeos[sIdx].tine, antlerMat));
    }

    // Sleek glowing cyan Cyber-Reindeer LED visor across brow/eyes (hidden until cyberReindeer style enabled)
    const cyberVisor = new THREE.Mesh(cyberVisorGeo, cyberVisorMat);
    cyberVisor.position.set(0, 0.41, -0.225);
    cyberVisor.visible = false;
    headGroup.add(cyberVisor);

    if (slot.rudolph) {
      const noseBulb = new THREE.Mesh(rudolphNoseGeo, rudolphNoseMat);
      noseBulb.position.set(0, 0.34, -0.49);
      headGroup.add(noseBulb);

      rudolphNoseHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: softGlowTex,
          color: '#ff364c',
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      rudolphNoseHalo.scale.set(1.05, 1.05, 1);
      rudolphNoseHalo.position.set(0, 0.34, -0.54);
      headGroup.add(rudolphNoseHalo);

      rudolphGroundGlowMat = new THREE.MeshBasicMaterial({
        map: softGlowTex,
        color: '#ff3248',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      rudolphGroundGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(5.0, 6.4).rotateX(-Math.PI * 0.5),
        rudolphGroundGlowMat
      );
      rudolphGroundGlow.position.set(slot.x, 0.08, slot.z - 1.55);
      root.add(rudolphGroundGlow);
    } else {
      const darkNose = new THREE.Mesh(darkNoseGeo, hoofMat);
      darkNose.position.set(0, 0.34, -0.47);
      headGroup.add(darkNose);
    }

    const hoofGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: softGlowTex,
        color: '#ffe288',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    hoofGlow.scale.set(0.85, 0.45, 1);
    hoofGlow.position.set(0, -0.65, 0.3);
    dg.add(hoofGlow);
    hoofSparkles.push(hoofGlow);

    dg.add(headGroup);

    const makeLeg = (lx: number, lz: number) => {
      const upper = new THREE.Group();
      upper.position.set(lx, -0.1, lz);
      const uMesh = new THREE.Mesh(upperLegGeo, furMat);
      uMesh.position.y = -0.16;
      upper.add(uMesh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.32, 0);
      const sMesh = new THREE.Mesh(shinLegGeo, furMat);
      sMesh.position.y = -0.14;
      const hoof = new THREE.Mesh(hoofGeo, hoofMat);
      hoof.position.y = -0.3;
      shin.add(sMesh, hoof);
      upper.add(shin);

      dg.add(upper);
      return { upper, shin };
    };

    const fl = makeLeg(-0.15, -0.28);
    const fr = makeLeg(0.15, -0.28);
    const bl = makeLeg(-0.15, 0.32);
    const br = makeLeg(0.15, 0.32);

    const breathPuffs: THREE.Sprite[] = [];
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: softGlowTex,
          color: '#e8f5ff',
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        })
      );
      puff.visible = false;
      headGroup.add(puff);
      breathPuffs.push(puff);
    }

    root.add(dg);
    reindeerRigs.push({
      group: dg,
      slotX: slot.x,
      slotZ: slot.z,
      row: slot.row,
      isRudolph: slot.rudolph,
      torsoMesh,
      craniumMesh,
      eyes,
      catchlights,
      cyberVisor,
      ears,
      fl: fl.upper,
      flShin: fl.shin,
      fr: fr.upper,
      frShin: fr.shin,
      bl: bl.upper,
      blShin: bl.shin,
      br: br.upper,
      brShin: br.shin,
      headGroup,
      phaseOffset: slot.phase,
      blinkTimer: 1.5 + Math.random() * 3.0,
      blinkVal: 0,
      breathPuffs,
    });
  }

  // Continuous left & right dynamic golden reins threading through the 3 pairs and converging onto Rudolph's collar!
  const reinSpanSpecs: Array<{ fromIdx: number; toIdx: number; side: -1 | 1; sagBase: number; sagSpeed: number }> = [
    // Left rein chain: Santa Left -> Row 0 L (0) -> Row 1 L (2) -> Row 2 L (4) -> Lead Rudolph Left (6)
    { fromIdx: -1, toIdx: 0, side: -1, sagBase: 0.30, sagSpeed: 0.16 },
    { fromIdx: 0, toIdx: 2, side: -1, sagBase: 0.14, sagSpeed: 0.08 },
    { fromIdx: 2, toIdx: 4, side: -1, sagBase: 0.14, sagSpeed: 0.08 },
    { fromIdx: 4, toIdx: 6, side: -1, sagBase: 0.16, sagSpeed: 0.09 },
    // Right rein chain: Santa Right -> Row 0 R (1) -> Row 1 R (3) -> Row 2 R (5) -> Lead Rudolph Right (6)
    { fromIdx: -1, toIdx: 1, side: 1, sagBase: 0.30, sagSpeed: 0.16 },
    { fromIdx: 1, toIdx: 3, side: 1, sagBase: 0.14, sagSpeed: 0.08 },
    { fromIdx: 3, toIdx: 5, side: 1, sagBase: 0.14, sagSpeed: 0.08 },
    { fromIdx: 5, toIdx: 6, side: 1, sagBase: 0.16, sagSpeed: 0.09 },
  ];
  const reinSpans: ReinSpan[] = reinSpanSpecs.map((spec) => {
    const segA = new THREE.Mesh(reinSegGeo, reinMat);
    const segB = new THREE.Mesh(reinSegGeo, reinMat);
    root.add(segA, segB);
    return { ...spec, segA, segB };
  });

  const team=reindeerRigs.map(r=>r.group);
  const syncTeam=winter ? batchTeam(root,team,reinSpans.flatMap(span=>[span.segA,span.segB])) : undefined;

  // Animation state & SpringDampers
  let gallopAccum = 0;
  const lanternPitchSpring = new SpringDamper(0, 95, 7);
  const lanternRollSpring = new SpringDamper(0, 95, 7);
  const santaLeanSpring = new SpringDamper(0, 85, 11);
  const santaHeadYawSpring = new SpringDamper(0, 75, 10);
  const giftSwaySpring = new SpringDamper(0, 70, 6);

  let santaBlinkTimer = 2.6;
  let santaBlink = 0;
  let hoHoHoTimer = 0;
  let landmarkTimer = 0;
  let giftTimer = 0;
  let currentStoppedSec = 0;
  let currentTheme: HolidayThemeId = 'classic';
  let styleGoldenSleigh = false;
  let styleCyberReindeer = false;

  const applySleighAppearance = (): void => {
    if (styleGoldenSleigh) {
      sleighHullMat.color.set('#f0bb3e');
      sleighHullMat.metalness = 0.90;
      sleighHullMat.roughness = 0.14;
      sleighHullMat.clearcoat = 1.0;
      sleighHullMat.clearcoatRoughness = 0.08;
      sleighHullMat.emissive.set('#3a2300');
      sleighHullMat.emissiveIntensity = 0.16;

      runnerTrimMat.color.set('#fff1be');
      runnerTrimMat.metalness = 0.96;
      runnerTrimMat.roughness = 0.10;
      runnerTrimMat.emissive.set('#b88418');
      runnerTrimMat.emissiveIntensity = 0.34;
    } else if (currentTheme === 'cyber2099') {
      sleighHullMat.color.set('#c4d2e6');
      sleighHullMat.metalness = 0.92;
      sleighHullMat.roughness = 0.2;
      sleighHullMat.clearcoat = 1.0;
      sleighHullMat.clearcoatRoughness = 0.1;
      sleighHullMat.emissive.set('#000000');
      sleighHullMat.emissiveIntensity = 0;

      runnerTrimMat.color.set('#3ceeff');
      runnerTrimMat.metalness = 0.88;
      runnerTrimMat.roughness = 0.2;
      runnerTrimMat.emissive.set('#0e90b8');
      runnerTrimMat.emissiveIntensity = 0.95;
    } else {
      sleighHullMat.color.set(currentTheme === 'nordic' ? '#8c1622' : '#c80e2b');
      sleighHullMat.metalness = winter ? 0.15 : 0.35;
      sleighHullMat.roughness = winter ? 0.39 : 0.16;
      sleighHullMat.clearcoat = 1.0;
      sleighHullMat.clearcoatRoughness = 0.1;
      sleighHullMat.emissive.set('#000000');
      sleighHullMat.emissiveIntensity = 0;

      runnerTrimMat.color.set('#ffd166');
      runnerTrimMat.metalness = 0.88;
      runnerTrimMat.roughness = 0.2;
      runnerTrimMat.emissive.set(winter ? '#cf8726' : '#000000');
      runnerTrimMat.emissiveIntensity = winter ? .33 : 0;
    }

    if (styleCyberReindeer) {
      furMat.color.set('#c8d4e0');
      furMat.metalness = 0.92;
      furMat.roughness = 0.22;
      furMat.sheen = 0.18;
      furMat.sheenColor.set('#8cf2ff');
      furMat.clearcoat = 0.35;
      furMat.clearcoatRoughness = 0.26;
      furMat.emissive.set('#0c1e2e');
      furMat.emissiveIntensity = 0.16;

      muzzleMat.color.set('#5a6778');
      muzzleMat.metalness = 0.88;
      muzzleMat.roughness = 0.3;

      antlerMat.color.set('#bceeff');
      antlerMat.metalness = 0.92;
      antlerMat.roughness = 0.16;
      antlerMat.emissive.set('#16c8ff');
      antlerMat.emissiveIntensity = 0.55;

      hoofMat.color.set('#1b2432');
      hoofMat.metalness = 0.82;
      hoofMat.roughness = 0.22;
      hoofMat.emissive.set('#0d4a62');
      hoofMat.emissiveIntensity = 0.25;

      reindeerTailMat.color.set('#d8e6f4');
      reindeerTailMat.metalness = 0.78;
      reindeerTailMat.roughness = 0.28;

      reindeerCollarMat.color.set('#22d8ff');
      reindeerCollarMat.metalness = 0.72;
      reindeerCollarMat.roughness = 0.2;
      reindeerCollarMat.emissive.set('#12c8ff');
      reindeerCollarMat.emissiveIntensity = 0.95;

      reindeerEyeMat.color.set('#6bf6ff');
      reindeerEyeMat.roughness = 0.1;
      reindeerEyeMat.emissive.set('#1eeeff');
      reindeerEyeMat.emissiveIntensity = 1.8;

      rudolphNoseMat.color.set('#ff1236');
      if (rudolphNoseHalo) rudolphNoseHalo.material.color.set('#ff1a40');
      if (rudolphGroundGlowMat) rudolphGroundGlowMat.color.set('#ff1a3c');

      if (!styleGoldenSleigh) {
        reinMat.color.set('#80f4ff');
        reinMat.metalness = 0.85;
        reinMat.roughness = 0.18;
        reinMat.emissive.set('#14a8d8');
        reinMat.emissiveIntensity = 0.65;
      } else {
        reinMat.color.set('#ffe48a');
        reinMat.metalness = 0.92;
        reinMat.roughness = 0.16;
        reinMat.emissive.set('#966810');
        reinMat.emissiveIntensity = 0.25;
      }
    } else {
      furMat.color.set('#8c5330');
      furMat.metalness = 0.0;
      furMat.roughness = 0.72;
      furMat.sheen = 0.55;
      furMat.sheenColor.set('#c9956b');
      furMat.clearcoat = 0.0;
      furMat.clearcoatRoughness = 0.0;
      furMat.emissive.set('#000000');
      furMat.emissiveIntensity = 0;

      muzzleMat.color.set('#d8b490');
      muzzleMat.metalness = 0.0;
      muzzleMat.roughness = 0.75;

      antlerMat.color.set('#e6caa2');
      antlerMat.metalness = 0.0;
      antlerMat.roughness = 0.55;
      antlerMat.emissive.set('#000000');
      antlerMat.emissiveIntensity = 0;

      hoofMat.color.set('#1b1614');
      hoofMat.metalness = 0.0;
      hoofMat.roughness = 0.35;
      hoofMat.emissive.set('#000000');
      hoofMat.emissiveIntensity = 0;

      reindeerTailMat.color.set('#f8f5ef');
      reindeerTailMat.metalness = 0.0;
      reindeerTailMat.roughness = 0.85;

      reindeerCollarMat.color.set('#c80e2b');
      reindeerCollarMat.metalness = 0.35;
      reindeerCollarMat.roughness = 0.16;
      reindeerCollarMat.emissive.set('#000000');
      reindeerCollarMat.emissiveIntensity = 0;

      reindeerEyeMat.color.set('#121218');
      reindeerEyeMat.roughness = 0.05;
      reindeerEyeMat.emissive.set('#000000');
      reindeerEyeMat.emissiveIntensity = 0;

      rudolphNoseMat.color.set('#ff2b3d');
      if (rudolphNoseHalo) rudolphNoseHalo.material.color.set('#ff364c');
      if (rudolphGroundGlowMat) rudolphGroundGlowMat.color.set('#ff3248');

      reinMat.color.set(styleGoldenSleigh ? '#ffe48a' : '#ffd166');
      reinMat.metalness = 0.88;
      reinMat.roughness = 0.2;
      reinMat.emissive.set(styleGoldenSleigh ? '#966810' : '#000000');
      reinMat.emissiveIntensity = styleGoldenSleigh ? 0.22 : 0;
    }

    for (const r of reindeerRigs) {
      r.cyberVisor.visible = styleCyberReindeer;
      for (const cl of r.catchlights) cl.visible = !styleCyberReindeer;
    }
  };

  const windVec = new THREE.Vector3();
  const scarfWindVec = new THREE.Vector3();
  const hatWindVec = new THREE.Vector3();
  const hatAnchor = new THREE.Vector3(0, 0.22, 0);
  const scarfAnchor = new THREE.Vector3(0.16, 0.65, 0.06);
  const reinStart = new THREE.Vector3();
  const reinMid = new THREE.Vector3();
  const reinEnd = new THREE.Vector3();

  return {
    group: root,
    team,
    triggerReaction(kind: 'hohoho' | 'landmark' | 'gift'): void {
      if (kind === 'hohoho') {
        hoHoHoTimer = 2.6;
        lanternPitchSpring.impulse(3.2);
        santaLeanSpring.impulse(-1.4);
      } else if (kind === 'landmark') {
        landmarkTimer = 2.2;
        santaHeadYawSpring.impulse(1.8);
      } else if (kind === 'gift') {
        giftTimer = 1.6;
        lanternPitchSpring.impulse(-2.2);
      }
    },
    setStoppedMode(stoppedSec: number): void {
      currentStoppedSec = stoppedSec;
    },
    setTheme(theme: HolidayThemeId): void {
      if (theme === currentTheme) return;
      currentTheme = theme;
      applySleighAppearance();
    },
    setStyle(opts: PixarSleighStyleOptions): void {
      const nextGold = !!opts.goldenSleigh;
      const nextCyber = !!opts.cyberReindeer;
      if (nextGold === styleGoldenSleigh && nextCyber === styleCyberReindeer) return;
      styleGoldenSleigh = nextGold;
      styleCyberReindeer = nextCyber;
      applySleighAppearance();
    },
    update(dt: number, speedKmh: number, turnRate: number, accel: number, time: number): void {
      const speedNorm = Math.min(1, speedKmh / 110);
      const gallopRate = speedKmh < 2 ? 2.2 : 5.8 + speedNorm * 10.5;
      gallopAccum += gallopRate * dt;

      if (hoHoHoTimer > 0) hoHoHoTimer = Math.max(0, hoHoHoTimer - dt);
      if (landmarkTimer > 0) landmarkTimer = Math.max(0, landmarkTimer - dt);
      if (giftTimer > 0) giftTimer = Math.max(0, giftTimer - dt);

      // Santa automatic organic blink
      santaBlinkTimer -= dt;
      if (santaBlinkTimer <= 0) {
        santaBlinkTimer = 2.8 + Math.random() * 2.5;
        santaBlink = 1.0;
      }
      santaBlink = Math.max(0, santaBlink - dt * 7.5);

      // Spring-driven G-force sway on sleigh gift pack + Rudolph Turbo-Nose charge at high/Plaid speed!
      giftSwaySpring.update(dt, -turnRate * 0.38);
      giftPackGroup.rotation.z = giftSwaySpring.value;
      giftPackGroup.rotation.x = THREE.MathUtils.clamp(-accel * 0.04, -0.22, 0.22);
      giftPackGroup.position.y = 1.56 + Math.abs(Math.sin(gallopAccum * 0.5)) * (0.04 + speedNorm * 0.07);

      const turboBoost = Math.max(0, (speedNorm - 0.55) / 0.45) + (giftTimer > 0 ? 0.5 : 0);
      if (rudolphNoseHalo && rudolphGroundGlow && rudolphGroundGlowMat) {
        const cyberBoost = styleCyberReindeer ? 0.22 : 0;
        const pulse = 1 + Math.sin(time * 9) * 0.15 + turboBoost * 1.15 + cyberBoost;
        rudolphNoseHalo.scale.setScalar(1.05 * pulse);
        rudolphNoseHalo.material.opacity = Math.min(0.98, 0.60 + turboBoost * 0.36 + cyberBoost * 0.35);
        rudolphGroundGlow.position.y = 0.08 - root.position.y;
        const leadRig = reindeerRigs[reindeerRigs.length - 1];
        rudolphGroundGlow.position.x = leadRig ? -Math.sin(leadRig.group.rotation.y) * 1.55 : 0;
        const liftFade = Math.max(0.2, 1 - root.position.y * 0.22);
        rudolphGroundGlowMat.opacity =
          Math.min(0.78, (0.30 + turboBoost * 0.32 + cyberBoost * 0.22 + Math.sin(time * 9) * 0.05) * liftFade);
      }
      hoofSparkles.forEach((hg, idx) => {
        hg.material.opacity = turboBoost > 0.2 ? (0.3 + 0.25 * Math.sin(time * 12 + idx)) * Math.min(1, turboBoost) : 0;
      });

      // Spring-driven hanging bow lantern & Santa torso/head expressiveness
      lanternPitchSpring.update(dt, -accel * 0.08 + Math.sin(gallopAccum) * (0.04 + speedNorm * 0.1));
      lanternRollSpring.update(dt, turnRate * 0.35);
      lanternPivot.rotation.x = lanternPitchSpring.value;
      lanternPivot.rotation.z = lanternRollSpring.value;

      santaLeanSpring.update(dt, -accel * 0.045 - speedNorm * 0.12 + (hoHoHoTimer > 0 ? -0.14 : 0));
      santaTorsoPivot.rotation.x = santaLeanSpring.value;

      const isWavingAtRedLight = currentStoppedSec > 3.2;
      const targetBodyTurn = isWavingAtRedLight ? 2.45 : 0;
      santaTorsoPivot.rotation.y +=
        (targetBodyTurn - santaTorsoPivot.rotation.y) * Math.min(1, dt * 3.5);

      gloggMug.visible = isWavingAtRedLight;
      if (isWavingAtRedLight) {
        rightArmPivot.rotation.z = -0.85 + Math.sin(time * 4.2) * 0.28;
        rightArmPivot.rotation.x = 0.65;
        for (let s = 0; s < steamSprites.length; s++) {
          const cyc = (time * 0.55 + s * 0.5) % 1;
          const sp = steamSprites[s];
          sp.position.set(Math.sin(cyc * 4 + s) * 0.025, 0.12 + cyc * 0.26, 0);
          const sc = 0.14 + cyc * 0.22;
          sp.scale.set(sc, sc, 1);
          sp.material.opacity = Math.sin(cyc * Math.PI) * 0.45;
        }
      } else {
        rightArmPivot.rotation.z += (0 - rightArmPivot.rotation.z) * Math.min(1, dt * 6);
        rightArmPivot.rotation.x += (0 - rightArmPivot.rotation.x) * Math.min(1, dt * 6);
      }

      const targetYaw = isWavingAtRedLight
        ? Math.sin(time * 2.1) * 0.14
        : hoHoHoTimer > 0
          ? Math.sin(time * 3.5) * 0.28 + 0.25
          : -turnRate * 0.36;
      santaHeadYawSpring.update(dt, targetYaw);
      santaHeadPivot.rotation.y = santaHeadYawSpring.value;
      santaHeadPivot.rotation.x = hoHoHoTimer > 0 ? Math.sin(time * 12) * 0.09 : speedNorm * 0.06;

      // Update Santa GPU Blend Shapes!
      const laughPulse = hoHoHoTimer > 0 ? Math.max(0, Math.sin(time * 13)) : 0;
      const smileW = Math.min(
        1,
        0.35 + (isWavingAtRedLight ? 0.65 : 0) + (landmarkTimer > 0 ? 0.65 : 0) + (hoHoHoTimer > 0 ? 0.6 : 0)
      );
      const squintW = Math.max(0, speedNorm - 0.55) * 1.4;
      const surpriseW = Math.max(giftTimer > 0 ? 0.85 : 0, accel < -1.5 ? 0.75 : 0);

      if (headMesh.morphTargetInfluences) {
        headMesh.morphTargetInfluences[0] = smileW;
        headMesh.morphTargetInfluences[1] = laughPulse;
        headMesh.morphTargetInfluences[2] = santaBlink;
        headMesh.morphTargetInfluences[3] = squintW;
        headMesh.morphTargetInfluences[4] = surpriseW;
      }
      if (santaBelly.morphTargetInfluences) {
        santaBelly.morphTargetInfluences[0] = hoHoHoTimer > 0 ? 0.45 + laughPulse * 0.55 : 0;
      }

      // Sync Santa eyes & rosy cheeks cleanly with blend shapes
      const eyeSquash = Math.max(0.12, 1 - santaBlink * 0.88 - squintW * 0.32);
      for (const eye of santaEyes) eye.scale.y = eyeSquash;
      for (const cheek of santaCheeks) cheek.position.y = -0.04 + smileW * 0.022;

      // Secondary cloth/wind simulation for Hat Tail & Scarf (rotated into torso/head local space!)
      windVec.set(-turnRate * 4.5, 0.6 + speedNorm * 1.6, 3.2 + speedNorm * 14.0);
      const torsoYaw = santaTorsoPivot.rotation.y;
      const cosT = Math.cos(-torsoYaw);
      const sinT = Math.sin(-torsoYaw);
      scarfWindVec.set(
        windVec.x * cosT + windVec.z * sinT,
        windVec.y,
        -windVec.x * sinT + windVec.z * cosT
      );
      const headTotalYaw = torsoYaw + santaHeadPivot.rotation.y;
      const cosH = Math.cos(-headTotalYaw);
      const sinH = Math.sin(-headTotalYaw);
      hatWindVec.set(
        windVec.x * cosH + windVec.z * sinH,
        windVec.y,
        -windVec.x * sinH + windVec.z * cosH
      );

      hatWindChain.update(dt, hatAnchor, hatWindVec, -3.2, time);
      for (let i = 0; i < hatSegs.length; i++) {
        orientSegmentBetween(hatSegs[i], hatWindChain.points[i], hatWindChain.points[i + 1]);
      }
      pom.position.copy(hatWindChain.points[hatWindChain.points.length - 1]);

      scarfWindChain.update(dt, scarfAnchor, scarfWindVec, -2.8, time);
      for (let i = 0; i < scarfSegs.length; i++) {
        orientSegmentBetween(scarfSegs[i], scarfWindChain.points[i], scarfWindChain.points[i + 1]);
      }

      // Update all 7 Reindeer with 4-beat gallop kinematics, GPU blend shapes & breath puffs
      for (let idx = 0; idx < reindeerRigs.length; idx++) {
        const r = reindeerRigs[idx];
        const pose = evaluateReindeerGait(gallopAccum + r.phaseOffset, speedNorm);

        r.group.position.y = 0.82 + pose.bodyY;
        r.group.rotation.x = pose.bodyPitch;
        r.group.rotation.y = -turnRate * (0.08 + r.row * 0.075);
        r.headGroup.rotation.x = pose.headPitch;
        // Playful antler shake & nose nudge when waiting at red lights!
        r.headGroup.rotation.z =
          currentStoppedSec > 1.5
            ? Math.sin(time * 9 + idx * 1.4) * Math.max(0, Math.sin(time * 0.9 + idx)) * 0.22
            : 0;

        r.fl.rotation.x = pose.flUpper;
        r.flShin.rotation.x = winter ? -pose.flShin : pose.flShin;
        r.fr.rotation.x = pose.frUpper;
        r.frShin.rotation.x = winter ? -pose.frShin : pose.frShin;
        r.bl.rotation.x = pose.blUpper - (winter ? .48*pose.blShin : 0);
        r.blShin.rotation.x = pose.blShin;
        r.br.rotation.x = pose.brUpper - (winter ? .48*pose.brShin : 0);
        r.brShin.rotation.x = pose.brShin;

        // Torso blend shapes (archSpine, extendSpine, idle breathe)
        const breatheW = speedKmh < 5 ? 0.5 + 0.5 * Math.sin(time * 2.1 + r.phaseOffset) : 0;
        if (r.torsoMesh.morphTargetInfluences) {
          r.torsoMesh.morphTargetInfluences[0] = pose.spineArch;
          r.torsoMesh.morphTargetInfluences[1] = pose.spineExtend;
          r.torsoMesh.morphTargetInfluences[2] = breatheW;
        }

        // Reindeer independent blink + earPerk + snoutFlare blend shapes
        r.blinkTimer -= dt;
        if (r.blinkTimer <= 0) {
          r.blinkTimer = 2.6 + Math.random() * 3.4;
          r.blinkVal = 1.0;
        }
        r.blinkVal = Math.max(0, r.blinkVal - dt * 8);

        const earPerkW = landmarkTimer > 0 || hoHoHoTimer > 0 ? 1.0 : 0.25;
        const flareW = speedKmh < 5 ? breatheW * 0.7 : 0;
        if (r.craniumMesh.morphTargetInfluences) {
          r.craniumMesh.morphTargetInfluences[0] = r.blinkVal;
          r.craniumMesh.morphTargetInfluences[1] = earPerkW;
          r.craniumMesh.morphTargetInfluences[2] = flareW;
        }
        for (const eye of r.eyes) eye.scale.y = Math.max(0.12, 1 - r.blinkVal * 0.88);
        r.ears.forEach((ear, eIdx) => {
          ear.rotation.x = 0.25 - earPerkW * 0.35 + speedNorm * 0.28 + (eIdx === 0 ? 0.04 : -0.04);
        });

        // Cold breath puffs when standing still (< 5 km/h — extra visible at red lights!)
        const showBreath = speedKmh < 5 || currentStoppedSec > 0.8;
        const breathMul = currentStoppedSec > 1.5 ? 1.45 : 1.0;
        r.breathPuffs.forEach((puff, pIdx) => {
          puff.visible = showBreath;
          if (!showBreath) return;
          const cyc = (time * 0.6 + r.phaseOffset + pIdx * 0.33) % 1;
          puff.position.set(Math.sin(cyc * 4) * 0.05, 0.32 + cyc * 0.45, -0.52 - cyc * 0.52);
          const sc = (0.20 + cyc * 0.52) * breathMul;
          puff.scale.set(sc, sc, 1);
          puff.material.opacity = Math.min(0.62, Math.sin(cyc * Math.PI) * 0.46 * breathMul);
        });
      }

      // Dynamic continuous left & right reins running through the 3 pairs and converging onto Rudolph's collar!
      for (let i = 0; i < reinSpans.length; i++) {
        const span = reinSpans[i];
        const toRig = reindeerRigs[span.toIdx];
        if (span.fromIdx < 0) {
          const hand = span.side < 0 ? leftMittenPos : rightMittenPos;
          reinStart.set(hand.x, 1.05 + hand.y, 0.52 + hand.z);
        } else {
          const fromRig = reindeerRigs[span.fromIdx];
          reinStart.set(
            fromRig.group.position.x + span.side * 0.26,
            fromRig.group.position.y + 0.12,
            fromRig.slotZ - 0.30
          );
        }
        const toLat = toRig.isRudolph ? span.side * 0.23 : span.side * 0.26;
        reinEnd.set(
          toRig.group.position.x + toLat,
          toRig.group.position.y + 0.12,
          toRig.slotZ - 0.30
        );
        const sag =
          span.sagBase -
          speedNorm * span.sagSpeed +
          Math.sin(gallopAccum + toRig.phaseOffset) * 0.035;
        reinMid.addVectors(reinStart, reinEnd).multiplyScalar(0.5);
        reinMid.y -= sag;
        orientSegmentBetween(span.segA, reinStart, reinMid);
        orientSegmentBetween(span.segB, reinMid, reinEnd);
      }
      syncTeam?.();
    },
    getTrailOrigin(out: THREE.Vector3): THREE.Vector3 {
      out.set(0, 0.32, 2.05);
      return root.localToWorld(out);
    },
  };
}

export interface PixarCottageHandle {
  group: THREE.Group;
  setLit(amount: number): void;
  update(dt: number, time: number): void;
}

export function createPixarCottage(seed = 0): PixarCottageHandle {
  const group = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    map: getTimberTex(),
    roughness: 0.78,
  });
  const snowMat = createSparklingSnowMaterial('#b2cae8');

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.4, 3.3), wallMat);
  cabin.position.y = 1.2;
  group.add(cabin);

  const roofDarkMat = new THREE.MeshStandardMaterial({ color: '#1b1d32', roughness: 0.85 });
  const roofBase = new THREE.Mesh(new THREE.ConeGeometry(3.3, 2.2, 4), roofDarkMat);
  roofBase.rotation.y = Math.PI * 0.25;
  roofBase.position.y = 3.4;
  group.add(roofBase);

  const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(3.48, 1.9, 4), snowMat);
  roofSnow.rotation.y = Math.PI * 0.25;
  roofSnow.position.y = 3.65;
  group.add(roofSnow);

  for (const sx of [-1.85, 0, 1.85]) {
    for (const sz of [-1.75, 1.75]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), snowMat);
      puff.scale.set(1.5, 0.7, 1.1);
      puff.position.set(sx, 2.42, sz);
      group.add(puff);
    }
  }

  const chim = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.35, 0.55),
    new THREE.MeshStandardMaterial({ color: '#4c383d', roughness: 0.9 })
  );
  chim.position.set(1.05, 3.85, 0.65);
  group.add(chim);

  const smokeTex = getSoftGlowTexture();
  const smokePuffs: THREE.Sprite[] = [];
  for (let i = 0; i < 4; i++) {
    const sm = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smokeTex,
        color: '#dbe8fa',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    sm.scale.set(0.7, 0.7, 1);
    group.add(sm);
    smokePuffs.push(sm);
  }

  const winMat = new THREE.MeshStandardMaterial({
    map: getWinTex(),
    emissiveMap: getWinTex(),
    emissive: new THREE.Color('#ffbd59'),
    emissiveIntensity: 1.85,
    roughness: 0.3,
  });

  const winGeo = new THREE.PlaneGeometry(0.9, 0.95);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#efe5d6', roughness: 0.7 });
  const winPlacements: [number, number, number, number][] = [
    [-0.98, 1.25, 1.67, 0],
    [0.98, 1.25, 1.67, 0],
    [-0.98, 1.25, -1.67, Math.PI],
    [0.98, 1.25, -1.67, Math.PI],
    [-1.92, 1.25, 0, -Math.PI * 0.5],
    [1.92, 1.25, 0, Math.PI * 0.5],
  ];
  for (const [wx, wy, wz, ry] of winPlacements) {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.1, 0.08), frameMat);
    wf.position.set(wx, wy, wz);
    wf.rotation.y = ry;
    group.add(wf);

    const wp = new THREE.Mesh(winGeo, winMat);
    wp.position.set(wx + Math.sin(ry) * 0.05, wy, wz + Math.cos(ry) * 0.05);
    wp.rotation.y = ry;
    group.add(wp);
  }

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 1.4, 0.1),
    new THREE.MeshStandardMaterial({ color: '#3b1c14', roughness: 0.8 })
  );
  door.position.set(0, 0.7, 1.67);
  group.add(door);

  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.2, 0.06, 6, 12),
    new THREE.MeshStandardMaterial({ color: '#14452f', roughness: 0.8 })
  );
  wreath.position.set(0, 1.05, 1.74);
  group.add(wreath);

  const bow = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 6, 6),
    new THREE.MeshStandardMaterial({ color: '#d91632' })
  );
  bow.position.set(0, 0.88, 1.78);
  group.add(bow);

  const porchLampMat = new THREE.MeshBasicMaterial({ color: '#ffe49e', toneMapped: false });
  const porchLamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), porchLampMat);
  porchLamp.position.set(0.55, 1.55, 1.78);
  group.add(porchLamp);

  const spillSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getSoftGlowTexture(),
      color: '#ffba52',
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  spillSprite.scale.set(5.5, 4.0, 1);
  spillSprite.position.set(0, 1.2, 2.0);
  group.add(spillSprite);

  let litLevel = 1.0;

  return {
    group,
    setLit(amount: number): void {
      litLevel = Math.max(0, Math.min(1, amount));
      porchLampMat.color.setRGB(0.25 + litLevel * 0.75, 0.2 + litLevel * 0.68, 0.18 + litLevel * 0.44);
    },
    update(_dt: number, time: number): void {
      // Cozy fireplace hearth flicker inside cabin windows
      const flicker = 0.92 + 0.08 * Math.sin(time * 5.1 + seed) + 0.04 * Math.sin(time * 11.3 + seed * 2);
      winMat.emissiveIntensity = 0.08 + litLevel * 2.1 * flicker;
      spillSprite.material.opacity = litLevel * 0.36 * flicker;

      smokePuffs.forEach((puff, idx) => {
        const p = (time * 0.34 + idx * 0.25 + seed * 0.13) % 1;
        puff.position.set(
          1.05 + Math.sin(p * 4 + seed) * 0.28 - p * 0.42,
          4.65 + p * 2.55,
          0.65 + Math.cos(p * 3) * 0.2
        );
        const s = 0.55 + p * 1.65;
        puff.scale.set(s, s, 1);
        puff.material.opacity = Math.sin(p * Math.PI) * 0.36;
      });
    },
  };
}

export interface PixarPineHandle {
  group: THREE.Group;
  setLit(amount: number): void;
}

export function createPixarPineTree(lit = true, seed = 0): PixarPineHandle {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.38, 1.3, 8),
    new THREE.MeshStandardMaterial({ color: '#3b2016', roughness: 0.9 })
  );
  trunk.position.y = 0.65;
  group.add(trunk);

  const greenMat = new THREE.MeshPhysicalMaterial({
    color: '#0e3a2f',
    roughness: 0.78,
    sheen: 0.25,
    sheenColor: new THREE.Color('#286e58'),
  });
  const snowMat = createSparklingSnowMaterial('#b2cae8');

  for (let t = 0; t < 5; t++) {
    const r = 2.18 - t * 0.36;
    const h = 2.08 - t * 0.16;
    const y = 1.65 + t * 1.15;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), greenMat);
    cone.position.set(Math.sin(t * 2.1 + seed) * 0.08, y, Math.cos(t * 1.7 + seed) * 0.08);
    cone.rotation.set((t % 2 === 0 ? 1 : -1) * 0.035, t * 0.65 + seed, (t % 2 === 0 ? -1 : 1) * 0.03);
    group.add(cone);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.78, h * 0.48, 10), snowMat);
    cap.position.set(cone.position.x, y + h * 0.3, cone.position.z);
    cap.rotation.copy(cone.rotation);
    group.add(cap);

    // Fluffy drooping snow puffs around lower bough skirts
    if (t < 3) {
      for (let p = 0; p < 3; p++) {
        const a = (p / 3) * Math.PI * 2 + t + seed;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r * 0.22, 6, 6), snowMat);
        puff.scale.set(1.25, 0.55, 1.0);
        puff.position.set(Math.cos(a) * r * 0.72, y - h * 0.38, Math.sin(a) * r * 0.72);
        group.add(puff);
      }
    }
  }

  const innerGlowMat = new THREE.SpriteMaterial({
    map: getSoftGlowTexture(),
    color: '#ffcf6e',
    transparent: true,
    opacity: lit ? 0.34 : 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerGlow = new THREE.Sprite(innerGlowMat);
  innerGlow.scale.set(5.4, 6.2, 1);
  innerGlow.position.y = 3.8;
  group.add(innerGlow);

  const bulbMats: THREE.MeshBasicMaterial[] = [];
  let topperMat: THREE.MeshBasicMaterial | null = null;

  if (lit) {
    const palette = ['#ffd468', '#ff3b4c', '#fff4cc'];
    for (let i = 0; i < 12; i++) {
      const f = i / 12;
      const angle = i * 1.45 + seed;
      const y = 1.45 + f * 5.0;
      const rad = 1.65 * (1 - f * 0.76);
      const bm = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        toneMapped: false,
      });
      bulbMats.push(bm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bm);
      bulb.position.set(Math.cos(angle) * rad, y, Math.sin(angle) * rad);
      group.add(bulb);
    }

    topperMat = new THREE.MeshBasicMaterial({ color: '#ffe588', toneMapped: false });
    const topper = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), topperMat);
    topper.position.y = 7.35;
    group.add(topper);
  }

  return {
    group,
    setLit(amount: number): void {
      const a = Math.max(0.06, Math.min(1, amount));
      innerGlowMat.opacity = lit ? a * 0.36 : 0;
      bulbMats.forEach((m, idx) => {
        if (idx % 3 === 1) m.color.setRGB(a * 1.35, a * 0.2, a * 0.26);
        else m.color.setRGB(a * 1.35, a * 1.08, a * 0.48);
      });
      if (topperMat) {
        topperMat.color.setRGB(a * 1.4, a * 1.2, a * 0.55);
      }
    },
  };
}

export interface PixarStreetLampHandle {
  group: THREE.Group;
  setLit(amount: number): void;
}

export function createPixarStreetLamp(): PixarStreetLampHandle {
  const group = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#1b2030',
    metalness: 0.75,
    roughness: 0.35,
  });

  const pts = [
    new THREE.Vector2(0.28, 0),
    new THREE.Vector2(0.24, 0.35),
    new THREE.Vector2(0.14, 0.9),
    new THREE.Vector2(0.09, 1.3),
    new THREE.Vector2(0.075, 4.3),
    new THREE.Vector2(0.18, 4.42),
  ];
  const post = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), ironMat);
  group.add(post);

  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.045, 6, 12),
    new THREE.MeshStandardMaterial({ color: '#14452f', roughness: 0.8 })
  );
  wreath.position.set(0, 3.2, 0.1);
  group.add(wreath);
  const bow = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 6, 6),
    new THREE.MeshStandardMaterial({ color: '#d91632' })
  );
  bow.position.set(0, 3.05, 0.14);
  group.add(bow);

  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffeaad', toneMapped: false });
  const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.52, 6), bulbMat);
  lanternGlass.position.y = 4.68;
  group.add(lanternGlass);

  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.25, 6), ironMat);
  lanternCap.position.y = 5.05;
  group.add(lanternCap);

  const coneMat = createVolumetricBeamMaterial('#ffdc92', 0.26);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.3, 4.6, 18, 1, true), coneMat);
  cone.position.y = 2.35;
  group.add(cone);

  const poolMat = new THREE.MeshBasicMaterial({
    map: getSoftGlowTexture(),
    color: '#ffcf76',
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), poolMat);
  pool.rotation.x = -Math.PI * 0.5;
  pool.position.y = 0.03;
  group.add(pool);

  // Anamorphic golden cinema flare streak across streetlamp lantern
  const flareMat = new THREE.SpriteMaterial({
    map: getAnamorphicFlareTexture(),
    color: '#ffe090',
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flare = new THREE.Sprite(flareMat);
  flare.scale.set(2.9, 0.34, 1);
  flare.position.y = 4.68;
  group.add(flare);

  return {
    group,
    setLit(amount: number): void {
      const a = Math.max(0.04, Math.min(1, amount));
      bulbMat.color.setRGB(0.2 + a * 1.15, 0.18 + a * 0.98, 0.22 + a * 0.52);
      coneMat.uniforms.uOpacity.value = a * 0.26;
      poolMat.opacity = a * 0.45;
      flareMat.opacity = a * 0.3;
    },
  };
}

export function createPixarSnowman(): THREE.Group {
  const g = new THREE.Group();
  const snowMat = createSparklingSnowMaterial('#f4f9ff');
  const radii = [0.55, 0.4, 0.28];
  const ys = [0.52, 1.3, 1.88];
  radii.forEach((r, idx) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), snowMat);
    s.position.y = ys[idx];
    g.add(s);
  });

  const carrot = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.26, 8),
    new THREE.MeshStandardMaterial({ color: '#ff7a29', roughness: 0.5 })
  );
  carrot.rotation.x = Math.PI * 0.5;
  carrot.position.set(0, 1.88, 0.34);
  g.add(carrot);

  const coalMat = new THREE.MeshStandardMaterial({ color: '#17171f', roughness: 0.4 });
  for (const ex of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), coalMat);
    eye.position.set(ex, 1.97, 0.25);
    g.add(eye);
  }

  const scarfMat = new THREE.MeshStandardMaterial({ color: '#d91632', roughness: 0.8 });
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.07, 8, 14), scarfMat);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.y = 1.62;
  g.add(scarf);

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14), coalMat);
  hatBrim.position.y = 2.13;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.21, 0.32, 14), coalMat);
  hatTop.position.y = 2.3;
  g.add(hatBrim, hatTop);

  return g;
}

export interface SwedishRoadSignHandle {
  group: THREE.Group;
  setDirections(northPoleKm: number, placeName: string, roadName: string): void;
}

/**
 * Authentic Swedish Trafikverket dark-blue/white overhead gantry road sign with real OSM place names.
 */
export function createSwedishRoadSign(): SwedishRoadSignHandle {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: '#78849a',
    metalness: 0.72,
    roughness: 0.35,
  });
  const snowMat = createSparklingSnowMaterial('#b8cee8');

  for (const px of [-2.15, 2.15]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.1, 8), poleMat);
    pole.position.set(px, 2.55, 0);
    group.add(pole);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 448;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(5.45, 2.42, 0.18),
    poleMat
  );
  board.position.set(0, 3.85, 0);
  const snowTop = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.2, 0.28), snowMat);
  snowTop.position.set(0, 5.12, 0);
  group.add(board, snowTop);

  const faceMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  for (const side of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(5.32, 2.28), faceMat);
    face.position.set(0, 3.85, side * 0.1);
    if (side < 0) face.rotation.y = Math.PI;
    group.add(face);
  }

  let lastKey = '';
  const setDirections = (northPoleKm: number, placeName: string, roadName: string) => {
    const npRounded = Math.round(northPoleKm);
    const key = `${npRounded}|${placeName}|${roadName}`;
    if (key === lastKey) return;
    lastKey = key;

    // Trafikverket Motorway Blue + Crisp White Border
    ctx.fillStyle = '#004e98';
    ctx.beginPath();
    ctx.roundRect(8, 8, 1008, 432, 28);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    ctx.strokeRect(18, 18, 988, 412);

    // Yellow/Green European Route Badge top right
    const routeMatch = roadName.match(/\b(E\d+|\d{2,3})\b/);
    const badgeText = routeMatch ? routeMatch[1] : 'N';
    ctx.fillStyle = badgeText.startsWith('E') ? '#0b8a3a' : '#f2c12e';
    ctx.beginPath();
    ctx.roundRect(840, 38, 136, 68, 12);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = badgeText.startsWith('E') ? '#ffffff' : '#111827';
    ctx.font = '800 40px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, 908, 74);

    // 3 High-Contrast Oversized Directional Lines
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 84px Inter, sans-serif';
    ctx.fillText(`↑ Nordpolen ${npRounded.toLocaleString('sv-SE')} km`, 46, 108, 770);

    ctx.font = '800 82px Inter, sans-serif';
    ctx.fillText(`→ ${placeName}`, 46, 224, 920);

    ctx.fillStyle = '#ffeb85';
    ctx.font = '800 72px Inter, sans-serif';
    ctx.fillText(roadName, 46, 342, 920);

    tex.needsUpdate = true;
  };

  setDirections(3414, 'Stockholm', 'E4');

  return { group, setDirections };
}

export interface HolidayRoadSignHandle {
  group: THREE.Group;
  setText(title: string, subtitle: string): void;
}

/**
 * Charming carved wooden North Pole signpost showing the live OpenStreetMap city & landmark!
 */
export function createHolidayRoadSign(): HolidayRoadSignHandle {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#4d281a', roughness: 0.85 });
  const snowMat = createSparklingSnowMaterial('#b8cee8');

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 4.6, 8), woodMat);
  post.position.y = 2.3;
  group.add(post);

  const board = new THREE.Mesh(new THREE.BoxGeometry(5.05, 1.92, 0.2), woodMat);
  board.position.set(0, 3.45, 0);
  group.add(board);

  // Snow cap & mini glowing brass lantern on signpost top
  const snowCap = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.22, 0.32), snowMat);
  snowCap.position.set(0, 4.5, 0);
  group.add(snowCap);

  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: '#ffe59c', toneMapped: false })
  );
  lantern.position.set(-2.25, 4.72, 0.2);
  group.add(lantern);

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const signTex = new THREE.CanvasTexture(canvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 8;

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: new THREE.Color('#ffe09e'),
    emissiveIntensity: 0.9,
    roughness: 0.35,
  });
  for (const side of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(4.85, 1.78), signFaceMat);
    face.position.set(0, 3.45, side * 0.12);
    if (side < 0) face.rotation.y = Math.PI;
    group.add(face);
  }

  let lastKey = '';
  const setText = (title: string, subtitle: string) => {
    const key = `${title}|${subtitle}`;
    if (key === lastKey) return;
    lastKey = key;

    const grad = ctx.createLinearGradient(0, 0, 1024, 384);
    grad.addColorStop(0, '#5e1020');
    grad.addColorStop(1, '#360914');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);
    ctx.strokeStyle = '#f6cf78';
    ctx.lineWidth = 14;
    ctx.strokeRect(18, 18, 988, 348);

    ctx.fillStyle = '#fff6df';
    ctx.font = '800 94px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 22), 512, 138, 920);

    ctx.fillStyle = '#ffd982';
    ctx.font = '800 72px Inter, sans-serif';
    ctx.fillText(subtitle.slice(0, 30), 512, 266, 920);
    signTex.needsUpdate = true;
  };

  setText('NORTH POLE', 'Stockholm');

  return { group, setText };
}

/**
 * Gleaming clearcoat frozen mirror-ice lake plane for OSM `water` biomes!
 */
export function createFrozenLakePlane(width = 80, length = 80): THREE.Mesh {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#1b3a6b',
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
  mesh.rotation.x = -Math.PI * 0.5;
  return mesh;
}

export interface MagicalFloatingSignHandle {
  group: THREE.Group;
  setDirections(northPoleKm: number, placeName: string, roadName: string): void;
}

/**
 * Compact, levitating frosted aurora-crystal holiday sign with golden filigree frame & zero street posts.
 */
export function createMagicalFloatingSign(): MagicalFloatingSignHandle {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#ffd67a',
    metalness: 0.85,
    roughness: 0.2,
    emissive: '#6e4a00',
    emissiveIntensity: 0.45,
  });
  const crystalMat = new THREE.MeshBasicMaterial({
    color: '#7ee8ff',
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
  });

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const faceMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const panelW = 3.35;
  const panelH = 1.12;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(panelW, panelH), faceMat);
  panel.position.y = 3.75;
  group.add(panel);

  // Delicate floating golden filigree frame bars (top & bottom) + tiny corner stars
  for (const sy of [-panelH * 0.52, panelH * 0.52]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(panelW + 0.12, 0.05, 0.06), frameMat);
    bar.position.set(0, 3.75 + sy, 0);
    group.add(bar);
  }
  for (const sx of [-panelW * 0.52, panelW * 0.52]) {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), crystalMat);
    star.position.set(sx, 3.75, 0);
    group.add(star);
  }

  let lastKey = '';
  const setDirections = (northPoleKm: number, placeName: string, roadName: string) => {
    const npRounded = Math.round(northPoleKm);
    const key = `${npRounded}|${placeName}|${roadName}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.clearRect(0, 0, 768, 256);
    const grad = ctx.createLinearGradient(0, 0, 768, 256);
    grad.addColorStop(0, 'rgba(14, 28, 64, 0.84)');
    grad.addColorStop(0.55, 'rgba(22, 52, 88, 0.80)');
    grad.addColorStop(1, 'rgba(42, 20, 62, 0.84)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(10, 10, 748, 236, 40);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 222, 130, 0.92)';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff9e6';
    ctx.font = '800 50px "Cinzel", Georgia, serif';
    ctx.fillText(`✦ ${placeName.slice(0, 18)} · ${roadName.slice(0, 18)}`, 384, 92, 690);

    ctx.fillStyle = '#8cf2ff';
    ctx.font = '700 42px Inter, sans-serif';
    ctx.fillText(`Nordpolen ${npRounded.toLocaleString('sv-SE')} km ✨`, 384, 174, 690);

    tex.needsUpdate = true;
  };

  setDirections(3407, 'Winter Village', 'Starlight Road');
  return { group, setDirections };
}

export interface PixarOptimusHandle {
  group: THREE.Group;
  update(time: number): void;
}

export function createPixarOptimusElf(): PixarOptimusHandle {
  return createAccurateOptimusGen2();
}

export interface PixarTeslaSemiHandle {
  group: THREE.Group;
  update(
    dt: number,
    wheelPhase: number,
    isBraking: boolean,
    rippleBoost: number,
    time: number,
    hornFlash?: number
  ): void;
}

export function createPixarTeslaSemi(livery: SemiLivery = 'coca_cola'): PixarTeslaSemiHandle {
  return createAccurateTeslaSemi(livery);
}

export interface PixarCybertruckHandle {
  group: THREE.Group;
  update(wheelPhase: number, time: number): void;
}

export function createPixarCybertruck(): PixarCybertruckHandle {
  return createAccurateCybertruck(true);
}
