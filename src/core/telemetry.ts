export type DriveSource = 'gps' | 'demo' | 'manual';
export type GpsStatus = 'off' | 'searching' | 'active' | 'error';

export interface TelemetryFrame {
  source: DriveSource;
  gpsStatus: GpsStatus;
  speedKmh: number;
  rawSpeedKmh: number;
  acceleration: number; // m/s^2
  turnRate: number; // -1 (hard left) .. +1 (hard right)
  headingDeg: number; // 0..360 (0 = North)
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  northPoleDistanceKm: number;
  northPoleRelativeBearingDeg: number;
  isMoving: boolean;
  isAccelerating: boolean;
  isBraking: boolean;
  isPlaidSpeed: boolean;
  tripKm: number;
  tunnelBlend: number; // 0..1
  inTunnel: boolean;
  forceTunnel: boolean;
  reindeerGearKey: 'park' | 'trot' | 'dash' | 'prance' | 'comet' | 'blitzen' | 'plaid';
  elapsedSec: number;
}

const DEFAULT_LAT = 59.3293; // Stockholm fallback until GPS fix
const DEFAULT_LON = 18.0686;
const MOVING_FIX_TIMEOUT_MS = 4500;
const WATCH_TIMEOUT_MS = 8000;
const TUNNEL_GRACE_MS = 20000;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes shortest signed angle delta (-180..+180) safe across 359° <-> 1°.
 */
function wrapAngleDelta(newDeg: number, oldDeg: number): number {
  return ((newDeg - oldDeg + 540) % 360) - 180;
}

/**
 * Great-circle-ish / spherical distance to geographic North Pole (90° N) in km.
 */
function distanceToNorthPoleKm(latDeg: number): number {
  return Math.max(0, (90 - latDeg) * 111.32);
}

export class TelemetryEngine {
  private source: DriveSource = 'demo';
  private gpsStatus: GpsStatus = 'off';
  private watchId: number | null = null;

  private rawSpeedKmh = 0;
  private smoothedSpeedKmh = 0;
  private prevSmoothedSpeedMs = 0;
  private smoothedAccel = 0;

  private rawTurnRate = 0;
  private smoothedTurnRate = 0;

  private headingDeg = 18;
  private prevGpsHeadingDeg: number | null = null;
  private prevGpsTimeMs: number | null = null;
  private lastGpsFixMs = 0;
  private wasMovingBeforeGpsLoss = false;
  private watchGeneration = 0;

  private latitude = DEFAULT_LAT;
  private longitude = DEFAULT_LON;
  private accuracyMeters: number | null = null;

  private manualSpeedKmh = 58;
  private manualTurnRate = 0;

  private demoElapsed = 0;
  private totalElapsed = 0;
  private tripKm = 0;

  private forceTunnel = false;
  private tunnelBlend = 0;

  private readonly demoSampleOut = { speedKmh: 0, turnRate: 0 };
  private readonly frameOut: TelemetryFrame = {
    source: 'demo',
    gpsStatus: 'off',
    speedKmh: 0,
    rawSpeedKmh: 0,
    acceleration: 0,
    turnRate: 0,
    headingDeg: 18,
    latitude: DEFAULT_LAT,
    longitude: DEFAULT_LON,
    accuracyMeters: null,
    northPoleDistanceKm: 0,
    northPoleRelativeBearingDeg: 0,
    isMoving: false,
    isAccelerating: false,
    isBraking: false,
    isPlaidSpeed: false,
    tripKm: 0,
    tunnelBlend: 0,
    inTunnel: false,
    forceTunnel: false,
    reindeerGearKey: 'park',
    elapsedSec: 0,
  };

  constructor(initialSource: DriveSource = 'demo') {
    this.setSource(initialSource);
  }

  getSource(): DriveSource {
    return this.source;
  }

  setSource(source: DriveSource): void {
    if (this.source === source && (source !== 'gps' || this.watchId !== null)) {
      return;
    }
    this.source = source;
    if (source === 'gps') {
      this.startGpsWatch();
    } else {
      this.stopGpsWatch();
    }
  }

  setManualSpeed(kmh: number): void {
    this.manualSpeedKmh = clamp(kmh, 0, 160);
  }

  getManualSpeed(): number {
    return this.manualSpeedKmh;
  }

  setManualTurn(turn: number): void {
    this.manualTurnRate = clamp(turn, -1, 1);
  }

  getManualTurn(): number {
    return this.manualTurnRate;
  }

  setForceTunnel(force: boolean): void {
    this.forceTunnel = force;
  }

  getForceTunnel(): boolean {
    return this.forceTunnel;
  }

  // Keep the last position and heading for the map, never the old velocity.
  private clearGpsMotion(): void {
    this.rawSpeedKmh = this.smoothedSpeedKmh = this.prevSmoothedSpeedMs = 0;
    this.rawTurnRate = this.smoothedTurnRate = this.smoothedAccel = 0;
    this.prevGpsTimeMs = this.prevGpsHeadingDeg = this.accuracyMeters = null;
  }

  private startGpsWatch(): void {
    if (this.watchId !== null) return;
    this.clearGpsMotion();
    this.wasMovingBeforeGpsLoss = false;
    this.gpsStatus = 'searching';
    this.lastGpsFixMs = performance.now();
    const generation = ++this.watchGeneration;
    try {
      this.watchId = navigator.geolocation.watchPosition(
        pos => {
          if (generation === this.watchGeneration) this.handleGpsPosition(pos);
        },
        err => {
          if (generation === this.watchGeneration) this.handleGpsError(err);
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: WATCH_TIMEOUT_MS }
      );
    } catch {
      // Unavailable geolocation or a browser policy blocking access.
      this.gpsStatus = 'error';
    }
  }

  private stopGpsWatch(): void {
    this.watchGeneration++;
    if (this.watchId !== null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    this.gpsStatus = 'off';
    this.wasMovingBeforeGpsLoss = false;
  }

  private handleGpsPosition(pos: GeolocationPosition): void {
    const now = performance.now();
    const { latitude, longitude, speed, accuracy } = pos.coords;
    let heading = pos.coords.heading;
    const east = (longitude - this.longitude) * 111320 * Math.cos(latitude * Math.PI / 180);
    const north = (latitude - this.latitude) * 110540;
    const meters = Math.hypot(east, north);
    const seconds = (now - this.lastGpsFixMs) / 1000;
    const movingFix = this.gpsStatus === 'active' && seconds > 0.2 && seconds < 20 &&
      meters > Math.max(3, accuracy * 0.6) && meters / seconds < 80;
    if (!Number.isFinite(heading) && movingFix) heading = Math.atan2(east, north) * 180 / Math.PI;

    this.latitude = latitude;
    this.longitude = longitude;
    this.accuracyMeters = Number.isFinite(accuracy) ? accuracy : null;
    this.gpsStatus = 'active';

    const speedKmh = speed !== null && Number.isFinite(speed) && speed >= 0 ? speed * 3.6 : movingFix ? meters / seconds * 3.6 : 0;
    this.rawSpeedKmh = speedKmh;
    if (speedKmh > 15) {
      this.wasMovingBeforeGpsLoss = true;
    } else if (speedKmh < 3) {
      this.wasMovingBeforeGpsLoss = false;
    }

    if (heading !== null && Number.isFinite(heading) && speedKmh > 3) {
      if (this.prevGpsHeadingDeg !== null && this.prevGpsTimeMs !== null) {
        const dtSec = Math.max(0.2, (now - this.prevGpsTimeMs) / 1000);
        const delta = wrapAngleDelta(heading, this.prevGpsHeadingDeg);
        const degPerSec = delta / dtSec;
        // ~18 deg/s maps to full turn signal (-1..1)
        this.rawTurnRate = clamp(degPerSec / 18, -1, 1);
      }
      this.prevGpsHeadingDeg = heading;
      this.prevGpsTimeMs = now;
      this.headingDeg = ((heading % 360) + 360) % 360;
    } else {
      this.rawTurnRate = 0;
    }

    this.lastGpsFixMs = now;
  }

  private handleGpsError(err?: GeolocationPositionError): void {
    this.clearGpsMotion();
    if (err?.code === 1) { // PERMISSION_DENIED
      this.stopGpsWatch();
      if (!this.forceTunnel) this.tunnelBlend = 0;
    }
    // A temporary outage can recover on the same watch. Offer manual
    // retry after the grace period even if the browser goes completely quiet.
    this.gpsStatus = this.wasMovingBeforeGpsLoss &&
      performance.now() - this.lastGpsFixMs < TUNNEL_GRACE_MS ? 'searching' : 'error';
  }

  /**
   * 90-second cinematic demo loop:
   * 0-6s: cozy village stop (0 km/h)
   * 6-24s: gentle acceleration to 45 km/h with gentle S-curves
   * 24-46s: country cruise ~74 km/h with scenic sweeps
   * 46-70s: highway Plaid sprint up to 112 km/h (triggers Plaid Flight!)
   * 70-84s: smooth deceleration down to 0 km/h
   * 84-90s: gentle village stop
   */
  private sampleDemoDrive(elapsedSec: number): { speedKmh: number; turnRate: number } {
    const t = elapsedSec % 90;
    let speedKmh = 0;
    let turnRate = 0;

    if (t < 6) {
      speedKmh = 0;
      turnRate = 0;
    } else if (t < 24) {
      const p = smoothstep(6, 16, t);
      speedKmh = lerp(0, 46, p) + Math.sin(t * 0.9) * 2.5;
      turnRate = Math.sin((t - 6) * 0.55) * 0.52;
    } else if (t < 46) {
      const p = smoothstep(24, 34, t);
      speedKmh = lerp(46, 75, p) + Math.sin(t * 0.6) * 3;
      turnRate = Math.sin((t - 18) * 0.36) * 0.44;
    } else if (t < 70) {
      const up = smoothstep(46, 54, t);
      speedKmh = lerp(75, 112, up) + Math.sin(t * 0.45) * 3.5;
      turnRate = Math.sin((t - 40) * 0.25) * 0.28;
    } else if (t < 84) {
      const down = smoothstep(70, 82, t);
      speedKmh = lerp(112, 0, down);
      turnRate = (1 - down) * Math.sin(t * 0.5) * 0.3;
    } else {
      speedKmh = 0;
      turnRate = 0;
    }

    this.demoSampleOut.speedKmh = Math.max(0, speedKmh);
    this.demoSampleOut.turnRate = turnRate;
    return this.demoSampleOut;
  }

  update(dt: number): TelemetryFrame {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.totalElapsed += safeDt;

    if (this.source === 'demo') {
      this.demoElapsed += safeDt;
      const demo = this.sampleDemoDrive(this.demoElapsed);
      this.rawSpeedKmh = demo.speedKmh;
      this.rawTurnRate = demo.turnRate;
      this.headingDeg = ((this.headingDeg + demo.turnRate * 14 * safeDt) % 360 + 360) % 360;
    } else if (this.source === 'manual') {
      this.rawSpeedKmh = this.manualSpeedKmh;
      this.rawTurnRate = this.manualTurnRate;
      this.headingDeg = ((this.headingDeg + this.manualTurnRate * 22 * safeDt) % 360 + 360) % 360;
    } else if (this.source === 'gps') {
      // Gently decay turn rate when no new GPS sample arrives for a moment
      const msSinceFix = performance.now() - this.lastGpsFixMs;
      // Stationary browsers need not keep reporting identical positions.
      if (this.gpsStatus === 'active' && this.rawSpeedKmh > 0 && msSinceFix > MOVING_FIX_TIMEOUT_MS) {
        this.handleGpsError();
      } else if (this.gpsStatus === 'searching' &&
                 msSinceFix >= (this.wasMovingBeforeGpsLoss ? TUNNEL_GRACE_MS : WATCH_TIMEOUT_MS)) {
        this.gpsStatus = 'error';
      } else if (msSinceFix > 2200) {
        this.rawTurnRate = lerp(this.rawTurnRate, 0, safeDt * 1.5);
      }
    }

    // Exponential smoothing for buttery animations
    const speedAlpha = 1 - Math.exp(-safeDt * 4.5);
    const turnAlpha = 1 - Math.exp(-safeDt * 5.0);
    this.smoothedSpeedKmh = lerp(this.smoothedSpeedKmh, this.rawSpeedKmh, speedAlpha);
    this.smoothedTurnRate = lerp(this.smoothedTurnRate, this.rawTurnRate, turnAlpha);

    // Derive smoothed acceleration (m/s^2)
    const speedMs = this.smoothedSpeedKmh / 3.6;
    const instantAccel = (speedMs - this.prevSmoothedSpeedMs) / safeDt;
    this.prevSmoothedSpeedMs = speedMs;
    const accelAlpha = 1 - Math.exp(-safeDt * 5.5);
    this.smoothedAccel = lerp(this.smoothedAccel, clamp(instantAccel, -8, 8), accelAlpha);

    // Integrate trip odometer
    this.tripKm += (this.smoothedSpeedKmh / 3600) * safeDt;

    // Tunnel detection: manual override OR GPS stall while previously moving (> 15 km/h)
    const autoTunnel = this.source === 'gps' && this.gpsStatus === 'searching' && this.wasMovingBeforeGpsLoss;
    const targetTunnel = this.forceTunnel || autoTunnel ? 1 : 0;
    const tunnelAlpha = 1 - Math.exp(-safeDt * 2.4);
    this.tunnelBlend = lerp(this.tunnelBlend, targetTunnel, tunnelAlpha);
    if (this.tunnelBlend < 0.002 && targetTunnel === 0) this.tunnelBlend = 0;

    // Real North Pole relative bearing: 0° = straight ahead toward North Pole
    const northPoleDistanceKm = distanceToNorthPoleKm(this.latitude);
    const northPoleRelativeBearingDeg = (((0 - this.headingDeg) % 360) + 360) % 360;

    const gearKey = this.computeReindeerGear(this.smoothedSpeedKmh);

    const out = this.frameOut;
    out.source = this.source;
    out.gpsStatus = this.gpsStatus;
    out.speedKmh = this.smoothedSpeedKmh;
    out.rawSpeedKmh = this.rawSpeedKmh;
    out.acceleration = this.smoothedAccel;
    out.turnRate = this.smoothedTurnRate;
    out.headingDeg = this.headingDeg;
    out.latitude = this.latitude;
    out.longitude = this.longitude;
    out.accuracyMeters = this.accuracyMeters;
    out.northPoleDistanceKm = northPoleDistanceKm;
    out.northPoleRelativeBearingDeg = northPoleRelativeBearingDeg;
    out.isMoving = this.smoothedSpeedKmh > 1.8;
    out.isAccelerating = this.smoothedAccel > 0.65;
    out.isBraking = this.smoothedAccel < -0.75;
    out.isPlaidSpeed = this.smoothedSpeedKmh >= 85;
    out.tripKm = this.tripKm;
    out.tunnelBlend = this.tunnelBlend;
    out.inTunnel = this.tunnelBlend > 0.35;
    out.forceTunnel = this.forceTunnel;
    out.reindeerGearKey = gearKey;
    out.elapsedSec = this.totalElapsed;
    return out;
  }

  private computeReindeerGear(kmh: number): TelemetryFrame['reindeerGearKey'] {
    if (kmh < 2) return 'park';
    if (kmh < 22) return 'trot';
    if (kmh < 45) return 'dash';
    if (kmh < 68) return 'prance';
    if (kmh < 88) return 'comet';
    if (kmh < 110) return 'blitzen';
    return 'plaid';
  }

  dispose(): void {
    this.stopGpsWatch();
  }
}
