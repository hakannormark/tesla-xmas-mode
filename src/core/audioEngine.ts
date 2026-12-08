import { TelemetryFrame } from './telemetry';

export type AudioMixMode = 'full' | 'sfx' | 'muted';
export type AudioRouting = 'direct' | 'media';

export interface AudioDiagnostics {
  state: AudioContextState | 'uninitialized';
  sampleRate: number;
  routing: AudioRouting;
  outputDb: number;
}

interface PadVoice {
  oscs: OscillatorNode[];
  gains: GainNode[];
}

interface MelodyStep {
  lead: number; // MIDI note (e.g. 72 = C5)
  beats: number;
  bass?: number; // MIDI bass note played at step onset
  chord?: number[]; // MIDI chord for string pad & harp fill
}

interface HolidaySong {
  bpm: number;
  steps: MelodyStep[];
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const C_MAJ = [60, 64, 67, 71, 74];
const F_MAJ = [65, 69, 72, 76, 79];
const G_DOM = [62, 67, 71, 74, 77];
const A_MIN = [60, 64, 69, 72, 76];
const D_MIN = [62, 65, 69, 72, 76];
const D_DOM = [62, 66, 69, 72, 76];
const E_MIN = [64, 67, 71, 74, 79];

const HOLIDAY_MEDLEY: HolidaySong[] = [
  // 1. Jingle Bells (Joyful C Major)
  {
    bpm: 132,
    steps: [
      { lead: 76, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 1 },
      { lead: 76, beats: 2, bass: 43 },
      { lead: 76, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 1 },
      { lead: 76, beats: 2, bass: 43 },
      { lead: 76, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 79, beats: 1 },
      { lead: 72, beats: 1.5, bass: 43 },
      { lead: 74, beats: 0.5 },
      { lead: 76, beats: 4, bass: 48, chord: C_MAJ },

      { lead: 77, beats: 1, bass: 41, chord: F_MAJ },
      { lead: 77, beats: 1 },
      { lead: 77, beats: 1.5, bass: 48 },
      { lead: 77, beats: 0.5 },
      { lead: 77, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 1 },
      { lead: 76, beats: 1, bass: 43 },
      { lead: 76, beats: 0.5 },
      { lead: 76, beats: 0.5 },
      { lead: 76, beats: 1, bass: 38, chord: D_DOM },
      { lead: 74, beats: 1 },
      { lead: 74, beats: 1, bass: 45 },
      { lead: 76, beats: 1 },
      { lead: 74, beats: 2, bass: 43, chord: G_DOM },
      { lead: 79, beats: 2, bass: 50 },

      { lead: 76, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 1 },
      { lead: 76, beats: 2, bass: 43 },
      { lead: 76, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 1 },
      { lead: 76, beats: 2, bass: 43 },
      { lead: 76, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 79, beats: 1 },
      { lead: 72, beats: 1.5, bass: 43 },
      { lead: 74, beats: 0.5 },
      { lead: 76, beats: 4, bass: 48, chord: C_MAJ },

      { lead: 77, beats: 1, bass: 41, chord: F_MAJ },
      { lead: 77, beats: 1 },
      { lead: 77, beats: 1.5, bass: 48 },
      { lead: 77, beats: 0.5 },
      { lead: 77, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 1 },
      { lead: 76, beats: 1, bass: 43 },
      { lead: 76, beats: 0.5 },
      { lead: 76, beats: 0.5 },
      { lead: 79, beats: 1, bass: 43, chord: G_DOM },
      { lead: 79, beats: 1 },
      { lead: 77, beats: 1, bass: 50 },
      { lead: 74, beats: 1 },
      { lead: 72, beats: 4, bass: 48, chord: C_MAJ },
    ],
  },
  // 2. We Wish You a Merry Christmas (3/4 Waltz in G Major)
  {
    bpm: 138,
    steps: [
      { lead: 62, beats: 1, bass: 43, chord: G_DOM },
      { lead: 67, beats: 1, bass: 43, chord: G_DOM },
      { lead: 67, beats: 0.5 },
      { lead: 69, beats: 0.5 },
      { lead: 67, beats: 0.5 },
      { lead: 66, beats: 0.5 },
      { lead: 64, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 64, beats: 1 },
      { lead: 64, beats: 1 },
      { lead: 69, beats: 1, bass: 45, chord: A_MIN },
      { lead: 69, beats: 0.5 },
      { lead: 71, beats: 0.5 },
      { lead: 69, beats: 0.5 },
      { lead: 67, beats: 0.5 },
      { lead: 66, beats: 1, bass: 38, chord: D_DOM },
      { lead: 62, beats: 1 },
      { lead: 62, beats: 1 },
      { lead: 71, beats: 1, bass: 47, chord: E_MIN },
      { lead: 71, beats: 0.5 },
      { lead: 72, beats: 0.5 },
      { lead: 71, beats: 0.5 },
      { lead: 69, beats: 0.5 },
      { lead: 67, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 64, beats: 1 },
      { lead: 62, beats: 0.5 },
      { lead: 62, beats: 0.5 },
      { lead: 64, beats: 1, bass: 38, chord: D_DOM },
      { lead: 69, beats: 1 },
      { lead: 66, beats: 1 },
      { lead: 67, beats: 3, bass: 43, chord: G_DOM },
    ],
  },
  // 3. Deck the Halls (Festive C Major)
  {
    bpm: 124,
    steps: [
      { lead: 79, beats: 1.5, bass: 48, chord: C_MAJ },
      { lead: 77, beats: 0.5 },
      { lead: 76, beats: 1, bass: 43 },
      { lead: 74, beats: 1 },
      { lead: 72, beats: 1, bass: 48, chord: A_MIN },
      { lead: 74, beats: 1 },
      { lead: 76, beats: 1, bass: 45 },
      { lead: 72, beats: 1 },
      { lead: 74, beats: 0.5, bass: 41, chord: F_MAJ },
      { lead: 76, beats: 0.5 },
      { lead: 77, beats: 0.5 },
      { lead: 74, beats: 0.5 },
      { lead: 76, beats: 1.5, bass: 43, chord: G_DOM },
      { lead: 74, beats: 0.5 },
      { lead: 72, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 71, beats: 1 },
      { lead: 72, beats: 2, bass: 48 },

      { lead: 79, beats: 1.5, bass: 48, chord: C_MAJ },
      { lead: 77, beats: 0.5 },
      { lead: 76, beats: 1, bass: 43 },
      { lead: 74, beats: 1 },
      { lead: 72, beats: 1, bass: 48, chord: A_MIN },
      { lead: 74, beats: 1 },
      { lead: 76, beats: 1, bass: 45 },
      { lead: 72, beats: 1 },
      { lead: 74, beats: 0.5, bass: 41, chord: D_MIN },
      { lead: 76, beats: 0.5 },
      { lead: 77, beats: 0.5 },
      { lead: 74, beats: 0.5 },
      { lead: 76, beats: 1.5, bass: 43, chord: G_DOM },
      { lead: 74, beats: 0.5 },
      { lead: 72, beats: 1, bass: 48, chord: C_MAJ },
      { lead: 71, beats: 1 },
      { lead: 72, beats: 2, bass: 48 },
    ],
  },
  // 4. Stilla Natt / Silent Night (Dreamy Music-Box Lullaby in C Major)
  {
    bpm: 96,
    steps: [
      { lead: 67, beats: 1.5, bass: 48, chord: C_MAJ },
      { lead: 69, beats: 0.5 },
      { lead: 67, beats: 1 },
      { lead: 64, beats: 3, bass: 48, chord: C_MAJ },
      { lead: 67, beats: 1.5, bass: 48 },
      { lead: 69, beats: 0.5 },
      { lead: 67, beats: 1 },
      { lead: 64, beats: 3, bass: 48, chord: C_MAJ },
      { lead: 74, beats: 2, bass: 43, chord: G_DOM },
      { lead: 74, beats: 1 },
      { lead: 71, beats: 3, bass: 43 },
      { lead: 72, beats: 2, bass: 48, chord: C_MAJ },
      { lead: 72, beats: 1 },
      { lead: 67, beats: 3, bass: 48 },
      { lead: 69, beats: 2, bass: 41, chord: F_MAJ },
      { lead: 69, beats: 1 },
      { lead: 72, beats: 1.5, bass: 45 },
      { lead: 71, beats: 0.5 },
      { lead: 69, beats: 1 },
      { lead: 67, beats: 1.5, bass: 48, chord: C_MAJ },
      { lead: 69, beats: 0.5 },
      { lead: 67, beats: 1 },
      { lead: 64, beats: 3, bass: 48 },
      { lead: 74, beats: 2, bass: 43, chord: G_DOM },
      { lead: 74, beats: 1 },
      { lead: 77, beats: 1.5, bass: 43 },
      { lead: 74, beats: 0.5 },
      { lead: 71, beats: 1 },
      { lead: 72, beats: 3, bass: 48, chord: C_MAJ },
      { lead: 76, beats: 3, bass: 48 },
      { lead: 72, beats: 1.5, bass: 43, chord: G_DOM },
      { lead: 67, beats: 0.5 },
      { lead: 64, beats: 1 },
      { lead: 67, beats: 1.5, bass: 43 },
      { lead: 65, beats: 0.5 },
      { lead: 62, beats: 1 },
      { lead: 60, beats: 4, bass: 48, chord: C_MAJ },
    ],
  },
];

const DEFAULT_PAD_CHORD = C_MAJ.map(midiToHz);
const CRYSTAL_POOL = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
const BELL_PITCHES = [1318.51, 1567.98, 1760.0, 2093.0, 2349.32, 2637.02];
const CHORD_HZ = [146.83, 185.0, 220.0]; // D3-F#3-A3 warm air-horn triad
const CHURCH_BELLS = [329.63, 392.0, 293.66, 261.63]; // E4 - G4 - D4 - C4 carillon
const CHURCH_PARTIALS = [
  { mult: 1.0, amp: 0.11, decay: 2.1 },
  { mult: 2.0, amp: 0.045, decay: 1.4 },
  { mult: 2.756, amp: 0.025, decay: 0.85 },
];

function createNoiseBuffer(ctx: AudioContext, durationSec: number, pink = false): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  if (!pink) {
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  let maxAbs = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    data[i] = sample;
    const abs = Math.abs(sample);
    if (abs > maxAbs) maxAbs = abs;
    b6 = white * 0.115926;
  }
  if (maxAbs > 1e-6) {
    const norm = 0.85 / maxAbs;
    for (let i = 0; i < length; i++) {
      data[i] *= norm;
    }
  }
  return buffer;
}

function createHallImpulse(ctx: AudioContext, durationSec = 1.9): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.7);
      const raw = (Math.random() * 2 - 1) * env;
      lp = lp * 0.72 + raw * 0.28;
      data[i] = lp * 0.75;
    }
  }
  return buffer;
}

function buildHolidayChimeWavDataUri(): string {
  const sampleRate = 22050;
  const duration = 0.75;
  const numSamples = Math.floor(sampleRate * duration);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const freqs = [1046.5, 1318.51, 1567.98, 2093.0];
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (let fIdx = 0; fIdx < freqs.length; fIdx++) {
      const delay = fIdx * 0.055;
      if (t >= delay) {
        const lt = t - delay;
        const env = Math.exp(-lt * 5.2) * Math.min(1, lt * 120);
        sample += Math.sin(2 * Math.PI * freqs[fIdx] * lt) * env * 0.22;
        sample += Math.sin(2 * Math.PI * freqs[fIdx] * 2 * lt) * env * 0.06;
      }
    }
    const clamped = Math.max(-0.95, Math.min(0.95, sample));
    view.setInt16(44 + i * 2, clamped * 32767, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

export class HolidayAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> | null = null;

  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private mediaAudioEl: HTMLAudioElement | null = null;

  private musicBus: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padVoice: PadVoice | null = null;

  private ambientBus: GainNode | null = null;
  private ambientReverbSend: GainNode | null = null;
  private bellBus: BiquadFilterNode | null = null;
  private bellDryTap: GainNode | null = null;
  private bellRevTap: GainNode | null = null;
  private stardustDryTap: GainNode | null = null;
  private stardustRevTap: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windPanner: StereoPannerNode | null = null;
  private plaidFilter: BiquadFilterNode | null = null;
  private plaidGain: GainNode | null = null;

  private paramUpdateAccum = 0.05;
  private lastPadCutoff = -1;
  private lastWindFreq = -1;
  private lastWindQ = -1;
  private lastWindGain = -1;
  private lastWindPan = 99;
  private lastPlaidFreq = -1;
  private lastPlaidGain = -1;

  private whiteNoiseBuf: AudioBuffer | null = null;

  private mixMode: AudioMixMode = 'sfx';
  private routing: AudioRouting = 'direct';
  private musicStyle: 'classic' | 'nordic' | 'cyber2099' = 'classic';
  private volume = 0.72;

  private songIdx = 0;
  private stepIdx = 0;
  private stepWaitSec = 0.25;
  private stardustTimer = 2.0;
  private prevBraking = false;
  private wasMoving = false;
  private wasHardTurning = false;
  private lastDepartureBellMs = 0;
  private lastTurnBellMs = 0;
  private lastBrakeJingleMs = 0;
  private lastEventTriggered: string | null = null;

  private beatPulse = 0;
  private smoothMicEnergy = 0;
  private micState: 'off' | 'active' | 'denied' = 'off';
  private micStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micData: Uint8Array<ArrayBuffer> | null = null;
  private lastScrapeMs = 0;
  private lastChurchBellMs = 0;

  private wavDataUri: string | null = null;
  private santaVoiceBuf: AudioBuffer | null = null;
  private santaVoiceLoading = false;
  private speechDucking = false;

  constructor() {
    try {
      const savedMix = localStorage.getItem('tesla-xmas-mix');
      if (savedMix === 'full' || savedMix === 'sfx' || savedMix === 'muted') {
        this.mixMode = savedMix;
      }
      const savedRoute = localStorage.getItem('tesla-xmas-route');
      if (savedRoute === 'direct' || savedRoute === 'media') {
        this.routing = savedRoute;
      }
      const savedVol = localStorage.getItem('tesla-xmas-vol');
      if (savedVol !== null) {
        const parsed = Number(savedVol);
        if (Number.isFinite(parsed)) this.volume = Math.max(0, Math.min(1, parsed));
      }
    } catch {
      // Ignore storage failures
    }
  }

  getMixMode(): AudioMixMode {
    return this.mixMode;
  }

  setMixMode(mode: AudioMixMode): void {
    this.mixMode = mode;
    try {
      localStorage.setItem('tesla-xmas-mix', mode);
    } catch {
      // Ignore
    }
    this.applyGainStates();
  }

  getRouting(): AudioRouting {
    return this.routing;
  }

  getCaptureAudioStream(): MediaStream | null {
    return this.mediaDest?.stream ?? null;
  }

  setRouting(route: AudioRouting): void {
    this.routing = route;
    try {
      localStorage.setItem('tesla-xmas-route', route);
    } catch {
      // Ignore
    }
    if (this.ctx) {
      this.reconnectOutput();
    }
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    try {
      localStorage.setItem('tesla-xmas-vol', this.volume.toFixed(2));
    } catch {
      // Ignore
    }
    this.applyGainStates();
  }

  setMusicStyle(style: 'classic' | 'nordic' | 'cyber2099'): void {
    this.musicStyle = style;
  }

  getMicState(): 'off' | 'active' | 'denied' {
    return this.micState;
  }

  async setMicReactive(enabled: boolean): Promise<'off' | 'active' | 'denied'> {
    if (!enabled) {
      if (this.micStream) {
        this.micStream.getTracks().forEach((tr) => tr.stop());
        this.micStream = null;
      }
      this.micAnalyser = null;
      this.micData = null;
      this.smoothMicEnergy = 0;
      this.micState = 'off';
      return 'off';
    }
    this.unlock();
    if (!this.ctx || !navigator.mediaDevices?.getUserMedia) {
      this.micState = 'denied';
      return 'denied';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      src.connect(analyser); // Not connected to destination -> zero audio feedback!
      this.micStream = stream;
      this.micAnalyser = analyser;
      this.micData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.micState = 'active';
      return 'active';
    } catch {
      this.micState = 'denied';
      return 'denied';
    }
  }

  getBeatEnergy(): number {
    if (this.micState === 'active') {
      return Math.min(1, this.smoothMicEnergy);
    }
    return Math.min(1, this.beatPulse);
  }

  isRunning(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  private primeWindBed(): void {
    if (!this.ctx || !this.windGain || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const floor = Math.max(0.055, this.windGain.gain.value);
    this.windGain.gain.setTargetAtTime(floor, now, 0.08);
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => {
        if (this.ctx?.state === 'running') {
          this.applyGainStates();
          this.primeWindBed();
        }
      };
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.25;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyserBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

      this.dryBus = this.ctx.createGain();
      this.dryBus.gain.value = 0.85;

      const convolver = this.ctx.createConvolver();
      convolver.buffer = createHallImpulse(this.ctx, 1.9);

      this.reverbBus = this.ctx.createGain();
      this.reverbBus.gain.value = 0.34;

      this.dryBus.connect(compressor);
      this.reverbBus.connect(convolver);
      convolver.connect(compressor);

      compressor.connect(this.masterGain);
      this.masterGain.connect(this.analyser);

      this.whiteNoiseBuf = createNoiseBuffer(this.ctx, 2.0, false);
      this.setupMusicPad();
      this.setupAmbientBus();
      this.setupWindBed();
      this.reconnectOutput();
      this.applyGainStates();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume()
        .then(() => {
          this.applyGainStates();
          this.primeWindBed();
        })
        .catch(() => {});
    } else if (this.ctx.state === 'running') {
      this.applyGainStates();
      this.primeWindBed();
    }
    if (this.routing === 'media' && this.mediaAudioEl && this.mediaAudioEl.paused) {
      this.mediaAudioEl.play().catch(() => {});
    }
    this.preloadSantaVoice();
  }

  private santaAudioUrl(): string {
    return new URL('audio/santa-hohoho.mp3?v=2', document.baseURI).href;
  }

  private preloadSantaVoice(): void {
    if (this.santaVoiceBuf || this.santaVoiceLoading || !this.ctx) return;
    this.santaVoiceLoading = true;
    fetch(this.santaAudioUrl())
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('Santa audio unavailable'))))
      .then((arr) => (this.ctx ? this.ctx.decodeAudioData(arr) : Promise.reject(new Error('No audio ctx'))))
      .then((decoded) => {
        this.santaVoiceBuf = decoded;
      })
      .catch(() => {
        // Fallback path in playHoHoHo handles offline or slow decode
      })
      .finally(() => {
        this.santaVoiceLoading = false;
      });
  }

  private reconnectOutput(): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      this.masterGain.disconnect();
    } catch {
      // Ignore if not connected
    }
    if (this.analyser) {
      this.masterGain.connect(this.analyser);
    }

    if (this.routing === 'direct') {
      this.masterGain.connect(this.ctx.destination);
      if (this.mediaAudioEl) {
        this.mediaAudioEl.pause();
      }
    } else {
      if (!this.mediaDest && typeof this.ctx.createMediaStreamDestination === 'function') {
        this.mediaDest = this.ctx.createMediaStreamDestination();
        const el = document.createElement('audio');
        el.autoplay = true;
        el.setAttribute('playsinline', '');
        el.style.display = 'none';
        el.srcObject = this.mediaDest.stream;
        document.body.appendChild(el);
        this.mediaAudioEl = el;
      }
      if (this.mediaDest) {
        this.masterGain.connect(this.mediaDest);
        this.mediaAudioEl?.play().catch(() => {});
      } else {
        // Fallback if browser lacks MediaStreamAudioDestinationNode
        this.masterGain.connect(this.ctx.destination);
      }
    }
  }

  private setupMusicPad(): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus) return;
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.mixMode === 'full' ? 0.34 : 0;

    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 520;
    this.padFilter.Q.value = 0.7;

    this.padFilter.connect(this.musicBus);
    this.musicBus.connect(this.dryBus);
    this.musicBus.connect(this.reverbBus);

    const chord = DEFAULT_PAD_CHORD;
    const oscs: OscillatorNode[] = [];
    const gains: GainNode[] = [];

    for (let i = 0; i < chord.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.value = chord[i];
      osc.detune.value = (i - 2) * 3.5;

      const g = this.ctx.createGain();
      g.gain.value = 0.065;
      osc.connect(g);
      g.connect(this.padFilter);
      osc.start();
      oscs.push(osc);
      gains.push(g);
    }

    this.padVoice = { oscs, gains };
  }

  private setupAmbientBus(): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus) return;
    this.ambientBus = this.ctx.createGain();
    this.ambientBus.gain.value = this.mixMode === 'muted' ? 0 : this.mixMode === 'full' ? 0.65 : 1.0;

    this.ambientBus.connect(this.dryBus);

    this.ambientReverbSend = this.ctx.createGain();
    this.ambientReverbSend.gain.value = 0.75;
    this.ambientBus.connect(this.ambientReverbSend);
    this.ambientReverbSend.connect(this.reverbBus);

    // Persistent shared sub-buses for sleigh bells and stardust glimmers (avoids per-trigger filter/gain allocation)
    this.bellBus = this.ctx.createBiquadFilter();
    this.bellBus.type = 'lowpass';
    this.bellBus.frequency.value = 6400;
    this.bellBus.Q.value = 0.6;

    this.bellDryTap = this.ctx.createGain();
    this.bellDryTap.gain.value = 0.88 * (this.speechDucking ? 0.35 : 1.0);
    this.bellBus.connect(this.bellDryTap);
    this.bellDryTap.connect(this.dryBus);

    this.bellRevTap = this.ctx.createGain();
    this.bellRevTap.gain.value = 0.95 * (this.speechDucking ? 0.35 : 1.0);
    this.bellBus.connect(this.bellRevTap);
    this.bellRevTap.connect(this.reverbBus);

    this.stardustDryTap = this.ctx.createGain();
    this.stardustDryTap.gain.value = 0.75;
    this.stardustDryTap.connect(this.ambientBus);

    this.stardustRevTap = this.ctx.createGain();
    this.stardustRevTap.gain.value = this.speechDucking ? 0.20 : 1.0;
    this.stardustRevTap.connect(this.reverbBus);
  }

  private setupWindBed(): void {
    if (!this.ctx || !this.ambientBus) return;
    const pinkBuf = createNoiseBuffer(this.ctx, 4.0, true);
    const src = this.ctx.createBufferSource();
    src.buffer = pinkBuf;
    src.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 220;
    this.windFilter.Q.value = 1.35;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.01;

    src.connect(this.windFilter);
    this.windFilter.connect(this.windGain);

    if (typeof this.ctx.createStereoPanner === 'function') {
      this.windPanner = this.ctx.createStereoPanner();
      this.windPanner.pan.value = 0;
      this.windGain.connect(this.windPanner);
      this.windPanner.connect(this.ambientBus);
    } else {
      this.windGain.connect(this.ambientBus);
    }

    // High-speed Plaid air shimmer path
    this.plaidFilter = this.ctx.createBiquadFilter();
    this.plaidFilter.type = 'bandpass';
    this.plaidFilter.frequency.value = 1550;
    this.plaidFilter.Q.value = 2.6;

    this.plaidGain = this.ctx.createGain();
    this.plaidGain.gain.value = 0.0001;

    src.connect(this.plaidFilter);
    this.plaidFilter.connect(this.plaidGain);
    this.plaidGain.connect(this.ambientBus);

    src.start();
  }

  setSpeechDucking(active: boolean): void {
    if (this.speechDucking === active) return;
    this.speechDucking = active;
    this.applyGainStates();
  }

  private applyGainStates(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const duck = this.speechDucking ? 0.20 : 1.0;
    if (this.masterGain) {
      const target = this.mixMode === 'muted' ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, now, 0.08);
    }
    if (this.musicBus) {
      const targetMusic = this.mixMode === 'full' ? 0.36 * (this.speechDucking ? 0.22 : 1.0) : 0;
      this.musicBus.gain.setTargetAtTime(targetMusic, now, 0.25);
    }
    if (this.ambientBus) {
      const modeScale = this.mixMode === 'muted' ? 0 : this.mixMode === 'full' ? 0.65 : 1.0;
      this.ambientBus.gain.setTargetAtTime(modeScale * duck, now, 0.22);
    }
    const bellDuck = this.speechDucking ? 0.35 : 1.0;
    if (this.bellDryTap) {
      this.bellDryTap.gain.setTargetAtTime(0.88 * bellDuck, now, 0.08);
    }
    if (this.bellRevTap) {
      this.bellRevTap.gain.setTargetAtTime(0.95 * bellDuck, now, 0.08);
    }
    if (this.stardustRevTap) {
      this.stardustRevTap.gain.setTargetAtTime(duck, now, 0.08);
    }
  }

  update(dt: number, telemetry: TelemetryFrame, activeEventType: string | null): void {
    this.beatPulse = Math.max(0, this.beatPulse - dt * 2.8);

    if (this.micState === 'active' && this.micAnalyser && this.micData) {
      this.micAnalyser.getByteFrequencyData(this.micData);
      let sum = 0;
      const bins = Math.min(16, this.micData.length);
      for (let i = 0; i < bins; i++) sum += this.micData[i];
      const norm = Math.min(1, (sum / (bins * 255)) * 1.9);
      this.smoothMicEnergy += (norm - this.smoothMicEnergy) * Math.min(1, dt * 12);
    } else {
      this.smoothMicEnergy = Math.max(0, this.smoothMicEnergy - dt * 4);
    }

    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.mixMode === 'muted') return;

    const now = this.ctx.currentTime;
    const speedRatio = Math.min(1, telemetry.speedKmh / 120);
    this.paramUpdateAccum += dt;
    const shouldUpdateParams = this.paramUpdateAccum >= 0.05;
    if (shouldUpdateParams) {
      this.paramUpdateAccum = 0;
    }

    // 1. Dynamic Orchestral Holiday Medley: Harmony Pad + Melody Celesta + Plucked Bass + Harp (Full Mix)
    if (this.mixMode === 'full' && this.padVoice && this.padFilter) {
      if (shouldUpdateParams) {
        const targetCutoff = Math.max(260, 480 + speedRatio * 780 + (telemetry.inTunnel ? -120 : 0));
        if (Math.abs(targetCutoff - this.lastPadCutoff) > 6) {
          this.lastPadCutoff = targetCutoff;
          this.padFilter.frequency.setTargetAtTime(targetCutoff, now, 0.25);
        }
      }

      this.stepWaitSec -= dt;
      if (this.stepWaitSec <= 0) {
        const song = HOLIDAY_MEDLEY[this.songIdx];
        const step = song.steps[this.stepIdx];
        const tempoScale = telemetry.speedKmh < 3 ? 0.92 : 1.0 + speedRatio * 0.16;
        const secPerBeat = 60 / (song.bpm * tempoScale);
        const durSec = step.beats * secPerBeat;
        this.stepWaitSec = durSec;
        this.beatPulse = Math.max(this.beatPulse, step.bass ? 0.95 : 0.62);

        if (step.chord) {
          const oscs = this.padVoice.oscs;
          const clen = step.chord.length;
          for (let idx = 0; idx < oscs.length; idx++) {
            oscs[idx].frequency.setTargetAtTime(midiToHz(step.chord[idx % clen]), now, 0.18);
          }
        }

        if (step.bass) {
          this.playBassNote(midiToHz(step.bass), 0.14, Math.min(1.4, durSec * 1.1));
        }

        const melodyDuck = this.speechDucking ? 0.18 : 1.0;

        // Celesta lead melody note with sparkling harmonic shimmer
        this.playCelestaNote(midiToHz(step.lead), (0.11 + speedRatio * 0.025) * melodyDuck, Math.max(0.32, durSec * 1.15));

        // Gentle off-beat harp twinkle inside sustained melody notes (sample-accurate scheduling)
        if (step.beats >= 1.5 && step.chord) {
          const midNote = midiToHz(step.chord[2] + 12);
          this.playCelestaNote(midNote, 0.055 * melodyDuck, 0.55, undefined, now + durSec * 0.5);
        }

        this.stepIdx++;
        if (this.stepIdx >= song.steps.length) {
          this.stepIdx = 0;
          this.songIdx = (this.songIdx + 1) % HOLIDAY_MEDLEY.length;
        }
      }
    }

    const moveBlend = Math.min(1, Math.max(0, (telemetry.speedKmh - 1.5) / 10.5));
    const posAccel = Math.max(0, Math.min(4, telemetry.acceleration)) / 4;
    const plaidBlend = Math.min(1, Math.max(0, (telemetry.speedKmh - 35) / 65));

    // 2. Dynamic Winter Wind & Speed/Steering Swish + Plaid Shimmer
    if (shouldUpdateParams && this.windFilter && this.windGain) {
      const windFreq = Math.min(
        2400,
        260 +
          speedRatio * 1060 +
          posAccel * 380 +
          Math.abs(telemetry.turnRate) * 320 +
          telemetry.tunnelBlend * 140
      );
      const windQ = 1.55 + telemetry.tunnelBlend * 0.85;
      const windGainTarget =
        0.045 +
        moveBlend * (0.16 + speedRatio * 0.28) +
        posAccel * 0.14 +
        Math.abs(telemetry.turnRate) * moveBlend * 0.11 +
        telemetry.tunnelBlend * 0.12;

      if (Math.abs(windFreq - this.lastWindFreq) > 5) {
        this.lastWindFreq = windFreq;
        this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.14);
      }
      if (Math.abs(windQ - this.lastWindQ) > 0.02) {
        this.lastWindQ = windQ;
        this.windFilter.Q.setTargetAtTime(windQ, now, 0.18);
      }
      if (Math.abs(windGainTarget - this.lastWindGain) > 0.003) {
        this.lastWindGain = windGainTarget;
        this.windGain.gain.setTargetAtTime(windGainTarget, now, 0.14);
      }
      if (this.windPanner) {
        const pan = Math.max(-0.55, Math.min(0.55, telemetry.turnRate * 0.48));
        if (Math.abs(pan - this.lastWindPan) > 0.01) {
          this.lastWindPan = pan;
          this.windPanner.pan.setTargetAtTime(pan, now, 0.12);
        }
      }
    }

    if (shouldUpdateParams && this.plaidFilter && this.plaidGain) {
      const plaidFreq = 1400 + plaidBlend * 1350 + posAccel * 340;
      const plaidGainTarget = Math.max(
        0.0001,
        plaidBlend * 0.24 + (telemetry.isPlaidSpeed ? 0.08 : 0) + posAccel * moveBlend * 0.1
      );
      if (Math.abs(plaidFreq - this.lastPlaidFreq) > 10) {
        this.lastPlaidFreq = plaidFreq;
        this.plaidFilter.frequency.setTargetAtTime(plaidFreq, now, 0.18);
      }
      if (Math.abs(plaidGainTarget - this.lastPlaidGain) > 0.002) {
        this.lastPlaidGain = plaidGainTarget;
        this.plaidGain.gain.setTargetAtTime(plaidGainTarget, now, 0.22);
      }
    }

    // 3. Sparse Stardust Glimmers (SFX mode only, non-rhythmic)
    if (this.mixMode === 'sfx') {
      this.stardustTimer -= dt;
      if (this.stardustTimer <= 0) {
        this.playStardustGlimmer(speedRatio);
        this.stardustTimer = telemetry.isMoving ? 3.8 + Math.random() * 4.5 : 7.5 + Math.random() * 6.0;
      }
    }

    // 5. Event-Driven Sleigh Bells (departure, braking, cornering — never on a timer)
    const nowMs = performance.now();
    const movingNow = telemetry.speedKmh >= 3.5;
    if (movingNow && !this.wasMoving && nowMs - this.lastDepartureBellMs > 8000) {
      this.lastDepartureBellMs = nowMs;
      this.triggerSleighBell(0.62, 0, undefined, 5);
    }
    this.wasMoving = movingNow;

    const hardTurn = Math.abs(telemetry.turnRate) > 0.30 && telemetry.speedKmh > 12;
    if (hardTurn && !this.wasHardTurning && nowMs - this.lastTurnBellMs > 6500) {
      this.lastTurnBellMs = nowMs;
      const turnIntensity = 0.50 + Math.min(0.22, Math.abs(telemetry.turnRate) * 0.3);
      const turnPan = Math.max(-0.55, Math.min(0.55, telemetry.turnRate * 0.55));
      this.triggerSleighBell(turnIntensity, turnPan, undefined, 4);
    }
    this.wasHardTurning = hardTurn;

    if (telemetry.isBraking && !this.prevBraking && telemetry.speedKmh > 12) {
      this.playBrakeJingle();
    }
    this.prevBraking = telemetry.isBraking;

    // 5. Elon event entrance audio cues
    if (activeEventType && activeEventType !== this.lastEventTriggered) {
      this.lastEventTriggered = activeEventType;
      if (activeEventType === 'starship') {
        this.playRocketRumble();
      } else {
        this.playSparkleChime();
      }
    } else if (!activeEventType) {
      this.lastEventTriggered = null;
    }
  }

  private playCelestaNote(
    freq: number,
    level: number,
    duration: number,
    destOverride?: AudioNode,
    startTimeSec?: number
  ): void {
    if (!this.ctx) return;
    const now = startTimeSec ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const harm = this.ctx.createOscillator();
    const isCyber = this.musicStyle === 'cyber2099' && !destOverride;
    osc.type = isCyber ? 'sawtooth' : 'sine';
    harm.type = isCyber ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    harm.frequency.setValueAtTime(isCyber ? freq * 0.5 : freq * 2, now);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = isCyber ? 2400 : 8000;

    const harmGain = this.ctx.createGain();
    harmGain.gain.value = isCyber ? 0.16 : 0.18;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(isCyber ? level * 0.65 : level, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(lp);
    harm.connect(harmGain);
    harmGain.connect(lp);
    lp.connect(env);

    if (destOverride) {
      env.connect(destOverride);
    } else {
      if (this.dryBus) env.connect(this.dryBus);
      if (this.reverbBus) env.connect(this.reverbBus);
    }

    osc.start(now);
    harm.start(now);
    osc.stop(now + duration + 0.05);
    harm.stop(now + duration + 0.05);
  }

  private playBassNote(freq: number, level: number, duration: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    const isCyber = this.musicStyle === 'cyber2099';
    const osc = this.ctx.createOscillator();
    osc.type = isCyber ? 'sawtooth' : 'triangle';
    osc.frequency.value = freq;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isCyber ? 860 : 520, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(level, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private playStardustGlimmer(speedRatio: number): void {
    if (!this.ctx || !this.ambientBus || this.ctx.state !== 'running' || this.mixMode !== 'sfx') return;

    const baseIdx = Math.floor(Math.random() * CRYSTAL_POOL.length);

    const spawnTone = (freq: number, delaySec: number, peakGain: number, pan: number) => {
      if (!this.ctx || !this.ambientBus) return;
      const t = this.ctx.currentTime + delaySec;
      const decay = 1.25 + Math.random() * 0.6;

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const octOsc = this.ctx.createOscillator();
      octOsc.type = 'sine';
      octOsc.frequency.setValueAtTime(freq * 2, t);
      const octGain = this.ctx.createGain();
      octGain.gain.value = 0.14;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peakGain, t + 0.045);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay);

      osc.connect(env);
      octOsc.connect(octGain);
      octGain.connect(env);

      let out: AudioNode = env;
      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-0.65, Math.min(0.65, pan));
        env.connect(panner);
        out = panner;
      }

      if (this.stardustDryTap) {
        out.connect(this.stardustDryTap);
      } else {
        out.connect(this.ambientBus);
      }
      if (this.stardustRevTap) {
        out.connect(this.stardustRevTap);
      }

      osc.start(t);
      octOsc.start(t);
      osc.stop(t + decay + 0.06);
      octOsc.stop(t + decay + 0.06);
    };

    const pan1 = (Math.random() - 0.5) * 1.3;
    const level = 0.068 + speedRatio * 0.032;
    spawnTone(CRYSTAL_POOL[baseIdx], 0, level, pan1);

    if (speedRatio > 0.45 && Math.random() < 0.4) {
      const intervalMult = Math.random() < 0.5 ? 1.5 : 2.0;
      const delaySec = 0.19 + Math.random() * 0.07;
      spawnTone(CRYSTAL_POOL[baseIdx] * intervalMult, delaySec, level * 0.78, -pan1 * 0.7);
    }
  }

  private triggerSleighBell(
    intensity: number,
    pan = 0,
    destOverride?: AudioNode,
    clusterCount = 4,
    startTimeSec?: number
  ): void {
    if (!this.ctx) return;
    const now = startTimeSec ?? this.ctx.currentTime;
    const count = Math.max(2, Math.min(6, clusterCount));

    let targetNode: AudioNode | null = null;
    if (destOverride) {
      const clusterFilter = this.ctx.createBiquadFilter();
      clusterFilter.type = 'lowpass';
      clusterFilter.frequency.value = 6400;
      clusterFilter.Q.value = 0.6;
      clusterFilter.connect(destOverride);
      targetNode = clusterFilter;
    } else if (this.bellBus) {
      targetNode = this.bellBus;
    } else if (this.dryBus) {
      targetNode = this.dryBus;
    }
    if (!targetNode) return;

    let offsetSec = 0;
    const baseAmp = Math.min(0.24, Math.max(0.06, intensity * 0.185)) / Math.sqrt(count * 0.5);

    for (let i = 0; i < count; i++) {
      if (i > 0) {
        offsetSec += 0.014 + Math.random() * 0.024;
      }
      const t = now + offsetSec;
      const rawPitch = BELL_PITCHES[Math.floor(Math.random() * BELL_PITCHES.length)];
      const f = rawPitch * (0.992 + Math.random() * 0.016);
      const decay = 0.38 + Math.random() * 0.24;
      const attack = 0.008 + Math.random() * 0.006;

      // FM metallic brass bell: brief high-ratio modulator transient blooms into pure singing bell
      const carrier = this.ctx.createOscillator();
      carrier.type = 'sine';
      carrier.frequency.setValueAtTime(f, t);

      const mod = this.ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(f * 2.756, t);

      const modGain = this.ctx.createGain();
      modGain.gain.setValueAtTime(f * 0.85, t);
      modGain.gain.exponentialRampToValueAtTime(0.01, t + 0.055);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);

      // Soft harmonic shimmer overtone (connected in parallel with carrier)
      const shimmer = this.ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(f * 2.005, t);
      const shimmerEnv = this.ctx.createGain();
      shimmerEnv.gain.setValueAtTime(0.0001, t);
      shimmerEnv.gain.linearRampToValueAtTime(baseAmp * 0.28, t + attack);
      shimmerEnv.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.72);

      const bellEnv = this.ctx.createGain();
      bellEnv.gain.setValueAtTime(0.0001, t);
      bellEnv.gain.linearRampToValueAtTime(baseAmp, t + attack);
      bellEnv.gain.exponentialRampToValueAtTime(0.0001, t + decay);

      carrier.connect(bellEnv);
      shimmer.connect(shimmerEnv);

      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        const bellPan = Math.max(-0.75, Math.min(0.75, pan + (Math.random() - 0.5) * 0.44));
        panner.pan.setValueAtTime(bellPan, t);
        bellEnv.connect(panner);
        shimmerEnv.connect(panner);
        panner.connect(targetNode);
      } else {
        bellEnv.connect(targetNode);
        shimmerEnv.connect(targetNode);
      }

      mod.start(t);
      carrier.start(t);
      shimmer.start(t);
      mod.stop(t + 0.075);
      carrier.stop(t + decay + 0.05);
      shimmer.stop(t + decay + 0.05);
    }
  }

  playSkyCinemaChime(): void {
    this.unlock();
    if (!this.ctx || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 587.33, 739.99, 987.77, 1174.66];
    for (let idx = 0; idx < notes.length; idx++) {
      this.playCelestaNote(notes[idx], 0.085, 1.35, undefined, now + idx * 0.08);
    }
  }

  playSparkleChime(): void {
    this.unlock();
    if (!this.ctx || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    for (let idx = 0; idx < notes.length; idx++) {
      this.playCelestaNote(notes[idx], 0.095, 0.9, undefined, now + idx * 0.065);
    }
  }

  playLightWaveChime(): void {
    this.unlock();
    if (!this.ctx || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    // Cascading 10-note Tesla Holiday Light Show arpeggio + syncopated sleigh bells
    const notes = [392.0, 493.88, 587.33, 739.99, 783.99, 987.77, 1174.66, 1479.98, 1567.98, 1975.53];
    for (let idx = 0; idx < notes.length; idx++) {
      this.playCelestaNote(notes[idx], 0.11, 1.15, undefined, now + idx * 0.085);
    }
    const bellMs = [0, 170, 340, 510, 680, 920];
    for (let idx = 0; idx < bellMs.length; idx++) {
      this.triggerSleighBell(0.75, (idx % 2 === 0 ? -1 : 1) * 0.45, undefined, 4, now + bellMs[idx] * 0.001);
    }
  }

  playGlobeShake(): void {
    this.unlock();
    if (!this.ctx || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      this.triggerSleighBell(0.75 - i * 0.12, (i % 2 === 0 ? -1 : 1) * 0.4, undefined, 4, now + i * 0.085);
    }
    this.playSparkleChime();
  }

  playBrakeJingle(): void {
    if (!this.ctx || this.mixMode === 'muted') return;
    const nowMs = performance.now();
    if (nowMs - this.lastBrakeJingleMs < 2200) return;
    this.lastBrakeJingleMs = nowMs;

    const now = this.ctx.currentTime;
    this.triggerSleighBell(0.72, -0.24, undefined, 5, now);
    this.triggerSleighBell(0.52, 0.24, undefined, 4, now + 0.13);
  }

  private speakHoHoHoFallback(): void {
    const fallbackEl = new Audio(this.santaAudioUrl());
    fallbackEl.volume = Math.max(0.55, this.volume);
    fallbackEl.play().catch(() => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance('Ho! Ho! Ho!');
          utter.pitch = 0.55;
          utter.rate = 0.85;
          utter.volume = Math.max(0.55, this.volume);
          window.speechSynthesis.speak(utter);
        } catch {
          // Ignore speech synthesis errors
        }
      }
    });
  }

  playHoHoHo(): void {
    this.unlock();
    this.preloadSantaVoice();
    if (this.mixMode === 'muted') return;

    if (this.ctx && this.santaVoiceBuf && (this.dryBus || this.reverbBus)) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.santaVoiceBuf;
      const g = this.ctx.createGain();
      g.gain.value = 1.25;
      src.connect(g);
      if (this.dryBus) g.connect(this.dryBus);
      if (this.reverbBus) g.connect(this.reverbBus);
      src.start();
    } else {
      this.speakHoHoHoFallback();
    }

    // Rhythmic sleigh-bell jingles & sparkling C-major holiday celesta chord underneath Santa's booming voice
    if (this.ctx) {
      const now = this.ctx.currentTime;
      const bellOffsets = [0, 0.26, 0.52, 0.78];
      for (let idx = 0; idx < bellOffsets.length; idx++) {
        this.triggerSleighBell(0.76, (idx % 2 === 0 ? -1 : 1) * 0.35, undefined, 4, now + bellOffsets[idx]);
      }
      const holidayChord = [523.25, 659.25, 783.99, 1046.5];
      for (let idx = 0; idx < holidayChord.length; idx++) {
        this.playCelestaNote(holidayChord[idx], 0.085, 1.15, undefined, now + 0.12 + idx * 0.045);
      }
    }
  }

  playSnowballSplat(): void {
    this.unlock();
    if (!this.ctx || !this.whiteNoiseBuf || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    bp.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(bp);
    bp.connect(g);
    if (this.dryBus) g.connect(this.dryBus);
    src.start(now);
    src.stop(now + 0.18);
  }

  playRocketRumble(): void {
    if (!this.ctx || !this.whiteNoiseBuf || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, now);
    lp.frequency.exponentialRampToValueAtTime(520, now + 2.4);
    lp.frequency.exponentialRampToValueAtTime(120, now + 5.0);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 5.2);

    src.connect(lp);
    lp.connect(g);
    if (this.dryBus) g.connect(this.dryBus);
    if (this.reverbBus) g.connect(this.reverbBus);
    src.start(now);
    src.stop(now + 5.3);
  }

  playGiftLaunch(): void {
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(g);
    if (this.dryBus) g.connect(this.dryBus);
    if (this.reverbBus) g.connect(this.reverbBus);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playChimneyPop(): void {
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this.playCelestaNote(notes[i], 0.1, 0.42, undefined, now + i * 0.035);
    }
    this.triggerSleighBell(0.7, 0.2, undefined, 4, now);
  }

  playIceScrape(): void {
    if (!this.ctx || !this.whiteNoiseBuf || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const nowMs = performance.now();
    if (nowMs - this.lastScrapeMs < 140) return;
    this.lastScrapeMs = nowMs;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3400 + Math.random() * 900;
    bp.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    src.connect(bp);
    bp.connect(g);
    if (this.dryBus) g.connect(this.dryBus);
    src.start(now, Math.random() * 0.5, 0.11);
  }

  /** Deep dual-blast brass truck horn chord for the Coca-Cola & Tesla Semi convoy */
  playConvoyHorn(): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const bus = this.dryBus ?? this.ctx.destination;
    const now = this.ctx.currentTime;
    const blasts = [
      { start: 0.0, dur: 0.34, gain: 0.22 },
      { start: 0.42, dur: 0.72, gain: 0.26 },
    ];

    for (const blast of blasts) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.9;
      lp.frequency.setValueAtTime(520, now + blast.start);
      lp.frequency.exponentialRampToValueAtTime(1180, now + blast.start + 0.09);
      lp.frequency.exponentialRampToValueAtTime(640, now + blast.start + blast.dur);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + blast.start);
      env.gain.linearRampToValueAtTime(blast.gain, now + blast.start + 0.045);
      env.gain.setValueAtTime(blast.gain * 0.88, now + blast.start + blast.dur * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0001, now + blast.start + blast.dur + 0.14);

      lp.connect(env);
      env.connect(bus);

      for (const hz of CHORD_HZ) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(hz, now + blast.start);
        osc.detune.setValueAtTime((Math.random() - 0.5) * 9, now + blast.start);
        osc.connect(lp);
        osc.start(now + blast.start);
        osc.stop(now + blast.start + blast.dur + 0.16);
      }
    }
  }

  /** Soft festive Swedish church bell toll when driving past an OSM church (26s cooldown) */
  playChurchBells(): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const nowMs = performance.now();
    if (nowMs - this.lastChurchBellMs < 26000) return;
    this.lastChurchBellMs = nowMs;

    const bus = this.dryBus ?? this.ctx.destination;
    const now = this.ctx.currentTime;

    for (let idx = 0; idx < CHURCH_BELLS.length; idx++) {
      const baseHz = CHURCH_BELLS[idx];
      const t = now + idx * 0.52;
      for (let pi = 0; pi < CHURCH_PARTIALS.length; pi++) {
        const p = CHURCH_PARTIALS[pi];
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseHz * p.mult, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(p.amp, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + p.decay + 0.05);
      }
    }
  }

  /** Ascending celebratory celesta arpeggio for Gift Cannon combos & town tree/star bonuses */
  playComboFanfare(combo: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const pitchScale = 1 + Math.min(4, Math.max(0, combo - 2)) * 0.06;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (let idx = 0; idx < notes.length; idx++) {
      this.playCelestaNote(notes[idx] * pitchScale, 0.13, 0.45, undefined, now + idx * 0.045);
    }
    this.triggerSleighBell(0.82, 0.18, undefined, 4, now);
  }

  /** Rising musical sparkle chime scaled by Julmagi tap combo (1..4) */
  playComboChime(combo: number): void {
    this.unlock();
    if (!this.ctx || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;
    const level = Math.max(1, Math.min(4, Math.round(combo)));
    const transpose = Math.pow(2, ((level - 1) * 2) / 12);
    const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
    const count = Math.min(5, 2 + level);
    for (let idx = 0; idx < count; idx++) {
      this.playCelestaNote(notes[idx] * transpose, 0.095 + level * 0.012, 0.58, undefined, now + idx * 0.044);
    }
    if (level >= 2) {
      this.triggerSleighBell(0.45 + level * 0.1, level % 2 === 0 ? -0.26 : 0.26, undefined, 4, now);
    }
  }

  /** Rich magical fanfare when activating a Julmagi power or unlocking a Verkstad upgrade */
  playPowerActivate(): void {
    this.unlock();
    if (!this.ctx || this.mixMode === 'muted') return;
    const now = this.ctx.currentTime;

    // Warm harmonic shimmer pad swell underneath the sparkle arpeggio
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(2800, now + 0.32);
    lp.frequency.exponentialRampToValueAtTime(780, now + 1.15);

    const padEnv = this.ctx.createGain();
    padEnv.gain.setValueAtTime(0.0001, now);
    padEnv.gain.linearRampToValueAtTime(0.11, now + 0.12);
    padEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

    lp.connect(padEnv);
    if (this.dryBus) padEnv.connect(this.dryBus);
    if (this.reverbBus) padEnv.connect(this.reverbBus);

    [261.63, 392.0, 523.25].forEach((hz, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(hz, now);
      osc.detune.setValueAtTime((idx - 1) * 4, now);
      osc.connect(lp);
      osc.start(now);
      osc.stop(now + 1.25);
    });

    const fanfareNotes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98];
    for (let idx = 0; idx < fanfareNotes.length; idx++) {
      this.playCelestaNote(fanfareNotes[idx], 0.12, 0.92, undefined, now + idx * 0.054);
    }

    this.triggerSleighBell(0.82, -0.35, undefined, 4, now);
    this.triggerSleighBell(0.82, 0.35, undefined, 4, now + 0.22);
  }

  // --- Tesla 3-Button Sound Check ---
  testDirect(): void {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dest = this.ctx.destination;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let idx = 0; idx < notes.length; idx++) {
      this.playCelestaNote(notes[idx], 0.16, 0.7, dest, now + idx * 0.08);
    }
    this.triggerSleighBell(0.85, 0, dest, 4, now);
  }

  testMedia(): void {
    this.unlock();
    if (!this.ctx) return;
    if (!this.mediaDest && typeof this.ctx.createMediaStreamDestination === 'function') {
      this.mediaDest = this.ctx.createMediaStreamDestination();
      const el = document.createElement('audio');
      el.autoplay = true;
      el.setAttribute('playsinline', '');
      el.style.display = 'none';
      el.srcObject = this.mediaDest.stream;
      document.body.appendChild(el);
      this.mediaAudioEl = el;
    }
    this.mediaAudioEl?.play().catch(() => {});
    const now = this.ctx.currentTime;
    const dest = this.mediaDest ?? this.ctx.destination;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    for (let idx = 0; idx < notes.length; idx++) {
      this.playCelestaNote(notes[idx], 0.16, 0.7, dest, now + idx * 0.08);
    }
    this.triggerSleighBell(0.85, 0, dest, 4, now);
  }

  testAudioFile(): void {
    if (!this.wavDataUri) {
      this.wavDataUri = buildHolidayChimeWavDataUri();
    }
    const audio = new Audio(this.wavDataUri);
    audio.volume = Math.max(0.5, this.volume);
    audio.play().catch(() => {});
  }

  getDiagnostics(): AudioDiagnostics {
    let outputDb = -100;
    if (this.ctx && this.analyser && this.analyserBuf && this.ctx.state === 'running') {
      this.analyser.getFloatTimeDomainData(this.analyserBuf);
      let sum = 0;
      for (let i = 0; i < this.analyserBuf.length; i++) {
        sum += this.analyserBuf[i] * this.analyserBuf[i];
      }
      const rms = Math.sqrt(sum / this.analyserBuf.length);
      if (rms > 1e-5) {
        outputDb = Math.max(-100, Math.round(20 * Math.log10(rms)));
      }
    }
    return {
      state: this.ctx ? this.ctx.state : 'uninitialized',
      sampleRate: this.ctx ? this.ctx.sampleRate : 0,
      routing: this.routing,
      outputDb,
    };
  }

  dispose(): void {
    if (this.micStream) {
      this.micStream.getTracks().forEach((tr) => tr.stop());
      this.micStream = null;
    }
    if (this.mediaAudioEl) {
      this.mediaAudioEl.pause();
      this.mediaAudioEl.remove();
      this.mediaAudioEl = null;
    }
    this.ambientBus = null;
    this.ambientReverbSend = null;
    this.bellBus = null;
    this.bellDryTap = null;
    this.bellRevTap = null;
    this.stardustDryTap = null;
    this.stardustRevTap = null;
    this.windGain = null;
    this.windFilter = null;
    this.windPanner = null;
    this.plaidFilter = null;
    this.plaidGain = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
