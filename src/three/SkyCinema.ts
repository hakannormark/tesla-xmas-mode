import * as THREE from 'three';
import { trackEvent } from '../core/analytics';
import type { HolidayThemeId } from '../core/environment';
import { i18n } from '../core/i18n';
import {
  getSkyCinemaLibrary,
  resolveSkyCinemaUrl,
  SKY_CINEMA_TEST_CLIPS,
  type SkyCinemaClip,
} from '../core/skyCinemaClips';

export type SkyCinemaMode = 'skyvault' | 'aurora' | 'oblique' | 'classic';
export type SkyCinemaSurface = 'sky' | 'giga' | 'both';

export const SKY_CINEMA_SURFACES: ReadonlyArray<{
  id: SkyCinemaSurface;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
}> = [
  { id: 'sky', label: 'Himmel', labelEn: 'Sky', shortLabel: '🌌 Himmel', shortLabelEn: '🌌 Sky' },
  { id: 'giga', label: 'Giga-fasad', labelEn: 'Giga Facade', shortLabel: '🏢 Giga-fasad', shortLabelEn: '🏢 Giga Facade' },
  { id: 'both', label: 'Båda', labelEn: 'Both', shortLabel: '✨ Båda', shortLabelEn: '✨ Both' },
];

// Beyond the 655 m outer ridge, inside the 730 m skydome. Keep depth
// fixed even while crossfading modes so the film never moves through terrain.
const VAULT_RADIUS = 700;

export interface SkyCinemaModeSpec {
  id: SkyCinemaMode;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
  description: string;
  descriptionEn: string;
  elevation: number;
  azimuth: number;
  roll: number;
  heightRad: number;
  widthRad: number;
  domeWrap: number;
  edgeSoftness: number;
  ovalMix: number;
  frameStrength: number;
  minAlpha: number;
  maxAlpha: number;
  vibrance: number;
  veilOpacity: number;
  captionOpacity: number;
}

export const SKY_CINEMA_MODES: readonly SkyCinemaModeSpec[] = [
  {
    id: 'skyvault',
    label: 'Himlavalv',
    labelEn: 'Sky Vault',
    shortLabel: 'Himlavalv',
    shortLabelEn: 'Sky Vault',
    description: 'Stor duk som fyller himlen ned bakom bergen, lätt vinklad',
    descriptionEn: 'Wide canvas spanning across the sky behind the mountains',
    elevation: 0.294,
    azimuth: 0.05,
    roll: -0.035,
    heightRad: 0.36,
    widthRad: 0.64,
    domeWrap: 1.0,
    edgeSoftness: 0.88,
    ovalMix: 0.22,
    frameStrength: 0.04,
    minAlpha: 0.26,
    maxAlpha: 0.96,
    vibrance: 1.1,
    veilOpacity: 0.44,
    captionOpacity: 0.0,
  },
  {
    id: 'aurora',
    label: 'Norrsken',
    labelEn: 'Aurora',
    shortLabel: 'Norrsken',
    shortLabelEn: 'Aurora',
    description: 'Tydlig, stor norrskensbio rakt fram ned mot horisonten',
    descriptionEn: 'Vivid wide northern lights cinema straight ahead',
    elevation: 0.29,
    azimuth: 0.0,
    roll: 0.0,
    heightRad: 0.35,
    widthRad: 0.622,
    domeWrap: 0.98,
    edgeSoftness: 0.76,
    ovalMix: 0.16,
    frameStrength: 0.07,
    minAlpha: 0.3,
    maxAlpha: 0.96,
    vibrance: 1.14,
    veilOpacity: 0.5,
    captionOpacity: 0.0,
  },
  {
    id: 'oblique',
    label: 'Sned sky',
    labelEn: 'Angled Sky',
    shortLabel: 'Sned sky',
    shortLabelEn: 'Angled',
    description: 'Stor duk åt sidan och snett krökt över himlavalvet',
    descriptionEn: 'Off-center curved projection angled across the sky',
    elevation: 0.295,
    azimuth: -0.14,
    roll: 0.095,
    heightRad: 0.345,
    widthRad: 0.614,
    domeWrap: 1.12,
    edgeSoftness: 0.96,
    ovalMix: 0.38,
    frameStrength: 0.04,
    minAlpha: 0.24,
    maxAlpha: 0.95,
    vibrance: 1.1,
    veilOpacity: 0.4,
    captionOpacity: 0.0,
  },
  {
    id: 'classic',
    label: 'Klassisk ram',
    labelEn: 'Classic Frame',
    shortLabel: 'Ram',
    shortLabelEn: 'Frame',
    description: 'Himmelsprojektion med tydlig norrskensram',
    descriptionEn: 'Sky projection with aurora border and caption',
    elevation: 0.365,
    azimuth: 0.0,
    roll: 0.012,
    heightRad: 0.235,
    widthRad: 0.418,
    domeWrap: 0.22,
    edgeSoftness: 0.22,
    ovalMix: 0.0,
    frameStrength: 0.72,
    minAlpha: 0.5,
    maxAlpha: 0.96,
    vibrance: 0.96,
    veilOpacity: 0.4,
    captionOpacity: 1.0,
  },
];

const MODE_STORAGE_KEY = 'tesla-xmas-cinema-mode';

function getModeSpec(mode: SkyCinemaMode): SkyCinemaModeSpec {
  return SKY_CINEMA_MODES.find((m) => m.id === mode) ?? SKY_CINEMA_MODES[0];
}

export function normalizeSkyCinemaMode(raw: string | null | undefined): SkyCinemaMode | null {
  if (raw === 'skyvault' || raw === 'aurora' || raw === 'oblique' || raw === 'classic') {
    return raw;
  }
  if (raw === 'celestial') return 'skyvault';
  if (raw === 'mist') return 'oblique';
  return null;
}

function loadSavedMode(): SkyCinemaMode {
  try {
    const normalized = normalizeSkyCinemaMode(localStorage.getItem(MODE_STORAGE_KEY));
    if (normalized) return normalized;
  } catch {
    // Ignore storage errors
  }
  return 'skyvault';
}

type CinemaState = 'idle' | 'entering' | 'playing' | 'relocating' | 'exiting';

const SKY_PATCH_VERT = /* glsl */ `
  uniform float uRadius;
  uniform float uElevation;
  uniform float uAzimuth;
  uniform float uRoll;
  uniform vec2 uAngularSize;
  uniform float uDomeWrap;
  varying vec2 vUv;
  varying float vOpenSky;

  void main() {
    vUv = uv;
    vec2 ang = position.xy * uAngularSize;
    float cr = cos(uRoll);
    float sr = sin(uRoll);
    vec2 rotAng = vec2(ang.x * cr - ang.y * sr, ang.x * sr + ang.y * cr);
    float az = uAzimuth + rotAng.x;
    float el = uElevation + rotAng.y;

    float cosEl = cos(el);
    vec3 spherePos = vec3(sin(az) * cosEl, sin(el), -cos(az) * cosEl) * uRadius;

    vec3 centerDir = vec3(
      sin(uAzimuth) * cos(uElevation),
      sin(uElevation),
      -cos(uAzimuth) * cos(uElevation)
    );
    vec3 rightDir = normalize(vec3(cos(uAzimuth), 0.0, sin(uAzimuth)));
    vec3 upDir = normalize(cross(rightDir, centerDir));
    vec3 planePos = centerDir * uRadius + rightDir * (rotAng.x * uRadius) + upDir * (rotAng.y * uRadius);

    vec3 finalPos = mix(planePos, spherePos, uDomeWrap);
    // The highest painted ridges in dal.webp reach a direction Y of .20.
    // Fade above that band as well as respecting the actual terrain depth.
    vec3 ray = (modelMatrix * vec4(finalPos, 1.0)).xyz - cameraPosition;
    vOpenSky = smoothstep(.20, .248, normalize(ray).y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(finalPos, 1.0);
  }
`;

const SCREEN_FRAG = /* glsl */ `
  uniform sampler2D uVideo;
  uniform float uTime;
  uniform float uReveal;
  uniform float uDaylight;
  uniform float uThemeMode;
  uniform float uHasVideo;
  uniform float uDomeWrap;
  uniform float uEdgeSoftness;
  uniform float uOvalMix;
  uniform float uFrameStrength;
  uniform float uMinAlpha;
  uniform float uMaxAlpha;
  uniform float uVibrance;
  varying vec2 vUv;
  varying float vOpenSky;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float wispA = vNoise(vec2(vUv.x * 5.2 + uTime * 0.12, vUv.y * 4.4 - uTime * 0.08));
    float wispB = vNoise(vec2(vUv.x * 10.5 - uTime * 0.18, vUv.y * 9.0 + uTime * 0.14));
    float auroraWisp = (wispA * 0.65 + wispB * 0.35) - 0.5;

    float skyBlend = smoothstep(0.5, 1.0, uDomeWrap);
    vec2 boxCenter = vec2(0.0, -0.045 * skyBlend);
    vec2 boxHalf = vec2(0.455, mix(0.445, 0.50, skyBlend));
    float boxDist = sdRoundedBox(centered - boxCenter, boxHalf, 0.045);
    float ovalDist = length(centered * vec2(2.08, 2.12)) * 0.48 - 0.415;
    float shapeDist = mix(boxDist, ovalDist, clamp(uOvalMix, 0.0, 1.0));
    shapeDist += auroraWisp * (0.015 + 0.052 * uEdgeSoftness);

    float softNorm = clamp(uEdgeSoftness, 0.0, 1.35) / 1.35;
    float featherIn = mix(-0.045, -0.175, softNorm);
    float featherOut = mix(0.025, 0.055, softNorm);
    float innerMask = 1.0 - smoothstep(featherIn, featherOut, shapeDist);

    float rimBand = exp(-pow(shapeDist / 0.036, 2.0)) * uFrameStrength;
    float outerHalo = exp(-max(0.0, shapeDist) * 14.0) * (0.24 + 0.34 * uFrameStrength);

    // Curtain reveal sweep from center outward
    float curtainDist = abs(centered.y) * 1.15 + abs(centered.x) * 0.25;
    float curtainWave = smoothstep(curtainDist - 0.14, curtainDist + 0.02, uReveal * 1.18);
    float revealCrest = exp(-pow((curtainDist - uReveal * 1.08) * 9.0, 2.0)) * step(0.02, uReveal) * (1.0 - smoothstep(0.88, 1.0, uReveal));

    vec3 emerald = uThemeMode > 1.5 ? vec3(0.15, 0.92, 1.0) : vec3(0.14, 0.96, 0.68);
    vec3 cyan = vec3(0.24, 0.84, 1.0);
    vec3 violet = uThemeMode > 1.5 ? vec3(1.0, 0.28, 0.78) : vec3(0.62, 0.40, 1.0);

    float flow = 0.5 + 0.5 * sin(vUv.x * 6.28318 * 1.5 - uTime * 0.9 + vUv.y * 2.2);
    vec3 auroraRim = mix(mix(emerald, cyan, flow), violet, 0.35 + 0.35 * cos(vUv.y * 5.0 + uTime * 0.7));

    vec3 videoCol = vec3(0.04, 0.09, 0.18);
    if (uHasVideo > 0.5) {
      videoCol = texture2D(uVideo, vUv).rgb;
    }

    // Subtle holographic scanline shimmer (2%) + clear vibrant sky projection
    float scan = 0.98 + 0.02 * sin(vUv.y * 240.0 + uTime * 3.0);
    videoCol = min(pow(max(videoCol, vec3(0.0)), vec3(0.95)) * uVibrance * scan, vec3(1.05));

    float luma = dot(videoCol, vec3(0.299, 0.587, 0.114));
    float contentAlpha = mix(uMinAlpha, uMaxAlpha, smoothstep(0.04, 0.34, luma));

    // Gentle aurora tint blending along outer feathered margin so edges melt into sky
    float edgeTintMix = smoothstep(featherIn * 0.85, featherOut, shapeDist);
    vec3 screenCol = mix(videoCol, auroraRim * 0.95, edgeTintMix * (0.34 + 0.24 * uFrameStrength));
    screenCol += auroraRim * rimBand * (0.72 + 0.22 * sin(uTime * 1.8 + vUv.x * 7.0));
    screenCol += auroraRim * outerHalo * 0.36;
    screenCol += mix(emerald, vec3(1.0, 0.88, 0.54), 0.45) * revealCrest * 0.95;

    float dayFade = mix(1.0, 0.78, uDaylight);
    float alpha = (innerMask * contentAlpha + rimBand * 0.65 + outerHalo * 0.26) * curtainWave * uReveal * dayFade;
    alpha = clamp(alpha, 0.0, 0.98);
    alpha *= vOpenSky;
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(screenCol, alpha);
  }
`;

const VEIL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  uniform float uDaylight;
  uniform float uThemeMode;
  uniform float uVeilOpacity;
  varying vec2 vUv;
  varying float vOpenSky;

  void main() {
    vec2 p = vUv - 0.5;
    float radialX = exp(-pow(p.x / 0.34, 2.0));
    float vertical = smoothstep(-0.49, -0.05, p.y) * exp(-max(0.0, p.y - 0.04) * 4.4);
    float curtains =
      0.55 +
      0.28 * sin(vUv.x * 22.0 + uTime * 0.9 + sin(vUv.y * 5.0)) +
      0.17 * cos(vUv.x * 38.0 - uTime * 1.3);
    float shimmer = 0.72 + 0.28 * sin(vUv.y * 9.0 - uTime * 1.6 + vUv.x * 4.0);

    vec3 emerald = uThemeMode > 1.5 ? vec3(0.12, 0.90, 1.0) : vec3(0.10, 0.95, 0.64);
    vec3 cyan = vec3(0.22, 0.80, 1.0);
    vec3 violet = uThemeMode > 1.5 ? vec3(0.95, 0.24, 0.76) : vec3(0.56, 0.34, 0.98);

    float mixT = clamp(vUv.y * 1.1 + 0.18 * sin(vUv.x * 5.0 + uTime * 0.4), 0.0, 1.0);
    vec3 col = mix(emerald, cyan, smoothstep(0.15, 0.62, mixT));
    col = mix(col, violet, smoothstep(0.55, 0.95, mixT));

    float nightVis = mix(1.0, 0.42, uDaylight);
    float alpha = radialX * vertical * curtains * shimmer * uVeilOpacity * uReveal * nightVis;
    alpha *= vOpenSky;
    if (alpha < 0.003) discard;

    gl_FragColor = vec4(col * 1.12, alpha);
  }
`;

export class SkyCinema {
  readonly group = new THREE.Group();

  private video: HTMLVideoElement;
  private readonly frameCanvas: HTMLCanvasElement;
  private readonly frameCtx: CanvasRenderingContext2D;
  private readonly probeCanvas: HTMLCanvasElement;
  private readonly probeCtx: CanvasRenderingContext2D | null;
  private readonly videoTex: THREE.CanvasTexture;
  private directVideoTex: THREE.VideoTexture | null = null;
  private readonly screenMat: THREE.ShaderMaterial;
  private readonly veilMat: THREE.ShaderMaterial;
  private readonly veilMesh: THREE.Mesh;
  private readonly screenMesh: THREE.Mesh;
  private readonly captionCanvas: HTMLCanvasElement;
  private readonly captionCtx: CanvasRenderingContext2D;
  private readonly captionTex: THREE.CanvasTexture;
  private readonly captionMat: THREE.MeshBasicMaterial;
  private readonly captionMesh: THREE.Mesh;

  private state: CinemaState = 'idle';
  private reveal = 0;
  private activeIndex = 0;
  private currentClip: SkyCinemaClip | null = null;
  private currentTotal = SKY_CINEMA_TEST_CLIPS.length;
  private hasPlaced = false;
  private cinemaHeading = 0;
  private offScreenSec = 0;
  private hasVideoFrame = false;
  private hasNonBlackFrame = false;
  private hasEverDecodedVideo = false;
  private decoderKicked = false;
  private lastProbeMs = 0;
  private lastDrawnVideoTime = -1;
  private lastFrameDrawMs = 0;
  private playStartMs = 0;
  private onFirstFrame?: () => void;
  private rvfcActive = false;
  private playToken = 0;
  private hasRequestedPlayback = false;
  private skyVisible = true;

  private mode: SkyCinemaMode = loadSavedMode();
  private curElevation: number;
  private curAzimuth: number;
  private curRoll: number;
  private curHeightRad: number;
  private curWidthRad: number;
  private curDomeWrap: number;
  private curEdgeSoftness: number;
  private curOvalMix: number;
  private curFrameStrength: number;
  private curMinAlpha: number;
  private curMaxAlpha: number;
  private curVibrance: number;
  private curVeilOpacity: number;
  private curCaptionOpacity: number;

  constructor() {
    this.group.name = 'Elonverse Sky Cinema';
    this.group.visible = false;

    const initial = getModeSpec(this.mode);
    this.curElevation = initial.elevation;
    this.curAzimuth = initial.azimuth;
    this.curRoll = initial.roll;
    this.curHeightRad = initial.heightRad;
    this.curWidthRad = initial.widthRad;
    this.curDomeWrap = initial.domeWrap;
    this.curEdgeSoftness = initial.edgeSoftness;
    this.curOvalMix = initial.ovalMix;
    this.curFrameStrength = initial.frameStrength;
    this.curMinAlpha = initial.minAlpha;
    this.curMaxAlpha = initial.maxAlpha;
    this.curVibrance = initial.vibrance;
    this.curVeilOpacity = initial.veilOpacity;
    this.curCaptionOpacity = initial.captionOpacity;

    this.video = this.createVideoElement();

    this.frameCanvas = document.createElement('canvas');
    this.frameCanvas.width = 640;
    this.frameCanvas.height = 360;
    this.frameCtx = this.frameCanvas.getContext('2d')!;
    this.frameCtx.fillStyle = '#081224';
    this.frameCtx.fillRect(0, 0, 640, 360);

    this.probeCanvas = document.createElement('canvas');
    this.probeCanvas.width = 4;
    this.probeCanvas.height = 4;
    this.probeCtx = this.probeCanvas.getContext('2d', { willReadFrequently: true });

    this.videoTex = new THREE.CanvasTexture(this.frameCanvas);
    this.videoTex.colorSpace = THREE.SRGBColorSpace;
    this.videoTex.minFilter = THREE.LinearFilter;
    this.videoTex.magFilter = THREE.LinearFilter;
    this.videoTex.generateMipmaps = false;

    // Layer 2: Rising aurora projection veil curved behind the sky-vault patch
    const veilGeo = new THREE.PlaneGeometry(1, 1, 32, 16);
    this.veilMat = new THREE.ShaderMaterial({
      vertexShader: SKY_PATCH_VERT,
      fragmentShader: VEIL_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uDaylight: { value: 0 },
        uThemeMode: { value: 0 },
        uRadius: { value: VAULT_RADIUS + 12 },
        uElevation: { value: this.curElevation - 0.025 },
        uAzimuth: { value: this.curAzimuth },
        uRoll: { value: this.curRoll * 0.7 },
        uAngularSize: { value: new THREE.Vector2(this.curWidthRad * 1.75, this.curHeightRad * 1.85) },
        uDomeWrap: { value: this.curDomeWrap },
        uVeilOpacity: { value: this.curVeilOpacity },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      side: THREE.FrontSide,
    });
    this.veilMesh = new THREE.Mesh(veilGeo, this.veilMat);
    this.veilMesh.frustumCulled = false;

    // Layer 1: Curved spherical sky-vault cinema patch
    const screenGeo = new THREE.PlaneGeometry(1, 1, 48, 24);
    this.screenMat = new THREE.ShaderMaterial({
      vertexShader: SKY_PATCH_VERT,
      fragmentShader: SCREEN_FRAG,
      uniforms: {
        uVideo: { value: this.videoTex },
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uDaylight: { value: 0 },
        uThemeMode: { value: 0 },
        uHasVideo: { value: 0 },
        uRadius: { value: VAULT_RADIUS },
        uElevation: { value: this.curElevation },
        uAzimuth: { value: this.curAzimuth },
        uRoll: { value: this.curRoll },
        uAngularSize: { value: new THREE.Vector2(this.curWidthRad, this.curHeightRad) },
        uDomeWrap: { value: this.curDomeWrap },
        uEdgeSoftness: { value: this.curEdgeSoftness },
        uOvalMix: { value: this.curOvalMix },
        uFrameStrength: { value: this.curFrameStrength },
        uMinAlpha: { value: this.curMinAlpha },
        uMaxAlpha: { value: this.curMaxAlpha },
        uVibrance: { value: this.curVibrance },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.FrontSide,
    });
    this.screenMesh = new THREE.Mesh(screenGeo, this.screenMat);
    this.screenMesh.frustumCulled = false;

    this.bindVideoListeners(this.video);
    this.armVideoFrameCallback();

    // Layer 3: Floating caption plate (shown in 'classic' framed mode)
    this.captionCanvas = document.createElement('canvas');
    this.captionCanvas.width = 1024;
    this.captionCanvas.height = 128;
    this.captionCtx = this.captionCanvas.getContext('2d')!;
    this.captionTex = new THREE.CanvasTexture(this.captionCanvas);
    this.captionTex.colorSpace = THREE.SRGBColorSpace;
    this.captionMat = new THREE.MeshBasicMaterial({
      map: this.captionTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.captionMesh = new THREE.Mesh(new THREE.PlaneGeometry(48, 6.0), this.captionMat);
    // Transparent ridges begin at -5. Draw the full projection first,
    // with depth testing against opaque vehicles and buildings still enabled.
    this.veilMesh.renderOrder = -8;
    this.screenMesh.renderOrder = -7;
    this.captionMesh.renderOrder = -6;
    this.captionMesh.scale.setScalar(VAULT_RADIUS / 155);
    this.captionMesh.frustumCulled = false;
    this.captionMesh.visible = this.curCaptionOpacity > 0.02;

    this.group.add(this.veilMesh, this.screenMesh, this.captionMesh);
    i18n.onChange(() => {
      if (this.isActive() && this.currentClip) {
        this.drawCaption(this.currentClip, this.activeIndex, this.currentTotal);
      }
    });
  }

  getMode(): SkyCinemaMode {
    return this.mode;
  }

  setMode(mode: SkyCinemaMode): void {
    this.mode = mode;
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
    if (!this.hasPlaced) {
      this.snapToModeSpec(getModeSpec(mode));
    }
  }

  cycleMode(): SkyCinemaMode {
    const idx = SKY_CINEMA_MODES.findIndex((m) => m.id === this.mode);
    const next = SKY_CINEMA_MODES[(idx + 1) % SKY_CINEMA_MODES.length].id;
    this.setMode(next);
    return next;
  }

  private snapToModeSpec(spec: SkyCinemaModeSpec): void {
    this.curElevation = spec.elevation;
    this.curAzimuth = spec.azimuth;
    this.curRoll = spec.roll;
    this.curHeightRad = spec.heightRad;
    this.curWidthRad = spec.widthRad;
    this.curDomeWrap = spec.domeWrap;
    this.curEdgeSoftness = spec.edgeSoftness;
    this.curOvalMix = spec.ovalMix;
    this.curFrameStrength = spec.frameStrength;
    this.curMinAlpha = spec.minAlpha;
    this.curMaxAlpha = spec.maxAlpha;
    this.curVibrance = spec.vibrance;
    this.curVeilOpacity = spec.veilOpacity;
    this.curCaptionOpacity = spec.captionOpacity;
  }

  private dampModeParams(dt: number, spec: SkyCinemaModeSpec): void {
    const k = 4.2;
    this.curElevation = THREE.MathUtils.damp(this.curElevation, spec.elevation, k, dt);
    this.curAzimuth = THREE.MathUtils.damp(this.curAzimuth, spec.azimuth, k, dt);
    this.curRoll = THREE.MathUtils.damp(this.curRoll, spec.roll, k, dt);
    this.curHeightRad = THREE.MathUtils.damp(this.curHeightRad, spec.heightRad, k, dt);
    this.curWidthRad = THREE.MathUtils.damp(this.curWidthRad, spec.widthRad, k, dt);
    this.curDomeWrap = THREE.MathUtils.damp(this.curDomeWrap, spec.domeWrap, k, dt);
    this.curEdgeSoftness = THREE.MathUtils.damp(this.curEdgeSoftness, spec.edgeSoftness, k, dt);
    this.curOvalMix = THREE.MathUtils.damp(this.curOvalMix, spec.ovalMix, k, dt);
    this.curFrameStrength = THREE.MathUtils.damp(this.curFrameStrength, spec.frameStrength, k, dt);
    this.curMinAlpha = THREE.MathUtils.damp(this.curMinAlpha, spec.minAlpha, k, dt);
    this.curMaxAlpha = THREE.MathUtils.damp(this.curMaxAlpha, spec.maxAlpha, k, dt);
    this.curVibrance = THREE.MathUtils.damp(this.curVibrance, spec.vibrance, k, dt);
    this.curVeilOpacity = THREE.MathUtils.damp(this.curVeilOpacity, spec.veilOpacity, k, dt);
    this.curCaptionOpacity = THREE.MathUtils.damp(this.curCaptionOpacity, spec.captionOpacity, k, dt);
  }

  private drawCaption(clip: SkyCinemaClip, index: number, total: number): void {
    const w = this.captionCanvas.width;
    const h = this.captionCanvas.height;
    const ctx = this.captionCtx;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(6, 16, 36, 0.10)');
    grad.addColorStop(0.18, 'rgba(8, 22, 48, 0.84)');
    grad.addColorStop(0.82, 'rgba(8, 22, 48, 0.84)');
    grad.addColorStop(1, 'rgba(6, 16, 36, 0.10)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(16, 10, w - 32, h - 20, 26);
    ctx.fill();

    ctx.strokeStyle = 'rgba(104, 240, 200, 0.58)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const isEn = i18n.getLocale() === 'en';
    const modeTag = isEn ? 'SKY CINEMA' : 'RYMDBIO';
    const captionTitle = isEn ? clip.title : (clip.titleSv ?? clip.title);

    ctx.fillStyle = '#7fffe0';
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText(
      `★ ELONVERSE · ${modeTag} (${index + 1}/${total}) · ${clip.source} ${clip.year}`,
      w * 0.5,
      38,
      w - 84
    );

    ctx.fillStyle = '#fff9ec';
    ctx.font = '700 32px "Cinzel", Georgia, serif';
    ctx.fillText(`“${captionTitle}”`, w * 0.5, 84, w - 76);

    this.captionTex.needsUpdate = true;
  }

  async playClip(index: number, opts?: { allowMutedFallback?: boolean; forceMuted?: boolean }): Promise<void> {
    const lib = getSkyCinemaLibrary();
    const total = lib.length;
    if (total === 0) return;

    const safeIdx = ((index % total) + total) % total;
    const clip = lib[safeIdx];
    await this.playClipObject(clip, safeIdx, total, opts);
  }

  private hasDecodedVideoFrame(): boolean {
    return this.video.readyState >= 2 && this.video.videoWidth > 0 && this.video.videoHeight > 0;
  }

  private createVideoElement(emphasized = false): HTMLVideoElement {
    const v = document.createElement('video');
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.tabIndex = -1;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    v.loop = false;
    v.muted = false;
    v.volume = 0.9;
    this.applyVideoElementLayout(v, emphasized);
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(v);
    }
    return v;
  }

  private bindVideoListeners(v: HTMLVideoElement): void {
    const markVideoReady = () => {
      if (v === this.video) this.blitVideoFrame(false);
    };
    v.addEventListener('loadedmetadata', markVideoReady);
    v.addEventListener('loadeddata', () => {
      if (v === this.video) this.blitVideoFrame(true);
    });
    v.addEventListener('canplay', () => {
      if (v === this.video) this.blitVideoFrame(true);
    });
    v.addEventListener('playing', () => {
      if (v === this.video) {
        this.armVideoFrameCallback();
        this.blitVideoFrame(true);
      }
    });
    v.addEventListener('timeupdate', markVideoReady);
    v.addEventListener('seeked', () => {
      if (v === this.video) this.blitVideoFrame(true);
    });
    v.addEventListener('resize', () => {
      if (v === this.video) this.blitVideoFrame(true);
    });
    v.addEventListener('error', () => {
      if (v !== this.video) return;
      this.hasVideoFrame = false;
      this.screenMat.uniforms.uHasVideo.value = 0;
      if (this.state === 'entering' || this.state === 'playing' || this.state === 'relocating') {
        this.state = 'exiting';
      }
    });
    v.addEventListener('ended', () => {
      if (v === this.video && (this.state === 'entering' || this.state === 'playing' || this.state === 'relocating')) {
        this.state = 'exiting';
      }
    });
  }

  private applyVideoElementLayout(v: HTMLVideoElement, emphasized: boolean): void {
    const s = v.style;
    s.position = 'fixed';
    s.pointerEvents = 'none';
    s.left = 'auto';
    s.bottom = 'auto';
    s.top = '0';
    s.right = '0';
    s.width = emphasized ? '128px' : '96px';
    s.height = emphasized ? '72px' : '54px';
    s.opacity = emphasized ? '0.06' : '0.04';
    s.zIndex = '1';
  }

  private waitForVideoFrameReady(v: HTMLVideoElement, timeoutMs = 1500): Promise<void> {
    if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        v.removeEventListener('loadeddata', onReady);
        v.removeEventListener('canplay', onReady);
        v.removeEventListener('error', finish);
        resolve();
      };
      const onReady = () => {
        if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          finish();
        }
      };
      const timer = setTimeout(finish, timeoutMs);
      v.addEventListener('loadeddata', onReady);
      v.addEventListener('canplay', onReady);
      v.addEventListener('error', finish);
    });
  }

  private checkCanvasHasVideoPixels(): boolean {
    if (!this.probeCtx) return true;
    const now = performance.now();
    if (now - this.lastProbeMs < 240) return false;
    this.lastProbeMs = now;
    try {
      this.probeCtx.drawImage(this.frameCanvas, 0, 0, 4, 4);
      const data = this.probeCtx.getImageData(0, 0, 4, 4).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 18 || data[i + 1] > 24 || data[i + 2] > 44) return true;
      }
    } catch {
      return true;
    }
    return false;
  }

  private async recoverFirstFrameWithFreshElement(token: number): Promise<void> {
    if (!this.currentClip || token !== this.playToken) return;
    const url = resolveSkyCinemaUrl(this.currentClip.file);
    const oldVideo = this.video;
    const resumeTime = Number.isFinite(oldVideo.currentTime) ? oldVideo.currentTime : 0;
    const wasMuted = oldVideo.muted;
    const vol = oldVideo.volume;

    oldVideo.pause();
    oldVideo.removeAttribute('src');
    oldVideo.load();
    oldVideo.remove();

    const fresh = this.createVideoElement(true);
    fresh.muted = wasMuted;
    fresh.volume = vol;
    this.video = fresh;
    this.rvfcActive = false;
    this.bindVideoListeners(fresh);

    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    if (token !== this.playToken || this.video !== fresh) return;

    fresh.src = url;
    fresh.load();
    await this.waitForVideoFrameReady(fresh, 1500);
    if (token !== this.playToken || this.video !== fresh) return;

    if (resumeTime > 0.1) {
      try {
        const dur = Number.isFinite(fresh.duration) && fresh.duration > 1 ? fresh.duration : 10;
        fresh.currentTime = Math.min(resumeTime, Math.max(0, dur - 1));
      } catch {
        // Ignore seek errors during recovery
      }
    }
    try {
      await fresh.play();
    } catch {
      fresh.muted = true;
      try {
        await fresh.play();
      } catch {
        // Keep best effort
      }
    }
    if (token !== this.playToken || this.video !== fresh) return;
    this.armVideoFrameCallback();
    this.blitVideoFrame(true);
  }

  private armVideoFrameCallback(): void {
    if (this.rvfcActive || !('requestVideoFrameCallback' in this.video)) return;
    const token = this.playToken;
    const source = this.video;
    this.rvfcActive = true;
    (this.video as HTMLVideoElement & {
      requestVideoFrameCallback: (cb: () => void) => number;
    }).requestVideoFrameCallback(() => {
      if (token !== this.playToken || source !== this.video) return;
      this.rvfcActive = false;
      if (!this.hasNonBlackFrame || !this.hasVideoFrame || this.video.currentTime !== this.lastDrawnVideoTime) {
        this.blitVideoFrame(true);
      }
      if (!this.video.paused && !this.video.ended && this.isActive()) {
        this.armVideoFrameCallback();
      }
    });
  }

  private blitVideoFrame(force = false): boolean {
    if (!this.hasDecodedVideoFrame()) return false;
    const now = performance.now();
    const curTime = this.video.currentTime;
    if (!force) {
      if (this.hasNonBlackFrame) {
        if (curTime === this.lastDrawnVideoTime) return true;
        if (now - this.lastFrameDrawMs < 30) return true;
      } else if (now - this.lastFrameDrawMs < 120) {
        return true;
      }
    }

    const cw = this.frameCanvas.width;
    const ch = this.frameCanvas.height;
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    try {
      if (vw < vh) {
        this.frameCtx.fillStyle = '#081224';
        this.frameCtx.fillRect(0, 0, cw, ch);
        const drawH = ch;
        const drawW = Math.round((vw / vh) * drawH);
        this.frameCtx.drawImage(this.video, (cw - drawW) * 0.5, 0, drawW, drawH);
      } else {
        this.frameCtx.drawImage(this.video, 0, 0, cw, ch);
      }
    } catch {
      return false;
    }

    this.lastDrawnVideoTime = curTime;
    this.lastFrameDrawMs = now;
    if (!this.hasNonBlackFrame && this.checkCanvasHasVideoPixels()) {
      this.hasNonBlackFrame = true;
      this.hasEverDecodedVideo = true;
      if (this.decoderKicked) {
        trackEvent('cinema_video_recovered', { mode: this.mode });
      }
    }
    if (!this.hasNonBlackFrame) return false;
    this.hasVideoFrame = true;
    this.videoTex.needsUpdate = true;
    this.screenMat.uniforms.uHasVideo.value = 1;
    return true;
  }

  async playClipObject(
    clip: SkyCinemaClip,
    index: number,
    total: number,
    opts?: { allowMutedFallback?: boolean; forceMuted?: boolean; onFirstFrame?: () => void }
  ): Promise<void> {
    const token = ++this.playToken;

    this.activeIndex = index;
    this.currentClip = clip;
    this.currentTotal = Math.max(1, total);
    this.hasRequestedPlayback = true;
    this.hasPlaced = false;
    this.offScreenSec = 0;
    this.state = 'entering';
    this.hasVideoFrame = false;
    this.hasNonBlackFrame = false;
    this.decoderKicked = false;
    this.lastProbeMs = -Infinity;
    this.lastDrawnVideoTime = -1;
    this.lastFrameDrawMs = -Infinity;
    this.playStartMs = performance.now();
    this.onFirstFrame = opts?.onFirstFrame;
    this.reveal = 0;
    this.group.visible = false;
    this.frameCtx.clearRect(0, 0, this.frameCanvas.width, this.frameCanvas.height);
    this.rvfcActive = false;
    if (this.directVideoTex) {
      this.directVideoTex.dispose();
      this.directVideoTex = null;
    }
    this.screenMat.uniforms.uVideo.value = this.videoTex;
    this.screenMat.uniforms.uHasVideo.value = 0;
    this.applyVideoElementLayout(this.video, !this.hasEverDecodedVideo);
    this.drawCaption(clip, this.activeIndex, this.currentTotal);

    if (!this.video.isConnected && typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.video);
    }

    const url = resolveSkyCinemaUrl(clip.file);
    this.video.pause();
    this.video.src = url;
    this.video.muted = Boolean(opts?.forceMuted);
    this.video.load();

    // Call play in the initiating task, including on a cold decoder. A
    // browser can defer loading until play(), or reject unmuted autoplay.
    const source = this.video;
    try {
      await source.play();
    } catch {
      if (token !== this.playToken || source !== this.video) return;
      if (!opts?.allowMutedFallback || source.muted) {
        this.stop();
        return;
      }
      source.muted = true;
      try {
        await source.play();
      } catch {
        if (token === this.playToken && source === this.video) this.stop();
        return;
      }
    }
    if (token !== this.playToken || source !== this.video) return;
    this.armVideoFrameCallback();
    this.blitVideoFrame(true);
  }

  toggle(): void {
    if (this.isActive()) {
      this.stop();
    } else {
      void this.playClip(this.activeIndex);
    }
  }

  nextClip(): void {
    void this.playClip(this.activeIndex + 1);
  }

  stop(): void {
    this.playToken++;
    if (this.state !== 'idle') {
      this.state = 'exiting';
    }
  }

  isActive(): boolean {
    return this.state === 'entering' || this.state === 'playing' || this.state === 'relocating';
  }

  getIntensity(): number {
    return this.reveal;
  }

  isSkyVisible(): boolean {
    return this.skyVisible;
  }

  setSkyVisible(visible: boolean): void {
    this.skyVisible = visible;
    if (!visible) {
      this.group.visible = false;
    } else if (this.state !== 'idle') {
      this.group.visible = this.reveal > 0;
    }
  }

  getVideoTexture(): THREE.Texture {
    return this.directVideoTex ?? this.videoTex;
  }

  getHasVideoFrame(): boolean {
    return this.hasVideoFrame;
  }

  getActiveClip(): { clip: SkyCinemaClip; index: number; total: number } | null {
    if (!this.isActive() && this.reveal <= 0.01) return null;
    if (this.currentClip) {
      return { clip: this.currentClip, index: this.activeIndex, total: this.currentTotal };
    }
    const lib = getSkyCinemaLibrary();
    const clip = lib[this.activeIndex];
    if (!clip) return null;
    return { clip, index: this.activeIndex, total: lib.length };
  }

  isMuted(): boolean {
    return this.video.muted;
  }

  setMuted(muted: boolean): void {
    this.video.muted = muted;
    if (!muted && this.isActive() && this.video.paused) {
      void this.video.play().catch(() => {});
    }
  }

  setVolume(vol: number): void {
    this.video.volume = Math.max(0, Math.min(1, vol));
  }

  shift(offset: THREE.Vector3): void {
    if (this.hasPlaced) {
      this.group.position.add(offset);
    }
  }

  private updateVideoFrame(): void {
    if (this.directVideoTex && this.hasDecodedVideoFrame() && !this.video.paused && !this.video.ended) {
      const vtTime = this.video.currentTime;
      if (!this.hasNonBlackFrame || vtTime !== this.lastDrawnVideoTime) {
        this.lastDrawnVideoTime = vtTime;
        this.directVideoTex.needsUpdate = true;
      }
    } else if (
      this.hasDecodedVideoFrame() &&
      (!this.hasNonBlackFrame || (!this.video.paused && (!this.rvfcActive || performance.now() - this.lastFrameDrawMs > 180)))
    ) {
      this.blitVideoFrame(false);
    }

    if (
      this.isActive() &&
      !this.video.paused &&
      !this.video.ended &&
      this.video.currentTime >= 0.85 &&
      !this.hasNonBlackFrame &&
      !this.decoderKicked
    ) {
      this.decoderKicked = true;
      trackEvent('cinema_video_kick', { mode: this.mode });
      void this.recoverFirstFrameWithFreshElement(this.playToken);
    } else if (
      this.isActive() &&
      !this.video.paused &&
      !this.video.ended &&
      this.video.currentTime >= 1.9 &&
      !this.hasNonBlackFrame &&
      this.decoderKicked &&
      !this.directVideoTex &&
      this.hasDecodedVideoFrame()
    ) {
      const vt = new THREE.VideoTexture(this.video);
      vt.colorSpace = THREE.SRGBColorSpace;
      vt.minFilter = THREE.LinearFilter;
      vt.magFilter = THREE.LinearFilter;
      vt.generateMipmaps = false;
      vt.needsUpdate = true;
      this.lastDrawnVideoTime = this.video.currentTime;
      this.directVideoTex = vt;
      this.screenMat.uniforms.uVideo.value = vt;
      this.hasVideoFrame = true;
      this.screenMat.uniforms.uHasVideo.value = 1;
    }
  }

  isAutoStartPending(): boolean {
    return Boolean(this.onFirstFrame);
  }

  update(
    dt: number,
    time: number,
    center: THREE.Vector3,
    heading: number,
    daylightFactor: number,
    theme: HolidayThemeId,
    placementHeading = heading,
    cameraYaw = heading,
    preferForwardPlacement = true
  ): void {
    const camTrackDelta = Math.atan2(
      Math.sin(placementHeading - cameraYaw),
      Math.cos(placementHeading - cameraYaw)
    );
    const relocateTarget =
      preferForwardPlacement || Math.abs(camTrackDelta) <= 0.55 ? placementHeading : cameraYaw;

    if (this.isActive()) this.updateVideoFrame();
    // Do not lock in the heading, show a blank projection or announce
    // playback while the first visible frame is still being decoded.
    if (this.state === 'entering' && !this.hasPlaced) {
      if (!this.hasVideoFrame || this.video.paused || this.video.currentTime <= 0) {
        if (performance.now() - this.playStartMs < 15000) return;
        this.stop();
      } else {
        const ready = this.onFirstFrame;
        this.onFirstFrame = undefined;
        ready?.();
      }
    }

    if (this.state === 'entering') {
      this.reveal = Math.min(1, this.reveal + dt / 1.15);
      if (this.reveal >= 1) this.state = 'playing';
    } else if (this.state === 'playing') {
      this.reveal = 1;
      if (this.skyVisible && this.hasPlaced) {
        const viewDelta = Math.atan2(
          Math.sin(cameraYaw - (this.cinemaHeading + this.curAzimuth)),
          Math.cos(cameraYaw - (this.cinemaHeading + this.curAzimuth))
        );
        if (Math.abs(viewDelta) > 1.05) {
          this.offScreenSec += dt;
          const remaining =
            Number.isFinite(this.video.duration) && this.video.duration > 0
              ? this.video.duration - this.video.currentTime
              : 10;
          if (this.offScreenSec >= 1.2 && remaining > 2.0 && !this.video.ended) {
            this.state = 'relocating';
          }
        } else {
          this.offScreenSec = Math.max(0, this.offScreenSec - dt * 2.0);
        }
      }
    } else if (this.state === 'relocating') {
      this.reveal = Math.max(0, this.reveal - dt / 0.55);
      if (this.reveal <= 0.001) {
        this.reveal = 0;
        this.cinemaHeading = relocateTarget;
        this.offScreenSec = 0;
        this.state = 'entering';
      }
    } else if (this.state === 'exiting') {
      this.reveal = Math.max(0, this.reveal - dt / 0.9);
      if (this.reveal <= 0.001) {
        this.reveal = 0;
        this.state = 'idle';
        this.onFirstFrame = undefined;
        this.group.visible = false;
        this.hasPlaced = false;
        this.offScreenSec = 0;
        this.applyVideoElementLayout(this.video, false);
        this.video.pause();
        if (this.directVideoTex) {
          this.directVideoTex.dispose();
          this.directVideoTex = null;
          this.screenMat.uniforms.uVideo.value = this.videoTex;
        }
        if (this.hasRequestedPlayback) {
          this.video.removeAttribute('src');
          this.video.load();
          this.hasRequestedPlayback = false;
        }
        return;
      }
    }

    if (this.state === 'idle') {
      this.group.visible = false;
      return;
    }

    this.group.visible = this.skyVisible;
    const targetSpec = getModeSpec(this.mode);

    if (!this.hasPlaced) {
      this.cinemaHeading = relocateTarget;
      this.hasPlaced = true;
      this.offScreenSec = 0;
      this.snapToModeSpec(targetSpec);
    } else {
      this.dampModeParams(dt, targetSpec);
    }

    // Center the sky-vault dome around the viewer so the projection truly sits on the celestial sphere
    this.group.position.copy(center);
    this.group.rotation.set(0, -this.cinemaHeading, 0);
    this.group.scale.setScalar(1);

    const driftEl = Math.sin(time * 0.42) * 0.003;
    const driftRoll = Math.sin(time * 0.3) * 0.008;
    const themeMode = theme === 'cyber2099' ? 2.0 : theme === 'nordic' ? 1.0 : 0.0;
    const smoothReveal = THREE.MathUtils.smoothstep(this.reveal, 0, 1);

    this.screenMat.uniforms.uTime.value = time;
    this.screenMat.uniforms.uReveal.value = smoothReveal;
    this.screenMat.uniforms.uDaylight.value = daylightFactor;
    this.screenMat.uniforms.uThemeMode.value = themeMode;
    this.screenMat.uniforms.uHasVideo.value = this.hasVideoFrame ? 1 : 0;
    this.screenMat.uniforms.uElevation.value = this.curElevation + driftEl;
    this.screenMat.uniforms.uAzimuth.value = this.curAzimuth;
    this.screenMat.uniforms.uRoll.value = this.curRoll + driftRoll;
    this.screenMat.uniforms.uAngularSize.value.set(this.curWidthRad, this.curHeightRad);
    this.screenMat.uniforms.uDomeWrap.value = this.curDomeWrap;
    this.screenMat.uniforms.uEdgeSoftness.value = this.curEdgeSoftness;
    this.screenMat.uniforms.uOvalMix.value = this.curOvalMix;
    this.screenMat.uniforms.uFrameStrength.value = this.curFrameStrength;
    this.screenMat.uniforms.uMinAlpha.value = this.curMinAlpha;
    this.screenMat.uniforms.uMaxAlpha.value = this.curMaxAlpha;
    this.screenMat.uniforms.uVibrance.value = this.curVibrance;

    this.veilMat.uniforms.uTime.value = time;
    this.veilMat.uniforms.uReveal.value = smoothReveal;
    this.veilMat.uniforms.uDaylight.value = daylightFactor;
    this.veilMat.uniforms.uThemeMode.value = themeMode;
    this.veilMat.uniforms.uElevation.value = this.curElevation - 0.025 + driftEl;
    this.veilMat.uniforms.uAzimuth.value = this.curAzimuth;
    this.veilMat.uniforms.uRoll.value = (this.curRoll + driftRoll) * 0.7;
    this.veilMat.uniforms.uAngularSize.value.set(this.curWidthRad * 1.45, this.curHeightRad * 1.5);
    this.veilMat.uniforms.uDomeWrap.value = this.curDomeWrap;
    this.veilMat.uniforms.uVeilOpacity.value = this.curVeilOpacity;

    const showCap = this.curCaptionOpacity > 0.02;
    this.captionMesh.visible = showCap;
    if (showCap) {
      const elCap = Math.max(0.23, this.curElevation - this.curHeightRad * 0.58 + driftEl);
      const rCap = VAULT_RADIUS - 1.0;
      const cosElCap = Math.cos(elCap);
      this.captionMesh.position.set(
        Math.sin(this.curAzimuth) * cosElCap * rCap,
        Math.sin(elCap) * rCap,
        -Math.cos(this.curAzimuth) * cosElCap * rCap
      );
      this.captionMesh.rotation.order = 'YXZ';
      this.captionMesh.rotation.set(elCap, -this.curAzimuth, this.curRoll + driftRoll);
      this.captionMat.opacity = smoothReveal * this.curCaptionOpacity * (1 - daylightFactor * 0.16);
    }
  }

  dispose(): void {
    this.playToken++;
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    this.video.remove();
    this.videoTex.dispose();
    this.directVideoTex?.dispose();
    this.captionTex.dispose();
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }
}
