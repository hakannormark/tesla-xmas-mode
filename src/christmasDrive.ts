/// <reference types="vite/client" />
import { truckSpill } from './three/truckSpill';
import './styles/christmasDrive.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { initAnalytics, trackEvent } from './core/analytics';
import { RouteDemoDrive } from './core/demoRoutes';
import { isConstrainedGpu, isMobilePhone } from './core/deviceProfile';
import { LiveElevationManager } from './core/liveElevation';
import { LiveWorldDataManager, type LiveFlight } from './core/liveWorldData';
import { LocalDemoDrive } from './core/localDemo';
import { geoDeltaMeters, OsmWorldDirector, type OsmRoadRibbon } from './core/osmWorld';
import { TelemetryEngine, type TelemetryFrame } from './core/telemetry';
import { TerrainTrial, terrainBounds, terrainDatum, terrainFloor, terrainMap, trialHeight } from './core/terrainTrial';
import { i18n } from './core/i18n';
import { units } from './core/units';
import { createAlpineHorizon } from './three/alpineHorizon';
import { AmbientTraffic } from './three/AmbientTraffic';
import { ChristmasMap, updateChristmasMapAtmosphere } from './three/ChristmasMap';
import { DriveFestivities, type JulmagiState } from './three/DriveFestivities';
import { FsdHolidayPath } from './three/FsdHolidayPath';
import { getTravelLaneCenters, projectOntoRoad, type RoadProjection } from './three/mappedRoads';
import { createBokehSnowField, createPixarSkyDome, getSoftGlowTexture } from './three/pixarMaterials';
import { teamShadows } from './three/winterTeam';
import { createPixarSantaSleigh } from './three/pixarModels';
import { createPixarStageOrFallback } from './three/pixarRenderer';
import { normalizeSkyCinemaMode } from './three/SkyCinema';
import { SleighMagic } from './three/SleighMagic';
import { createAccurateCybertruck, createAccurateStarmanRoadster, createAccurateTeslaSemi } from './three/teslaModels';
import {
  mountVehicleGlb,
  preloadVehicleGlbs,
  readInitialGlbVehicles,
  saveGlbVehicles,
} from './three/vehicleGlbLibrary';
import { VehicleLighting } from './three/VehicleLighting';
import { applyChristmasSkyEnv, createWinterGround, shapeChristmasSky, updateWinterGround } from './three/winterSurfaces';
import { DriveHud, type CameraMode, type VehicleKind } from './ui/DriveHud';
import { FlightVisibility, softenFlight } from './three/flightVisibility';
import { FlightStars } from './ui/FlightStars';

const root = document.querySelector<HTMLElement>('#app')!;
const stageHost = document.createElement('div');
stageHost.style.position = 'fixed';
stageHost.style.inset = '0';

const { stage, fallbackEl } = createPixarStageOrFallback(stageHost, {
  fov: 45,
  far: 850,
  fogColor: '#0b1630',
  fogDensity: 0.0072,
  bloomStrength: 0.29,
  bloomRadius: 0.55,
  bloomThreshold: 0.78,
  initialQuality: isConstrainedGpu() ? 'eco' : 'ultra',
  exposure: 0.93,
  fsdContrast: true,
});

if (!stage) {
  root.appendChild(stageHost);
  if (fallbackEl) root.appendChild(fallbackEl);
} else {
  const { scene, camera, renderer } = stage;
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    trackEvent('webgl_context_lost');
  });

  const hud = new DriveHud(root);
  hud.worldEl.prepend(stageHost);

  const telemetry = new TelemetryEngine('gps');
  const map = new ChristmasMap();
  const sleigh = createPixarSantaSleigh(true);
  const teamShade = teamShadows(sleigh.group,sleigh.team);
  scene.add(teamShade.mesh);
  const festivities = new DriveFestivities(root, hud.worldEl, scene, sleigh, map, camera);
  const magic = new SleighMagic();
  const applyEquippedCosmetics = (eq: JulmagiState['equipped']): void => {
    (magic as { setTrailStyle?: (s: 'classic' | 'aurora' | 'plaid' | 'candycane') => void }).setTrailStyle?.(eq.trailStyle);
    (magic as { setCompanionOwl?: (style: 'off' | 'snow' | 'cyber') => void }).setCompanionOwl?.(
      eq.companionOwl ? (eq.cyberOwl ? 'cyber' : 'snow') : 'off'
    );
    (sleigh as { setStyle?: (o: { goldenSleigh: boolean; cyberReindeer: boolean }) => void }).setStyle?.({
      goldenSleigh: eq.goldenSleigh,
      cyberReindeer: eq.cyberReindeer,
    });
  };
  festivities.onCosmeticsChange(applyEquippedCosmetics);
  applyEquippedCosmetics(festivities.getMagicState().equipped);
  const snowBaseColor = new THREE.Color('#f2f8ff');
  const snowAuroraMint = new THREE.Color('#8effd4');
  const snowAuroraViolet = new THREE.Color('#d8a8ff');
  const snowAuroraGold = new THREE.Color('#ffe494');
  const snowWorkColor = new THREE.Color();
  const fsdPath = new FsdHolidayPath();
  const vehicleLighting = new VehicleLighting();
  const ambientTraffic = new AmbientTraffic();
  const liveElevation = new LiveElevationManager();
  const director = new OsmWorldDirector(true);
  const live = new LiveWorldDataManager();

  let cameraMode: CameraMode = 'chase';
  let cinematicStart = 0;
  let alignWithHeading = true;
  let heading = 0;
  let hasPosition = false;
  let priorMapOrigin: { lat: number; lon: number } | undefined;
  let demo: LocalDemoDrive | undefined;
  let routeDemo: RouteDemoDrive | undefined;
  let demoSpeedKmh = 34;
  let demoPrevSpeedKmh = demoSpeedKmh;
  let demoBrakeHold = 0;
  let trial: TerrainTrial | undefined;
  let relief: THREE.Mesh | undefined;
  let liveElevationEnabled = true;
  let lastTerrainKey = '';
  let lastBrakeJingleAt = -10;
  let wasBraking = false;
  let cameraRoll = 0;
  let matchedRoad: OsmRoadRibbon | undefined;
  let previous = performance.now();
  let lastUi = -1000;
  let wheelPhase = 0;
  let flightSpeed = 0;
  let hoverPhase = 0;
  let roadSnapBlend = 0;
  let gpsLatBias = 0;
  let steerLaneSway = 0;
  let smoothRawLat = 0;
  let activeLaneLat = 0;
  let activeLaneIdx = -1;
  let lastLaneRoadKey = '';
  let laneCandidateIdx = -1;
  let laneCandidateSec = 0;
  let playerOvertakeLat = 0;
  let playerOvertakeLiftY = 0;
  let liveState = live.getState();
  let lastFlightStateSec = performance.now() / 1000;
  let activeFlights: LiveFlight[] = [];
  const flightTargetPos = new THREE.Vector3();
  let demoPrevHeading = 0;
  let demoHasInit = false;
  let horizonY = 0;

  let useGlbVehicles = readInitialGlbVehicles();
  if (useGlbVehicles) {
    preloadVehicleGlbs();
  }

  const avatar = new THREE.Group();
  avatar.name = 'GPS vehicle';
  const semi = createAccurateTeslaSemi();
  const semiWrap = new THREE.Group();
  const semiGlbSlot = new THREE.Group();
  semiGlbSlot.visible = false;
  let semiGlbReady = false;
  semiWrap.add(semi.group, semiGlbSlot);

  const truck = createAccurateCybertruck(false);
  const truckWrap = new THREE.Group();
  const truckGlbSlot = new THREE.Group();
  truckGlbSlot.visible = false;
  let truckGlbReady = false;
  truckWrap.add(truck.group, truckGlbSlot);

  const roadster = createAccurateStarmanRoadster();
  roadster.rotation.y = Math.PI / 2;
  const starmanWrap = new THREE.Group();
  const starmanGlbSlot = new THREE.Group();
  starmanGlbSlot.visible = false;
  let starmanGlbReady = false;
  starmanWrap.add(roadster, starmanGlbSlot);
  let semiTrailerNode: THREE.Object3D | undefined;
  let semiTrailerAngle = 0;

  const cybercabFallback = createAccurateStarmanRoadster();
  cybercabFallback.rotation.y = Math.PI / 2;
  const cybercabWrap = new THREE.Group();
  const cybercabGlbSlot = new THREE.Group();
  cybercabGlbSlot.visible = false;
  let cybercabGlbReady = false;
  cybercabWrap.add(cybercabFallback, cybercabGlbSlot);

  const vehicles: Record<VehicleKind, THREE.Group> = {
    sleigh: sleigh.group,
    semi: semiWrap,
    cybertruck: truckWrap,
    cybercab: cybercabWrap,
    starman: starmanWrap,
  };

  function enableVehicleShadows(rootObj: THREE.Object3D): void {
    rootObj.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const isTransparentOrFx = mats.some(
        (m) =>
          !m ||
          m.depthWrite === false ||
          m.blending === THREE.AdditiveBlending ||
          (m.transparent && m.opacity < 0.75)
      );
      if (!isTransparentOrFx) {
        mesh.castShadow = true;
      }
    });
  }
  for (const model of Object.values(vehicles)) {
    enableVehicleShadows(model);
  }
  avatar.add(...Object.values(vehicles), vehicleLighting.group);

  interface SkyFlightVisual {
    root: THREE.Group;
    classic: THREE.Object3D;
    glbSlot: THREE.Group;
    glbReady: boolean;
  }
  const skyFlightVisuals = new Map<string, SkyFlightVisual>();
  const skyFlightPool: SkyFlightVisual[] = [];
  const activeFlightIds = new Set<string>();

  function syncSkyFlightVisual(vis: SkyFlightVisual): void {
    const showSkyGlb = useGlbVehicles && vis.glbReady;
    vis.classic.visible = !showSkyGlb;
    vis.glbSlot.visible = showSkyGlb;
  }

  function syncPlayerAndSkyVehicles(): void {
    const showSemiGlb = useGlbVehicles && semiGlbReady;
    semi.group.visible = !showSemiGlb;
    semiGlbSlot.visible = showSemiGlb;

    const showTruckGlb = useGlbVehicles && truckGlbReady;
    truck.group.visible = !showTruckGlb;
    truckGlbSlot.visible = showTruckGlb;

    const showStarmanGlb = useGlbVehicles && starmanGlbReady;
    roadster.visible = !showStarmanGlb;
    starmanGlbSlot.visible = showStarmanGlb;

    cybercabFallback.visible = !cybercabGlbReady;
    cybercabGlbSlot.visible = cybercabGlbReady;

    for (const vis of skyFlightVisuals.values()) {
      syncSkyFlightVisual(vis);
    }
    for (let i = 0; i < skyFlightPool.length; i++) {
      syncSkyFlightVisual(skyFlightPool[i]);
    }

    ambientTraffic.setUseGlbVehicles(useGlbVehicles);
    festivities.setUseGlbVehicles(useGlbVehicles);
  }

  mountVehicleGlb('semi_coca', semiGlbSlot, {
    rotationY: Math.PI,
    scale: 0.85,
    onMounted: (instance) => {
      semiGlbReady = true;
      semiTrailerNode = instance.getObjectByName('Släp');
      syncPlayerAndSkyVehicles();
    },
  });
  mountVehicleGlb('cybertruck', truckGlbSlot, {
    rotationY: Math.PI,
    scale: 1.0,
    onMounted: () => {
      truckGlbReady = true;
      syncPlayerAndSkyVehicles();
    },
  });
  mountVehicleGlb('flying_roadster', starmanGlbSlot, {
    rotationY: Math.PI,
    scale: 1.0,
    yOffset: 0.45,
    onMounted: () => {
      starmanGlbReady = true;
      syncPlayerAndSkyVehicles();
    },
  });
  mountVehicleGlb('cybercab', cybercabGlbSlot, {
    rotationY: Math.PI,
    scale: 1.0,
    onMounted: () => {
      cybercabGlbReady = true;
      syncPlayerAndSkyVehicles();
    },
  });

  function selectVehicle(selected: VehicleKind): void {
    for (const [id, model] of Object.entries(vehicles)) {
      model.visible = id === selected;
    }
    if (selected === 'cybercab' && !cybercabGlbReady) {
      preloadVehicleGlbs();
    }
    syncPlayerAndSkyVehicles();
  }
  selectVehicle('sleigh');

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 20),
    new THREE.MeshBasicMaterial({
      map: getSoftGlowTexture(),
      color: '#394b69',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.093, -2);
  avatar.add(shadow);

  const groundMaterial = createWinterGround();
  groundMaterial.polygonOffset = true;
  groundMaterial.polygonOffsetFactor = 2;
  groundMaterial.polygonOffsetUnits = 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;

  const liveReliefSegs = 128;
  const liveReliefCols = liveReliefSegs + 1;
  const liveReliefStep = 1520 / liveReliefSegs;
  const liveReliefGeo = new THREE.PlaneGeometry(1520, 1520, liveReliefSegs, liveReliefSegs).rotateX(-Math.PI / 2);
  const liveReliefPosAttr = liveReliefGeo.attributes.position as THREE.BufferAttribute;
  liveReliefPosAttr.setUsage(THREE.DynamicDrawUsage);
  const liveReliefNormAttr = liveReliefGeo.attributes.normal as THREE.BufferAttribute;
  liveReliefNormAttr.setUsage(THREE.DynamicDrawUsage);
  const liveRelief = new THREE.Mesh(liveReliefGeo, groundMaterial);
  liveRelief.receiveShadow = true;
  liveRelief.visible = false;
  const outerSkirt = new THREE.Mesh(new THREE.RingGeometry(748, 1500, 48).rotateX(-Math.PI / 2), groundMaterial);
  outerSkirt.position.y = -0.14;
  outerSkirt.receiveShadow = true;
  outerSkirt.visible = false;

  function updateLiveTerrainMesh(sampler: (x: number, z: number) => number, key: string): void {
    if (key === lastTerrainKey) return;
    lastTerrainKey = key;
    const pos = liveReliefPosAttr.array as Float32Array;
    const count = liveReliefPosAttr.count;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      pos[idx + 1] = sampler(pos[idx], pos[idx + 2]) - 0.14;
    }
    liveReliefPosAttr.needsUpdate = true;

    const norm = liveReliefNormAttr.array as Float32Array;
    const cols = liveReliefCols;
    const maxCol = liveReliefSegs;
    for (let iz = 0; iz < cols; iz++) {
      const izUp = iz > 0 ? iz - 1 : 0;
      const izDown = iz < maxCol ? iz + 1 : maxCol;
      const invSpanZ = 1 / ((izDown - izUp) * liveReliefStep);
      const rowOff = iz * cols;
      const upOff = izUp * cols;
      const downOff = izDown * cols;
      for (let ix = 0; ix < cols; ix++) {
        const ixLeft = ix > 0 ? ix - 1 : 0;
        const ixRight = ix < maxCol ? ix + 1 : maxCol;
        const invSpanX = 1 / ((ixRight - ixLeft) * liveReliefStep);
        const dhdx = (pos[(rowOff + ixRight) * 3 + 1] - pos[(rowOff + ixLeft) * 3 + 1]) * invSpanX;
        const dhdz = (pos[(downOff + ix) * 3 + 1] - pos[(upOff + ix) * 3 + 1]) * invSpanZ;
        const invLen = 1 / Math.hypot(-dhdx, 1, -dhdz);
        const idx = (rowOff + ix) * 3;
        norm[idx] = -dhdx * invLen;
        norm[idx + 1] = invLen;
        norm[idx + 2] = -dhdz * invLen;
      }
    }
    liveReliefNormAttr.needsUpdate = true;
  }

  function createTrialTerrain(): THREE.Mesh {
    const { minX, minZ, maxX, maxZ } = terrainBounds;
    const terrainGeometry = new THREE.PlaneGeometry(
      maxX - minX,
      maxZ - minZ,
      Math.ceil((maxX - minX) / 4),
      Math.ceil((maxZ - minZ) / 4)
    )
      .rotateX(-Math.PI / 2)
      .translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const terrainVertices = terrainGeometry.attributes.position;
    for (let i = 0; i < terrainVertices.count; i++) {
      terrainVertices.setY(i, trialHeight(terrainVertices.getX(i), terrainVertices.getZ(i)) - 0.077);
    }
    terrainGeometry.computeVertexNormals();
    const mesh = new THREE.Mesh(terrainGeometry, groundMaterial);
    mesh.name = 'JAXA height trial terrain';
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  const sky = createPixarSkyDome(730);
  shapeChristmasSky(sky.material);
  sky.mesh.renderOrder = -3;

  // Mars is painted into the skydome. Give its visible disk depth after
  // the ridges and before the satellites without drawing it a second time.
  const marsDepth = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, depthWrite: true })
  );
  marsDepth.renderOrder = -0.5;
  const diskNormal = new THREE.Vector3(0, 0, -1);
  const marsDistance = 225;

  const snowfall = createBokehSnowField(340, { minX: -45, maxX: 45, minY: 1, maxY: 38, minZ: -55, maxZ: 55 });
  const horizon = createAlpineHorizon();
  scene.add(
    ground,
    liveRelief,
    outerSkirt,
    sky.mesh,
    marsDepth,
    horizon.group,
    map.group,
    fsdPath.mesh,
    ambientTraffic.group,
    magic.group,
    avatar,
    snowfall.group
  );

  // Constrained GPUs use the contact decals instead of a second scene pass.
  if (!isConstrainedGpu()) stage.enableKeyShadow({
    mapSize: 1024,
    extent: 60,
    far: 165,
    normalBias: 0.08,
    bias: -0.0004,
  });

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.13;
  orbit.minDistance = 8;
  orbit.maxDistance = 140;
  orbit.maxPolarAngle = Math.PI * 0.66;
  orbit.touches.ONE = THREE.TOUCH.ROTATE;
  orbit.touches.TWO = THREE.TOUCH.DOLLY_PAN;

  const cameraOffset = new THREE.Vector3();
  const currentOffset = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const idleTarget = new THREE.Vector3();
  const idleOffset = new THREE.Vector3();
  const movement = new THREE.Vector3();
  const shadowOffset = new THREE.Vector3(-53, 40, 32);

  let idleStoppedSec = 0;
  let idleMovingSec = 0;
  let idleOrbitRamp = 0;
  let idleOrbitBlend = 0;
  let idleOrbitAngle = 0;
  let cinemaIdleMix = 0;
  let skyFraming = 0;
  let idleOrbitDismissed = false;
  let wasStoppedWithManualTakeover = false;

  function drivingView(
    time: number,
    speedNorm: number,
    flightFactor: number,
    groundAt?: (x: number, z: number) => number
  ): void {
    const east = Math.sin(heading);
    const north = Math.cos(heading);
    const rightX = north;
    const rightZ = east;
    const aheadSlope = groundAt ? groundAt(avatar.position.x + 12 * east, avatar.position.z - 12 * north) - avatar.position.y : 0;
    const sleighH = sleigh.group.visible ? sleigh.group.position.y : 0;

    if (cameraMode === 'map') {
      desiredTarget.set(avatar.position.x + 10 * east, avatar.position.y + 8 + aheadSlope * 0.38 + sleighH * 0.25, avatar.position.z - 10 * north);
      cameraOffset.set(-45 * east, -0.6, 45 * north);
      return;
    }

    let usedCinematicShot = false;
    if (cameraMode === 'cinematic') {
      const shot = Math.floor(Math.max(0,time-cinematicStart) / 9.0) % 3;
      if (shot === 0 && sleigh.group.visible && !festivities.skyCinema.isActive()) {
        // Keep the entire team in frame from the rear quarter.
        desiredTarget.set(avatar.position.x + 4.1 * east, avatar.position.y + 1.16 + aheadSlope*.34 + sleighH,
          avatar.position.z - 4.1 * north);
        cameraOffset.set(-10.8*east + rightX * 3.2, 4.1 - aheadSlope * 0.62, 10.8 * north + rightZ * 3.2);
        usedCinematicShot = true;
      } else if (shot === 1) {
        desiredTarget.set(avatar.position.x + 14 * east, avatar.position.y + 2.4 + aheadSlope * 0.4 + sleighH * 0.35, avatar.position.z - 14 * north);
        cameraOffset.set(-22 * east - rightX * 6.5, 0.35 + sleighH * 0.2, 22 * north - rightZ * 6.5);
        usedCinematicShot = true;
      } else if (shot === 2) {
        desiredTarget.set(avatar.position.x + 16 * east, avatar.position.y + 2.2 + aheadSlope * 0.4 + sleighH * 0.35, avatar.position.z - 16 * north);
        cameraOffset.set(-40 * east + rightX * 10, 10.4 + sleighH * 0.2, 40 * north + rightZ * 10);
        usedCinematicShot = true;
      }
    }

    if (!usedCinematicShot) {
      // Tesla FSD Reality View Tele-Chase Framing
      const camBack = 14.5 + speedNorm * 2.0;
      const targetAhead = 18.0;
      const totalSpan = targetAhead + camBack;
      desiredTarget.set(
        avatar.position.x + targetAhead * east,
        avatar.position.y + 2.1 + aheadSlope * 0.45 + sleighH * 0.42,
        avatar.position.z - targetAhead * north
      );
      cameraOffset.set(
        -totalSpan * east,
        2.6 - flightFactor * 0.25 + aheadSlope * 0.25 + sleighH * 0.22,
        totalSpan * north
      );
    }

    if (idleOrbitBlend > 0.0001) {
      const orbitCos = Math.cos(idleOrbitAngle);
      const orbitSin = Math.sin(idleOrbitAngle);
      const fullDirX = -east * orbitCos + rightX * orbitSin;
      const fullDirZ = north * orbitCos + rightZ * orbitSin;
      const fullRadius = 30.0 + Math.sin(idleOrbitAngle * 2) * 2.5;
      const fullHeight = 13.5 + Math.sin(idleOrbitAngle) * 1.4;
      const fullTargetX = avatar.position.x + 3.0 * east;
      const fullTargetY = avatar.position.y + 2.3 + sleighH * 0.45;
      const fullTargetZ = avatar.position.z - 3.0 * north;

      const sweep = Math.sin(idleOrbitAngle * 1.4) * 0.36;
      const sweepCos = Math.cos(sweep);
      const sweepSin = Math.sin(sweep);
      const cinDirX = -east * sweepCos + rightX * sweepSin;
      const cinDirZ = north * sweepCos + rightZ * sweepSin;
      const cinRadius = 23.5 + Math.sin(idleOrbitAngle * 2) * 1.5;
      const cinHeight = 6.2 + Math.sin(idleOrbitAngle) * 0.6;
      const cinTargetX = avatar.position.x + 10.0 * east;
      const cinTargetY = avatar.position.y + 3.4 + sleighH * 0.45;
      const cinTargetZ = avatar.position.z - 10.0 * north;

      const m = cinemaIdleMix;
      idleTarget.set(
        THREE.MathUtils.lerp(fullTargetX, cinTargetX, m),
        THREE.MathUtils.lerp(fullTargetY, cinTargetY, m),
        THREE.MathUtils.lerp(fullTargetZ, cinTargetZ, m)
      );
      idleOffset.set(
        THREE.MathUtils.lerp(fullDirX * fullRadius, cinDirX * cinRadius, m),
        THREE.MathUtils.lerp(fullHeight, cinHeight, m),
        THREE.MathUtils.lerp(fullDirZ * fullRadius, cinDirZ * cinRadius, m)
      );
      desiredTarget.lerp(idleTarget, idleOrbitBlend);
      cameraOffset.lerp(idleOffset, idleOrbitBlend);
    }
  }

  function resetTrackState(): void {
    hasPosition = false;
    priorMapOrigin = undefined;
    lastTerrainKey = '';
    roadSnapBlend = 0;
    gpsLatBias = 0;
    steerLaneSway = 0;
    smoothRawLat = 0;
    activeLaneLat = 0;
    activeLaneIdx = -1;
    lastLaneRoadKey = '';
    laneCandidateIdx = -1;
    laneCandidateSec = 0;
    demoHasInit = false;
    horizonY = 0;
    idleStoppedSec = 0;
    idleMovingSec = 0;
    idleOrbitRamp = 0;
    idleOrbitBlend = 0;
    idleOrbitAngle = 0;
    idleOrbitDismissed = false;
    wasStoppedWithManualTakeover = false;
    avatar.position.set(0, 0, 0);
    avatar.rotation.set(0, 0, 0);
    lastUi = -1000;
  }

  function follow(): void {
    idleOrbitDismissed = false;
    wasStoppedWithManualTakeover = false;
    idleOrbitRamp = 0;
    idleOrbitBlend = 0;
    idleOrbitAngle = 0;
    alignWithHeading = true;
    drivingView(performance.now() / 1000, 0, magic.getFlightFactor(), trial ? trialHeight : undefined);
    orbit.target.copy(desiredTarget);
    camera.position.copy(orbit.target).add(cameraOffset);
    orbit.update();
    hud.setFollowActive(true);
  }

  function setCameraMode(mode: CameraMode): void {
    cameraMode = mode;
    cinematicStart = performance.now()/1000;
    hud.setCameraMode(mode);
    follow();
  }

  function clearActiveFlights(lat?: number, lon?: number): void {
    live.resetLocation(lat, lon);
    for (const [id, vis] of skyFlightVisuals) {
      vis.root.visible = false;
      delete vis.root.userData.flightRel;
      skyFlightPool.push(vis);
      skyFlightVisuals.delete(id);
    }
    aircraftModels.clear();
    activeFlights = [];
    flightStars.clear();
    lastUi = -1000;
  }

  function setDemo(enabled: boolean): void {
    if (enabled && festivities.audio.getMixMode() !== 'muted') {
      festivities.audio.unlock();
    }
    if (enabled && trial) setTrial(false);
    routeDemo = undefined;
    demo = enabled ? new LocalDemoDrive() : undefined;
    clearActiveFlights(
      demo ? demo.map.snapshot.originLat : undefined,
      demo ? demo.map.snapshot.originLon : undefined
    );
    hud.setDemoState(enabled, demoSpeedKmh);
    resetTrackState();
    follow();
  }

  function setTrial(enabled: boolean): void {
    if (enabled && (demo || routeDemo)) {
      demo = undefined;
      routeDemo = undefined;
      hud.setDemoState(false, demoSpeedKmh);
    }
    trial = enabled ? new TerrainTrial() : undefined;
    clearActiveFlights();
    hud.trialPanelEl.hidden = !enabled;
    if (enabled) relief ??= createTrialTerrain();
    if (relief) relief.visible = enabled;
    hud.trialPauseBtn.textContent = i18n.t().drive.trialPause;
    resetTrackState();
    follow();
  }

  const unlockEvents = ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown'] as const;
  const unlockAudioOnGesture = () => {
    if (festivities.audio.getMixMode() !== 'muted') {
      festivities.audio.unlock();
    }
    if (festivities.audio.isRunning()) {
      for (const evt of unlockEvents) {
        window.removeEventListener(evt, unlockAudioOnGesture, true);
      }
    }
  };
  for (const evt of unlockEvents) {
    window.addEventListener(evt, unlockAudioOnGesture, { capture: true, passive: true });
  }

  hud.connect(festivities, telemetry, {
    onSelectVehicle: v => {
      selectVehicle(v);
      trackEvent('select_vehicle', { vehicle: v });
    },
    onSelectCamera: setCameraMode,
    onCycleCamera: () => {
      const order: CameraMode[] = ['chase', 'map', 'cinematic'];
      setCameraMode(order[(order.indexOf(cameraMode) + 1) % order.length]);
    },
    onFollow: follow,
    onRetryGps: () => {
      telemetry.setSource('manual');
      telemetry.setSource('gps');
    },
    onStartTrial: () => setTrial(true),
    onToggleTrialPause: () => {
      if (trial?.complete) setTrial(true);
      else if (trial) {
        trial.paused = !trial.paused;
        const d = i18n.t().drive;
        hud.trialPauseBtn.textContent = trial.paused ? d.trialResume : d.trialPause;
      }
    },
    onExitTrial: () => setTrial(false),
    onStartDemoRoute: route => {
      hud.dismissLaunchOverlay();
      if (festivities.audio.getMixMode() !== 'muted') {
        festivities.audio.unlock();
      }
      if (trial) setTrial(false);
      resetTrackState();
      if (route.kind === 'bundled') {
        routeDemo = undefined;
        demo = new LocalDemoDrive();
        clearActiveFlights(demo.map.snapshot.originLat, demo.map.snapshot.originLon);
        const label = i18n.getLocale() === 'en' ? route.preset.nameEn : route.preset.nameSv;
        hud.setDemoState(true, demoSpeedKmh, `${route.preset.flag} ${label}`);
        trackEvent('start_demo', { mode: 'demo', route: route.preset.id });
      } else {
        demo = undefined;
        routeDemo = new RouteDemoDrive(route);
        const initPos = routeDemo.getInitialPosition();
        clearActiveFlights(initPos.lat, initPos.lon);
        demoPrevHeading = initPos.headingDeg;
        demoHasInit = true;
        director.resetLiveRoute();
        units.setGeoLocation(initPos.lat, initPos.lon, route.countryCode);
        hud.setDemoState(true, demoSpeedKmh, route.name);
        trackEvent('start_demo', { mode: 'custom_route', route: route.countryCode || 'custom' });
      }
      follow();
    },
    onDemoSpeedChange: kmh => {
      demoSpeedKmh = kmh;
    },
    onExitDemo: () => setDemo(false),
    onToggleFsdPath: () => {
      const next = !fsdPath.isEnabled();
      fsdPath.setEnabled(next);
      return next;
    },
    onToggleTraffic: () => {
      const next = !ambientTraffic.isEnabled();
      ambientTraffic.setEnabled(next);
      return next;
    },
    onToggleLiveElevation: () => {
      liveElevationEnabled = !liveElevationEnabled;
      lastTerrainKey = '';
      return liveElevationEnabled;
    },
    onSelectHouseMode: mode => {
      map.setHouseMode(mode);
      trackEvent('house_mode', { mode });
    },
    onToggleGlbVehicles: () => {
      useGlbVehicles = !useGlbVehicles;
      saveGlbVehicles(useGlbVehicles);
      if (useGlbVehicles) {
        preloadVehicleGlbs();
      }
      syncPlayerAndSkyVehicles();
      trackEvent('vehicle_pack', { mode: useGlbVehicles ? 'glb' : 'classic' });
      return useGlbVehicles;
    },
    onQuickStartDemo: () => {
      if (festivities.audio.getMixMode() !== 'muted') {
        festivities.audio.unlock();
      }
      setDemo(true);
      trackEvent('launch_choice', { mode: 'demo' });
    },
    onQuickStartGps: () => {
      if (festivities.audio.getMixMode() !== 'muted') {
        festivities.audio.unlock();
      }
      telemetry.setSource('gps');
      trackEvent('launch_choice', { mode: 'gps' });
    },
    getFsdOptions: () => ({
      fsdPath: fsdPath.isEnabled(),
      traffic: ambientTraffic.isEnabled(),
      elevation: liveElevationEnabled,
      houseMode: map.getHouseMode(),
      glbVehicles: useGlbVehicles,
    }),
  });

  initAnalytics(i18n.getLocale());

  // Attempt immediate startup audio unlock if browser autoplay/MEI allows it
  if (festivities.audio.getMixMode() !== 'muted') {
    festivities.audio.unlock();
  }

  const flightStars = new FlightStars(hud.worldEl);
  const flightVisibility = new FlightVisibility();
  const aircraftModels = new Map<string, THREE.Group>();
  const flightsRoot = new THREE.Group();
  scene.add(flightsRoot);
  const projection = new THREE.Vector3();

  const flightTemplate = createAccurateStarmanRoadster({ forSky: true });
  softenFlight(flightTemplate);
  const flightBounds = new THREE.Box3().setFromObject(flightTemplate);
  const corners: THREE.Vector3[] = [];
  for (const x of [flightBounds.min.x, flightBounds.max.x]) {
    for (const y of [flightBounds.min.y, flightBounds.max.y]) {
      for (const z of [flightBounds.min.z, flightBounds.max.z]) corners.push(new THREE.Vector3(x, y, z));
    }
  }
  function projectToPx(wx: number, wy: number, wz: number): { sx: number; sy: number; visible: boolean } {
    projection.set(wx, wy, wz).project(camera);
    const visible = projection.z > -1 && projection.z < 1 && Math.abs(projection.x) <= 1.08 && Math.abs(projection.y) <= 1.08;
    return {
      sx: (1 + projection.x) * 0.5 * window.innerWidth,
      sy: (1 - projection.y) * 0.5 * window.innerHeight,
      visible,
    };
  }
  const flightProjOut = { x: 0, y: 0, width: 0, height: 0, visible: false };
  function projectFlight(flight: LiveFlight) {
    const model = aircraftModels.get(flight.hex || flight.callsign)!;
    projection.copy(model.position);
    projection.y += .72 * model.scale.y;
    projection.project(camera);
    if (!(projection.z > -1 && projection.z < 1) || Math.abs(projection.x) > 1.4 || Math.abs(projection.y) > 1.4) {
      model.visible = false;
      flightProjOut.x = 0;
      flightProjOut.y = 0;
      flightProjOut.width = 0;
      flightProjOut.height = 0;
      flightProjOut.visible = false;
      return flightProjOut;
    }
    const centerX = (1 + projection.x) * 50, centerY = (1 - projection.y) * 50;
    model.updateMatrix();
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      projection.copy(corners[i]).applyMatrix4(model.matrix).project(camera);
      const x = (1 + projection.x) * 50, y = (1 - projection.y) * 50;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    model.visible = right > 0 && left < 100 && bottom > 0 && top < 100;
    // Anchor the button to the body, not the asymmetric exhaust trails.
    flightProjOut.x = centerX;
    flightProjOut.y = centerY;
    flightProjOut.width = Math.min(35, Math.max(7.5, right - left + 2.2));
    flightProjOut.height = Math.min(40, Math.max(6.2, bottom - top + 2.6));
    // Do not pin a clipped aircraft to the screen edge or leave a HUD
    // target over a nearer building. WebGL handles partial model occlusion.
    flightProjOut.visible = model.visible && centerX > 0 && centerX < 100 &&
      centerY > 0 && centerY < 100 && !map.blocksFlight(camera.position, model.position, .72 * model.scale.y);
    model.userData.flightTarget = flightProjOut.visible;
    return flightProjOut;
  }

  const AUTO_RECENTER_MS = 5000;
  let lastManualOrbitMs = 0;

  function detachFollow(): void {
    lastManualOrbitMs = performance.now();
    idleOrbitDismissed = true;
    idleOrbitRamp = 0;
    idleOrbitBlend = 0;
    idleOrbitAngle = 0;
    if (idleStoppedSec > 0.5) {
      wasStoppedWithManualTakeover = true;
    } else if (idleMovingSec > 0) {
      wasStoppedWithManualTakeover = false;
    }
    if (!alignWithHeading) return;
    alignWithHeading = false;
    hud.setFollowActive(false);
  }

  // Tap-to-Interact vs Tap Plane / Wish Star / Reindeer vs Drag-to-Orbit on the 3D canvas
  let tapDown: { id: number; x: number; y: number; time: number } | undefined;
  const activePointers = new Map<number, { x: number; y: number }>();
  renderer.domElement.addEventListener('pointerdown', e => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!alignWithHeading) lastManualOrbitMs = performance.now();
    if (activePointers.size >= 2) detachFollow();
    if (e.isPrimary && e.button === 0) {
      tapDown = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
    }
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (!alignWithHeading && activePointers.has(e.pointerId)) {
      lastManualOrbitMs = performance.now();
    }
    const down = activePointers.get(e.pointerId);
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 14) {
      detachFollow();
    }
  });
  renderer.domElement.addEventListener('wheel', () => detachFollow(), { passive: true });
  renderer.domElement.addEventListener('pointerup', e => {
    activePointers.delete(e.pointerId);
    if (!alignWithHeading) lastManualOrbitMs = performance.now();
    if (!tapDown || tapDown.id !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - tapDown.x, e.clientY - tapDown.y);
    const elapsed = e.timeStamp - tapDown.time;
    tapDown = undefined;
    if (dist < 10 && elapsed < 360) {
      let closestFlight = '', closestDistance = 54;
      for (const f of activeFlights) {
        const id = f.hex || f.callsign;
        const model = aircraftModels.get(id);
        if (!model?.visible || !model.userData.flightTarget) continue;
        const p = projectToPx(model.position.x, model.position.y + .72 * model.scale.y, model.position.z);
        const distance = Math.hypot(p.sx - e.clientX, p.sy - e.clientY);
        if (p.visible && distance < closestDistance) {
          closestFlight = id;
          closestDistance = distance;
        }
      }
      if (closestFlight) {
        flightStars.openFlight(closestFlight);
        return;
      }
      for (const star of festivities.getTappableWishStars()) {
        const p = projectToPx(star.x, star.y, star.z);
        if (p.visible && Math.hypot(p.sx - e.clientX, p.sy - e.clientY) < 58) {
          star.onTap();
          return;
        }
      }
      for (const c of [
        ...festivities.livingWorld.getTappableCritters(avatar.position),
        ...ambientTraffic.getTappableCritters(avatar.position),
      ]) {
        const p = projectToPx(c.x, c.y, c.z);
        if (p.visible && Math.hypot(p.sx - e.clientX, p.sy - e.clientY) < 56) {
          c.onTap();
          festivities.recordCritterTap(c.kind, c.x, c.y, c.z);
          return;
        }
      }
      if (festivities.tapStarlink(({ x, y, z }) => {
        const p = projectToPx(x, y, z);
        return p.visible && Math.hypot(p.sx - e.clientX, p.sy - e.clientY) < 32;
      })) return;
      festivities.interact(
        e.clientX / Math.max(1, window.innerWidth),
        e.clientY / Math.max(1, window.innerHeight)
      );
    }
  });
  renderer.domElement.addEventListener('pointercancel', e => {
    activePointers.delete(e.pointerId);
    tapDown = undefined;
  });

  window.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.code === 'Space') {
      e.preventDefault();
      festivities.interact(0.5, 0.45);
    } else if (e.key === 'c' || e.key === 'C') {
      const order: CameraMode[] = ['chase', 'map', 'cinematic'];
      setCameraMode(order[(order.indexOf(cameraMode) + 1) % order.length]);
    } else if (e.key === 'h' || e.key === 'H') {
      festivities.audio.unlock();
      festivities.triggerConvoySalute();
    } else if (e.key === 't' || e.key === 'T') {
      telemetry.setForceTunnel(!telemetry.getForceTunnel());
      hud.syncSettings();
    } else if (e.key === 'e' || e.key === 'E') {
      festivities.triggerNextEvent();
    } else if (e.key === 'v' || e.key === 'V') {
      festivities.toggleSkyCinema();
    } else if (e.key === 'Escape') {
      if (hud.isMagicOpen()) hud.setMagicOpen(false);
      else if (hud.isDrawerOpen()) hud.setDrawerOpen(false);
      else if (festivities.skyCinema.isActive()) festivities.stopSkyCinema();
    }
  });

  // Optional ?demo=1 URL flag for instant browser preview without making demo a primary mode
  if (new URLSearchParams(window.location.search).get('demo') === '1') {
    hud.dismissLaunchOverlay();
    setDemo(true);
    trackEvent('launch_choice', { mode: 'demo_url' });
  } else {
    follow();
  }
  const urlParams = new URLSearchParams(window.location.search);
  const cinemaSurfaceParam = urlParams.get('cinemaSurface');
  if (
    cinemaSurfaceParam === 'sky' ||
    cinemaSurfaceParam === 'giga' ||
    cinemaSurfaceParam === 'both'
  ) {
    festivities.setSkyCinemaSurface(cinemaSurfaceParam);
  }
  const cinemaModeParam = normalizeSkyCinemaMode(urlParams.get('cinemaMode'));
  if (cinemaModeParam) {
    festivities.setSkyCinemaMode(cinemaModeParam);
  }
  if (urlParams.get('cinema') === '1') {
    festivities.startSkyCinema(0, true);
  }

  const demoFrameScratch = {} as TelemetryFrame;
  const roadProjScratch = {} as RoadProjection;
  const originShiftOffset = new THREE.Vector3();
  const snappedPosScratch = { x: 0, z: 0 };
  let snowColorIsBase = false;

  function stepDemoFrame(base: TelemetryFrame, dt: number): TelemetryFrame {
    const activeDemo = demo ?? routeDemo;
    if (!activeDemo) return base;
    if (demoSpeedKmh < demoPrevSpeedKmh - 0.4) {
      demoBrakeHold = 1.6;
    }
    demoPrevSpeedKmh = demoSpeedKmh;
    demoBrakeHold = Math.max(0, demoBrakeHold - dt);
    const isMoving = demoSpeedKmh > 1.8;
    const isBraking = demoBrakeHold > 0 || demoSpeedKmh < 1.8;
    const synth = Object.assign(demoFrameScratch, base);
    synth.source = 'demo';
    synth.gpsStatus = 'active';
    synth.speedKmh = demoSpeedKmh;
    synth.rawSpeedKmh = demoSpeedKmh;
    synth.headingDeg = demoHasInit ? demoPrevHeading : base.headingDeg;
    synth.isMoving = isMoving;
    synth.isAccelerating = false;
    synth.isBraking = isBraking;
    synth.isPlaidSpeed = demoSpeedKmh >= 85;
    synth.reindeerGearKey =
      demoSpeedKmh < 2 ? 'park' : demoSpeedKmh < 22 ? 'trot' : demoSpeedKmh < 45 ? 'dash' : demoSpeedKmh < 68 ? 'prance' : demoSpeedKmh < 88 ? 'comet' : 'plaid';
    activeDemo.advance(synth, dt);
    demoPrevHeading = synth.headingDeg;
    demoHasInit = true;
    return synth;
  }

  function update(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - previous) / 1000));
    previous = now;
    const time = now / 1000;

    const gpsFrame = telemetry.update(dt);
    const gpsFix = gpsFrame.gpsStatus === 'active';
    const anyDemo = Boolean(demo || routeDemo);
    const frame = trial
      ? trial.update(dt, gpsFrame)
      : anyDemo
        ? stepDemoFrame(gpsFrame, dt)
        : gpsFrame;

    if (gpsFix && !anyDemo && !trial && frame.speedKmh >= 3 && !isMobilePhone() && hud.isLaunchOverlayVisible()) {
      hud.rememberAutoGps();
      hud.dismissLaunchOverlay();
    }

    if (trial) {
      units.setGeoLocation(frame.latitude, frame.longitude, 'de');
    } else if (demo) {
      units.setGeoLocation(frame.latitude, frame.longitude, 'se');
    } else if (routeDemo) {
      units.setGeoLocation(frame.latitude, frame.longitude, routeDemo.countryCode);
    }

    const osm = trial
      ? terrainMap
      : demo
        ? demo.map
        : routeDemo
          ? director.update(
              dt,
              'gps',
              frame.latitude,
              frame.longitude,
              frame.isMoving,
              frame.speedKmh,
              true,
              frame.headingDeg,
              routeDemo
            )
          : director.update(
              dt,
              'gps',
              gpsFrame.latitude,
              gpsFrame.longitude,
              gpsFrame.isMoving,
              gpsFrame.speedKmh,
              gpsFix,
              gpsFrame.headingDeg
            );

    const fix = !!trial || anyDemo || gpsFix;
    const hasActiveWorld = !!trial || anyDemo || gpsFix || hasPosition;
    const snapshot = osm.isLiveOsm ? osm.snapshot : undefined;
    const elevActive = liveElevationEnabled && !trial && hasActiveWorld;
    liveElevation.update(frame.latitude, frame.longitude, elevActive);
    if (snapshot && elevActive) {
      liveElevation.update(snapshot.originLat, snapshot.originLon, true);
    }
    const liveSampler = !trial && liveElevationEnabled && snapshot
      ? liveElevation.getSampler(snapshot.originLat, snapshot.originLon)
      : undefined;
    const activeElevation = trial ? trialHeight : liveSampler;
    const elevVersion = trial ? -1 : liveElevation.getVersion();

    const rawPosition = snapshot
      ? geoDeltaMeters(snapshot.originLat, snapshot.originLon, frame.latitude, frame.longitude)
      : { x: 0, z: 0 };
    const roadProj = snapshot && !trial ? projectOntoRoad(snapshot, rawPosition, frame.headingDeg, roadProjScratch) : undefined;
    matchedRoad = roadProj?.road;

    let position = rawPosition;
    const direction = (frame.headingDeg * Math.PI) / 180;
    const turn = Math.atan2(Math.sin(direction - heading), Math.cos(direction - heading));
    heading += turn * (hasPosition ? Math.min(1, dt * 5) : 1);

    map.group.visible = !!snapshot;
    let originShifted = false;
    if (snapshot) {
      if (priorMapOrigin && (priorMapOrigin.lat !== snapshot.originLat || priorMapOrigin.lon !== snapshot.originLon)) {
        originShifted = true;
        const shift = geoDeltaMeters(snapshot.originLat, snapshot.originLon, priorMapOrigin.lat, priorMapOrigin.lon);
        originShiftOffset.set(shift.x, 0, shift.z);
        avatar.position.add(originShiftOffset);
        camera.position.add(originShiftOffset);
        orbit.target.add(originShiftOffset);
        map.shiftActiveContent(originShiftOffset);
        magic.shift(originShiftOffset);
        festivities.shift(originShiftOffset);
        lastTerrainKey = '';
      }
      priorMapOrigin = { lat: snapshot.originLat, lon: snapshot.originLon };
      map.update(snapshot, activeElevation, elevVersion);
    }

    if (roadProj) {
      const laneCenters = getTravelLaneCenters(roadProj.road);
      const roadKey = `${roadProj.road.name ?? ''}|${roadProj.road.oneway ?? 0}|${laneCenters.length}`;
      const alignFactor = THREE.MathUtils.smoothstep(roadProj.alignment, 0.52, 0.84);
      const distFactor = 1 - THREE.MathUtils.smoothstep(
        roadProj.distance,
        roadProj.road.widthM * 0.5 + 3.5,
        roadProj.road.widthM * 0.5 + 11.0
      );
      const targetSnap = alignFactor * distFactor;

      if (!hasPosition || originShifted) {
        roadSnapBlend = targetSnap;
        if (!demo && laneCenters.length === 1 && targetSnap > 0.5 && Math.abs(frame.turnRate) < 0.35) {
          gpsLatBias = roadProj.signedLateral - laneCenters[0];
        }
      } else {
        roadSnapBlend = THREE.MathUtils.damp(roadSnapBlend, targetSnap, 4.2, dt);
      }

      let finalLat: number;
      if (demo) {
        activeLaneIdx = -1;
        laneCandidateIdx = -1;
        laneCandidateSec = 0;
        const targetLane = laneCenters[laneCenters.length - 1];
        steerLaneSway = THREE.MathUtils.damp(
          steerLaneSway,
          THREE.MathUtils.clamp(frame.turnRate * 0.42, -0.5, 0.5),
          6.5,
          dt
        );
        const demoMaxLat = Math.max(0.4, roadProj.road.widthM * 0.36);
        finalLat = THREE.MathUtils.clamp(targetLane + steerLaneSway, -demoMaxLat, demoMaxLat);
      } else if (laneCenters.length >= 2) {
        const rawLat = THREE.MathUtils.clamp(
          roadProj.signedLateral,
          laneCenters[0] - 1.8,
          laneCenters[laneCenters.length - 1] + 1.8
        );
        if (!hasPosition || originShifted || roadKey !== lastLaneRoadKey) {
          smoothRawLat = rawLat;
        } else {
          smoothRawLat = THREE.MathUtils.damp(smoothRawLat, rawLat, 2.8, dt);
        }

        let nearestIdx = 0;
        let nearestDist = Infinity;
        for (let i = 0; i < laneCenters.length; i++) {
          const d = Math.abs(smoothRawLat - laneCenters[i]);
          if (d < nearestDist) {
            nearestDist = d;
            nearestIdx = i;
          }
        }

        if (activeLaneIdx < 0 || activeLaneIdx >= laneCenters.length || roadKey !== lastLaneRoadKey) {
          activeLaneIdx = nearestIdx;
          activeLaneLat = laneCenters[nearestIdx];
          laneCandidateIdx = -1;
          laneCandidateSec = 0;
        } else if (nearestIdx !== activeLaneIdx) {
          const laneSpacing = laneCenters.length > 1 ? Math.abs(laneCenters[1] - laneCenters[0]) : 3.2;
          const poorGps = (frame.accuracyMeters ?? 6) > 16;
          const hysteresis = laneSpacing * (poorGps ? 0.34 : 0.20);
          const steeringToward =
            Math.sign(frame.turnRate) === Math.sign(nearestIdx - activeLaneIdx) && Math.abs(frame.turnRate) > 0.14;
          const curDist = Math.abs(smoothRawLat - laneCenters[activeLaneIdx]);
          const candDist = Math.abs(smoothRawLat - laneCenters[nearestIdx]);
          const switchReady = candDist + (steeringToward ? hysteresis * 0.35 : hysteresis) < curDist;
          if (switchReady) {
            if (laneCandidateIdx === nearestIdx) {
              laneCandidateSec += dt;
            } else {
              laneCandidateIdx = nearestIdx;
              laneCandidateSec = dt;
            }
            if (laneCandidateSec >= (steeringToward ? 0.18 : 0.42)) {
              activeLaneIdx = nearestIdx;
              laneCandidateIdx = -1;
              laneCandidateSec = 0;
            }
          } else {
            laneCandidateIdx = -1;
            laneCandidateSec = 0;
          }
        } else {
          laneCandidateIdx = -1;
          laneCandidateSec = 0;
        }

        activeLaneLat = THREE.MathUtils.damp(activeLaneLat, laneCenters[activeLaneIdx], 3.2, dt);
        gpsLatBias = THREE.MathUtils.damp(gpsLatBias, 0, 2.4, dt);

        const inLaneDrift = THREE.MathUtils.clamp((roadProj.signedLateral - activeLaneLat) * 0.38, -0.58, 0.58);
        steerLaneSway = THREE.MathUtils.damp(
          steerLaneSway,
          THREE.MathUtils.clamp(frame.turnRate * 0.58, -0.68, 0.68),
          6.5,
          dt
        );
        const maxSafeLat = Math.max(0.4, roadProj.road.widthM * 0.5 - 0.95);
        finalLat = THREE.MathUtils.clamp(activeLaneLat + inLaneDrift + steerLaneSway, -maxSafeLat, maxSafeLat);
      } else {
        activeLaneIdx = -1;
        laneCandidateIdx = -1;
        laneCandidateSec = 0;
        const targetLane = laneCenters[0];
        const latErr = roadProj.signedLateral - targetLane;
        if (targetSnap > 0.5 && Math.abs(frame.turnRate) < 0.25) {
          gpsLatBias = THREE.MathUtils.damp(gpsLatBias, latErr, 0.55, dt);
        } else {
          gpsLatBias = THREE.MathUtils.damp(gpsLatBias, 0, 2.2, dt);
        }
        const fastLat = THREE.MathUtils.clamp(latErr - gpsLatBias, -1.1, 1.1);
        steerLaneSway = THREE.MathUtils.damp(
          steerLaneSway,
          THREE.MathUtils.clamp(frame.turnRate * 0.62, -0.72, 0.72),
          6.5,
          dt
        );
        const maxSafeLat = Math.max(0.4, roadProj.road.widthM * 0.5 - 0.95);
        finalLat = THREE.MathUtils.clamp(targetLane + fastLat * 0.65 + steerLaneSway, -maxSafeLat, maxSafeLat);
      }
      lastLaneRoadKey = roadKey;

      const overtake = hasActiveWorld && !trial
        ? ambientTraffic.getPlayerOvertakePlan(avatar.position, heading, roadProj.road.widthM)
        : { lateralShift: 0, liftY: 0 };
      playerOvertakeLat = THREE.MathUtils.damp(playerOvertakeLat, overtake.lateralShift, 4.8, dt);
      playerOvertakeLiftY = THREE.MathUtils.damp(
        playerOvertakeLiftY,
        sleigh.group.visible ? overtake.liftY : 0,
        5.5,
        dt
      );
      const roadSafeLat = Math.max(0.4, roadProj.road.widthM * 0.5 - 0.95);
      const minPassBound = Math.min(-roadSafeLat, -(roadProj.road.widthM * 0.5 - 0.65));
      const snapFinalLat = THREE.MathUtils.clamp(finalLat + playerOvertakeLat, minPassBound, roadSafeLat);

      const snapX = roadProj.centerX + roadProj.rightX * snapFinalLat;
      const snapZ = roadProj.centerZ + roadProj.rightZ * snapFinalLat;
      snappedPosScratch.x = THREE.MathUtils.lerp(rawPosition.x, snapX, roadSnapBlend);
      snappedPosScratch.z = THREE.MathUtils.lerp(rawPosition.z, snapZ, roadSnapBlend);
      position = snappedPosScratch;
    } else {
      playerOvertakeLat = THREE.MathUtils.damp(playerOvertakeLat, 0, 4.8, dt);
      playerOvertakeLiftY = THREE.MathUtils.damp(playerOvertakeLiftY, 0, 5.5, dt);
      roadSnapBlend = THREE.MathUtils.damp(roadSnapBlend, 0, 4.2, dt);
      activeLaneIdx = -1;
      laneCandidateIdx = -1;
      laneCandidateSec = 0;
    }

    avatar.visible = hasActiveWorld;
    const dx = position.x - avatar.position.x, dz = position.z - avatar.position.z;
    const rebase = Math.hypot(dx, dz) > 90;
    if (snapshot && hasActiveWorld) {
      const ease = !hasPosition || rebase ? 1 : 1 - Math.exp(-dt * 8);
      const height = activeElevation ? activeElevation(avatar.position.x + dx * ease, avatar.position.z + dz * ease) : 0;
      movement.set(dx * ease, (height - avatar.position.y) * ease, dz * ease);
      avatar.position.add(movement);
      camera.position.add(movement);
      orbit.target.add(movement);
      if (!hasPosition && alignWithHeading) follow();
      hasPosition = true;
    }

    avatar.rotation.order = 'YXZ';
    avatar.rotation.y = -heading;
    if (activeElevation) {
      const x = avatar.position.x, z = avatar.position.z;
      const east = Math.sin(heading) * 5, north = Math.cos(heading) * 5;
      const pitch = Math.atan2(activeElevation(x + east, z - north) - activeElevation(x - east, z + north), 10);
      avatar.rotation.x = THREE.MathUtils.lerp(avatar.rotation.x, pitch, Math.min(1, dt * 6));
    } else {
      avatar.rotation.x = THREE.MathUtils.lerp(avatar.rotation.x, 0, Math.min(1, dt * 6));
    }

    const currentViewHeading = Math.atan2(orbit.target.x - camera.position.x, camera.position.z - orbit.target.z);
    const env = festivities.update(
      dt,
      time,
      frame,
      snapshot,
      osm,
      avatar.position,
      heading,
      liveState,
      hasActiveWorld,
      activeElevation,
      ambientTraffic.getMovingObstacles(),
      currentViewHeading,
      alignWithHeading
    );

    const beat = festivities.getBeatEnergy();
    const lightShow = festivities.getLightShowIntensity();
    stage!.adaptQuality(env.quality, now);
    stage!.setAtmosphere(env.daylightFactor, env.blueHourFactor, env.fogColor);

    const airspeed = frame.isMoving && fix ? frame.speedKmh : 0;
    flightSpeed = THREE.MathUtils.damp(flightSpeed, airspeed, 2.6, dt);
    const lift = THREE.MathUtils.smoothstep(flightSpeed, 0, 75);
    const flying = sleigh.group.visible;
    if (flying) {
      hoverPhase += dt * (1.25 + 0.65 * lift);
      const cruiseAlt = THREE.MathUtils.smoothstep(flightSpeed, 8, 82);
      const baseSleighY = 0.85 + 3.0 * cruiseAlt + Math.sin(hoverPhase) * (0.10 - 0.04 * lift) + playerOvertakeLiftY;
      sleigh.group.position.y = baseSleighY;
      const pitch = THREE.MathUtils.clamp((airspeed - flightSpeed) * 0.009, -0.075, 0.075);
      sleigh.group.rotation.x = THREE.MathUtils.damp(sleigh.group.rotation.x, pitch, 3.5, dt);
      sleigh.update(dt, flightSpeed, frame.turnRate, frame.acceleration, time);
    }
    teamShade.update(heading, activeElevation);
    shadow.visible = !flying;
    shadow.material.opacity = .65;
    wheelPhase += frame.speedKmh * dt;
    if (semiWrap.visible && semi.group.visible) semi.update(dt, wheelPhase, frame.isBraking, beat * 0.65, time);
    if (semiWrap.visible && semiGlbSlot.visible && semiTrailerNode) {
      const targetTrailer = THREE.MathUtils.clamp(-frame.turnRate * 0.42, -0.32, 0.32);
      semiTrailerAngle = THREE.MathUtils.damp(semiTrailerAngle, targetTrailer, 4.5, dt);
      semiTrailerNode.rotation.y = semiTrailerAngle;
    }
    if (truckWrap.visible && truck.group.visible) truck.update(wheelPhase, time);
    if (starmanWrap.visible && useGlbVehicles && starmanGlbReady) {
      starmanGlbSlot.position.y = Math.sin(time * 2.1) * 0.12;
    }

    fsdPath.update(
      dt,
      time,
      frame,
      env,
      matchedRoad,
      avatar.position,
      heading,
      hasActiveWorld && !trial,
      activeElevation,
      lightShow
    );
    vehicleLighting.update(time, frame, env, hasActiveWorld, flying ? sleigh.group.position.y : 0, lightShow);
    if (snapshot) {
      ambientTraffic.update(
        dt,
        time,
        snapshot,
        map.mapData,
        avatar.position,
        heading,
        activeElevation,
        elevVersion,
        festivities.convoyPositions,
        festivities.getSleighAlert(),
        frame.speedKmh / 3.6
      );
    }
    ambientTraffic.group.visible = !!snapshot && ambientTraffic.isEnabled() && !trial;
    truckSpill.reset();
    for (const truck of festivities.convoyPositions) {
      truckSpill.add(avatar.position, truck.x, truck.z, Math.sin(truck.heading), -Math.cos(truck.heading), 7.8);
    }
    ambientTraffic.addCaravanLight(truckSpill, avatar.position);

    if (frame.isBraking && !wasBraking && time - lastBrakeJingleAt > 2.5 && hasActiveWorld) {
      festivities.audio.playBrakeJingle();
      lastBrakeJingleAt = time;
    }
    wasBraking = frame.isBraking;

    magic.update(
      dt,
      time,
      frame,
      env,
      beat,
      avatar.position,
      heading,
      sleigh,
      lift,
      hasActiveWorld,
      festivities.convoyPositions,
      activeElevation
    );

    const speedNorm = Math.min(1, frame.speedKmh / 110);
    const flightFactor = magic.getFlightFactor();

    if (!hasActiveWorld) {
      idleStoppedSec = 0;
      idleMovingSec = 0;
      idleOrbitRamp = 0;
      idleOrbitBlend = 0;
      idleOrbitAngle = 0;
      idleOrbitDismissed = false;
      wasStoppedWithManualTakeover = false;
    } else if (fix && frame.speedKmh < 1.5) {
      idleStoppedSec += dt;
      idleMovingSec = 0;
      if (!alignWithHeading && idleOrbitDismissed && idleStoppedSec > 0.5) {
        wasStoppedWithManualTakeover = true;
      }
    } else {
      idleStoppedSec = 0;
      if (frame.speedKmh > 3.5) {
        idleMovingSec += dt;
      } else {
        idleMovingSec = 0;
      }
    }

    if (idleMovingSec >= 0.2) {
      idleOrbitDismissed = false;
      if (wasStoppedWithManualTakeover && activePointers.size === 0) {
        wasStoppedWithManualTakeover = false;
        if (!alignWithHeading) {
          alignWithHeading = true;
          hud.setFollowActive(true);
        }
      }
    }

    const idleModeAllowed = cameraMode === 'chase' || cameraMode === 'cinematic';
    const idleShowcaseActive =
      hasActiveWorld &&
      idleModeAllowed &&
      alignWithHeading &&
      !idleOrbitDismissed &&
      idleStoppedSec > 2.5;
    cinemaIdleMix = THREE.MathUtils.damp(cinemaIdleMix, festivities.skyCinema.isActive() ? 1 : 0, 3.2, dt);

    if (idleShowcaseActive) {
      if (idleOrbitRamp === 0) {
        idleOrbitAngle = 0;
      }
      idleOrbitRamp = Math.min(1, idleOrbitRamp + dt / 3.6);
      idleOrbitBlend = THREE.MathUtils.smoothstep(idleOrbitRamp, 0, 1);
      idleOrbitAngle += dt * 0.155 * idleOrbitBlend;
      if (idleOrbitAngle >= Math.PI * 2) idleOrbitAngle -= Math.PI * 2;
    } else {
      idleOrbitBlend = THREE.MathUtils.damp(idleOrbitBlend, 0, 4.5, dt);
      if (idleOrbitBlend < 0.001) {
        idleOrbitBlend = 0;
        idleOrbitRamp = 0;
        idleOrbitAngle = 0;
      } else {
        idleOrbitRamp = idleOrbitBlend;
      }
    }

    const suppressAutoRecenter = (idleStoppedSec > 0.5 || wasStoppedWithManualTakeover) && idleOrbitDismissed;
    if (
      !alignWithHeading &&
      !suppressAutoRecenter &&
      activePointers.size === 0 &&
      now - lastManualOrbitMs >= AUTO_RECENTER_MS
    ) {
      alignWithHeading = true;
      idleOrbitDismissed = false;
      wasStoppedWithManualTakeover = false;
      hud.setFollowActive(true);
    }
    if (alignWithHeading) {
      currentOffset.copy(camera.position).sub(orbit.target);
      drivingView(time, speedNorm, flightFactor, activeElevation);
      currentOffset.lerp(cameraOffset, Math.min(1, dt * 2.8));
      orbit.target.lerp(desiredTarget, rebase ? 1 : Math.min(1, dt * 6));
      camera.position.copy(orbit.target).add(currentOffset);
    }
    orbit.update();
    camera.position.y = Math.max((activeElevation ? activeElevation(camera.position.x, camera.position.z) : 0) + 1.4, camera.position.y);
    camera.lookAt(orbit.target);
    // Keep the road in the lower half and the sky vault clear of the HUD.
    // Apply after OrbitControls so we don't change the user's orbit target.
    const frameSky = alignWithHeading && cameraMode !== 'map' && festivities.skyCinema.isSkyVisible();
    skyFraming = frameSky
      ? THREE.MathUtils.damp(skyFraming, festivities.getSkyCinemaIntensity(), 4, dt)
      : 0;
    if (skyFraming > .001) {
      const pitch = Math.atan2(orbit.target.y - camera.position.y, Math.hypot(orbit.target.x - camera.position.x, orbit.target.z - camera.position.z));
      camera.rotateX(THREE.MathUtils.clamp(.063 - pitch, 0, .27) * skyFraming);
    }
    if (alignWithHeading && cameraMode === 'chase') {
      cameraRoll = THREE.MathUtils.damp(
        cameraRoll,
        THREE.MathUtils.clamp(-frame.turnRate * 0.032, -0.045, 0.045) * (1 - idleOrbitBlend),
        5,
        dt
      );
      camera.rotateZ(cameraRoll);
    } else {
      cameraRoll = THREE.MathUtils.damp(cameraRoll, 0, 5, dt);
    }

    const targetFov = (cameraMode === 'map' ? 54 : 45) + speedNorm * 10 + flightFactor * 5 + idleOrbitBlend * 3.5 + skyFraming * 7;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();

    if (!trial && activeElevation && snapshot) {
      ground.visible = false;
      liveRelief.visible = true;
      outerSkirt.visible = true;
      updateLiveTerrainMesh(activeElevation, `${snapshot.originLat}:${snapshot.originLon}:${elevVersion}`);
    } else {
      liveRelief.visible = false;
      outerSkirt.visible = false;
      ground.visible = true;
      ground.position.set(avatar.position.x, trial ? terrainFloor - 0.15 : 0, avatar.position.z);
    }
    const headlightFactor = Math.max(0.08, 1 - env.daylightFactor * 0.85);
    const brakeFactor = frame.isBraking ? 1 : frame.speedKmh < 2.2 ? 0.55 : 0;
    updateWinterGround(groundMaterial, time, env.daylightFactor, avatar.position, heading, headlightFactor, env.theme);
    updateChristmasMapAtmosphere(time, env.daylightFactor, avatar.position, heading, brakeFactor, headlightFactor, env.theme, beat, lightShow);
    map.animate(time, avatar.position, flying && frame.isMoving);
    stage!.updateKeyShadowFocus(orbit.target, shadowOffset);

    const superAurora = festivities.getSuperAuroraIntensity();
    const film = festivities.getSkyCinemaIntensity();
    if (sky.material.uniforms.uSkyFilm) sky.material.uniforms.uSkyFilm.value = film;
    const cinemaAurora = film * 0.48;
    const effectiveSuperAurora = Math.max(superAurora, cinemaAurora);
    (magic as { setSuperAuroraBoost?: (active: boolean) => void }).setSuperAuroraBoost?.(superAurora > 0.01);
    sky.mesh.position.copy(camera.position);
    sky.material.uniforms.uTime.value = time;
    applyChristmasSkyEnv(sky.material, env, liveState, beat, flightFactor, lightShow);
    const mars = sky.material.uniforms.uMarsDirection.value;
    const visibility = sky.material.uniforms.uMarsVis.value;
    marsDepth.visible = visibility > 0.02;
    if (marsDepth.visible) {
      marsDepth.position.copy(camera.position).addScaledVector(mars, marsDistance);
      marsDepth.quaternion.setFromUnitVectors(diskNormal, mars);
      marsDepth.scale.setScalar(marsDistance * 0.025 * THREE.MathUtils.smoothstep(visibility, 0.02, 0.7));
    }
    if (sky.material.uniforms.uSuperAurora) {
      sky.material.uniforms.uSuperAurora.value = effectiveSuperAurora;
    }

    const targetHorizonY = trial ? terrainFloor : activeElevation ? avatar.position.y : 0;
    horizonY = !hasPosition || rebase ? targetHorizonY : THREE.MathUtils.damp(horizonY, targetHorizonY, 3.2, dt);
    horizon.group.position.set(camera.position.x, horizonY, camera.position.z);
    horizon.update(time, env);

    snowfall.group.position.copy(avatar.position);
    if (superAurora > 0.01) {
      const p = (time * 0.85) % 3;
      if (p < 1) snowWorkColor.copy(snowAuroraMint).lerp(snowAuroraViolet, p);
      else if (p < 2) snowWorkColor.copy(snowAuroraViolet).lerp(snowAuroraGold, p - 1);
      else snowWorkColor.copy(snowAuroraGold).lerp(snowAuroraMint, p - 2);
      snowWorkColor.lerp(snowBaseColor, 1 - superAurora * 0.72);
      for (let i = 0; i < snowfall.group.children.length; i++) {
        const mat = (snowfall.group.children[i] as THREE.Points).material;
        if (mat && 'color' in mat && mat.color instanceof THREE.Color) {
          mat.color.copy(snowWorkColor);
        }
      }
      snowColorIsBase = false;
    } else if (!snowColorIsBase) {
      for (let i = 0; i < snowfall.group.children.length; i++) {
        const mat = (snowfall.group.children[i] as THREE.Points).material;
        if (mat && 'color' in mat && mat.color instanceof THREE.Color) {
          mat.color.copy(snowBaseColor);
        }
      }
      snowColorIsBase = true;
    }
    const slipstream = flying ? Math.min(13, flightSpeed / 3.6) * 0.75 : 0;
    const windRad = (env.windDirDeg * Math.PI) / 180;
    const windPush = Math.min(2.2, env.windSpeedKmh / 16);
    snowfall.update(
      dt,
      0.12 - Math.sin(heading) * slipstream + Math.sin(windRad) * windPush * 0.65,
      -0.16 + Math.cos(heading) * slipstream + Math.cos(windRad) * windPush * 0.65,
      1.25 + (env.isSnowingReal ? 1.1 : 0)
    );

    if (now - lastUi >= 200) {
      lastUi = now;
      live.update(frame.latitude, frame.longitude, !trial, fix);
      const viewYaw = Math.atan2(-camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]);
      const halfFov = Math.atan(camera.aspect * Math.tan(camera.fov * Math.PI / 360));
      liveState = live.getState(viewYaw * 180 / Math.PI, halfFov * 180 / Math.PI);
      lastFlightStateSec = time;
      activeFlights = trial || !hasActiveWorld ? [] : liveState.flights;
      if (trial) {
        const d = i18n.t().drive;
        const inclination = Math.round(100 * Math.tan(avatar.rotation.x));
        hud.trialElevationEl.textContent = `${units.formatElevation(avatar.position.y + terrainDatum)} ${d.trialMasl} · ${inclination}% ${d.trialGrade}`;
        if (trial.complete) hud.trialPauseBtn.textContent = d.trialReplay;
      }
      activeFlightIds.clear();
      for (let i = 0; i < activeFlights.length; i++) {
        const f = activeFlights[i];
        activeFlightIds.add(f.hex || f.callsign);
      }
      for (const [id, vis] of skyFlightVisuals) {
        if (!activeFlightIds.has(id)) {
          vis.root.visible = false;
          delete vis.root.userData.flightRel;
          skyFlightVisuals.delete(id);
          aircraftModels.delete(id);
          skyFlightPool.push(vis);
        }
      }
      for (const id of activeFlightIds) {
        if (aircraftModels.has(id)) continue;
        let vis = skyFlightPool.pop();
        if (vis) {
          vis.root.visible = true;
          syncSkyFlightVisual(vis);
        } else {
          const rootModel = new THREE.Group();
          const classicModel = flightTemplate.clone();
          const glbSlot = new THREE.Group();
          glbSlot.visible = false;
          rootModel.add(classicModel, glbSlot);
          const created: SkyFlightVisual = {
            root: rootModel,
            classic: classicModel,
            glbSlot,
            glbReady: false,
          };
          vis = created;
          flightsRoot.add(rootModel);
          mountVehicleGlb('flying_roadster', glbSlot, {
            rotationY: Math.PI / 2,
            scale: 1.0,
            onMounted: (instance) => {
              softenFlight(instance);
              created.glbReady = true;
              syncSkyFlightVisual(created);
            },
          });
        }
        skyFlightVisuals.set(id, vis);
        aircraftModels.set(id, vis.root);
      }
      const d = i18n.t().drive;
      const ahead = fix && matchedRoad ? map.nextStreet(matchedRoad, position, direction) : undefined;
      const streetLabel = !fix ? d.waitingGps : matchedRoad?.name || (snapshot ? d.streetYourPos : d.streetFetching);
      const viewHeading = Math.atan2(orbit.target.x - camera.position.x, camera.position.z - orbit.target.z);

      const elevationM = trial
        ? Math.round(avatar.position.y + terrainDatum)
        : liveElevationEnabled
          ? liveElevation.getAbsoluteElevationM(frame.latitude, frame.longitude)
          : undefined;
      const gradePct = activeElevation ? Math.round(100 * Math.tan(avatar.rotation.x)) : undefined;

      hud.updateReadout({
        frame,
        env,
        placeName: snapshot ? osm.placeName : '',
        streetLabel,
        aheadJunction: ahead,
        maxspeedKmh: fix ? matchedRoad?.maxspeed : undefined,
        fsdActive: fsdPath.isEnabled(),
        elevationM,
        gradePct,
        hasWorld: hasActiveWorld,
        viewHeading,
      });
    }

    const frameFlights = alignWithHeading && cameraMode === 'chase' && idleOrbitBlend < 1 && skyFraming < .01;
    if (frameFlights && activeFlights.length) flightVisibility.update(camera);
    const flightSubDt = Math.min(0.35, Math.max(0, time - lastFlightStateSec));
    for (let fIdx = 0; fIdx < activeFlights.length; fIdx++) {
      const flight = activeFlights[fIdx];
      const id = flight.hex || flight.callsign;
      const model = aircraftModels.get(id)!;
      // Smooth 60fps sub-poll dead-reckoning along true compass heading & groundspeed
      const baseAz = (flight.bearingDeg * Math.PI) / 180;
      const headRad = (flight.headingDeg * Math.PI) / 180;
      const stepKm = flight.groundspeedKts > 5 ? (flight.groundspeedKts * 0.514444 * flightSubDt) / 1000 : 0;
      const eastKm = Math.sin(baseAz) * flight.distanceKm + Math.sin(headRad) * stepKm;
      const northKm = Math.cos(baseAz) * flight.distanceKm + Math.cos(headRad) * stepKm;
      const liveDistKm = Math.max(2, Math.hypot(eastKm, northKm));
      const azimuth = Math.atan2(eastKm, northKm);
      const radius = THREE.MathUtils.clamp(liveDistKm * 5.8, 115, 185);

      // Stable per-aircraft elevation slot (keyed by ID hash, not list index, preventing vertical jumps)
      let idHash = 0;
      for (let c = 0; c < id.length; c++) idHash = (idHash * 31 + id.charCodeAt(c)) | 0;
      const slotOffset = (Math.abs(idHash) % 3) * 0.032;
      const elevation = THREE.MathUtils.clamp(
        0.19 + slotOffset + Math.atan2(flight.altitudeM, Math.max(8000, liveDistKm * 1000)) * 0.14,
        0.19,
        0.28
      );
      const relX = Math.sin(azimuth) * radius;
      const relY = Math.tan(elevation) * radius;
      const relZ = -Math.cos(azimuth) * radius;
      flightTargetPos.set(relX, relY, relZ);
      let relPos = model.userData.flightRel as THREE.Vector3 | undefined;
      if (!relPos || rebase || relPos.distanceToSquared(flightTargetPos) > 45 * 45) {
        if (!relPos) {
          relPos = new THREE.Vector3();
          model.userData.flightRel = relPos;
        }
        relPos.copy(flightTargetPos);
      } else {
        // Smoothly damp any 20s ADS-B corrections in camera-relative sky space
        relPos.lerp(flightTargetPos, 1 - Math.exp(-dt * 4.5));
      }
      // Like the sky dome, distant traffic must not acquire street-scale
      // parallax as the camera rises and orbits the stopped sleigh.
      model.position.copy(camera.position).add(relPos);
      model.rotation.order = 'YXZ';
      model.rotation.y = Math.PI / 2 - headRad;
      model.rotation.x = Math.sin(time * 0.9 + fIdx) * 0.06;
      model.scale.setScalar(1.95 + radius / 90);
      if (frameFlights) flightVisibility.place(model, radius, 1 - idleOrbitBlend);
    }

    flightStars.update(activeFlights, frame, projectFlight);
    stage!.render();
    if (import.meta.env.DEV && promoFrameCallback) {
      promoFrameCallback();
    }
    requestAnimationFrame(update);
  }

  let promoFrameCallback: (() => void) | null = null;
  if (import.meta.env.DEV) {
    let promoCaptureCanvas: HTMLCanvasElement | null = null;
    let promoStyleEl: HTMLStyleElement | null = null;
    const postBlob = async (url: string, blob: Blob): Promise<void> => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'application/octet-stream' },
        body: blob,
      });
      if (!res.ok) {
        throw new Error(`Upload failed: HTTP ${res.status}`);
      }
    };
    (window as unknown as Record<string, unknown>).__PROMO__ = {
      setCleanMode(enabled: boolean): void {
        if (enabled && !promoStyleEl) {
          promoStyleEl = document.createElement('style');
          promoStyleEl.id = 'promo-clean-style';
          promoStyleEl.textContent = `
            body.promo-clean .drive-header,
            body.promo-clean .drive-footer,
            body.promo-clean .street-board,
            body.promo-clean .drive-drawer,
            body.promo-clean .drawer-backdrop,
            body.promo-clean .launch-overlay,
            body.promo-clean .magic-popover,
            body.promo-clean .magic-backdrop,
            body.promo-clean .festive-toast,
            body.promo-clean .cinema-bar,
            body.promo-clean .osm-credit,
            body.promo-clean .creator-bar,
            body.promo-clean .drive-timeline,
            body.promo-clean .terrain-trial,
            body.promo-clean .demo-pill,
            body.promo-clean .demo-modal-backdrop,
            body.promo-clean .flight-stars-layer,
            body.promo-clean .frost-canvas {
              display: none !important;
            }
            body.promo-clean .drive-world > :not(.scene-canvas):not(.drive-tunnel) {
              display: none !important;
            }
          `;
          document.head.appendChild(promoStyleEl);
        }
        document.body.classList.toggle('promo-clean', enabled);
      },
      startDefaultDemo(speedKmh = 36): void {
        hud.dismissLaunchOverlay();
        demoSpeedKmh = speedKmh;
        setDemo(true);
      },
      seekDemo(pathIndex: number, offsetM = 0): void {
        if (demo) {
          demo.seekTo(pathIndex, offsetM);
          resetTrackState();
          follow();
        }
      },
      setTrafficEnabled(enabled: boolean): void {
        ambientTraffic.setEnabled(enabled);
      },
      setSpeed(kmh: number): void {
        demoSpeedKmh = kmh;
      },
      setVehicle(v: VehicleKind): void {
        selectVehicle(v);
      },
      setCamera(mode: CameraMode): void {
        setCameraMode(mode);
      },
      setTheme(theme: 'classic' | 'nordic' | 'cyber2099'): void {
        festivities.environment.setTheme(theme);
      },
      setSkyMood(mood: 'midnight' | 'twilight' | 'daylight' | 'auto'): void {
        festivities.environment.setSkyMood(mood);
      },
      setFrost(enabled: boolean): void {
        festivities.environment.setFrostEnabled(enabled);
      },
      setGoldenSleigh(golden: boolean, cyberReindeer: boolean): void {
        (sleigh as { setStyle?: (o: { goldenSleigh: boolean; cyberReindeer: boolean }) => void }).setStyle?.({
          goldenSleigh: golden,
          cyberReindeer,
        });
      },
      triggerGift(side = 0.35): void {
        festivities.interact(side);
      },
      triggerSnowball(side = 0.65): void {
        festivities.triggerSnowball(side);
      },
      triggerHoHoHo(): void {
        festivities.triggerHoHoHo();
      },
      activatePower(id: 'giftRain' | 'superAurora' | 'grandFinale'): void {
        festivities.activatePower(id);
      },
      triggerEvent(type: 'starlink' | 'starship' | 'starman' | 'supercharger' | 'cyberplow'): void {
        festivities.triggerEvent(type);
      },
      startConvoy(): void {
        festivities.startConvoy();
      },
      startSkyCinema(clipIndex = 0, mode: 'skyvault' | 'aurora' | 'oblique' | 'classic' = 'skyvault'): void {
        festivities.setSkyCinemaSurface('sky');
        festivities.setSkyCinemaMode(mode);
        festivities.startSkyCinema(clipIndex, true);
      },
      stopSkyCinema(): void {
        festivities.stopSkyCinema();
      },
      setTunnel(on: boolean): void {
        telemetry.setForceTunnel(on);
      },
      isReady() {
        return {
          hasPosition,
          glbVehicles: {
            semi: semiGlbReady,
            truck: truckGlbReady,
            starman: starmanGlbReady,
            cybercab: cybercabGlbReady,
          },
          skyCinemaActive: festivities.getSkyCinemaIntensity() > 0.25,
          mapIdle: map.isBuildIdle(),
        };
      },
      recordClip(uploadUrl: string, durationMs: number, fps = 60): Promise<{ bytes: number; mimeType: string }> {
        return new Promise((resolve, reject) => {
          if (!promoCaptureCanvas) {
            promoCaptureCanvas = document.createElement('canvas');
            promoCaptureCanvas.width = 1920;
            promoCaptureCanvas.height = 1080;
          }
          const ctx = promoCaptureCanvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Failed to get 2D context for capture canvas'));
            return;
          }
          const drawComposite = () => {
            ctx.drawImage(renderer.domElement, 0, 0, 1920, 1080);
            const tunnelEl = hud.worldEl.querySelector('canvas.drive-tunnel') as HTMLCanvasElement | null;
            if (tunnelEl && !tunnelEl.hidden && tunnelEl.width > 0 && tunnelEl.height > 0) {
              ctx.drawImage(tunnelEl, 0, 0, 1920, 1080);
            }
          };
          drawComposite();
          promoFrameCallback = drawComposite;

          const stream = promoCaptureCanvas.captureStream(fps);
          const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
          const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 18_000_000 })
            : new MediaRecorder(stream, { videoBitsPerSecond: 18_000_000 });
          const chunks: BlobPart[] = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onerror = (ev) => {
            promoFrameCallback = null;
            reject(new Error(`MediaRecorder error: ${String((ev as { error?: unknown }).error ?? ev)}`));
          };
          recorder.onstop = async () => {
            promoFrameCallback = null;
            stream.getTracks().forEach((t) => t.stop());
            try {
              const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' });
              await postBlob(uploadUrl, blob);
              resolve({ bytes: blob.size, mimeType: blob.type });
            } catch (err) {
              reject(err);
            }
          };
          recorder.start(250);
          window.setTimeout(() => {
            if (recorder.state !== 'inactive') recorder.stop();
          }, durationMs);
        });
      },
      recordHolidayAudio(uploadUrl: string, durationMs: number): Promise<{ bytes: number; mimeType: string }> {
        return new Promise((resolve, reject) => {
          festivities.audio.setRouting('media');
          festivities.audio.setVolume(0.88);
          festivities.audio.setMixMode('full');
          festivities.audio.unlock();
          const stream = festivities.audio.getCaptureAudioStream();
          if (!stream) {
            reject(new Error('No capture audio stream available'));
            return;
          }
          const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm'];
          const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 192_000 })
            : new MediaRecorder(stream, { audioBitsPerSecond: 192_000 });
          const chunks: BlobPart[] = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onerror = (ev) => {
            festivities.audio.setMixMode('muted');
            reject(new Error(`Audio MediaRecorder error: ${String((ev as { error?: unknown }).error ?? ev)}`));
          };
          recorder.onstop = async () => {
            festivities.audio.setMixMode('muted');
            try {
              const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
              await postBlob(uploadUrl, blob);
              resolve({ bytes: blob.size, mimeType: blob.type });
            } catch (err) {
              reject(err);
            }
          };
          recorder.start(250);
          window.setTimeout(() => {
            if (recorder.state !== 'inactive') recorder.stop();
          }, durationMs);
        });
      },
    };
  }

  new ResizeObserver(() => {
    stage.resize(hud.worldEl.clientWidth, hud.worldEl.clientHeight);
    festivities.resize(hud.worldEl.clientWidth, hud.worldEl.clientHeight);
  }).observe(hud.worldEl);
  requestAnimationFrame(update);
}
