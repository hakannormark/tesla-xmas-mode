import * as THREE from 'three';
import { HolidayAudioEngine } from '../core/audioEngine';
import { BoringTunnelRenderer } from '../core/boringTunnel';
import { ElonEventDirector } from '../core/elonEvents';
import { EnvironmentManager, type EnvironmentState } from '../core/environment';
import { i18n, type ElonEventType } from '../core/i18n';
import type { LiveWorldState } from '../core/liveWorldData';
import { geoDeltaMeters, type OsmMapSnapshot, type OsmRoadRibbon } from '../core/osmWorld';
import {
  getSkyCinemaLibrary,
  loadSkyCinemaLibrary,
  pickNextSkyCinemaClip,
  recordSkyCinemaPlayed,
  type SkyCinemaContext,
} from '../core/skyCinemaClips';
import type { TelemetryFrame } from '../core/telemetry';
import { FrostCanvasOverlay } from '../ui/FrostCanvas';
import type { ChristmasMap } from './ChristmasMap';
import { DriveTimeline } from './DriveTimeline';
import { LiveSkyRig } from './liveSkyRig';
import { MapLivingWorld } from './MapLivingWorld';
import { pointAlongStreet, streetAtCar } from './mappedRoads';
import { PixarElonRig } from './pixarElonEvents';
import { wishGlow } from './wishGlow';
import type { PixarSleighHandle } from './pixarModels';
import { GigaFacadeCinema } from './GigaFacadeCinema';
import { SKY_CINEMA_MODES, SKY_CINEMA_SURFACES, SkyCinema, type SkyCinemaMode, type SkyCinemaSurface } from './SkyCinema';
import {
  createAccurateCybertruck,
  createAccurateOptimusGen2,
  createAccurateTeslaSemi,
} from './teslaModels';
import { mountVehicleGlb, preloadVehicleGlbs, readInitialGlbVehicles } from './vehicleGlbLibrary';
import { moonDirection } from './winterSurfaces';

// Scale positions and sizes together. At 258–276 m both effects pass
// behind all aircraft (115–185 m) without shrinking their tap targets.
const DISTANT_SKY_SCALE = 1.9;

function loadCinemaSurface(): SkyCinemaSurface {
  try {
    const raw = localStorage.getItem('tesla-xmas-cinema-surface-v2');
    if (raw === 'sky' || raw === 'giga' || raw === 'both') return raw;
  } catch {
    // Ignore
  }
  return 'both';
}

export type SkyCinemaInterval = 'off' | '2' | '5' | '10';

export const SKY_CINEMA_INTERVALS: ReadonlyArray<{
  id: SkyCinemaInterval;
  label: string;
  labelEn: string;
  seconds: number;
}> = [
  { id: 'off', label: 'Manuell', labelEn: 'Manual', seconds: 0 },
  { id: '2', label: '2 min', labelEn: '2 min', seconds: 120 },
  { id: '5', label: '5 min', labelEn: '5 min', seconds: 300 },
  { id: '10', label: '10 min', labelEn: '10 min', seconds: 600 },
];

function loadCinemaInterval(): SkyCinemaInterval {
  try {
    const raw = localStorage.getItem('tesla-xmas-cinema-interval');
    if (raw === 'off' || raw === '2' || raw === '5' || raw === '10') return raw;
  } catch {
    // Ignore
  }
  return '5';
}

function getCinemaIntervalSeconds(iv: SkyCinemaInterval): number {
  return SKY_CINEMA_INTERVALS.find(item => item.id === iv)?.seconds ?? 300;
}

const BURST_COUNT = 160;
const CHIMNEY_SPARK_COUNT = 72;
const PLOW_SPRAY_COUNT = 96;
const RING_POOL_COUNT = 12;
const ELON_CYCLE: ElonEventType[] = ['starlink', 'starship', 'starman', 'supercharger', 'cyberplow'];
const ZERO_ELEV = () => 0;
const MAGIC_STORAGE_KEY = 'tesla-xmas-magic-v1';
const POWER_KEYS: readonly MagicPowerId[] = ['giftRain', 'superAurora', 'grandFinale'];
const AUTO_SPECTACLES = ['starlink', 'convoy', 'starman', 'gift', 'starship'] as const;
const FINALE_PALETTES = [
  ['#ffd866', '#ff2e55', '#56f5b8'],
  ['#6ff0ff', '#ffe278', '#ff477e'],
];
const PLOW_DISTANCES = [112, 88, 64, 48] as const;

interface RoadMetrics {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  total: number;
  segLens: Float32Array;
}

export type TrailStyle = 'classic' | 'aurora' | 'plaid' | 'candycane';
export type MagicPowerId = 'giftRain' | 'superAurora' | 'grandFinale';
export type MagicUnlockId = 'magicTrail' | 'megaSnowball' | 'royalSleigh' | 'companionOwl';

export interface JulmagiState {
  points: number;
  combo: number;
  unlocked: {
    magicTrail: boolean;
    megaSnowball: boolean;
    royalSleigh: boolean;
    companionOwl: boolean;
  };
  equipped: {
    trailStyle: TrailStyle;
    megaSnowball: boolean;
    goldenSleigh: boolean;
    cyberReindeer: boolean;
    companionOwl: boolean;
    cyberOwl: boolean;
  };
}

export interface ActivePowerInfo {
  id: MagicPowerId;
  label: string;
  icon: string;
  remainingSec: number;
  durationSec: number;
}

export interface MagicPowerSpec {
  id: MagicPowerId;
  icon: string;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  cost: number;
  durationSec: number;
}

export interface MagicUnlockSpec {
  id: MagicUnlockId;
  icon: string;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  cost: number;
}

export const MAGIC_POWERS: readonly MagicPowerSpec[] = [
  {
    id: 'giftRain',
    icon: '🎁',
    label: 'Klappregn',
    labelEn: 'Gift Rain',
    description: 'Skjuter julklappar automatiskt mot husen längs gatan (20s)',
    descriptionEn: 'Auto-launches holiday gifts at cottages along the street (20s)',
    cost: 40,
    durationSec: 20,
  },
  {
    id: 'superAurora',
    icon: '🌌',
    label: 'Super-Norrsken',
    labelEn: 'Super Aurora',
    description: 'Maxar norrsken, fyrverkeriblixtar & guldsnö (30s)',
    descriptionEn: 'Maximizes northern lights, sky fireworks & golden snow (30s)',
    cost: 50,
    durationSec: 30,
  },
  {
    id: 'grandFinale',
    icon: '🎆',
    label: 'Fyrverkerifinal',
    labelEn: 'Grand Finale',
    description: 'Synkad Tesla Ljusshow & storslagen fyrverkerifinal (25s)',
    descriptionEn: 'Synchronized Tesla Light Show & grand fireworks finale (25s)',
    cost: 80,
    durationSec: 25,
  },
];

export const MAGIC_UNLOCKS: readonly MagicUnlockSpec[] = [
  {
    id: 'magicTrail',
    icon: '🌈',
    label: 'Magispår',
    labelEn: 'Magic Trail',
    description: 'Växla stjärnspår: Norrsken, Plaid, Polkagris eller Klassisk',
    descriptionEn: 'Cycle stardust trails: Aurora, Plaid, Candy Cane, or Classic',
    cost: 60,
  },
  {
    id: 'megaSnowball',
    icon: '❄️',
    label: 'Mega-snöboll',
    labelEn: 'Mega Snowball',
    description: 'Avfyrar 3-snöbollssalva med stora snöexplosionsringar',
    descriptionEn: 'Launches a 3-snowball volley with giant frost burst rings',
    cost: 75,
  },
  {
    id: 'companionOwl',
    icon: '🦉',
    label: 'Följe-uggla',
    labelEn: 'Companion Owl',
    description: 'Växla mellan magisk snöuggla och futuristisk Cyber-uggla',
    descriptionEn: 'Switch between Snowy Owl and futuristic Cyber Owl',
    cost: 90,
  },
  {
    id: 'royalSleigh',
    icon: '👑',
    label: 'Guldsläde & Cyber-renar',
    labelEn: 'Royal Sleigh & Cyber Reindeer',
    description: 'Växla lyxig guldsläde och futuristiska cyber-renar',
    descriptionEn: 'Cycle luxury Golden Sleigh and futuristic Cyber Reindeer',
    cost: 100,
  },
];

const TRAIL_CYCLE: readonly TrailStyle[] = ['aurora', 'plaid', 'candycane', 'classic'];
const TRAIL_LABELS: Record<TrailStyle, { sv: string; en: string }> = {
  aurora: { sv: 'Norrsken', en: 'Aurora' },
  plaid: { sv: 'Plaid', en: 'Plaid' },
  candycane: { sv: 'Polkagris', en: 'Candy Cane' },
  classic: { sv: 'Klassisk', en: 'Classic' },
};

const ROYAL_SLEIGH_MODES: ReadonlyArray<{ goldenSleigh: boolean; cyberReindeer: boolean; label: string; labelEn: string }> = [
  { goldenSleigh: true, cyberReindeer: true, label: 'Guld + Cyber-renar', labelEn: 'Gold + Cyber Reindeer' },
  { goldenSleigh: false, cyberReindeer: true, label: 'Cyber-renar', labelEn: 'Cyber Reindeer' },
  { goldenSleigh: true, cyberReindeer: false, label: 'Guldsläde', labelEn: 'Golden Sleigh' },
  { goldenSleigh: false, cyberReindeer: false, label: 'Klassisk', labelEn: 'Classic' },
];

const OWL_MODES: ReadonlyArray<{ companionOwl: boolean; cyberOwl: boolean; label: string; labelEn: string }> = [
  { companionOwl: true, cyberOwl: false, label: 'Snöuggla', labelEn: 'Snowy Owl' },
  { companionOwl: true, cyberOwl: true, label: 'Cyber-uggla', labelEn: 'Cyber Owl' },
  { companionOwl: false, cyberOwl: false, label: 'Av', labelEn: 'Off' },
];

function createDefaultMagicState(): JulmagiState {
  return {
    points: 0,
    combo: 1,
    unlocked: {
      magicTrail: false,
      megaSnowball: false,
      royalSleigh: false,
      companionOwl: false,
    },
    equipped: {
      trailStyle: 'classic',
      megaSnowball: false,
      goldenSleigh: false,
      cyberReindeer: false,
      companionOwl: false,
      cyberOwl: false,
    },
  };
}

function loadMagicState(): JulmagiState {
  const def = createDefaultMagicState();
  try {
    const raw = localStorage.getItem(MAGIC_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<JulmagiState>;
    const pts = typeof parsed.points === 'number' && Number.isFinite(parsed.points)
      ? Math.max(0, Math.floor(parsed.points))
      : 0;
    const combo = typeof parsed.combo === 'number' && Number.isFinite(parsed.combo)
      ? Math.max(1, Math.min(4, Math.round(parsed.combo)))
      : 1;
    const u = parsed.unlocked;
    const e = parsed.equipped;
    const unlocked = {
      magicTrail: Boolean(u?.magicTrail),
      megaSnowball: Boolean(u?.megaSnowball),
      royalSleigh: Boolean(u?.royalSleigh),
      companionOwl: Boolean(u?.companionOwl),
    };
    const validTrail =
      e?.trailStyle === 'classic' || e?.trailStyle === 'aurora' || e?.trailStyle === 'plaid' || e?.trailStyle === 'candycane'
        ? e.trailStyle
        : 'classic';
    return {
      points: pts,
      combo,
      unlocked,
      equipped: {
        trailStyle: unlocked.magicTrail ? validTrail : 'classic',
        megaSnowball: unlocked.megaSnowball && Boolean(e?.megaSnowball),
        goldenSleigh: unlocked.royalSleigh && Boolean(e?.goldenSleigh),
        cyberReindeer: unlocked.royalSleigh && Boolean(e?.cyberReindeer),
        companionOwl: unlocked.companionOwl && Boolean(e?.companionOwl),
        cyberOwl: unlocked.companionOwl && Boolean(e?.companionOwl) && Boolean(e?.cyberOwl),
      },
    };
  } catch {
    return def;
  }
}

const FESTIVE_PARTICLE_VERT = /* glsl */ `
  attribute float aLife;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  uniform float uGrowOut;
  varying float vLife;
  varying vec3 vColor;

  void main() {
    vLife = aLife;
    vColor = aColor;
    if (aLife <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float life = clamp(aLife, 0.0, 1.0);
    float curve = mix(
      mix(0.32, 1.18, sin(life * 3.14159265)),
      mix(1.5, 0.5, life),
      uGrowOut
    );
    float dist = max(1.5, -mvPosition.z);
    gl_PointSize = clamp((aSize * curve * 260.0 * uPixelRatio) / dist, 1.5, 96.0);
  }
`;

const FESTIVE_PARTICLE_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uStarMix;
  uniform vec3 uCoolTint;
  varying float vLife;
  varying vec3 vColor;

  void main() {
    if (vLife <= 0.001) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;
    float radial = pow(max(0.0, 1.0 - r), 2.0);
    float spikeX = exp(-abs(uv.y) * 20.0) * max(0.0, 1.0 - abs(uv.x) * 2.1);
    float spikeY = exp(-abs(uv.x) * 20.0) * max(0.0, 1.0 - abs(uv.y) * 2.1);
    float star = (spikeX + spikeY) * 0.68;
    float shape = mix(radial, max(radial, star), uStarMix);
    float life = clamp(vLife, 0.0, 1.0);
    float fadeIn = 1.0 - smoothstep(0.92, 1.0, life);
    float fadeOut = smoothstep(0.0, 0.34, life);
    float alpha = shape * fadeIn * fadeOut * uOpacity;
    if (alpha < 0.004) discard;
    vec3 hot = mix(vColor, vec3(1.0, 0.99, 0.92), smoothstep(0.68, 1.0, life) * (0.5 * uStarMix + 0.15));
    vec3 col = mix(uCoolTint, hot, smoothstep(0.0, 0.72, life));
    gl_FragColor = vec4(col, alpha);
  }
`;

interface GiftProjectile {
  mesh: THREE.Group;
  active: boolean;
  t: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  bonusGifts: number;
  bonusKind?: 'town_tree' | 'snowman';
  awardsPoints?: boolean;
  fromPower?: boolean;
  targetBuildingId?: string;
  onLand?: () => void;
}

interface SnowballProjectile {
  mesh: THREE.Mesh;
  active: boolean;
  t: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  isMega?: boolean;
  speedScale?: number;
  silentToast?: boolean;
  onLand?: () => void;
}

interface WishStarTarget {
  id: string;
  mesh: THREE.Group;
  active: boolean;
  placed: boolean;
  worldX: number;
  worldZ: number;
  respawnTimer: number;
  aheadOffset: number;
  latOffset: number;
  heightOffset: number;
}

interface ExpandingRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  velocity: THREE.Vector3;
}

export class DriveFestivities {
  readonly environment = new EnvironmentManager();
  readonly audio = new HolidayAudioEngine();
  readonly director = new ElonEventDirector();
  readonly timeline: DriveTimeline;
  readonly livingWorld: MapLivingWorld;
  readonly frost = new FrostCanvasOverlay();
  readonly skyCinema = new SkyCinema();
  readonly gigaCinema = new GigaFacadeCinema();

  private readonly sky = new LiveSkyRig(DISTANT_SKY_SCALE);
  private readonly events = new PixarElonRig();
  private readonly tunnel = new BoringTunnelRenderer();
  private readonly tunnelCanvas = document.createElement('canvas');
  private readonly tunnelContext = this.tunnelCanvas.getContext('2d')!;
  private readonly effects = new THREE.Group();

  private useGlbVehicles = readInitialGlbVehicles();

  private readonly convoy = [
    {
      root: new THREE.Group(),
      glbSlot: new THREE.Group(),
      glbReady: false,
      trailerNode: undefined as THREE.Object3D | undefined,
      trailerAngle: 0,
      handle: createAccurateTeslaSemi('coca_cola'),
      glbId: 'semi_coca' as const,
      glbScale: 0.78,
      dir: -1 as const,
      baseOffset: 98,
      active: false,
      worldX: 0,
      worldZ: 0,
      heading: 0,
      aheadMeters: 98,
      roadWidthM: 6.5,
    },
    {
      root: new THREE.Group(),
      glbSlot: new THREE.Group(),
      glbReady: false,
      trailerNode: undefined as THREE.Object3D | undefined,
      trailerAngle: 0,
      handle: createAccurateTeslaSemi('tesla'),
      glbId: 'semi' as const,
      glbScale: 0.92,
      dir: -1 as const,
      baseOffset: 152,
      active: false,
      worldX: 0,
      worldZ: 0,
      heading: 0,
      aheadMeters: 152,
      roadWidthM: 6.5,
    },
  ];
  readonly convoyPositions: Array<{ x: number; y: number; z: number; heading: number }> = [];
  private readonly convoyPosPool = [
    { x: 0, y: 0, z: 0, heading: 0 },
    { x: 0, y: 0, z: 0, heading: 0 },
  ];

  private readonly redLightOptimus = createAccurateOptimusGen2();
  private optimusAnchorPos: THREE.Vector3 | null = null;
  private optimusAnchorYaw = 0;
  private readonly redLightPlow = createAccurateCybertruck(true, true);
  private stoppedSec = 0;
  private plowActive = false;
  private plowProgress = 90;
  private plowCooldown = 0;
  private plowWorldX = 0;
  private plowWorldZ = 0;
  private plowHeading = 0;
  private plowHasPose = false;

  // Persistent world-space trajectory for Elon 'cyberplow' event so it never pops out on street ends
  private eventPlowActive = false;
  private eventPlowX = 0;
  private eventPlowZ = 0;
  private eventPlowHeading = 0;
  private readonly eventPlowSpot = { x: 0, z: 0, heading: 0 };

  private readonly giftPool: GiftProjectile[] = [];
  private readonly snowballPool: SnowballProjectile[] = [];
  private readonly wishLight = wishGlow();
  private readonly wishStars: WishStarTarget[] = [];

  private readonly chimneyPts: THREE.Points;
  private readonly chimneyMat: THREE.ShaderMaterial;
  private readonly chimneyPos = new Float32Array(CHIMNEY_SPARK_COUNT * 3);
  private readonly chimneyVel = new Float32Array(CHIMNEY_SPARK_COUNT * 3);
  private readonly chimneyLife = new Float32Array(CHIMNEY_SPARK_COUNT);
  private readonly chimneyPosAttr: THREE.BufferAttribute;
  private readonly chimneyLifeAttr: THREE.BufferAttribute;
  private chimneyCursor = 0;
  private chimneyWasActive = false;

  private readonly burstPts: THREE.Points;
  private readonly burstMat: THREE.ShaderMaterial;
  private readonly burstPos = new Float32Array(BURST_COUNT * 3);
  private readonly burstVel = new Float32Array(BURST_COUNT * 3);
  private readonly burstLife = new Float32Array(BURST_COUNT);
  private readonly burstPosAttr: THREE.BufferAttribute;
  private readonly burstLifeAttr: THREE.BufferAttribute;
  private burstWasActive = false;

  private readonly plowSprayPts: THREE.Points;
  private readonly plowSprayMat: THREE.ShaderMaterial;
  private readonly plowSprayPos = new Float32Array(PLOW_SPRAY_COUNT * 3);
  private readonly plowSprayVel = new Float32Array(PLOW_SPRAY_COUNT * 3);
  private readonly plowSprayLife = new Float32Array(PLOW_SPRAY_COUNT);
  private readonly plowSprayPosAttr: THREE.BufferAttribute;
  private readonly plowSprayLifeAttr: THREE.BufferAttribute;
  private plowSprayCursor = 0;
  private plowSprayWasActive = false;

  private readonly rings: ExpandingRing[] = [];
  private readonly ringGeo = new THREE.TorusGeometry(1.15, 0.055, 8, 28);

  private readonly starmanAnchor = new THREE.Vector3();
  private readonly vertical = new THREE.Vector3(0, 1, 0);
  private readonly starshipOrigin = new THREE.Vector3(33, 27, -130);
  private readonly tmpSupercharger = new THREE.Vector3();
  private readonly tmpOptimusPos = new THREE.Vector3();
  private readonly tunnelFrame = {} as TelemetryFrame & { tunnelBlend: number };
  private activePlowSpot: { x: number; z: number; heading: number } | false | undefined = false;
  private activeGroundAt: (x: number, z: number) => number = ZERO_ELEV;
  private readonly eventRoadPointAt = (_progress: number, side: number, out: THREE.Vector3): THREE.Vector3 => {
    const plow = this.activePlowSpot;
    if (!plow) return out.set(0, 0, 0);
    const effectiveSide =
      side < 0 ? Math.min(side, this.oncomingLaneOffset(this.matchedStreet?.widthM ?? 6.0, 0.25)) : side;
    const rawX = plow.x + Math.cos(plow.heading) * effectiveSide;
    const rawZ = plow.z + Math.sin(plow.heading) * effectiveSide;
    const safe =
      side < 0
        ? this.enforcePlayerLaneClearance(
            rawX,
            rawZ,
            2.9,
            this.lastCenter,
            this.lastHeading,
            plow.heading + Math.PI,
            3.1,
            Math.max(1.2, (this.matchedStreet?.widthM ?? 6.0) * 0.5 - 1.1)
          )
        : { x: rawX, z: rawZ };
    out.set(safe.x, this.activeGroundAt(safe.x, safe.z), safe.z);
    return this.effects.worldToLocal(out);
  };

  private automatic = true;
  private nextMagicMeters = 48;
  private automaticStep = 0;
  private nextLightWaveMeters = 20;
  private requestedLightWave = false;
  private previousFix?: { lat: number; lon: number };

  private magicState: JulmagiState = loadMagicState();
  private lastSavedMagicJson = '';
  private readonly cosmeticListeners = new Set<(equipped: JulmagiState['equipped']) => void>();
  private readonly powerTimers: Record<MagicPowerId, number> = {
    giftRain: 0,
    superAurora: 0,
    grandFinale: 0,
  };
  private giftRainCooldown = 0;
  private giftRainSide: -1 | 1 = 1;
  private superAuroraPulseTimer = 0;
  private grandFinaleWaveTimer = 0;
  private readonly defaultBurstTint = new THREE.Color('#ff6a4d');
  private readonly defaultChimneyTint = new THREE.Color('#ff5436');
  private readonly goldStardustTint = new THREE.Color('#ffd966');
  private readonly roadMetricsCache = new WeakMap<OsmRoadRibbon, RoadMetrics>();
  private readonly roadSampleOut = { x: 0, z: 0, tx: 0, tz: 0, total: 0 };
  private readonly advanceRoadOut = { onRoad: true as const, x: 0, z: 0, heading: 0, streetWidthM: 6 };
  private readonly offRoadOut = { onRoad: false as const };
  private lastTunnelHidden = true;
  private prewarmStage = 0;

  private tunnelBlend = 0;
  private giftsDelivered = 0;
  private starsCaught = 0;
  private reindeerTapped = 0;
  private elvesTapped = 0;
  private snowballsLanded = 0;
  private nextMilestoneScore = 5;
  private comboCount = 0;
  private comboTimer = 0;
  private convoyTime = 0;
  private hornFlashTimer = 0;
  private lightShowTimer = 0;
  private hoHoBannerUntil = 0;
  private sleighAlert = 0;
  private elonCycleIdx = 0;
  private lastCinemaIdx = 0;
  private cinemaSurface: SkyCinemaSurface = loadCinemaSurface();
  private cinemaInterval: SkyCinemaInterval = loadCinemaInterval();
  private cinemaCooldownSec = Math.min(75, getCinemaIntervalSeconds(this.cinemaInterval) * 0.45);
  private wasCinemaActive = false;
  private stoppedTriggerConsumed = false;
  private hasDrivenSinceStart = false;
  private lastChurchBellTime = -30;

  private statusText = '';
  private statusUntil = 0;
  private launchText = '';
  private time = 0;
  private eventHeading = 0;
  private starlinkCaught = false;
  private lastHeading = 0;
  private lastCenter = new THREE.Vector3();
  private matchedStreet?: ReturnType<typeof streetAtCar>;
  private matchedAt = -Infinity;
  private snapshotVersion?: number;

  constructor(
    root: HTMLElement,
    world: HTMLElement,
    private readonly scene: THREE.Scene,
    private readonly sleigh: PixarSleighHandle,
    private readonly map: ChristmasMap,
    private readonly viewCamera: THREE.PerspectiveCamera
  ) {
    this.timeline = new DriveTimeline(root, scene);
    this.livingWorld = new MapLivingWorld(() => {
      this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
    });
    scene.add(this.livingWorld.group);

    void loadSkyCinemaLibrary();
    this.effects.add(this.sky.group, this.events.group);
    scene.add(this.effects, this.skyCinema.group, this.gigaCinema.group);

    // 12-slot glossy wrapped Gift Cannon Pool (supports rapid Klappregn bursts)
    const giftColors = ['#e01b3a', '#188a50', '#2b67d6'];
    const ribMat = new THREE.MeshStandardMaterial({ color: '#ffd166', metalness: 0.65, roughness: 0.24 });
    for (let i = 0; i < 12; i++) {
      const gg = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.64, 0.64),
        new THREE.MeshPhysicalMaterial({ color: giftColors[i % giftColors.length], roughness: 0.3, clearcoat: 0.6 })
      );
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.13), ribMat);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.7, 0.7), ribMat);
      gg.add(box, r1, r2);
      gg.visible = false;
      scene.add(gg);
      this.giftPool.push({
        mesh: gg,
        active: false,
        t: 0,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        bonusGifts: 0,
      });
    }

    // 9-slot Ice Snowball Pool (supports Mega-snöboll 3-volley spreads)
    const snowGeo = new THREE.SphereGeometry(0.36, 10, 10);
    const snowMat = new THREE.MeshPhysicalMaterial({
      color: '#e8f6ff',
      roughness: 0.45,
      clearcoat: 0.6,
      emissive: '#386496',
      emissiveIntensity: 0.35,
    });
    for (let i = 0; i < 9; i++) {
      const sb = new THREE.Mesh(snowGeo, snowMat);
      sb.visible = false;
      scene.add(sb);
      this.snowballPool.push({
        mesh: sb,
        active: false,
        t: 0,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
      });
    }

    const wishSlots = [
      { aheadOffset: 24, latOffset: -5.5, heightOffset: 2.4 },
      { aheadOffset: 42, latOffset: 6.2, heightOffset: 2.7 },
      { aheadOffset: 62, latOffset: -4.2, heightOffset: 2.9 },
      { aheadOffset: 82, latOffset: 5.0, heightOffset: 2.5 },
      { aheadOffset: 102, latOffset: -6.4, heightOffset: 3.0 },
      { aheadOffset: 122, latOffset: 4.0, heightOffset: 2.8 },
    ];
    wishSlots.forEach((slot, idx) => {
      const wg = new THREE.Group();
      const glow = new THREE.Sprite(this.wishLight);
      wg.add(glow);
      wg.visible = false;
      scene.add(wg);
      this.wishStars.push({
        id: `wish-${idx}`,
        mesh: wg,
        active: true,
        placed: false,
        worldX: 0,
        worldZ: 0,
        respawnTimer: 0,
        ...slot,
      });
    });

    const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

    // Soft-fade Chimney Sparks (ring-buffered custom ShaderMaterial)
    const chSizes = new Float32Array(CHIMNEY_SPARK_COUNT);
    const chColors = new Float32Array(CHIMNEY_SPARK_COUNT * 3);
    for (let i = 0; i < CHIMNEY_SPARK_COUNT; i++) {
      this.chimneyPos[i * 3 + 1] = -999;
      chSizes[i] = 0.34 + (i % 4) * 0.09;
      const warmGold = i % 3 !== 0;
      chColors[i * 3] = warmGold ? 1.0 : 1.0;
      chColors[i * 3 + 1] = warmGold ? 0.86 : 0.42;
      chColors[i * 3 + 2] = warmGold ? 0.38 : 0.32;
    }
    const chGeo = new THREE.BufferGeometry();
    this.chimneyPosAttr = new THREE.BufferAttribute(this.chimneyPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.chimneyLifeAttr = new THREE.BufferAttribute(this.chimneyLife, 1).setUsage(THREE.DynamicDrawUsage);
    chGeo.setAttribute('position', this.chimneyPosAttr);
    chGeo.setAttribute('aLife', this.chimneyLifeAttr);
    chGeo.setAttribute('aSize', new THREE.BufferAttribute(chSizes, 1));
    chGeo.setAttribute('aColor', new THREE.BufferAttribute(chColors, 3));
    this.chimneyMat = new THREE.ShaderMaterial({
      vertexShader: FESTIVE_PARTICLE_VERT,
      fragmentShader: FESTIVE_PARTICLE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uGrowOut: { value: 0.0 },
        uOpacity: { value: 0.92 },
        uStarMix: { value: 0.78 },
        uCoolTint: { value: new THREE.Color('#ff5436') },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.chimneyPts = new THREE.Points(chGeo, this.chimneyMat);
    this.chimneyPts.frustumCulled = false;
    this.chimneyPts.visible = false;
    scene.add(this.chimneyPts);

    // Soft-fade Golden Starburst Particles
    const burstSizes = new Float32Array(BURST_COUNT);
    const burstColors = new Float32Array(BURST_COUNT * 3);
    for (let i = 0; i < BURST_COUNT; i++) {
      this.burstPos[i * 3 + 1] = -999;
      burstSizes[i] = 0.32 + (i % 5) * 0.08;
      const kind = i % 3;
      burstColors[i * 3] = kind === 2 ? 0.55 : 1.0;
      burstColors[i * 3 + 1] = kind === 1 ? 0.34 : 0.90;
      burstColors[i * 3 + 2] = kind === 2 ? 1.0 : kind === 1 ? 0.42 : 0.45;
    }
    const burstGeo = new THREE.BufferGeometry();
    this.burstPosAttr = new THREE.BufferAttribute(this.burstPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.burstLifeAttr = new THREE.BufferAttribute(this.burstLife, 1).setUsage(THREE.DynamicDrawUsage);
    burstGeo.setAttribute('position', this.burstPosAttr);
    burstGeo.setAttribute('aLife', this.burstLifeAttr);
    burstGeo.setAttribute('aSize', new THREE.BufferAttribute(burstSizes, 1));
    burstGeo.setAttribute('aColor', new THREE.BufferAttribute(burstColors, 3));
    this.burstMat = new THREE.ShaderMaterial({
      vertexShader: FESTIVE_PARTICLE_VERT,
      fragmentShader: FESTIVE_PARTICLE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uGrowOut: { value: 0.0 },
        uOpacity: { value: 0.90 },
        uStarMix: { value: 0.80 },
        uCoolTint: { value: new THREE.Color('#ff6a4d') },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.burstPts = new THREE.Points(burstGeo, this.burstMat);
    this.burstPts.frustumCulled = false;
    this.burstPts.visible = false;
    scene.add(this.burstPts);

    // Soft-fade Cybertruck Snowplow Spray
    const plowSizes = new Float32Array(PLOW_SPRAY_COUNT);
    const plowColors = new Float32Array(PLOW_SPRAY_COUNT * 3);
    for (let i = 0; i < PLOW_SPRAY_COUNT; i++) {
      this.plowSprayPos[i * 3 + 1] = -999;
      plowSizes[i] = 0.52 + (i % 4) * 0.14;
      plowColors[i * 3] = 0.92;
      plowColors[i * 3 + 1] = 0.96;
      plowColors[i * 3 + 2] = 1.0;
    }
    const plowGeo = new THREE.BufferGeometry();
    this.plowSprayPosAttr = new THREE.BufferAttribute(this.plowSprayPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.plowSprayLifeAttr = new THREE.BufferAttribute(this.plowSprayLife, 1).setUsage(THREE.DynamicDrawUsage);
    plowGeo.setAttribute('position', this.plowSprayPosAttr);
    plowGeo.setAttribute('aLife', this.plowSprayLifeAttr);
    plowGeo.setAttribute('aSize', new THREE.BufferAttribute(plowSizes, 1));
    plowGeo.setAttribute('aColor', new THREE.BufferAttribute(plowColors, 3));
    this.plowSprayMat = new THREE.ShaderMaterial({
      vertexShader: FESTIVE_PARTICLE_VERT,
      fragmentShader: FESTIVE_PARTICLE_FRAG,
      uniforms: {
        uPixelRatio: { value: pixelRatio },
        uGrowOut: { value: 1.0 },
        uOpacity: { value: 0.62 },
        uStarMix: { value: 0.0 },
        uCoolTint: { value: new THREE.Color('#b0d2f5') },
      },
      transparent: true,
      depthWrite: false,
    });
    this.plowSprayPts = new THREE.Points(plowGeo, this.plowSprayMat);
    this.plowSprayPts.frustumCulled = false;
    this.plowSprayPts.visible = false;
    scene.add(this.plowSprayPts);

    // Pre-pooled Expanding Star Rings (zero per-burst allocation/disposal)
    for (let i = 0; i < RING_POOL_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffe588',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({
        mesh,
        mat,
        active: false,
        age: 0,
        velocity: new THREE.Vector3(),
      });
    }

    if (this.useGlbVehicles) {
      preloadVehicleGlbs();
    }
    for (const truck of this.convoy) {
      truck.handle.group.scale.setScalar(0.76);
      truck.glbSlot.visible = false;
      truck.root.visible = false;
      truck.root.add(truck.handle.group, truck.glbSlot);
      scene.add(truck.root);
      mountVehicleGlb(truck.glbId, truck.glbSlot, {
        rotationY: Math.PI,
        scale: truck.glbScale,
        onMounted: (instance) => {
          truck.glbReady = true;
          truck.trailerNode = instance.getObjectByName('Släp');
          this.syncConvoyVisualModes();
        },
      });
    }
    this.syncConvoyVisualModes();

    this.redLightOptimus.group.scale.setScalar(1.32);
    this.redLightOptimus.group.visible = false;
    scene.add(this.redLightOptimus.group);

    this.redLightPlow.group.scale.setScalar(0.84);
    this.redLightPlow.group.visible = false;
    scene.add(this.redLightPlow.group);

    this.tunnelCanvas.className = 'drive-tunnel';
    this.tunnelCanvas.hidden = true;
    world.append(this.tunnelCanvas, this.frost.canvas);
    this.installFrostGestures(world);

    this.director.onEventStart(type => {
      this.starlinkCaught = false;
      this.eventHeading = this.lastHeading;
      this.sleighAlert = 1.0;
      this.sleigh.triggerReaction('landmark');
      this.announce(i18n.t().elonEvents[type].toast, 7);
    });
  }

  private installFrostGestures(world: HTMLElement): void {
    let dragging = -1;
    let lastSound = -Infinity;
    let previous: { x: number; y: number } | undefined;
    const wipe = (event: PointerEvent) => {
      const x = event.clientX, y = event.clientY;
      const start = previous ?? { x, y };
      const steps = Math.max(1, Math.ceil(Math.hypot(x - start.x, y - start.y) / 24));
      for (let i = 1; i <= steps; i++) {
        this.frost.wipeAt(THREE.MathUtils.lerp(start.x, x, i / steps), THREE.MathUtils.lerp(start.y, y, i / steps));
      }
      previous = { x, y };
      if (event.timeStamp - lastSound > 130 && this.audio.getMixMode() !== 'muted') {
        this.audio.playIceScrape();
        lastSound = event.timeStamp;
      }
    };
    world.addEventListener('pointerdown', event => {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        !(event.target instanceof HTMLCanvasElement) ||
        !this.environment.isFrostEnabled() ||
        parseFloat(this.frost.canvas.style.opacity) <= 0
      ) return;
      const { clientWidth: width, clientHeight: height } = world;
      const edge = Math.min(44, width * 0.065, height * 0.09);
      if (Math.min(event.clientX, event.clientY, width - event.clientX, height - event.clientY) > edge) return;
      dragging = event.pointerId;
      previous = undefined;
      world.setPointerCapture(event.pointerId);
      event.stopPropagation();
      wipe(event);
    }, true);
    world.addEventListener('pointermove', event => {
      if (event.pointerId !== dragging) return;
      event.stopPropagation();
      wipe(event);
    }, true);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      world.addEventListener(type, event => {
        if (!(event instanceof PointerEvent) || event.pointerId !== dragging) return;
        dragging = -1;
        previous = undefined;
        event.stopPropagation();
      }, true);
    }
  }

  announce(message: string, seconds = 4.2): void {
    this.statusText = message;
    this.statusUntil = this.time + seconds;
  }

  private spawnChimneySparks(x: number, y: number, z: number): void {
    const emitCount = 32;
    for (let n = 0; n < emitCount; n++) {
      const i = this.chimneyCursor;
      this.chimneyCursor = (this.chimneyCursor + 1) % CHIMNEY_SPARK_COUNT;
      this.chimneyPos[i * 3] = x;
      this.chimneyPos[i * 3 + 1] = y;
      this.chimneyPos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.8 + Math.random() * 6.5;
      this.chimneyVel[i * 3] = Math.cos(a) * spd;
      this.chimneyVel[i * 3 + 1] = 4.2 + Math.random() * 7.5;
      this.chimneyVel[i * 3 + 2] = Math.sin(a) * spd;
      this.chimneyLife[i] = 1.0;
    }
  }

  private emitPlowSpray(px: number, py: number, pz: number, plowHeading: number): void {
    const fwdX = Math.sin(plowHeading);
    const fwdZ = -Math.cos(plowHeading);
    const rightX = Math.cos(plowHeading);
    const rightZ = Math.sin(plowHeading);
    for (const side of [-1, 1]) {
      const i = this.plowSprayCursor;
      this.plowSprayCursor = (this.plowSprayCursor + 1) % PLOW_SPRAY_COUNT;
      // Front edge of V-plow blade
      this.plowSprayPos[i * 3] = px + fwdX * 2.55 + rightX * side * (1.1 + Math.random() * 0.35);
      this.plowSprayPos[i * 3 + 1] = py + 0.32 + Math.random() * 0.25;
      this.plowSprayPos[i * 3 + 2] = pz + fwdZ * 2.55 + rightZ * side * (1.1 + Math.random() * 0.35);
      const outSpd = 2.6 + Math.random() * 2.8;
      this.plowSprayVel[i * 3] = rightX * side * outSpd + fwdX * (1.4 + Math.random() * 1.4);
      this.plowSprayVel[i * 3 + 1] = 1.8 + Math.random() * 2.1;
      this.plowSprayVel[i * 3 + 2] = rightZ * side * outSpd + fwdZ * (1.4 + Math.random() * 1.4);
      this.plowSprayLife[i] = 1.0;
    }
  }

  private activateRing(
    col: string,
    x: number,
    y: number,
    z: number,
    rotY: number,
    scale: number,
    age: number,
    vx: number,
    vy: number,
    vz: number
  ): void {
    let slot = this.rings.find(r => !r.active);
    if (!slot) {
      slot = this.rings[0];
      for (let i = 1; i < this.rings.length; i++) {
        if (this.rings[i].age > slot.age) slot = this.rings[i];
      }
    }
    slot.active = true;
    slot.age = age;
    slot.mat.color.set(col);
    slot.mat.opacity = 0.95;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.y = rotY;
    slot.mesh.scale.setScalar(scale);
    slot.velocity.set(vx, vy, vz);
    slot.mesh.visible = true;
  }

  shift(offset: THREE.Vector3): void {
    for (const g of this.giftPool) {
      if (!g.active) continue;
      g.start.add(offset);
      g.end.add(offset);
    }
    for (const s of this.snowballPool) {
      if (!s.active) continue;
      s.start.add(offset);
      s.end.add(offset);
    }
    let shiftedCh = false;
    for (let i = 0; i < CHIMNEY_SPARK_COUNT; i++) {
      if (this.chimneyLife[i] > 0) {
        this.chimneyPos[i * 3] += offset.x;
        this.chimneyPos[i * 3 + 1] += offset.y;
        this.chimneyPos[i * 3 + 2] += offset.z;
        shiftedCh = true;
      }
    }
    if (shiftedCh) this.chimneyPosAttr.needsUpdate = true;

    let shiftedBurst = false;
    for (let i = 0; i < BURST_COUNT; i++) {
      if (this.burstLife[i] > 0) {
        this.burstPos[i * 3] += offset.x;
        this.burstPos[i * 3 + 1] += offset.y;
        this.burstPos[i * 3 + 2] += offset.z;
        shiftedBurst = true;
      }
    }
    if (shiftedBurst) this.burstPosAttr.needsUpdate = true;

    let shiftedPlow = false;
    for (let i = 0; i < PLOW_SPRAY_COUNT; i++) {
      if (this.plowSprayLife[i] > 0) {
        this.plowSprayPos[i * 3] += offset.x;
        this.plowSprayPos[i * 3 + 1] += offset.y;
        this.plowSprayPos[i * 3 + 2] += offset.z;
        shiftedPlow = true;
      }
    }
    if (shiftedPlow) this.plowSprayPosAttr.needsUpdate = true;

    for (const r of this.rings) {
      if (r.active) r.mesh.position.add(offset);
    }
    if (this.optimusAnchorPos) {
      this.optimusAnchorPos.add(offset);
    }
    if (this.plowActive && this.plowHasPose) {
      this.plowWorldX += offset.x;
      this.plowWorldZ += offset.z;
    }
    if (this.eventPlowActive) {
      this.eventPlowX += offset.x;
      this.eventPlowZ += offset.z;
    }
    for (const entry of this.convoy) {
      if (entry.active) {
        entry.worldX += offset.x;
        entry.worldZ += offset.z;
      }
    }
    for (const ws of this.wishStars) {
      if (ws.placed) {
        ws.worldX += offset.x;
        ws.worldZ += offset.z;
      }
    }
    this.skyCinema.shift(offset);
  }

  getStatus(): string {
    return this.statusText;
  }

  setUseGlbVehicles(enabled: boolean): void {
    this.useGlbVehicles = enabled;
    if (enabled) {
      preloadVehicleGlbs();
    }
    this.syncConvoyVisualModes();
  }

  private syncConvoyVisualModes(): void {
    for (const truck of this.convoy) {
      const showGlb = this.useGlbVehicles && truck.glbReady;
      truck.handle.group.visible = !showGlb;
      truck.glbSlot.visible = showGlb;
    }
  }

  getLaunchText(): string {
    return this.launchText;
  }

  getGiftsDelivered(): number {
    return this.giftsDelivered;
  }

  getComboCount(): number {
    return this.comboCount;
  }

  getScoreSummary(): { gifts: number; stars: number; reindeer: number; elves: number; snowballs: number; combo: number; hoHoBanner: boolean; points: number } {
    return {
      gifts: this.giftsDelivered,
      stars: this.starsCaught,
      reindeer: this.reindeerTapped,
      elves: this.elvesTapped,
      snowballs: this.snowballsLanded,
      combo: this.comboCount,
      hoHoBanner: this.time < this.hoHoBannerUntil,
      points: this.magicState.points,
    };
  }

  private saveMagicState(): void {
    try {
      const json = JSON.stringify(this.magicState);
      if (json === this.lastSavedMagicJson) return;
      this.lastSavedMagicJson = json;
      localStorage.setItem(MAGIC_STORAGE_KEY, json);
    } catch {
      // Ignore storage quota or private-mode failures
    }
  }

  private notifyCosmetics(): void {
    const eq = { ...this.magicState.equipped };
    for (const listener of this.cosmeticListeners) {
      listener(eq);
    }
  }

  onCosmeticsChange(listener: (equipped: JulmagiState['equipped']) => void): () => void {
    this.cosmeticListeners.add(listener);
    return () => {
      this.cosmeticListeners.delete(listener);
    };
  }

  getMagicState(): JulmagiState {
    return {
      points: this.magicState.points,
      combo: this.magicState.combo,
      unlocked: { ...this.magicState.unlocked },
      equipped: { ...this.magicState.equipped },
    };
  }

  getSuperAuroraIntensity(): number {
    return this.powerTimers.superAurora > 0 ? Math.min(1, this.powerTimers.superAurora / 1.5) : 0;
  }

  getActivePowers(): ActivePowerInfo[] {
    const out: ActivePowerInfo[] = [];
    const isEn = i18n.getLocale() === 'en';
    for (const spec of MAGIC_POWERS) {
      const rem = this.powerTimers[spec.id];
      if (rem > 0) {
        out.push({
          id: spec.id,
          label: isEn ? spec.labelEn : spec.label,
          icon: spec.icon,
          remainingSec: rem,
          durationSec: spec.durationSec,
        });
      }
    }
    return out;
  }

  canAffordAnyMagic(): boolean {
    const pts = this.magicState.points;
    for (const p of MAGIC_POWERS) {
      if (pts >= p.cost) return true;
    }
    for (const u of MAGIC_UNLOCKS) {
      if (!this.magicState.unlocked[u.id] && pts >= u.cost) return true;
    }
    return false;
  }

  getUnlockStatusLabel(id: MagicUnlockId): { label: string; isOff: boolean } {
    const u = this.magicState.unlocked;
    const eq = this.magicState.equipped;
    const locale = i18n.getLocale();
    const t = i18n.t();
    if (!u[id]) {
      const spec = MAGIC_UNLOCKS.find(item => item.id === id)!;
      return { label: `${spec.cost} ${t.drive.magicPtsUnit}`, isOff: false };
    }
    if (id === 'magicTrail') {
      return { label: `${TRAIL_LABELS[eq.trailStyle][locale]} ·`, isOff: eq.trailStyle === 'classic' };
    }
    if (id === 'megaSnowball') {
      return eq.megaSnowball ? { label: t.drive.onState, isOff: false } : { label: t.drive.offState, isOff: true };
    }
    if (id === 'companionOwl') {
      const owlMode = OWL_MODES.find(
        m => m.companionOwl === eq.companionOwl && m.cyberOwl === eq.cyberOwl
      ) ?? OWL_MODES[2];
      return {
        label: `${locale === 'en' ? owlMode.labelEn : owlMode.label} ·`,
        isOff: !eq.companionOwl,
      };
    }
    const mode = ROYAL_SLEIGH_MODES.find(
      m => m.goldenSleigh === eq.goldenSleigh && m.cyberReindeer === eq.cyberReindeer
    ) ?? ROYAL_SLEIGH_MODES[3];
    return {
      label: `${locale === 'en' ? mode.labelEn : mode.label} ·`,
      isOff: !eq.goldenSleigh && !eq.cyberReindeer,
    };
  }

  private awardPoints(amount: number): void {
    if (amount <= 0) return;
    this.magicState.points += amount;
    this.saveMagicState();
  }

  private awardTapPoints(basePoints: number): { earned: number; combo: number } {
    const nextCombo = this.comboTimer > 0 ? Math.min(4, this.magicState.combo + 1) : 1;
    this.magicState.combo = nextCombo;
    this.comboCount = nextCombo;
    this.comboTimer = 4.5;
    const earned = basePoints * nextCombo;
    this.magicState.points += earned;
    this.saveMagicState();
    return { earned, combo: nextCombo };
  }

  activatePower(id: MagicPowerId): boolean {
    const spec = MAGIC_POWERS.find(p => p.id === id);
    if (!spec) return false;
    const t = i18n.t();
    const isEn = i18n.getLocale() === 'en';
    const specLabel = isEn ? spec.labelEn : spec.label;
    if (this.magicState.points < spec.cost) {
      this.announce(
        isEn
          ? `✨ Need ${spec.cost} Magic (you have ${this.magicState.points} pts)`
          : `✨ Behöver ${spec.cost} Julmagi (du har ${this.magicState.points} p)`,
        3.4
      );
      return false;
    }

    this.magicState.points -= spec.cost;
    this.saveMagicState();
    this.powerTimers[id] = spec.durationSec;
    this.sleighAlert = 1.0;
    this.audio.playPowerActivate();

    if (id === 'giftRain') {
      this.giftRainCooldown = 0.05;
      this.sleigh.triggerReaction('gift');
      this.spawnRingBurst(['#ff3b5c', '#ffd866', '#46e891'], 1.05);
      this.announce(`🎁 ${specLabel} ${t.drive.powerActiveToast} (${spec.durationSec}s)`, 4.5);
    } else if (id === 'superAurora') {
      this.superAuroraPulseTimer = 3.2;
      this.sleigh.triggerReaction('landmark');
      this.sky.triggerCelebrationFireworks(6.5, this.time);
      this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
      this.spawnRingBurst(['#2dffaa', '#3ce8ff', '#ff4fa8', '#a855ff'], 1.18);
      this.announce(`🌌 ${specLabel} ${t.drive.powerActiveToast} (${spec.durationSec}s)`, 4.5);
    } else if (id === 'grandFinale') {
      this.lightShowTimer = Math.max(this.lightShowTimer, spec.durationSec);
      this.hornFlashTimer = Math.max(this.hornFlashTimer, spec.durationSec);
      this.grandFinaleWaveTimer = 2.0;
      this.sleigh.triggerReaction('hohoho');
      this.sky.triggerCelebrationFireworks(spec.durationSec, this.time);
      this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
      this.audio.playLightWaveChime();
      this.spawnRingBurst(['#ffd866', '#ff2e55', '#56f5b8', '#6ff0ff'], 1.25);
      this.announce(`🎆 ${specLabel} & Light Show! (${spec.durationSec}s)`, 5.0);
    }
    return true;
  }

  activateOrCycleUnlock(id: MagicUnlockId): boolean {
    const spec = MAGIC_UNLOCKS.find(u => u.id === id);
    if (!spec) return false;
    const locale = i18n.getLocale();
    const isEn = locale === 'en';
    const t = i18n.t();
    const specLabel = isEn ? spec.labelEn : spec.label;

    if (!this.magicState.unlocked[id]) {
      if (this.magicState.points < spec.cost) {
        this.announce(
          isEn
            ? `✨ Need ${spec.cost} Magic for ${specLabel} (${this.magicState.points} pts)`
            : `✨ Behöver ${spec.cost} Julmagi för ${specLabel} (du har ${this.magicState.points} p)`,
          3.6
        );
        return false;
      }
      this.magicState.points -= spec.cost;
      this.magicState.unlocked[id] = true;
      if (id === 'magicTrail') {
        this.magicState.equipped.trailStyle = 'aurora';
      } else if (id === 'megaSnowball') {
        this.magicState.equipped.megaSnowball = true;
      } else if (id === 'royalSleigh') {
        this.magicState.equipped.goldenSleigh = true;
        this.magicState.equipped.cyberReindeer = true;
      } else if (id === 'companionOwl') {
        this.magicState.equipped.companionOwl = true;
        this.magicState.equipped.cyberOwl = false;
      }
      this.saveMagicState();
      this.notifyCosmetics();
      this.audio.playPowerActivate();
      this.sleigh.triggerReaction('hohoho');
      this.spawnRingBurst(['#ffe37a', '#56f5b8', '#6ff0ff'], 1.1);
      this.announce(`${spec.icon} ${specLabel} ${t.drive.powerUnlockedToast}`, 4.4);
      return true;
    }

    if (id === 'magicTrail') {
      const idx = TRAIL_CYCLE.indexOf(this.magicState.equipped.trailStyle);
      const next = TRAIL_CYCLE[(idx + 1) % TRAIL_CYCLE.length];
      this.magicState.equipped.trailStyle = next;
      this.announce(`🌈 ${t.drive.trailLabel}: ${TRAIL_LABELS[next][locale]}`, 3.2);
    } else if (id === 'megaSnowball') {
      const next = !this.magicState.equipped.megaSnowball;
      this.magicState.equipped.megaSnowball = next;
      this.announce(
        isEn
          ? `❄️ Mega Snowball: ${next ? 'ON (3-volley!)' : 'OFF'}`
          : `❄️ Mega-snöboll: ${next ? 'PÅ (3-salva!)' : 'AV'}`,
        3.2
      );
    } else if (id === 'royalSleigh') {
      const curIdx = ROYAL_SLEIGH_MODES.findIndex(
        m =>
          m.goldenSleigh === this.magicState.equipped.goldenSleigh &&
          m.cyberReindeer === this.magicState.equipped.cyberReindeer
      );
      const next = ROYAL_SLEIGH_MODES[(curIdx + 1 + ROYAL_SLEIGH_MODES.length) % ROYAL_SLEIGH_MODES.length];
      this.magicState.equipped.goldenSleigh = next.goldenSleigh;
      this.magicState.equipped.cyberReindeer = next.cyberReindeer;
      this.announce(`👑 ${t.drive.sleighStyleLabel}: ${isEn ? next.labelEn : next.label}`, 3.2);
    } else if (id === 'companionOwl') {
      const curIdx = OWL_MODES.findIndex(
        m =>
          m.companionOwl === this.magicState.equipped.companionOwl &&
          m.cyberOwl === this.magicState.equipped.cyberOwl
      );
      const next = OWL_MODES[(curIdx + 1 + OWL_MODES.length) % OWL_MODES.length];
      this.magicState.equipped.companionOwl = next.companionOwl;
      this.magicState.equipped.cyberOwl = next.cyberOwl;
      this.announce(
        next.cyberOwl
          ? isEn ? '🤖 Cyber Owl activated!' : '🤖 Cyber-uggla aktiverad!'
          : `${next.companionOwl ? '🦉' : '🦉'} ${t.drive.owlLabel}: ${isEn ? next.labelEn : next.label}`,
        3.2
      );
    }
    this.saveMagicState();
    this.notifyCosmetics();
    this.audio.playComboChime(2);
    return true;
  }

  /**
   * Computes a safe negative (left / oncoming) lateral offset from road centerline so Semis and
   * snowplows stay cleanly in the opposite/adjacent lane even on narrow residential streets.
   */
  private oncomingLaneOffset(streetWidthM: number, extraClearance = 0): number {
    const halfRoad = streetWidthM * 0.5;
    const maxOnRoad = Math.max(1.65, halfRoad - 0.85);
    const target = Math.max(1.65, Math.min(2.45, streetWidthM * 0.28)) + extraClearance * 0.35;
    return -Math.min(target, maxOnRoad + 0.35);
  }

  /**
   * Fail-safe multi-point player-lane exclusion guard: checks front, center, and rear of long vehicles
   * (especially 17m Semis) so oncoming vehicles never clip the player's lane while staying inside road bounds.
   */
  private enforcePlayerLaneClearance(
    wx: number,
    wz: number,
    minLateralM: number,
    center: THREE.Vector3,
    heading: number,
    vehHeading = heading + Math.PI,
    halfLen = 0,
    maxShiftLat = 2.4
  ): { x: number; z: number } {
    const fwdX = Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = Math.sin(heading);
    const vFwdX = Math.sin(vehHeading);
    const vFwdZ = -Math.cos(vehHeading);
    const desiredLat = -minLateralM;
    const offsetCount = halfLen > 0 ? 3 : 1;

    let worstShift = 0;
    for (let i = 0; i < offsetCount; i++) {
      const off = offsetCount === 1 ? 0 : i === 0 ? -halfLen : i === 1 ? 0 : halfLen;
      const px = wx + vFwdX * off;
      const pz = wz + vFwdZ * off;
      const dx = px - center.x;
      const dz = pz - center.z;
      const fwd = dx * fwdX + dz * fwdZ;
      if (fwd <= -22 || fwd >= 68) continue;

      const lat = dx * rightX + dz * rightZ;
      if (lat <= desiredLat) continue;

      const envAhead = 1 - THREE.MathUtils.smoothstep(fwd, 42, 68);
      const envBehind = THREE.MathUtils.smoothstep(fwd, -22, -10);
      const env = envAhead * envBehind;
      const shiftLat = (desiredLat - lat) * env;
      if (shiftLat < worstShift) worstShift = shiftLat;
    }

    if (worstShift >= 0) return { x: wx, z: wz };
    const clampedShift = Math.max(-maxShiftLat, worstShift);
    return {
      x: wx + rightX * clampedShift,
      z: wz + rightZ * clampedShift,
    };
  }

  private getRoadMetrics(road: OsmRoadRibbon): RoadMetrics {
    let cached = this.roadMetricsCache.get(road);
    if (cached) return cached;
    const pts = road.points;
    const segCount = Math.max(0, pts.length - 1);
    const segLens = new Float32Array(segCount);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
      if (i > 0) {
        const prev = pts[i - 1];
        const len = Math.hypot(p.x - prev.x, p.z - prev.z);
        segLens[i - 1] = len;
        total += len;
      }
    }
    cached = { minX, maxX, minZ, maxZ, total, segLens };
    this.roadMetricsCache.set(road, cached);
    return cached;
  }

  private sampleRoadAtAlong(road: OsmRoadRibbon, metrics: RoadMetrics, targetAlong: number) {
    const out = this.roadSampleOut;
    const total = metrics.total;
    const clamped = THREE.MathUtils.clamp(targetAlong, 0, total);
    const pts = road.points;
    const segLens = metrics.segLens;
    let acc = 0;
    for (let i = 0; i < segLens.length; i++) {
      const len = segLens[i];
      if (len < 0.01) continue;
      if (clamped <= acc + len || i === segLens.length - 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const frac = THREE.MathUtils.clamp((clamped - acc) / len, 0, 1);
        out.x = a.x + (b.x - a.x) * frac;
        out.z = a.z + (b.z - a.z) * frac;
        out.tx = (b.x - a.x) / len;
        out.tz = (b.z - a.z) / len;
        out.total = total;
        return out;
      }
      acc += len;
    }
    const p0 = pts[0];
    const p1 = pts[1];
    const l = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
    out.x = p0.x;
    out.z = p0.z;
    out.tx = (p1.x - p0.x) / l;
    out.tz = (p1.z - p0.z) / l;
    out.total = total;
    return out;
  }

  /**
   * Advances a vehicle strictly along mapped OSM roads (with smooth junction hops up to 6.5m).
   * Returns `{ onRoad: false }` when a road ends so vehicles never drive off-road into yards or forests.
   */
  private advanceOnMappedRoads(
    snapshot: OsmMapSnapshot | undefined,
    worldX: number,
    worldZ: number,
    travelHeading: number,
    stepMeters: number,
    isSemi: boolean
  ): { onRoad: true; x: number; z: number; heading: number; streetWidthM: number } | { onRoad: false } {
    if (!snapshot || !snapshot.roads.length) return this.offRoadOut;
    const tx = Math.sin(travelHeading);
    const tz = -Math.cos(travelHeading);

    let bestScore = Infinity;
    let bestRoad: OsmRoadRibbon | undefined;
    let bestMetrics: RoadMetrics | undefined;
    let bestSegIdx = 0;
    let bestT = 0;
    let bestDir: 1 | -1 = 1;
    let bestCx = 0;
    let bestCz = 0;
    let bestSegTx = tx;
    let bestSegTz = tz;

    for (let ri = 0; ri < snapshot.roads.length; ri++) {
      const r = snapshot.roads[ri];
      if (r.points.length < 2) continue;
      const metrics = this.getRoadMetrics(r);
      const maxSearchDist = Math.min(10.5, r.widthM * 0.5 + 4.5);
      if (
        worldX < metrics.minX - maxSearchDist ||
        worldX > metrics.maxX + maxSearchDist ||
        worldZ < metrics.minZ - maxSearchDist ||
        worldZ > metrics.maxZ + maxSearchDist
      ) {
        continue;
      }
      const segLens = metrics.segLens;
      for (let si = 1; si < r.points.length; si++) {
        const len = segLens[si - 1];
        if (len < 0.5) continue;
        const a = r.points[si - 1];
        const b = r.points[si];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segTx = dx / len;
        const segTz = dz / len;
        const rawDot = segTx * tx + segTz * tz;
        const dir: 1 | -1 = r.oneway === 1 ? 1 : r.oneway === -1 ? -1 : rawDot >= 0 ? 1 : -1;
        const dot = (segTx * dir) * tx + (segTz * dir) * tz;
        if (dot < 0.45) continue;

        const t = THREE.MathUtils.clamp(((worldX - a.x) * dx + (worldZ - a.z) * dz) / (len * len), 0, 1);
        const cx = a.x + dx * t;
        const cz = a.z + dz * t;
        const dist = Math.hypot(worldX - cx, worldZ - cz);
        if (dist > maxSearchDist) continue;

        const score = dist + (1 - dot) * 8 + (isSemi && r.widthM < 6.2 ? 6 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestRoad = r;
          bestMetrics = metrics;
          bestSegIdx = si - 1;
          bestT = t;
          bestDir = dir;
          bestCx = cx;
          bestCz = cz;
          bestSegTx = segTx * dir;
          bestSegTz = segTz * dir;
        }
      }
    }

    if (!bestRoad || !bestMetrics) return this.offRoadOut;

    let along = 0;
    const totalLen = bestMetrics.total;
    const segLens = bestMetrics.segLens;
    for (let i = 0; i < bestSegIdx; i++) {
      along += segLens[i];
    }
    along += bestT * segLens[bestSegIdx];

    const rightX = -bestSegTz;
    const rightZ = bestSegTx;
    const rawLat = (worldX - bestCx) * rightX + (worldZ - bestCz) * rightZ;
    const maxHalf = Math.max(1.2, bestRoad.widthM * 0.5 - (isSemi ? 1.1 : 0.85));
    const idealRightLat = bestRoad.oneway ? 0 : Math.abs(this.oncomingLaneOffset(bestRoad.widthM, isSemi ? 0.35 : 0.2));
    const targetLat = rawLat >= -0.25 && !bestRoad.oneway ? Math.min(idealRightLat, maxHalf) : THREE.MathUtils.clamp(rawLat, -maxHalf, maxHalf);
    const latOff = THREE.MathUtils.lerp(THREE.MathUtils.clamp(rawLat, -maxHalf, maxHalf), targetLat, 0.25);

    const nextAlong = along + bestDir * stepMeters;
    if (nextAlong >= 0 && nextAlong <= totalLen) {
      const s = this.sampleRoadAtAlong(bestRoad, bestMetrics, nextAlong);
      const rTx = s.tx * bestDir;
      const rTz = s.tz * bestDir;
      const rNx = -rTz;
      const rNz = rTx;
      this.advanceRoadOut.x = s.x + rNx * latOff;
      this.advanceRoadOut.z = s.z + rNz * latOff;
      this.advanceRoadOut.heading = Math.atan2(rTx, -rTz);
      this.advanceRoadOut.streetWidthM = bestRoad.widthM;
      return this.advanceRoadOut;
    }

    // Try seamless junction hop onto a connected road within 6.5m
    const overflow = nextAlong > totalLen ? nextAlong - totalLen : -nextAlong;
    const endSample = this.sampleRoadAtAlong(bestRoad, bestMetrics, nextAlong > totalLen ? totalLen : 0);
    const endX = endSample.x;
    const endZ = endSample.z;
    const endTx = endSample.tx * bestDir;
    const endTz = endSample.tz * bestDir;

    let hopScore = Infinity;
    let hopRoad: OsmRoadRibbon | undefined;
    let hopMetrics: RoadMetrics | undefined;
    let hopAlong = 0;
    let hopDir: 1 | -1 = 1;

    for (let ri = 0; ri < snapshot.roads.length; ri++) {
      const nr = snapshot.roads[ri];
      if (nr === bestRoad || nr.points.length < 2) continue;
      const nrMetrics = this.getRoadMetrics(nr);
      if (
        endX < nrMetrics.minX - 6.5 ||
        endX > nrMetrics.maxX + 6.5 ||
        endZ < nrMetrics.minZ - 6.5 ||
        endZ > nrMetrics.maxZ + 6.5
      ) {
        continue;
      }
      const nrTotal = nrMetrics.total;
      const nrSegLens = nrMetrics.segLens;
      let nrAcc = 0;
      for (let si = 1; si < nr.points.length; si++) {
        const len = nrSegLens[si - 1];
        if (len >= 0.5) {
          const a = nr.points[si - 1];
          const b = nr.points[si];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const t = THREE.MathUtils.clamp(((endX - a.x) * dx + (endZ - a.z) * dz) / (len * len), 0, 1);
          const cx = a.x + dx * t;
          const cz = a.z + dz * t;
          const d = Math.hypot(endX - cx, endZ - cz);
          if (d <= 6.5) {
            const nTx = dx / len;
            const nTz = dz / len;
            const rawDot = nTx * endTx + nTz * endTz;
            const nDir: 1 | -1 = nr.oneway === 1 ? 1 : nr.oneway === -1 ? -1 : rawDot >= 0 ? 1 : -1;
            const dot = (nTx * nDir) * endTx + (nTz * nDir) * endTz;
            if (dot > 0.25) {
              const enterAlong = nrAcc + t * len + nDir * overflow;
              const remain = nDir > 0 ? nrTotal - (nrAcc + t * len) : nrAcc + t * len;
              if (remain >= 4 && enterAlong >= 0 && enterAlong <= nrTotal) {
                const score = d + (1 - dot) * 6 + (isSemi && nr.widthM < 6.2 ? 8 : 0);
                if (score < hopScore) {
                  hopScore = score;
                  hopRoad = nr;
                  hopMetrics = nrMetrics;
                  hopAlong = enterAlong;
                  hopDir = nDir;
                }
              }
            }
          }
        }
        nrAcc += len;
      }
    }

    if (hopRoad && hopMetrics) {
      const ns = this.sampleRoadAtAlong(hopRoad, hopMetrics, hopAlong);
      const rTx = ns.tx * hopDir;
      const rTz = ns.tz * hopDir;
      const rNx = -rTz;
      const rNz = rTx;
      const nMaxHalf = Math.max(1.2, hopRoad.widthM * 0.5 - (isSemi ? 1.1 : 0.85));
      const nLat = hopRoad.oneway ? 0 : Math.min(Math.abs(this.oncomingLaneOffset(hopRoad.widthM, isSemi ? 0.35 : 0.2)), nMaxHalf);
      this.advanceRoadOut.x = ns.x + rNx * nLat;
      this.advanceRoadOut.z = ns.z + rNz * nLat;
      this.advanceRoadOut.heading = Math.atan2(rTx, -rTz);
      this.advanceRoadOut.streetWidthM = hopRoad.widthM;
      return this.advanceRoadOut;
    }
    return this.offRoadOut;
  }

  private checkMilestoneFireworks(): void {
    const total = this.giftsDelivered + this.starsCaught + this.reindeerTapped + this.elvesTapped + this.snowballsLanded;
    if (total >= this.nextMilestoneScore) {
      while (this.nextMilestoneScore <= total) this.nextMilestoneScore += 5;
      this.sky.triggerCelebrationFireworks(5.2, this.time);
      this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
      this.audio.playComboFanfare(4);
      this.announce(`🎉 ${i18n.t().drive.magicFullToast}`, 5.0);
    }
  }

  getStoppedSec(): number {
    return this.stoppedSec;
  }

  getBeatEnergy(): number {
    return this.audio.getBeatEnergy();
  }

  getSleighAlert(): number {
    return this.sleighAlert;
  }

  isAutomaticMagic(): boolean {
    return this.automatic;
  }

  setAutomaticMagic(enabled: boolean): void {
    this.automatic = enabled;
  }

  triggerEvent(type: ElonEventType): void {
    this.director.trigger(type);
  }

  triggerNextEvent(): void {
    const next = ELON_CYCLE[this.elonCycleIdx++ % ELON_CYCLE.length];
    this.director.trigger(next);
  }

  startSkyCinema(index?: number, allowMutedFallback = false): void {
    const lib = getSkyCinemaLibrary();
    const total = lib.length;
    if (total === 0) return;

    const picked =
      index === undefined
        ? pickNextSkyCinemaClip('manual', this.skyCinema.getActiveClip()?.clip.id)
        : (() => {
            const safeIdx = ((index % total) + total) % total;
            const clip = lib[safeIdx];
            recordSkyCinemaPlayed(clip);
            return { clip, index: safeIdx, total };
          })();

    this.lastCinemaIdx = picked.index;
    if (!allowMutedFallback) {
      this.audio.unlock();
      if (this.audio.getMixMode() !== 'muted') {
        this.audio.playSkyCinemaChime();
      }
    }
    this.skyCinema.setVolume(Math.max(0.75, this.audio.getVolume()));
    void this.skyCinema.playClipObject(picked.clip, picked.index, picked.total, { allowMutedFallback });
    this.sleighAlert = 1.0;
    this.sleigh.triggerReaction('landmark');
    const isEn = i18n.getLocale() === 'en';
    const t = i18n.t();
    this.announce(`🎬 ${t.drive.cinemaStartedToast} · ${isEn ? picked.clip.title : (picked.clip.titleSv ?? picked.clip.title)}`, 4.5);
  }

  private startAutoSkyCinema(context: SkyCinemaContext): void {
    const picked = pickNextSkyCinemaClip(context, this.skyCinema.getActiveClip()?.clip.id);
    this.lastCinemaIdx = picked.index;
    const isMuted = this.audio.getMixMode() === 'muted';
    this.cinemaCooldownSec = getCinemaIntervalSeconds(this.cinemaInterval);
    this.skyCinema.setVolume(Math.max(0.75, this.audio.getVolume()));
    void this.skyCinema.playClipObject(picked.clip, picked.index, picked.total, {
      allowMutedFallback: true,
      forceMuted: isMuted,
      onFirstFrame: () => {
        if (!this.skyCinema.isMuted()) this.audio.playSkyCinemaChime();
        this.sleighAlert = 1.0;
        this.sleigh.triggerReaction('landmark');
        const isEn = i18n.getLocale() === 'en';
        const t = i18n.t();
        this.announce(`🎬 ${t.drive.cinemaStartedToast} · ${isEn ? picked.clip.title : (picked.clip.titleSv ?? picked.clip.title)}`, 4.5);
      },
    });
  }

  toggleSkyCinema(): void {
    if (this.skyCinema.isActive()) {
      this.stopSkyCinema();
    } else {
      this.startSkyCinema(undefined, false);
    }
  }

  nextSkyCinemaClip(): void {
    this.startSkyCinema(undefined, false);
  }

  getSkyCinemaInterval(): SkyCinemaInterval {
    return this.cinemaInterval;
  }

  setSkyCinemaInterval(interval: SkyCinemaInterval): void {
    this.cinemaInterval = interval;
    try {
      localStorage.setItem('tesla-xmas-cinema-interval', interval);
    } catch {
      // Ignore
    }
    const secs = getCinemaIntervalSeconds(interval);
    this.cinemaCooldownSec = secs > 0 ? Math.min(secs, 45) : 0;
    const spec = SKY_CINEMA_INTERVALS.find(item => item.id === interval);
    const t = i18n.t();
    if (spec) {
      this.announce(`🎬 ${t.drive.cinemaIntervalToast} · ${i18n.getLocale() === 'en' ? spec.labelEn : spec.label}`, 3.0);
    }
  }

  stopSkyCinema(): void {
    this.skyCinema.stop();
    this.announce(`🎬 ${i18n.t().drive.cinemaStoppedToast}`, 2.4);
  }

  getSkyCinemaIntensity(): number {
    return this.skyCinema.isSkyVisible() ? this.skyCinema.getIntensity() : 0;
  }

  getSkyCinemaSurface(): SkyCinemaSurface {
    return this.cinemaSurface;
  }

  setSkyCinemaSurface(surface: SkyCinemaSurface): void {
    this.cinemaSurface = surface;
    try {
      localStorage.setItem('tesla-xmas-cinema-surface-v2', surface);
    } catch {
      // Ignore
    }
    this.skyCinema.setSkyVisible(surface !== 'giga');
    const spec = SKY_CINEMA_SURFACES.find((s) => s.id === surface);
    const t = i18n.t();
    if (this.skyCinema.isActive() && spec) {
      this.announce(`🎬 ${t.drive.cinemaSurfaceToast} · ${i18n.getLocale() === 'en' ? spec.labelEn : spec.label}`, 3.2);
    }
  }

  startGigaCinema(): void {
    this.setSkyCinemaSurface('giga');
    if (!this.skyCinema.isActive()) {
      this.startSkyCinema(this.lastCinemaIdx, false);
    } else {
      this.announce(`🏢 ${i18n.t().drive.gigaActiveToast}`, 3.4);
    }
  }

  getSkyCinemaMode(): SkyCinemaMode {
    return this.skyCinema.getMode();
  }

  setSkyCinemaMode(mode: SkyCinemaMode): void {
    this.skyCinema.setMode(mode);
    const spec = SKY_CINEMA_MODES.find((m) => m.id === mode);
    const t = i18n.t();
    if (this.skyCinema.isActive() && spec) {
      this.announce(`🎬 ${t.drive.cinemaModeToast} · ${i18n.getLocale() === 'en' ? spec.labelEn : spec.label}`, 3.2);
    }
  }

  startConvoy(): void {
    this.convoyTime = 16;
    for (const entry of this.convoy) {
      if (!entry.active) entry.aheadMeters = entry.baseOffset;
    }
    this.sleighAlert = 1.0;
    this.sleigh.triggerReaction('hohoho');
    this.audio.playConvoyHorn();
    this.announce(`🚛 ${i18n.t().drive.convoyStartedToast}`, 6);
  }

  triggerConvoySalute(): void {
    if (!this.convoyTime) {
      this.convoyTime = 16;
      for (const entry of this.convoy) {
        if (!entry.active) entry.aheadMeters = entry.baseOffset;
      }
    }
    this.hornFlashTimer = 2.2;
    this.sleighAlert = 1.0;
    this.sleigh.triggerReaction('hohoho');
    this.audio.playConvoyHorn();
    this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
    this.announce(i18n.t().convoyHornToast, 4.5);
  }

  private spawnRingBurst(ringColors: string[], speedScale = 1): void {
    const east = Math.sin(this.lastHeading), north = Math.cos(this.lastHeading);
    const sleighY = this.sleigh.group.visible ? this.sleigh.group.position.y * 0.45 : 0;
    for (let idx = 0; idx < ringColors.length; idx++) {
      this.activateRing(
        ringColors[idx],
        this.lastCenter.x + east * (3.5 + idx * 1.4),
        this.lastCenter.y + 2.0 + sleighY,
        this.lastCenter.z - north * (3.5 + idx * 1.4),
        -this.lastHeading,
        0.8 + idx * 0.45,
        idx * 0.14,
        east * (11 + idx * 3) * speedScale,
        0.6,
        -north * (11 + idx * 3) * speedScale
      );
    }

    const bx = this.lastCenter.x + east * 4.5;
    const by = this.lastCenter.y + 2.4 + (this.sleigh.group.visible ? this.sleigh.group.position.y * 0.5 : 0);
    const bz = this.lastCenter.z - north * 4.5;
    for (let i = 0; i < BURST_COUNT; i++) {
      this.burstPos[i * 3] = bx;
      this.burstPos[i * 3 + 1] = by;
      this.burstPos[i * 3 + 2] = bz;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI * 0.9;
      const spd = (6.5 + Math.random() * 14.0) * speedScale;
      this.burstVel[i * 3] = Math.cos(theta) * Math.cos(phi) * spd + east * 4.5;
      this.burstVel[i * 3 + 1] = Math.sin(phi) * spd + 4.0;
      this.burstVel[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * spd - north * 4.5;
      this.burstLife[i] = 1.0;
    }
  }

  triggerHoHoHo(): void {
    this.sleighAlert = 1.0;
    this.hoHoBannerUntil = this.time + 2.6;
    this.sleigh.triggerReaction('hohoho');
    this.audio.playHoHoHo();
    this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
    this.sky.triggerCelebrationFireworks(4.2, this.time);
    this.announce(`🎅 ${i18n.t().drive.hohoToast}`, 3.6);
    this.spawnRingBurst(['#ffe37a', '#ff3b5c', '#6ff0ff']);
  }

  triggerSnowball(normX = 0.5): void {
    this.sleighAlert = 1.0;
    this.sleigh.triggerReaction('gift');

    const east = Math.sin(this.lastHeading), north = Math.cos(this.lastHeading);
    const preferSide: -1 | 1 = normX < 0.5 ? -1 : 1;
    const mega = this.magicState.unlocked.megaSnowball && this.magicState.equipped.megaSnowball;
    const startX = this.lastCenter.x;
    const startY = this.lastCenter.y + 1.8 + (this.sleigh.group.visible ? this.sleigh.group.position.y : 0.6);
    const startZ = this.lastCenter.z;

    const targets = this.livingWorld.getInteractiveTargets(this.lastCenter, this.lastHeading);
    const hitTarget = targets.find(t => t.kind === 'snowman') ?? targets[0];
    let baseEndX: number;
    let baseEndY: number;
    let baseEndZ: number;
    let baseOnLand: (() => void) | undefined;

    if (hitTarget) {
      baseEndX = hitTarget.x;
      baseEndY = hitTarget.y;
      baseEndZ = hitTarget.z;
      baseOnLand = () => {
        hitTarget.lightUp();
        this.livingWorld.celebrateCritterNear(hitTarget.x, hitTarget.z, 18);
      };
    } else {
      const critters = this.livingWorld.getTappableCritters(this.lastCenter);
      const aheadCritter = critters.find(c => (c.x - this.lastCenter.x) * east - (c.z - this.lastCenter.z) * north > 6);
      if (aheadCritter) {
        baseEndX = aheadCritter.x;
        baseEndY = aheadCritter.y;
        baseEndZ = aheadCritter.z;
        baseOnLand = aheadCritter.onTap;
      } else {
        baseEndX = this.lastCenter.x + east * 26 + north * preferSide * 7.5;
        baseEndZ = this.lastCenter.z - north * 26 + east * preferSide * 7.5;
        const gy = this.map.mapData.elevation?.(baseEndX, baseEndZ) ?? this.lastCenter.y;
        baseEndY = gy + 0.8;
        baseOnLand = () => {
          this.livingWorld.celebrateCritterNear(baseEndX, baseEndZ, 16);
        };
      }
    }

    const volley = mega
      ? [
          { latSpread: -5.2, fwdSpread: -2.5, speedScale: 1.06, silentToast: true },
          { latSpread: 0, fwdSpread: 0, speedScale: 1.15, silentToast: false },
          { latSpread: 5.2, fwdSpread: 2.5, speedScale: 1.24, silentToast: true },
        ]
      : [{ latSpread: 0, fwdSpread: 0, speedScale: 1.15, silentToast: false }];

    for (let i = 0; i < volley.length; i++) {
      const v = volley[i];
      const slot = this.snowballPool.find(s => !s.active) ?? this.snowballPool[i % this.snowballPool.length];
      if (!slot) continue;
      const ex = baseEndX + north * v.latSpread + east * v.fwdSpread;
      const ez = baseEndZ + east * v.latSpread - north * v.fwdSpread;
      const ey = i === (mega ? 1 : 0) ? baseEndY : (this.map.mapData.elevation?.(ex, ez) ?? baseEndY) + 0.7;

      slot.active = true;
      slot.t = 0;
      slot.isMega = mega;
      slot.speedScale = v.speedScale;
      slot.silentToast = v.silentToast;
      slot.start.set(startX, startY, startZ);
      slot.end.set(ex, ey, ez);
      slot.onLand = i === (mega ? 1 : 0)
        ? baseOnLand
        : () => {
            this.livingWorld.celebrateCritterNear(ex, ez, 16);
          };
      slot.mesh.scale.setScalar(mega ? 1.42 : 1.0);
      slot.mesh.position.copy(slot.start);
      slot.mesh.visible = true;
    }

    if (mega) {
      this.activateRing(
        '#a8ecff',
        startX + east * 4.2,
        startY,
        startZ - north * 4.2,
        -this.lastHeading,
        1.15,
        0,
        east * 10,
        0.2,
        -north * 10
      );
    }
    this.audio.playGiftLaunch();
  }

  tapStarlink(hit: (point: THREE.Vector3) => boolean): boolean {
    if (this.director.getActiveEvent()?.type !== 'starlink' || !this.events.hitStarlink(hit)) return false;
    // Consume repeated hits without awarding again or launching a gift behind the satellite.
    if (!this.starlinkCaught) {
      this.starlinkCaught = true;
      const { earned, combo } = this.awardTapPoints(25);
      this.audio.playComboChime(combo);
      this.announce(`🛰 Starlink · +${earned} ${i18n.t().drive.wishStarEarnedToast}`, 3.8);
      this.checkMilestoneFireworks();
    }
    return true;
  }

  getTappableWishStars(): Array<{ id: string; x: number; y: number; z: number; onTap: () => void }> {
    const out: Array<{ id: string; x: number; y: number; z: number; onTap: () => void }> = [];
    for (const s of this.wishStars) {
      if (!s.active || !s.mesh.visible) continue;
      const p = s.mesh.position;
      if (Math.hypot(p.x - this.lastCenter.x, p.z - this.lastCenter.z) > 105) continue;
      out.push({
        id: s.id,
        x: p.x,
        y: p.y,
        z: p.z,
        onTap: () => this.catchWishStar(s),
      });
    }
    return out;
  }

  private catchWishStar(star: WishStarTarget): void {
    if (!star.active) return;
    star.active = false;
    star.respawnTimer = 6.5;
    star.mesh.visible = false;
    this.starsCaught += 1;
    const { earned, combo } = this.awardTapPoints(25);
    this.spawnChimneySparks(star.mesh.position.x, star.mesh.position.y, star.mesh.position.z);
    this.audio.playComboChime(combo);
    const t = i18n.t();
    const toast =
      combo >= 2
        ? `⭐ +${earned} ${t.drive.wishStarEarnedToast} (x${combo} COMBO!)`
        : `⭐ +${earned} ${t.drive.wishStarEarnedToast} · ${t.drive.wishStarShortToast}`;
    this.announce(toast, 3.8);
    this.checkMilestoneFireworks();
  }

  recordCritterTap(kind: 'rudolf' | 'reindeer' | 'elf', x: number, y: number, z: number): void {
    if (kind === 'elf') {
      this.elvesTapped += 1;
    } else {
      this.reindeerTapped += 1;
    }
    const basePts = kind === 'elf' ? 15 : 20;
    const { earned, combo } = this.awardTapPoints(basePts);
    this.spawnChimneySparks(x, y + 0.8, z);
    this.audio.playComboChime(combo);
    const t = i18n.t();
    const comboSuffix = combo >= 2 ? ` (x${combo} COMBO!)` : '';
    const msg =
      kind === 'rudolf'
        ? `🔴 +${earned} ${t.drive.wishStarEarnedToast} · ${t.drive.rudolfShort}${comboSuffix}`
        : kind === 'reindeer'
          ? `🦌 +${earned} ${t.drive.wishStarEarnedToast} · ${t.drive.reindeerShort}${comboSuffix}`
          : `🧝 +${earned} ${t.drive.wishStarEarnedToast} · ${t.drive.elfShort}${comboSuffix}`;
    this.announce(msg, 3.6);
    this.checkMilestoneFireworks();
  }

  getLightShowIntensity(): number {
    const base = this.lightShowTimer > 0 ? Math.min(1, this.lightShowTimer / 1.2) : 0;
    const finale = this.powerTimers.grandFinale > 0 ? Math.min(1, this.powerTimers.grandFinale / 1.5) : 0;
    return Math.max(base, finale);
  }

  requestLightWave(): void {
    this.lightShowTimer = 6.5;
    this.hornFlashTimer = 6.5;
    this.sleighAlert = 1.0;
    this.sleigh.triggerReaction('hohoho');
    this.map.villageLights.startWave(this.time, this.lastCenter, this.lastHeading);
    this.sky.triggerCelebrationFireworks(5.8, this.time);
    this.audio.playLightWaveChime();
    this.spawnRingBurst(['#ffd866', '#ff2e55', '#55f0ff'], 1.12);
    this.announce(`✨ ${i18n.t().drive.lightShowToast}`, 4.8);
  }

  private launchGift(preferSide: -1 | 1, fromPower: boolean): boolean {
    const slot = this.giftPool.find(g => !g.active) ?? (fromPower ? undefined : this.giftPool[0]);
    if (!slot) return false;

    const east = Math.sin(this.lastHeading), north = Math.cos(this.lastHeading);
    slot.active = true;
    slot.t = 0;
    slot.fromPower = fromPower;
    slot.awardsPoints = false;
    slot.targetBuildingId = undefined;
    slot.start.set(
      this.lastCenter.x,
      this.lastCenter.y + 1.8 + (this.sleigh.group.visible ? this.sleigh.group.position.y : 0.6),
      this.lastCenter.z
    );

    const livingTargets = fromPower ? [] : this.livingWorld.getInteractiveTargets(this.lastCenter, this.lastHeading);
    const treeTarget = livingTargets.find(t => t.kind === 'town_tree');
    const snowTarget = livingTargets.find(t => t.kind === 'snowman');
    const livingChoice = treeTarget ?? snowTarget;

    if (livingChoice) {
      slot.end.set(livingChoice.x, livingChoice.y, livingChoice.z);
      slot.bonusGifts = livingChoice.bonusGifts;
      slot.bonusKind = livingChoice.kind;
      slot.awardsPoints = true;
      slot.onLand = livingChoice.lightUp;
    } else {
      let buildingTargets = this.map.getGiftTargets(this.lastCenter, this.lastHeading, preferSide);
      if (buildingTargets.length === 0 && fromPower) {
        buildingTargets = this.map.getGiftTargets(this.lastCenter, this.lastHeading, preferSide === 1 ? -1 : 1);
      }
      const inFlightIds = fromPower
        ? new Set(this.giftPool.filter(g => g.active && g.targetBuildingId).map(g => g.targetBuildingId!))
        : undefined;
      const target =
        (inFlightIds ? buildingTargets.find(b => !inFlightIds.has(b.id)) : undefined) ?? buildingTargets[0];
      if (target) {
        slot.end.set(target.x, target.roofY, target.z);
        slot.bonusGifts = 0;
        slot.bonusKind = undefined;
        slot.awardsPoints = !fromPower;
        slot.targetBuildingId = target.id;
        slot.onLand = () => {
          this.map.celebrateBuilding(target.id, target.x, target.roofY, target.z);
        };
      } else {
        const streetPt = this.matchedStreet && pointAlongStreet(this.matchedStreet, this.lastCenter, this.lastHeading, 32);
        const groundY = this.map.mapData.elevation;
        if (streetPt) {
          const lat = (this.matchedStreet!.widthM * 0.5 + 5.5) * preferSide;
          const tx = streetPt.x + Math.cos(streetPt.heading) * lat;
          const tz = streetPt.z + Math.sin(streetPt.heading) * lat;
          slot.end.set(tx, (groundY?.(tx, tz) ?? 0) + 0.6, tz);
        } else {
          const tx = this.lastCenter.x + east * 28 + north * preferSide * 10;
          const tz = this.lastCenter.z - north * 28 + east * preferSide * 10;
          slot.end.set(tx, (groundY?.(tx, tz) ?? this.lastCenter.y) + 0.6, tz);
        }
        slot.bonusGifts = 0;
        slot.bonusKind = undefined;
        slot.awardsPoints = false;
        slot.onLand = undefined;
      }
    }
    slot.mesh.scale.setScalar(1);
    slot.mesh.position.copy(slot.start);
    slot.mesh.visible = true;
    this.audio.playGiftLaunch();
    return true;
  }

  interact(normX = 0.5, _normY = 0.45): void {
    this.sleighAlert = 1.0;
    this.sleigh.triggerReaction('gift');

    if (this.sky.tryCatchShootingStar()) {
      this.giftsDelivered += 3;
      const { earned, combo } = this.awardTapPoints(25);
      this.audio.playComboChime(combo);
      const t = i18n.t();
      const starMsg =
        combo >= 2
          ? `🌠 +${earned} ${t.drive.wishStarEarnedToast} (x${combo} COMBO!)`
          : `🌠 +${earned} ${t.drive.wishStarEarnedToast} · ${t.wishStarToast}`;
      this.announce(starMsg, 4.2);
    }

    const east = Math.sin(this.lastHeading), north = Math.cos(this.lastHeading);
    const preferSide: -1 | 1 = normX < 0.5 ? -1 : 1;

    // 1. Launch 3D parabolic gift projectile from 12-slot pool
    this.launchGift(preferSide, false);

    // 2. Pooled Expanding Star Ring ahead of sleigh
    this.activateRing(
      '#ffe588',
      this.lastCenter.x + east * 6.5,
      this.lastCenter.y + 2.2 + (this.sleigh.group.visible ? this.sleigh.group.position.y * 0.5 : 0),
      this.lastCenter.z - north * 6.5,
      -this.lastHeading,
      1.0,
      0,
      east * 12,
      0,
      -north * 12
    );

    // 3. 72-Particle Golden Starburst Explosion ahead
    const bx = this.lastCenter.x + east * 5.2;
    const by = this.lastCenter.y + 2.2 + (this.sleigh.group.visible ? this.sleigh.group.position.y * 0.5 : 0);
    const bz = this.lastCenter.z - north * 5.2;
    for (let i = 0; i < BURST_COUNT; i++) {
      this.burstPos[i * 3] = bx;
      this.burstPos[i * 3 + 1] = by;
      this.burstPos[i * 3 + 2] = bz;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI * 0.85;
      const spd = 4.5 + Math.random() * 10.5;
      this.burstVel[i * 3] = Math.cos(theta) * Math.cos(phi) * spd + east * 4;
      this.burstVel[i * 3 + 1] = Math.sin(phi) * spd + 2.5;
      this.burstVel[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * spd - north * 4;
      this.burstLife[i] = 1.0;
    }
  }

  resize(width: number, height: number): void {
    this.tunnelCanvas.width = width;
    this.tunnelCanvas.height = height;
    this.frost.resize(width, height);
  }

  update(
    dt: number,
    time: number,
    frame: TelemetryFrame,
    mapSnapshot: OsmMapSnapshot | undefined,
    osmState: Parameters<MapLivingWorld['update']>[3],
    center: THREE.Vector3,
    heading: number,
    live: LiveWorldState,
    hasActiveWorld: boolean,
    groundAt = (_x: number, _z: number) => 0,
    trafficObstacles: ReadonlyArray<{
      x: number;
      z: number;
      tx: number;
      tz: number;
      halfLength: number;
      halfWidth: number;
      speed: number;
    }> = [],
    cameraYaw = heading,
    preferForwardCinema = true
  ): EnvironmentState {
    this.time = time;
    this.lastHeading = heading;
    this.lastCenter.copy(center);
    this.sleighAlert = Math.max(0, this.sleighAlert - dt * 0.55);
    this.hornFlashTimer = Math.max(0, this.hornFlashTimer - dt);
    this.lightShowTimer = Math.max(0, this.lightShowTimer - dt);
    this.plowCooldown = Math.max(0, this.plowCooldown - dt);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        if (this.magicState.combo !== 1) {
          this.magicState.combo = 1;
          this.saveMagicState();
        }
      }
    }
    if (this.statusUntil && time > this.statusUntil) {
      this.statusText = '';
      this.statusUntil = 0;
    }

    // Active Julmagi Instant Power timers & choreographed spectacles
    for (let i = 0; i < POWER_KEYS.length; i++) {
      const key = POWER_KEYS[i];
      if (this.powerTimers[key] > 0) {
        this.powerTimers[key] = Math.max(0, this.powerTimers[key] - dt);
      }
    }
    if (this.powerTimers.giftRain > 0 && hasActiveWorld) {
      this.giftRainCooldown -= dt;
      if (this.giftRainCooldown <= 0) {
        this.giftRainCooldown = 0.45;
        this.giftRainSide = this.giftRainSide === 1 ? -1 : 1;
        this.launchGift(this.giftRainSide, true);
      }
    }
    const superAurora = this.getSuperAuroraIntensity();
    this.burstMat.uniforms.uCoolTint.value.copy(this.defaultBurstTint).lerp(this.goldStardustTint, superAurora);
    this.chimneyMat.uniforms.uCoolTint.value.copy(this.defaultChimneyTint).lerp(this.goldStardustTint, superAurora);
    if (this.powerTimers.superAurora > 0 && hasActiveWorld) {
      this.superAuroraPulseTimer -= dt;
      if (this.superAuroraPulseTimer <= 0) {
        this.superAuroraPulseTimer = 3.6;
        this.sky.triggerCelebrationFireworks(3.8, time);
        this.spawnRingBurst(['#2dffaa', '#3ce8ff', '#ff4fa8', '#b86bff'], 1.12);
      }
    }
    if (this.powerTimers.grandFinale > 0 && hasActiveWorld) {
      this.lightShowTimer = Math.max(this.lightShowTimer, 1.5);
      this.hornFlashTimer = Math.max(this.hornFlashTimer, 1.5);
      this.grandFinaleWaveTimer -= dt;
      if (this.grandFinaleWaveTimer <= 0) {
        this.grandFinaleWaveTimer = 2.2;
        this.sky.triggerCelebrationFireworks(4.5, time);
        this.map.villageLights.startWave(time, center, heading);
        this.spawnRingBurst(FINALE_PALETTES[Math.floor(time) % FINALE_PALETTES.length], 1.2);
      }
    }

    if (hasActiveWorld) {
      this.environment.maybeRefreshWeather(frame.latitude, frame.longitude);
    }
    const env = this.environment.getState();
    this.audio.setMusicStyle(env.theme);

    let traveled = 0;
    if (frame.gpsStatus === 'active') {
      if (this.previousFix && frame.isMoving) {
        const delta = geoDeltaMeters(this.previousFix.lat, this.previousFix.lon, frame.latitude, frame.longitude);
        const meters = Math.hypot(delta.x, delta.z);
        if (meters < 150) traveled = meters;
      }
      this.previousFix = { lat: frame.latitude, lon: frame.longitude };
    } else {
      this.previousFix = undefined;
    }

    // Stopped red-light / parked cameo tracking
    if (hasActiveWorld && frame.gpsStatus === 'active' && frame.speedKmh < 3.0) {
      this.stoppedSec += dt;
    } else {
      this.stoppedSec = Math.max(0, this.stoppedSec - dt * 4.0);
    }
    if (frame.speedKmh > 6.0) {
      this.stoppedTriggerConsumed = false;
      this.hasDrivenSinceStart = true;
    }
    this.sleigh.setStoppedMode(this.stoppedSec);
    this.sleigh.setTheme(env.theme);

    if (this.automatic) {
      this.nextMagicMeters -= traveled;
      this.nextLightWaveMeters -= traveled;
    }
    if (this.requestedLightWave || (this.automatic && this.nextLightWaveMeters <= 0 && frame.isMoving)) {
      this.requestedLightWave = false;
      const started = this.map.villageLights.startWave(time, center, heading);
      this.nextLightWaveMeters = started ? 92 : 24;
    }
    if (this.automatic && this.nextMagicMeters <= 0 && frame.isMoving && !this.director.getActiveEvent() && this.convoyTime <= 0) {
      this.nextMagicMeters = 165;
      const next = AUTO_SPECTACLES[this.automaticStep++ % AUTO_SPECTACLES.length];
      if (next === 'convoy') {
        if (this.matchedStreet && pointAlongStreet(this.matchedStreet, center, heading, 42)) this.startConvoy();
        else this.director.trigger('starlink');
      } else if (next === 'gift') {
        if (mapSnapshot?.buildings.length) this.interact(0.5, 0.45);
        else this.director.trigger('starman');
      } else {
        this.director.trigger(next);
      }
    }

    const event = this.director.update(dt, false);
    this.audio.update(dt, frame, event?.type ?? null);

    this.effects.position.copy(center);
    this.effects.rotation.y = -(event ? this.eventHeading : heading);
    this.frost.update(dt, env);
    this.sky.update(dt, time, traveled, env, live, ZERO_ELEV, 0, false, false);
    if (this.snapshotVersion !== mapSnapshot?.version || time - this.matchedAt > 0.25) {
      this.snapshotVersion = mapSnapshot?.version;
      this.matchedStreet = mapSnapshot && streetAtCar(mapSnapshot, frame);
      this.matchedAt = time;
    }
    const street = this.matchedStreet;

    let cinemaPlacementHeading = heading;
    if (street && frame.speedKmh >= 6) {
      const aheadPt =
        pointAlongStreet(street, center, heading, 95) ??
        pointAlongStreet(street, center, heading, 55);
      if (aheadPt) {
        const d = Math.atan2(Math.sin(aheadPt.heading - heading), Math.cos(aheadPt.heading - heading));
        cinemaPlacementHeading = heading + THREE.MathUtils.clamp(d * 0.65, -0.28, 0.28);
      }
    }

    this.skyCinema.setVolume(Math.max(0.75, this.audio.getVolume()));
    this.skyCinema.update(
      dt,
      time,
      center,
      heading,
      env.daylightFactor,
      env.theme,
      cinemaPlacementHeading,
      cameraYaw,
      preferForwardCinema
    );
    const cinemaReveal = this.skyCinema.getIntensity();
    if (this.cinemaSurface !== 'sky' && cinemaReveal > 0.001) {
      this.gigaCinema.update(
        time,
        env.daylightFactor,
        cinemaReveal,
        this.skyCinema.getHasVideoFrame(),
        this.skyCinema.getVideoTexture(),
        this.map.getGigaFacadeSlots(center, 200),
        this.viewCamera
      );
    } else {
      this.gigaCinema.group.visible = false;
    }
    const wantSkyCinema =
      this.cinemaSurface !== 'giga' ||
      !this.gigaCinema.group.visible ||
      this.gigaCinema.getVisibleCount() === 0;
    this.skyCinema.setSkyVisible(wantSkyCinema);
    this.audio.setSpeechDucking(this.skyCinema.isActive() && !this.skyCinema.isAutoStartPending() && !this.skyCinema.isMuted());
    this.launchText = live.spaceXLive ? `🚀 ${live.nextSpaceXName} · ${live.nextSpaceXCountdown}` : '';

    // Cooldown-gated Sky Cinema auto-trigger ("Sällsynt Stjärnstund" + stopped-car pause)
    const intervalSec = getCinemaIntervalSeconds(this.cinemaInterval);
    const isCinemaActiveNow = this.skyCinema.isActive();
    if (this.wasCinemaActive && !isCinemaActiveNow) {
      this.cinemaCooldownSec = intervalSec;
    }
    this.wasCinemaActive = isCinemaActiveNow;

    if (
      intervalSec > 0 &&
      hasActiveWorld &&
      !frame.forceTunnel &&
      !street?.tunnel &&
      !isCinemaActiveNow &&
      this.skyCinema.getIntensity() <= 0.01
    ) {
      this.cinemaCooldownSec = Math.max(0, this.cinemaCooldownSec - dt);
      const hasReliableHeading = frame.source !== 'gps' || this.hasDrivenSinceStart;
      let nearSupercharger = false;
      const pois = mapSnapshot?.pois;
      if (pois) {
        for (let i = 0; i < pois.length; i++) {
          const p = pois[i];
          if (p.tesla && p.kind === 'charger' && Math.hypot(p.x - center.x, p.z - center.z) < 60) {
            nearSupercharger = true;
            break;
          }
        }
      }
      if (
        hasReliableHeading &&
        this.stoppedSec >= 8.5 &&
        !this.stoppedTriggerConsumed &&
        this.cinemaCooldownSec <= intervalSec * 0.4
      ) {
        this.stoppedTriggerConsumed = true;
        this.startAutoSkyCinema(nearSupercharger ? 'giga' : 'stopped');
      } else if (
        hasReliableHeading &&
        Math.abs(frame.turnRate) < 0.35 &&
        (event?.type === 'starship' || superAurora > 0.35) &&
        this.cinemaCooldownSec <= intervalSec * 0.25
      ) {
        this.startAutoSkyCinema('space');
      } else if (
        this.cinemaCooldownSec <= 0 &&
        frame.speedKmh >= 10 &&
        Math.abs(frame.turnRate) < 0.22 &&
        !event
      ) {
        const hasGigaInView =
          this.cinemaSurface !== 'sky' && this.map.getGigaFacadeSlots(center, 150).length > 0;
        this.startAutoSkyCinema(hasGigaInView ? 'giga' : 'cruise');
      }
    }

    // Update Living World (ice skaters on real lakes, woodland wildlife, town tree, crown snowmen, road signs)
    this.livingWorld.update(
      dt,
      time,
      frame,
      osmState,
      this.map.mapData,
      street,
      center,
      heading,
      env.quality,
      this.sleighAlert
    );

    // Church Bells when passing a real mapped church
    if (time - this.lastChurchBellTime > 24 && this.map.mapData.churches.length) {
      for (const ch of this.map.mapData.churches) {
        if (Math.hypot(ch.x - center.x, ch.z - center.z) < 34) {
          this.lastChurchBellTime = time;
          this.audio.playChurchBells();
          this.sleighAlert = 1.0;
          this.sleigh.triggerReaction('landmark');
          const t = i18n.t();
          this.announce(ch.name ? `🔔 ${t.drive.churchBellNamed} · ${ch.name}` : `🔔 ${t.drive.churchBellAnon}`);
          break;
        }
      }
    }

    // Elon Timeline with real clearance & animated 3D dioramas
    this.timeline.update(
      dt,
      time,
      traveled,
      mapSnapshot,
      street,
      center,
      heading,
      groundAt,
      this.map.mapData.clearance
    );

    // Elon Roadside / Celestial Events (zero-GC scratch vectors + gated matrixWorld update + continuous cyberplow)
    let charger: NonNullable<typeof mapSnapshot>['pois'][number] | undefined;
    if (event?.type === 'supercharger' && mapSnapshot) {
      const pois = mapSnapshot.pois;
      for (let i = 0; i < pois.length; i++) {
        const p = pois[i];
        if (p.tesla && p.kind === 'charger' && Math.hypot(p.x - center.x, p.z - center.z) < 180) {
          charger = p;
          break;
        }
      }
    }
    if (event?.type === 'supercharger' && event.elapsed <= dt && !charger) {
      this.announce(i18n.t().drive.noSuperchargerToast);
    }
    let plow: { x: number; z: number; heading: number } | false = false;
    if (event?.type === 'cyberplow') {
      if (!this.eventPlowActive) {
        if (street && !street.oneway) {
          const spawnSpot = pointAlongStreet(street, center, heading, 118) ?? pointAlongStreet(street, center, heading, 78);
          if (spawnSpot) {
            const lane = this.oncomingLaneOffset(street.widthM, 0.2);
            this.eventPlowX = spawnSpot.x + Math.cos(spawnSpot.heading) * lane;
            this.eventPlowZ = spawnSpot.z + Math.sin(spawnSpot.heading) * lane;
            this.eventPlowHeading = spawnSpot.heading;
            this.eventPlowActive = true;
          }
        }
      } else {
        const travelHeading = this.eventPlowHeading + Math.PI;
        const step = this.advanceOnMappedRoads(mapSnapshot, this.eventPlowX, this.eventPlowZ, travelHeading, 16 * dt, false);
        if (step.onRoad) {
          this.eventPlowX = step.x;
          this.eventPlowZ = step.z;
          this.eventPlowHeading = step.heading + Math.PI;
        }
      }
      if (this.eventPlowActive) {
        this.eventPlowSpot.x = this.eventPlowX;
        this.eventPlowSpot.z = this.eventPlowZ;
        this.eventPlowSpot.heading = this.eventPlowHeading;
        plow = this.eventPlowSpot;
      }
    } else {
      this.eventPlowActive = false;
    }
    if (charger || plow) {
      this.effects.updateMatrixWorld();
    }
    const mappedSupercharger = charger
      ? this.effects.worldToLocal(this.tmpSupercharger.set(charger.x, groundAt(charger.x, charger.z), charger.z))
      : null;
    this.activePlowSpot = plow;
    this.activeGroundAt = groundAt;
    this.events.update(event, dt, time, {
      moonPos: this.starmanAnchor.copy(moonDirection).multiplyScalar(145).applyAxisAngle(this.vertical, this.eventHeading),
      starshipOrigin: this.starshipOrigin,
      starlinkZ: -145,
      starlinkScale: DISTANT_SKY_SCALE,
      mappedSupercharger,
      showRoadVehicles: !!plow,
      cybertruckYaw: plow ? Math.PI - plow.heading + this.eventHeading : 0,
      roadPointAt: this.eventRoadPointAt,
    });

    // Coca-Cola & Tesla Convoy strictly on Real Mapped Two-Way Roads (never off-road or clipping!)
    const eastCar = Math.sin(heading);
    const northCar = Math.cos(heading);
    this.convoyTime = Math.max(0, this.convoyTime - dt);
    this.convoyPositions.length = 0;
    const beat = this.audio.getBeatEnergy();
    const hornPulse = this.hornFlashTimer > 0 ? Math.max(0, Math.sin(this.hornFlashTimer * 12) * 0.4 + 0.85) : 0;
    const lightShowBoost = beat * 0.65 + (this.hornFlashTimer > 0 ? 0.85 : 0);
    for (let index = 0; index < this.convoy.length; index++) {
      const entry = this.convoy[index];
      let convoyRoadEnded = false;
      const prevHeading = entry.heading;
      const convoyHalfLen = entry.glbId === 'semi_coca' ? 7.55 : 5.45;
      if (!entry.active) {
        if (this.convoyTime <= 0 || !street || street.oneway || street.widthM < 6.4) {
          entry.root.visible = false;
          continue;
        }
        entry.aheadMeters -= 15 * dt;
        const spawnSlot = entry.aheadMeters > 20 && pointAlongStreet(street, center, heading, entry.aheadMeters);
        const laneOffset = this.oncomingLaneOffset(street.widthM, 0.35);
        if (spawnSlot) {
          const sx = spawnSlot.x + Math.cos(spawnSlot.heading) * laneOffset;
          const sz = spawnSlot.z + Math.sin(spawnSlot.heading) * laneOffset;
          let spawnCrowded = false;
          for (let ti = 0; ti < trafficObstacles.length; ti++) {
            const ob = trafficObstacles[ti];
            if (Math.hypot(ob.x - sx, ob.z - sz) < 24) {
              spawnCrowded = true;
              break;
            }
          }
          if (spawnCrowded) {
            entry.root.visible = false;
            continue;
          }
          entry.worldX = sx;
          entry.worldZ = sz;
          entry.heading = spawnSlot.heading + Math.PI;
          entry.roadWidthM = street.widthM;
          entry.active = true;
        } else {
          entry.root.visible = false;
          continue;
        }
      } else {
        // Maintain >= 28m separation behind preceding convoy Semi AND yield smoothly to ambient traffic
        let stepMeters = 15 * dt;
        if (index > 0 && this.convoy[index - 1].active) {
          const lead = this.convoy[index - 1];
          const sep = Math.hypot(lead.worldX - entry.worldX, lead.worldZ - entry.worldZ);
          if (sep < 28) stepMeters = 0;
          else if (sep < 38) stepMeters *= (sep - 28) / 10;
        }
        const cvTx = Math.sin(entry.heading);
        const cvTz = -Math.cos(entry.heading);
        for (let tIdx = 0; tIdx < trafficObstacles.length && stepMeters > 0; tIdx++) {
          const ob = trafficObstacles[tIdx];
          const dx = ob.x - entry.worldX;
          const dz = ob.z - entry.worldZ;
          const fwd = dx * cvTx + dz * cvTz;
          if (fwd <= 0) continue;
          const lat = Math.abs(dx * -cvTz + dz * cvTx);
          const dirDot = cvTx * ob.tx + cvTz * ob.tz;
          if (dirDot > 0.45 && lat < ob.halfWidth + 1.9 && fwd < convoyHalfLen + ob.halfLength + 18) {
            if (fwd < convoyHalfLen + ob.halfLength + 5.5) {
              stepMeters = 0;
            } else {
              stepMeters = Math.min(stepMeters, Math.max(0, ob.speed * 0.92 * dt));
            }
          } else if (Math.abs(dirDot) <= 0.45 && fwd < convoyHalfLen + ob.halfLength + 10 && lat < ob.halfLength + 3.5) {
            stepMeters = 0;
          }
        }
        if (stepMeters > 0.001) {
          const step = this.advanceOnMappedRoads(mapSnapshot, entry.worldX, entry.worldZ, entry.heading, stepMeters, true);
          if (step.onRoad) {
            entry.worldX = step.x;
            entry.worldZ = step.z;
            entry.heading = step.heading;
            entry.roadWidthM = step.streetWidthM;
          } else {
            convoyRoadEnded = true;
          }
        }
      }

      const maxConvoyShift = Math.max(0.9, entry.roadWidthM * 0.5 - 1.1);
      const safeConvoy = this.enforcePlayerLaneClearance(
        entry.worldX,
        entry.worldZ,
        3.25,
        center,
        heading,
        entry.heading,
        7.4,
        maxConvoyShift
      );
      const dx = safeConvoy.x - center.x;
      const dz = safeConvoy.z - center.z;
      const ahead = dx * eastCar - dz * northCar;
      const dist = Math.hypot(dx, dz);
      if (ahead < -40 || dist > 210 || (convoyRoadEnded && (ahead < -12 || dist > 140))) {
        entry.active = false;
        entry.aheadMeters = entry.baseOffset;
        entry.root.visible = false;
        continue;
      }

      const ty = groundAt(safeConvoy.x, safeConvoy.z) + 0.05;
      entry.root.visible = true;
      entry.root.scale.setScalar(1);
      entry.root.position.set(safeConvoy.x, ty, safeConvoy.z);
      entry.root.rotation.y = -entry.heading;
      if (entry.handle.group.visible) {
        entry.handle.update(dt, time * Math.max(18, frame.speedKmh) * 0.1 + index, false, lightShowBoost, time, hornPulse);
      } else if (entry.trailerNode) {
        const headingDelta = Math.atan2(Math.sin(entry.heading - prevHeading), Math.cos(entry.heading - prevHeading));
        const targetTrailer = THREE.MathUtils.clamp((headingDelta / Math.max(dt, 0.016)) * 0.28, -0.32, 0.32);
        entry.trailerAngle = THREE.MathUtils.damp(entry.trailerAngle, targetTrailer, 5.0, dt);
        entry.trailerNode.rotation.y = entry.trailerAngle;
      }
      const pooledPos = this.convoyPosPool[index];
      pooledPos.x = safeConvoy.x;
      pooledPos.y = ty;
      pooledPos.z = safeConvoy.z;
      pooledPos.heading = entry.heading;
      this.convoyPositions.push(pooledPos);
    }

    // Red-Light Cameo: World-pinned waving Santa-Hat Optimus (never slides alongside the moving sleigh)
    if (frame.speedKmh < 2.0 && this.stoppedSec > 3.2 && street) {
      if (!this.optimusAnchorPos) {
        const optimusSpot = pointAlongStreet(street, center, heading, 11);
        if (optimusSpot) {
          const shoulder = street.widthM * 0.5 + 1.85;
          const ox = optimusSpot.x + Math.cos(optimusSpot.heading) * shoulder;
          const oz = optimusSpot.z + Math.sin(optimusSpot.heading) * shoulder;
          this.optimusAnchorPos = this.tmpOptimusPos.set(ox, groundAt(ox, oz), oz);
          this.optimusAnchorYaw = -optimusSpot.heading + Math.PI - 0.35;
        }
      }
    } else if (frame.speedKmh > 4.5) {
      this.optimusAnchorPos = null;
    }
    if (this.optimusAnchorPos && this.optimusAnchorPos.distanceTo(center) < 30) {
      this.redLightOptimus.group.visible = true;
      this.redLightOptimus.group.scale.setScalar(1.32);
      this.redLightOptimus.group.position.copy(this.optimusAnchorPos);
      this.redLightOptimus.group.rotation.y = this.optimusAnchorYaw;
      this.redLightOptimus.update(time);
    } else {
      this.redLightOptimus.group.visible = false;
    }

    // Red-Light Oncoming Plow cameo strictly on mapped two-way roads
    if (!this.plowActive && this.stoppedSec > 3.8 && this.plowCooldown <= 0 && hasActiveWorld) {
      let startD: number | undefined;
      if (street && !street.oneway) {
        for (let di = 0; di < PLOW_DISTANCES.length; di++) {
          const d = PLOW_DISTANCES[di];
          if (pointAlongStreet(street, center, heading, d)) {
            startD = d;
            break;
          }
        }
      }
      if (street && startD !== undefined) {
        const spawnSpot = pointAlongStreet(street, center, heading, startD);
        if (spawnSpot) {
          const lane = this.oncomingLaneOffset(street.widthM, 0.2);
          this.plowWorldX = spawnSpot.x + Math.cos(spawnSpot.heading) * lane;
          this.plowWorldZ = spawnSpot.z + Math.sin(spawnSpot.heading) * lane;
          this.plowHeading = spawnSpot.heading + Math.PI;
          this.plowHasPose = true;
          this.plowActive = true;
          this.plowProgress = startD;
          this.plowCooldown = 16;
        }
      }
    } else if (this.plowActive && this.plowHasPose) {
      this.plowProgress -= 14 * dt;
      const step = this.advanceOnMappedRoads(mapSnapshot, this.plowWorldX, this.plowWorldZ, this.plowHeading, 14 * dt, false);
      if (step.onRoad) {
        this.plowWorldX = step.x;
        this.plowWorldZ = step.z;
        this.plowHeading = step.heading;
      }
    }

    if (this.plowActive && this.plowHasPose) {
      const safePlow = this.enforcePlayerLaneClearance(
        this.plowWorldX,
        this.plowWorldZ,
        2.9,
        center,
        heading,
        this.plowHeading,
        3.1,
        Math.max(0.9, (street?.widthM ?? 6.0) * 0.5 - 1.1)
      );
      const pdx = safePlow.x - center.x;
      const pdz = safePlow.z - center.z;
      const plowAhead = pdx * eastCar - pdz * northCar;
      const plowDist = Math.hypot(pdx, pdz);
      if (plowAhead < -38 || plowDist > 210) {
        this.plowActive = false;
        this.plowHasPose = false;
        this.redLightPlow.group.visible = false;
      } else {
        const py = groundAt(safePlow.x, safePlow.z) + 0.02;
        this.redLightPlow.group.visible = true;
        this.redLightPlow.group.scale.setScalar(0.84);
        this.redLightPlow.group.position.set(safePlow.x, py, safePlow.z);
        this.redLightPlow.group.rotation.y = -this.plowHeading;
        this.redLightPlow.update(time * 12, time);
        this.emitPlowSpray(safePlow.x, py, safePlow.z, this.plowHeading);
      }
    } else {
      this.redLightPlow.group.visible = false;
    }

    // Update 12-Slot Gift Projectiles + Snowballs + Floating Wish Stars + Chimney Fireworks
    for (const g of this.giftPool) {
      if (!g.active) continue;
      g.t += dt * 0.78;
      if (g.t >= 1) {
        g.active = false;
        g.mesh.visible = false;
        g.onLand?.();
        this.spawnChimneySparks(g.end.x, g.end.y, g.end.z);
        this.giftsDelivered += 1 + g.bonusGifts;
        if (!g.fromPower) {
          const earned = g.awardsPoints ? 10 : 0;
          if (earned > 0) this.awardPoints(earned);
          const t = i18n.t();
          const ptsTag = earned > 0 ? ` (+${earned} ${t.drive.wishStarEarnedToast})` : '';
          const bonusMsg =
            g.bonusKind === 'town_tree'
              ? `${t.townTreeLitToast}${ptsTag}`
              : g.bonusKind === 'snowman'
                ? `${t.snowmanCrownToast}${ptsTag}`
                : earned > 0
                  ? `🎁 +${earned} ${t.drive.wishStarEarnedToast} · ${this.giftsDelivered} ${this.giftsDelivered === 1 ? t.drive.giftSingle : t.drive.giftPlural}!`
                  : `${this.giftsDelivered} ${this.giftsDelivered === 1 ? t.drive.giftDeliveredSingle : t.drive.giftDeliveredPlural}`;
          this.announce(bonusMsg, 3.8);
          if (g.bonusKind) {
            this.audio.playComboFanfare(3);
          } else {
            this.audio.playChimneyPop();
          }
          this.checkMilestoneFireworks();
        } else {
          this.audio.playChimneyPop();
        }
      } else {
        const p = g.t;
        g.mesh.position.lerpVectors(g.start, g.end, p);
        g.mesh.position.y += Math.sin(p * Math.PI) * 9.5;
        g.mesh.rotation.set(time * 5.2, time * 7.1, 0);
      }
    }

    for (const s of this.snowballPool) {
      if (!s.active) continue;
      s.t += dt * (s.speedScale ?? 1.15);
      if (s.t >= 1) {
        s.active = false;
        s.mesh.visible = false;
        s.onLand?.();
        this.snowballsLanded += 1;
        this.spawnChimneySparks(s.end.x, s.end.y, s.end.z);
        if (s.isMega) {
          this.activateRing('#c8f4ff', s.end.x, s.end.y + 0.35, s.end.z, 0, 1.75, 0, 0, 0.8, 0);
          this.activateRing('#ffffff', s.end.x, s.end.y + 0.55, s.end.z, Math.PI * 0.25, 1.25, 0.12, 0, 1.1, 0);
        }
        this.audio.playSnowballSplat();
        if (!s.silentToast) {
          const t = i18n.t();
          this.announce(s.isMega ? `❄️ ${t.drive.snowballMegaHit}` : `❄ ${t.drive.snowballHit}`, 3.0);
        }
        this.checkMilestoneFireworks();
      } else {
        const p = s.t;
        s.mesh.position.lerpVectors(s.start, s.end, p);
        s.mesh.position.y += Math.sin(p * Math.PI) * (s.isMega ? 6.4 : 5.6);
        s.mesh.rotation.x += dt * 12;
      }
    }

    const fwdX = Math.sin(heading), fwdZ = -Math.cos(heading);
    const rightX = Math.cos(heading), rightZ = Math.sin(heading);
    for (let idx = 0; idx < this.wishStars.length; idx++) {
      const star = this.wishStars[idx];
      if (!star.active) {
        star.respawnTimer -= dt;
        if (star.respawnTimer <= 0) {
          star.active = true;
          star.placed = false;
        }
      }
      if (!hasActiveWorld || !star.active) {
        star.mesh.visible = false;
        continue;
      }
      if (star.placed) {
        const dx = star.worldX - center.x;
        const dz = star.worldZ - center.z;
        const ahead = dx * fwdX + dz * fwdZ;
        if (ahead < -14 || Math.hypot(dx, dz) > 165) {
          star.placed = false;
        }
      }
      if (!star.placed) {
        const spawnAhead = 28 + ((star.aheadOffset + idx * 14) % 95);
        let wx = center.x + fwdX * spawnAhead + rightX * star.latOffset;
        let wz = center.z + fwdZ * spawnAhead + rightZ * star.latOffset;
        if (street) {
          const pt = pointAlongStreet(street, center, heading, spawnAhead);
          if (pt) {
            wx = pt.x + Math.cos(pt.heading) * star.latOffset;
            wz = pt.z + Math.sin(pt.heading) * star.latOffset;
          }
        }
        star.worldX = wx;
        star.worldZ = wz;
        star.placed = true;
      }
      star.mesh.visible = true;
      const gy = groundAt(star.worldX, star.worldZ);
      star.mesh.position.set(star.worldX, gy + star.heightOffset + Math.sin(time * 2.8 + idx) * 0.45, star.worldZ);
      const pulse = .9 + .1*Math.sin(time*3.1+idx);
      star.mesh.scale.setScalar(1.82*pulse);
    }

    let chActive = 0;
    for (let i = 0; i < CHIMNEY_SPARK_COUNT; i++) {
      if (this.chimneyLife[i] > 0) {
        this.chimneyLife[i] = Math.max(0, this.chimneyLife[i] - dt * 0.85);
        if (this.chimneyLife[i] > 0) {
          chActive++;
          this.chimneyPos[i * 3] += this.chimneyVel[i * 3] * dt;
          this.chimneyPos[i * 3 + 1] += this.chimneyVel[i * 3 + 1] * dt;
          this.chimneyPos[i * 3 + 2] += this.chimneyVel[i * 3 + 2] * dt;
          this.chimneyVel[i * 3 + 1] -= 6.5 * dt;
        }
      }
    }
    if (chActive > 0 || this.chimneyWasActive) {
      this.chimneyPosAttr.needsUpdate = true;
      this.chimneyLifeAttr.needsUpdate = true;
      this.chimneyWasActive = chActive > 0;
    }
    this.chimneyPts.visible = chActive > 0;

    let burstActive = 0;
    for (let i = 0; i < BURST_COUNT; i++) {
      if (this.burstLife[i] > 0) {
        this.burstLife[i] = Math.max(0, this.burstLife[i] - dt * 0.82);
        if (this.burstLife[i] > 0) {
          burstActive++;
          this.burstPos[i * 3] += this.burstVel[i * 3] * dt;
          this.burstPos[i * 3 + 1] += this.burstVel[i * 3 + 1] * dt;
          this.burstPos[i * 3 + 2] += this.burstVel[i * 3 + 2] * dt;
          this.burstVel[i * 3 + 1] -= 3.8 * dt;
        }
      }
    }
    if (burstActive > 0 || this.burstWasActive) {
      this.burstPosAttr.needsUpdate = true;
      this.burstLifeAttr.needsUpdate = true;
      this.burstWasActive = burstActive > 0;
    }
    this.burstPts.visible = burstActive > 0;

    let plowSprayActive = 0;
    for (let i = 0; i < PLOW_SPRAY_COUNT; i++) {
      if (this.plowSprayLife[i] > 0) {
        this.plowSprayLife[i] = Math.max(0, this.plowSprayLife[i] - dt * 1.35);
        if (this.plowSprayLife[i] > 0) {
          plowSprayActive++;
          this.plowSprayPos[i * 3] += this.plowSprayVel[i * 3] * dt;
          this.plowSprayPos[i * 3 + 1] += this.plowSprayVel[i * 3 + 1] * dt;
          this.plowSprayPos[i * 3 + 2] += this.plowSprayVel[i * 3 + 2] * dt;
          this.plowSprayVel[i * 3 + 1] -= 5.2 * dt;
        }
      }
    }
    if (plowSprayActive > 0 || this.plowSprayWasActive) {
      this.plowSprayPosAttr.needsUpdate = true;
      this.plowSprayLifeAttr.needsUpdate = true;
      this.plowSprayWasActive = plowSprayActive > 0;
    }
    this.plowSprayPts.visible = plowSprayActive > 0;

    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age > 1.55) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const sc = 1 + r.age * 4.4;
      r.mesh.scale.set(sc, sc, sc);
      r.mesh.position.addScaledVector(r.velocity, dt);
      r.mat.opacity = Math.max(0, 1 - r.age / 1.55);
    }

    const enteredTunnel = frame.forceTunnel || street?.tunnel;
    this.tunnelBlend = THREE.MathUtils.lerp(this.tunnelBlend, enteredTunnel ? 1 : 0, 1 - Math.exp(-dt * 3.5));
    const hideTunnel = this.tunnelBlend <= 0.01;
    if (hideTunnel !== this.lastTunnelHidden) {
      this.lastTunnelHidden = hideTunnel;
      this.tunnelCanvas.hidden = hideTunnel;
    }
    if (!hideTunnel) {
      const { width, height } = this.tunnelCanvas;
      this.tunnelContext.clearRect(0, 0, width, height);
      Object.assign(this.tunnelFrame, frame);
      this.tunnelFrame.tunnelBlend = this.tunnelBlend;
      this.tunnel.render(this.tunnelContext, width, height, dt, this.tunnelFrame);
    }

    // Restore any prior prewarm slots before checking next prewarm stage
    if (this.prewarmStage > 0 && this.prewarmStage < 9) {
      if (!this.rings[0].active) {
        this.rings[0].mesh.visible = false;
        this.rings[0].mesh.scale.setScalar(1);
      }
      if (!this.giftPool[0].active) {
        this.giftPool[0].mesh.visible = false;
        this.giftPool[0].mesh.scale.setScalar(1);
      }
      if (!this.snowballPool[0].active) {
        this.snowballPool[0].mesh.visible = false;
        this.snowballPool[0].mesh.scale.setScalar(1);
      }
      if (!this.optimusAnchorPos) {
        this.redLightOptimus.group.visible = false;
        this.redLightOptimus.group.scale.setScalar(1.32);
      }
      if (!this.plowActive) {
        this.redLightPlow.group.visible = false;
        this.redLightPlow.group.scale.setScalar(0.84);
      }
      if (!this.convoy[0].active) {
        this.convoy[0].root.visible = false;
        this.convoy[0].root.scale.setScalar(1);
      }
      if (!this.convoy[1].active) {
        this.convoy[1].root.visible = false;
        this.convoy[1].root.scale.setScalar(1);
      }
    }
    if (this.prewarmStage < 8) {
      const stage = this.prewarmStage++;
      if (stage === 0) {
        this.chimneyPts.visible = true;
        this.burstPts.visible = true;
        this.plowSprayPts.visible = true;
      } else if (stage === 1 && !this.rings[0].active) {
        this.rings[0].mesh.visible = true;
        this.rings[0].mesh.scale.setScalar(0.00001);
        this.rings[0].mesh.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      } else if (stage === 2 && !this.giftPool[0].active) {
        this.giftPool[0].mesh.visible = true;
        this.giftPool[0].mesh.scale.setScalar(0.00001);
        this.giftPool[0].mesh.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      } else if (stage === 3 && !this.snowballPool[0].active) {
        this.snowballPool[0].mesh.visible = true;
        this.snowballPool[0].mesh.scale.setScalar(0.00001);
        this.snowballPool[0].mesh.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      } else if (stage === 4 && !this.redLightOptimus.group.visible) {
        this.redLightOptimus.group.visible = true;
        this.redLightOptimus.group.scale.setScalar(0.00001);
        this.redLightOptimus.group.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      } else if (stage === 5 && !this.redLightPlow.group.visible) {
        this.redLightPlow.group.visible = true;
        this.redLightPlow.group.scale.setScalar(0.00001);
        this.redLightPlow.group.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      } else if (stage === 6 && !this.convoy[0].active) {
        this.convoy[0].root.visible = true;
        this.convoy[0].root.scale.setScalar(0.00001);
        this.convoy[0].root.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      } else if (stage === 7 && !this.convoy[1].active) {
        this.convoy[1].root.visible = true;
        this.convoy[1].root.scale.setScalar(0.00001);
        this.convoy[1].root.position.set(center.x + fwdX * 12, center.y - 5, center.z + fwdZ * 12);
      }
    } else if (this.prewarmStage === 8) {
      this.prewarmStage = 9;
    }

    return env;
  }

  dispose(): void {
    this.wishLight.map?.dispose();
    this.wishLight.dispose();
    for (const star of this.wishStars) this.scene.remove(star.mesh);
    this.ringGeo.dispose();
    this.timeline.dispose();
    this.livingWorld.dispose();
    this.sky.dispose();
    this.skyCinema.dispose();
    this.gigaCinema.dispose();
    this.chimneyPts.geometry.dispose();
    this.chimneyMat.dispose();
    this.burstPts.geometry.dispose();
    this.burstMat.dispose();
    this.plowSprayPts.geometry.dispose();
    this.plowSprayMat.dispose();
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.rings.length = 0;
    this.audio.dispose();
  }
}
