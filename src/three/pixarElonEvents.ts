import * as THREE from 'three';
import { ActiveElonEvent } from '../core/elonEvents';
import { getSoftGlowTexture, getStarSpriteTexture } from './pixarMaterials';
import {
  AccurateCybertruckHandle,
  SuperchargerPlazaHandle,
  createAccurateCybertruck,
  createAccurateStarmanRoadster,
  createAccurateStarshipStack,
  createAccurateSuperchargerPlaza,
} from './teslaModels';

export interface ElonAnchorConfig {
  mappedSupercharger?: THREE.Vector3 | null;
  showRoadVehicles?: boolean;
  moonPos: THREE.Vector3;
  starshipOrigin: THREE.Vector3;
  starshipScale?: number;
  starlinkZ?: number;
  starlinkScale?: number;
  cybertruckYaw?: number;
  forwardStep?: number;
  getRoadCurveX?: (z: number) => number;
  superchargerSideOffset?: number;
  superchargerStartZ?: number;
  superchargerWrapZ?: number;
  roadPointAt(progress: number, sideOffset: number, out: THREE.Vector3): THREE.Vector3;
}

export class PixarElonRig {
  readonly group = new THREE.Group();

  private starmanGroup: THREE.Group;
  private starlinkGroup: THREE.Group;
  private starshipGroup: THREE.Group;
  private starshipStar: THREE.Sprite;
  private superchargerPlaza: SuperchargerPlazaHandle;
  private cybertruck: AccurateCybertruckHandle;

  private tempPos = new THREE.Vector3();
  private wheelPhase = 0;
  private lastEventType: string | null = null;
  private superchargerZ = -126;
  private cyberplowZ = -135;
  private prewarmStep = 0;

  constructor() {
    // 1. Accurate Cherry-Red Tesla Roadster + SpaceX Starman + Santa Hat
    this.starmanGroup = createAccurateStarmanRoadster();
    this.starmanGroup.visible = false;
    this.group.add(this.starmanGroup);

    // 2. Starlink 18-satellite blooming fairy light train (2 shared materials)
    this.starlinkGroup = new THREE.Group();
    const glowTex = getSoftGlowTexture();
    const starlinkGoldMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#ffe082',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const starlinkIceMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#d2f0ff',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    for (let i = 0; i < 18; i++) {
      const sat = new THREE.Sprite(i % 3 === 0 ? starlinkGoldMat : starlinkIceMat);
      sat.scale.set(2.4, 2.4, 1);
      sat.position.set(-i * 3.8, Math.sin(i * 0.4) * 1.1, 0);
      this.starlinkGroup.add(sat);
    }
    this.starlinkGroup.visible = false;
    this.group.add(this.starlinkGroup);

    // 3. Accurate SpaceX Starship + Super Heavy Booster + Christmas Star Apex
    this.starshipGroup = createAccurateStarshipStack();
    this.starshipStar = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getStarSpriteTexture(),
        color: '#ffe696',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    this.starshipStar.position.y = 8.2;
    this.starshipStar.scale.set(26, 26, 1);
    this.starshipGroup.add(this.starshipStar);
    this.starshipGroup.visible = false;
    this.group.add(this.starshipGroup);

    // 4. Accurate Tesla V4 Supercharger Plaza + Optimus Gen 2 Elf
    this.superchargerPlaza = createAccurateSuperchargerPlaza();
    this.superchargerPlaza.group.visible = false;
    this.group.add(this.superchargerPlaza.group);

    // 5. Accurate Faceted Stainless Cybertruck hauling illuminated Christmas tree + Snowplow blade
    this.cybertruck = createAccurateCybertruck(true, true);
    this.cybertruck.group.visible = false;
    this.group.add(this.cybertruck.group);
  }

  // Project only on pointer release. Prewarm can briefly show a tiny train.
  hitStarlink(hit: (point: THREE.Vector3) => boolean): boolean {
    if (!this.starlinkGroup.visible || this.starlinkGroup.scale.x < .5) return false;
    const point = new THREE.Vector3();
    return this.starlinkGroup.children.some(sat => hit(sat.getWorldPosition(point)));
  }

  update(event: ActiveElonEvent | null, dt: number, time: number, anchors: ElonAnchorConfig): void {
    const type = event?.type ?? null;
    const p = event?.progress ?? 0;

    if (type !== this.lastEventType) {
      if (type === 'supercharger') this.superchargerZ = anchors.superchargerStartZ ?? -126;
      if (type === 'cyberplow') this.cyberplowZ = -135;
      this.lastEventType = type;
    }

    if (this.prewarmStep > 0 && this.prewarmStep < 6) {
      this.starmanGroup.scale.setScalar(1);
      this.starlinkGroup.scale.setScalar(1);
      this.starshipGroup.scale.setScalar(1);
      this.superchargerPlaza.group.scale.setScalar(1);
      this.cybertruck.group.scale.setScalar(1);
      if (type) {
        this.prewarmStep = 6;
      }
    }

    // 1. Starman crossing the full moon
    this.starmanGroup.visible = type === 'starman';
    if (this.starmanGroup.visible) {
      this.starmanGroup.position.set(
        anchors.moonPos.x - 36 + p * 72,
        anchors.moonPos.y + Math.sin(p * Math.PI) * 7,
        anchors.moonPos.z + 18
      );
      this.starmanGroup.rotation.z = 0.12;
      this.starmanGroup.scale.setScalar(1.85);
    }

    // 2. Starlink ribbon train
    this.starlinkGroup.visible = type === 'starlink';
    if (this.starlinkGroup.visible) {
      this.starlinkGroup.position.set(-75 + p * 165, 38, anchors.starlinkZ ?? -118);
      const scale = anchors.starlinkScale ?? 1;
      this.starlinkGroup.position.multiplyScalar(scale);
      this.starlinkGroup.scale.setScalar(scale);
      this.starlinkGroup.rotation.z = 0.08;
    }

    // 3. Starship + Super Heavy liftoff & Christmas star bloom
    this.starshipGroup.visible = type === 'starship';
    if (this.starshipGroup.visible) {
      const rise = Math.pow(Math.min(1, p / 0.78), 0.76);
      this.starshipGroup.scale.setScalar(anchors.starshipScale ?? 1.45);
      this.starshipGroup.position.set(
        anchors.starshipOrigin.x,
        anchors.starshipOrigin.y + rise * 48,
        anchors.starshipOrigin.z
      );
      this.starshipGroup.rotation.y = p * 0.4;
      if (p > 0.65) {
        const bp = (p - 0.65) / 0.35;
        this.starshipStar.material.opacity = Math.sin(bp * Math.PI) * 0.95;
        const sc = 18 + bp * 26;
        this.starshipStar.scale.set(sc, sc, 1);
      } else {
        this.starshipStar.material.opacity = 0;
      }
    }

    // 4. Festive Tesla V4 Supercharger Winter Plaza (ChristmasMap permanently renders mapped plazas, so avoid duplicating when mappedSupercharger is passed)
    this.superchargerPlaza.group.visible = type === 'supercharger' && anchors.mappedSupercharger === undefined;
    if (this.superchargerPlaza.group.visible) {
      if (anchors.forwardStep !== undefined && anchors.getRoadCurveX) {
        this.superchargerZ += anchors.forwardStep;
        const wrapZ = anchors.superchargerWrapZ ?? 24;
        if (this.superchargerZ > wrapZ) this.superchargerZ = anchors.superchargerStartZ ?? -132;
        const rx = anchors.getRoadCurveX(this.superchargerZ);
        const nextRx = anchors.getRoadCurveX(this.superchargerZ - 5);
        const tangentYaw = Math.atan2(rx - nextRx, 5);
        const side = anchors.superchargerSideOffset ?? 12.6;
        this.superchargerPlaza.group.position.set(rx + side, 0, this.superchargerZ);
        this.superchargerPlaza.group.rotation.y = tangentYaw - Math.PI * 0.5;
      } else {
        anchors.roadPointAt(p, 11.8, this.tempPos);
        this.superchargerPlaza.group.position.copy(this.tempPos);
        this.superchargerPlaza.group.rotation.y = 0;
      }
      this.superchargerPlaza.update(time, 0.85, 0);
    }

    // 5. Cybertruck Snowplow hauling glowing tree in oncoming lane
    this.cybertruck.group.visible = type === 'cyberplow' && anchors.showRoadVehicles !== false;
    if (this.cybertruck.group.visible) {
      this.wheelPhase += dt * 16;
      if (anchors.forwardStep !== undefined && anchors.getRoadCurveX) {
        this.cyberplowZ += anchors.forwardStep + 14.5 * dt;
        if (this.cyberplowZ > 24) this.cyberplowZ = -140;
        const rx = anchors.getRoadCurveX(this.cyberplowZ);
        const nextRx = anchors.getRoadCurveX(this.cyberplowZ - 5);
        const tangentYaw = Math.atan2(rx - nextRx, 5);
        this.cybertruck.group.position.set(rx - 2.45, 0, this.cyberplowZ);
        this.cybertruck.group.rotation.y = tangentYaw + Math.PI;
      } else {
        anchors.roadPointAt(p, -2.4, this.tempPos);
        this.cybertruck.group.position.copy(this.tempPos);
        this.cybertruck.group.rotation.y = anchors.cybertruckYaw ?? 0;
      }
      this.cybertruck.update(this.wheelPhase, time);
    }

    // Staggered shader/texture pre-warming while no event is active (0.00001 scale = 0px)
    if (!type && this.prewarmStep < 5) {
      const step = this.prewarmStep++;
      if (step === 0) {
        this.starmanGroup.visible = true;
        this.starmanGroup.position.set(0, -10, -24);
        this.starmanGroup.scale.setScalar(0.00001);
      } else if (step === 1) {
        this.starlinkGroup.visible = true;
        this.starlinkGroup.position.set(0, -10, -24);
        this.starlinkGroup.scale.setScalar(0.00001);
      } else if (step === 2) {
        this.starshipGroup.visible = true;
        this.starshipGroup.position.set(0, -10, -24);
        this.starshipGroup.scale.setScalar(0.00001);
        this.starshipStar.material.opacity = 0;
      } else if (step === 3 && anchors.mappedSupercharger === undefined) {
        this.superchargerPlaza.group.visible = true;
        this.superchargerPlaza.group.position.set(0, -10, -24);
        this.superchargerPlaza.group.scale.setScalar(0.00001);
      } else if (step === 4) {
        this.cybertruck.group.visible = true;
        this.cybertruck.group.position.set(0, -10, -24);
        this.cybertruck.group.scale.setScalar(0.00001);
      }
    } else if (this.prewarmStep === 5) {
      this.prewarmStep = 6;
    }
  }
}
