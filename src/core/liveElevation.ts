/// <reference types="vite/client" />
import * as THREE from 'three';
import { isConstrainedGpu } from './deviceProfile';
import ElevationWorker from './elevationWorker?worker';
import type { ElevationWorkerResponse } from './elevationWorker';

const ZOOM = 14;
const GRID_COUNT = 1 << ZOOM; // 16384
const TILE_PX = 256;
const METERS_PER_DEG_LAT = 110540;
const METERS_PER_DEG_LON_EQ = 111320;
const MAX_CACHED_TILES = isConstrainedGpu() ? 25 : 49;

interface TileEntry {
  status: 'loading' | 'ready' | 'failed';
  heights?: Float32Array;
}

function latLonToTileFloat(lat: number, lon: number): { fx: number; fy: number } {
  const clampedLat = THREE.MathUtils.clamp(lat, -85.05, 85.05);
  const rad = (clampedLat * Math.PI) / 180;
  const fx = ((lon + 180) / 360) * GRID_COUNT;
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * GRID_COUNT;
  return { fx, fy };
}

let sharedDecodeCanvas: HTMLCanvasElement | null = null;
let sharedDecodeCtx: CanvasRenderingContext2D | null = null;

function decodeTerrariumTile(img: ImageBitmap | HTMLImageElement): Float32Array | null {
  try {
    if (!sharedDecodeCanvas) {
      sharedDecodeCanvas = document.createElement('canvas');
      sharedDecodeCanvas.width = TILE_PX;
      sharedDecodeCanvas.height = TILE_PX;
      sharedDecodeCtx = sharedDecodeCanvas.getContext('2d', { willReadFrequently: true });
    }
    const ctx = sharedDecodeCtx;
    if (!ctx) return null;
    ctx.clearRect(0, 0, TILE_PX, TILE_PX);
    ctx.drawImage(img, 0, 0, TILE_PX, TILE_PX);
    const { data } = ctx.getImageData(0, 0, TILE_PX, TILE_PX);
    const heights = new Float32Array(TILE_PX * TILE_PX);
    for (let i = 0, p = 0; i < heights.length; i++, p += 4) {
      heights[i] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
    }
    return heights;
  } catch {
    return null;
  }
}

const GRID_N = 129;
const GRID_HALF_M = 760;
const GRID_STEP_M = (GRID_HALF_M * 2) / (GRID_N - 1); // 11.875m

const scratchFxCenter = new Float64Array(GRID_N);
const scratchFxMinus = new Float64Array(GRID_N);
const scratchFxPlus = new Float64Array(GRID_N);
const scratchFyCenter = new Float64Array(GRID_N);
const scratchFyMinus = new Float64Array(GRID_N);
const scratchFyPlus = new Float64Array(GRID_N);

export class LiveElevationManager {
  private readonly cache = new Map<string, TileEntry>();
  private version = 0;
  private anchorDatumM: number | undefined;
  private inFlightCount = 0;
  private pendingNotify = false;
  private notifyTimer?: number;
  private cachedSamplerKey = '';
  private cachedSamplerFn?: (x: number, z: number) => number;
  private readonly gridBuf = new Float32Array(GRID_N * GRID_N);
  private worker: Worker | null | undefined = undefined;
  private nextWorkerReqId = 1;
  private pendingWorkerReqs = new Map<
    number,
    { resolve: (res: Float32Array | null) => void; url: string }
  >();
  private cacheEvictionGen = 0;
  private recentBounds: Array<{
    tx: number;
    ty: number;
    minTx: number;
    maxTx: number;
    minTy: number;
    maxTy: number;
    evictGen: number;
  }> = [];

  getVersion(): number {
    return this.version;
  }

  update(lat: number, lon: number, enabled: boolean): void {
    if (!enabled || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const { fx, fy } = latLonToTileFloat(lat, lon);
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);

    const lonScale = METERS_PER_DEG_LON_EQ * Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    const dLat = (GRID_HALF_M + 20) / METERS_PER_DEG_LAT;
    const dLon = (GRID_HALF_M + 20) / lonScale;
    const minTile = latLonToTileFloat(lat + dLat, lon - dLon);
    const maxTile = latLonToTileFloat(lat - dLat, lon + dLon);
    const minTx = Math.max(tx - 2, Math.floor(minTile.fx));
    const maxTx = Math.min(tx + 2, Math.floor(maxTile.fx));
    const minTy = Math.max(ty - 2, Math.floor(minTile.fy));
    const maxTy = Math.min(ty + 2, Math.floor(maxTile.fy));

    for (let i = 0; i < this.recentBounds.length; i++) {
      const b = this.recentBounds[i];
      if (
        b.evictGen === this.cacheEvictionGen &&
        b.tx === tx &&
        b.ty === ty &&
        b.minTx === minTx &&
        b.maxTx === maxTx &&
        b.minTy === minTy &&
        b.maxTy === maxTy
      ) {
        return;
      }
    }

    // Fetch center tile first + every tile intersecting +-GRID_HALF_M around (lat, lon)
    this.ensureTile(tx, ty);
    for (let y = minTy; y <= maxTy; y++) {
      for (let x = minTx; x <= maxTx; x++) {
        if (x === tx && y === ty) continue;
        this.ensureTile(x, y);
      }
    }

    if (this.recentBounds.length >= 2) {
      this.recentBounds.shift();
    }
    this.recentBounds.push({
      tx,
      ty,
      minTx,
      maxTx,
      minTy,
      maxTy,
      evictGen: this.cacheEvictionGen,
    });
  }

  private flushVersionUpdate(): void {
    if (this.notifyTimer !== undefined) {
      window.clearTimeout(this.notifyTimer);
      this.notifyTimer = undefined;
    }
    this.pendingNotify = false;
    this.version += 1;
  }

  private scheduleCoalescedNotify(succeeded: boolean): void {
    if (succeeded) {
      this.pendingNotify = true;
    }
    if (!this.pendingNotify) return;
    if (this.inFlightCount === 0 || this.version === 0) {
      this.flushVersionUpdate();
    } else if (this.notifyTimer === undefined) {
      this.notifyTimer = window.setTimeout(() => this.flushVersionUpdate(), 280);
    }
  }

  private ensureTile(rawX: number, rawY: number): void {
    const tx = ((rawX % GRID_COUNT) + GRID_COUNT) % GRID_COUNT;
    const ty = THREE.MathUtils.clamp(rawY, 0, GRID_COUNT - 1);
    const key = `${ZOOM}/${tx}/${ty}`;
    const existing = this.cache.get(key);
    if (existing) {
      if (this.cache.size >= MAX_CACHED_TILES - 8) {
        this.cache.delete(key);
        this.cache.set(key, existing);
      }
      return;
    }

    if (this.cache.size >= MAX_CACHED_TILES) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
        this.cacheEvictionGen++;
      }
    }

    const entry: TileEntry = { status: 'loading' };
    this.cache.set(key, entry);
    this.inFlightCount += 1;

    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${tx}/${ty}.png`;
    this.fetchTile(url)
      .then(heights => {
        this.inFlightCount = Math.max(0, this.inFlightCount - 1);
        if (!heights) {
          entry.status = 'failed';
          this.scheduleCoalescedNotify(false);
          return;
        }
        entry.heights = heights;
        entry.status = 'ready';
        this.scheduleCoalescedNotify(true);
      })
      .catch(() => {
        this.inFlightCount = Math.max(0, this.inFlightCount - 1);
        entry.status = 'failed';
        this.scheduleCoalescedNotify(false);
      });
  }

  private getWorker(): Worker | null {
    if (this.worker !== undefined) return this.worker;
    if (typeof Worker === 'undefined') {
      this.worker = null;
      return null;
    }
    try {
      const worker = new ElevationWorker();
      worker.onmessage = (ev: MessageEvent<ElevationWorkerResponse>) => {
        const msg = ev.data;
        if (!msg) return;
        const pending = this.pendingWorkerReqs.get(msg.reqId);
        if (!pending) return;
        this.pendingWorkerReqs.delete(msg.reqId);
        if (msg.type === 'ok') {
          pending.resolve(new Float32Array(msg.buffer));
        } else if (msg.type === 'unsupported') {
          this.worker = null;
          try {
            worker.terminate();
          } catch {
            // Ignore terminate error
          }
          void this.fetchTileMainThread(pending.url).then(pending.resolve, () => pending.resolve(null));
        } else {
          pending.resolve(null);
        }
      };
      worker.onerror = () => {
        this.worker = null;
        for (const [id, pending] of this.pendingWorkerReqs) {
          this.pendingWorkerReqs.delete(id);
          void this.fetchTileMainThread(pending.url).then(pending.resolve, () => pending.resolve(null));
        }
        try {
          worker.terminate();
        } catch {
          // Ignore terminate error
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      this.worker = null;
      return null;
    }
  }

  private async fetchTile(url: string): Promise<Float32Array | null> {
    const worker = this.getWorker();
    if (!worker) {
      return this.fetchTileMainThread(url);
    }
    return new Promise<Float32Array | null>((resolve) => {
      const reqId = this.nextWorkerReqId++;
      this.pendingWorkerReqs.set(reqId, { resolve, url });
      try {
        worker.postMessage({ type: 'tile', reqId, url });
      } catch {
        this.pendingWorkerReqs.delete(reqId);
        this.worker = null;
        void this.fetchTileMainThread(url).then(resolve, () => resolve(null));
      }
    });
  }

  private async fetchTileMainThread(url: string): Promise<Float32Array | null> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(url, { mode: 'cors', signal: controller.signal });
      if (!response.ok) return null;
      const blob = await response.blob();
      if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(blob);
        try {
          return decodeTerrariumTile(bitmap);
        } finally {
          bitmap.close();
        }
      }
      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Tile image decode failed'));
          el.src = objectUrl;
        });
        return decodeTerrariumTile(img);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }

  private sampleGlobalPixel(gx: number, gy: number): number | undefined {
    const tx = ((Math.floor(gx / TILE_PX) % GRID_COUNT) + GRID_COUNT) % GRID_COUNT;
    const ty = THREE.MathUtils.clamp(Math.floor(gy / TILE_PX), 0, GRID_COUNT - 1);
    const entry = this.cache.get(`${ZOOM}/${tx}/${ty}`);
    if (!entry || entry.status !== 'ready' || !entry.heights) return undefined;
    const px = ((gx % TILE_PX) + TILE_PX) % TILE_PX;
    const py = THREE.MathUtils.clamp(gy - ty * TILE_PX, 0, TILE_PX - 1);
    return entry.heights[py * TILE_PX + px];
  }

  private sampleMetersAbs(lat: number, lon: number, fallbackTx?: number, fallbackTy?: number): number | undefined {
    const { fx, fy } = latLonToTileFloat(lat, lon);
    const gpx = fx * TILE_PX - 0.5;
    const gpy = fy * TILE_PX - 0.5;
    const x0 = Math.floor(gpx);
    const y0 = Math.floor(gpy);
    const x1 = x0 + 1;
    const y1 = y0 + 1;
    const txFrac = gpx - x0;
    const tyFrac = gpy - y0;

    let h00 = this.sampleGlobalPixel(x0, y0);
    if (h00 === undefined && fallbackTx !== undefined && fallbackTy !== undefined) {
      const fb = this.cache.get(`${ZOOM}/${fallbackTx}/${fallbackTy}`);
      if (!fb || fb.status !== 'ready' || !fb.heights) return undefined;
      const cx = THREE.MathUtils.clamp(Math.round(fx * TILE_PX - fallbackTx * TILE_PX), 0, TILE_PX - 1);
      const cy = THREE.MathUtils.clamp(Math.round(fy * TILE_PX - fallbackTy * TILE_PX), 0, TILE_PX - 1);
      return fb.heights[cy * TILE_PX + cx];
    }
    if (h00 === undefined) return undefined;

    const h10 = this.sampleGlobalPixel(x1, y0) ?? h00;
    const h01 = this.sampleGlobalPixel(x0, y1) ?? h00;
    const h11 = this.sampleGlobalPixel(x1, y1) ?? h10;

    const top = THREE.MathUtils.lerp(h00, h10, txFrac);
    const bot = THREE.MathUtils.lerp(h01, h11, txFrac);
    return THREE.MathUtils.lerp(top, bot, tyFrac);
  }

  getAbsoluteElevationM(lat: number, lon: number): number | undefined {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
    return this.sampleMetersAbs(lat, lon);
  }

  getSampler(originLat: number, originLon: number): ((x: number, z: number) => number) | undefined {
    if (!Number.isFinite(originLat) || !Number.isFinite(originLon)) return undefined;
    const samplerKey = `${originLat}:${originLon}:${this.version}`;
    if (samplerKey === this.cachedSamplerKey && this.cachedSamplerFn) {
      return this.cachedSamplerFn;
    }

    const center = latLonToTileFloat(originLat, originLon);
    const centerTx = ((Math.floor(center.fx) % GRID_COUNT) + GRID_COUNT) % GRID_COUNT;
    const centerTy = THREE.MathUtils.clamp(Math.floor(center.fy), 0, GRID_COUNT - 1);
    const localCenterDatum = this.sampleMetersAbs(originLat, originLon, centerTx, centerTy);
    if (localCenterDatum === undefined) return undefined;

    if (this.anchorDatumM === undefined || Math.abs(localCenterDatum - this.anchorDatumM) > 45) {
      this.anchorDatumM = localCenterDatum;
    }
    const datum = this.anchorDatumM;

    // Cache surrounding 5x5 tile pointers once so zero string/Map allocations occur during bake
    const tileGrid: Array<Float32Array | undefined> = new Array(25);
    for (let dy = -2; dy <= 2; dy++) {
      const ty = THREE.MathUtils.clamp(centerTy + dy, 0, GRID_COUNT - 1);
      for (let dx = -2; dx <= 2; dx++) {
        const tx = ((centerTx + dx) % GRID_COUNT + GRID_COUNT) % GRID_COUNT;
        const entry = this.cache.get(`${ZOOM}/${tx}/${ty}`);
        tileGrid[(dy + 2) * 5 + (dx + 2)] = entry?.status === 'ready' ? entry.heights : undefined;
      }
    }
    const centerTile = tileGrid[12];

    const samplePixelCached = (gx: number, gy: number): number | undefined => {
      const tx = ((Math.floor(gx / TILE_PX) % GRID_COUNT) + GRID_COUNT) % GRID_COUNT;
      const ty = THREE.MathUtils.clamp(Math.floor(gy / TILE_PX), 0, GRID_COUNT - 1);
      let dtx = tx - centerTx;
      if (dtx > GRID_COUNT * 0.5) dtx -= GRID_COUNT;
      else if (dtx < -GRID_COUNT * 0.5) dtx += GRID_COUNT;
      const dty = ty - centerTy;
      let heights: Float32Array | undefined;
      if (dtx >= -2 && dtx <= 2 && dty >= -2 && dty <= 2) {
        heights = tileGrid[(dty + 2) * 5 + (dtx + 2)];
      } else {
        const fallbackEntry = this.cache.get(`${ZOOM}/${tx}/${ty}`);
        heights = fallbackEntry?.status === 'ready' ? fallbackEntry.heights : undefined;
      }
      if (!heights) return undefined;
      const px = ((gx % TILE_PX) + TILE_PX) % TILE_PX;
      const py = THREE.MathUtils.clamp(gy - ty * TILE_PX, 0, TILE_PX - 1);
      return heights[py * TILE_PX + px];
    };

    const sampleTileFloatCached = (fx: number, fy: number): number | undefined => {
      const gpx = fx * TILE_PX - 0.5;
      const gpy = fy * TILE_PX - 0.5;
      const x0 = Math.floor(gpx);
      const y0 = Math.floor(gpy);
      const txFrac = gpx - x0;
      const tyFrac = gpy - y0;

      const h00 = samplePixelCached(x0, y0);
      if (h00 === undefined) {
        if (!centerTile) return undefined;
        const cx = THREE.MathUtils.clamp(Math.round(fx * TILE_PX - centerTx * TILE_PX), 0, TILE_PX - 1);
        const cy = THREE.MathUtils.clamp(Math.round(fy * TILE_PX - centerTy * TILE_PX), 0, TILE_PX - 1);
        return centerTile[cy * TILE_PX + cx];
      }
      const h10 = samplePixelCached(x0 + 1, y0) ?? h00;
      const h01 = samplePixelCached(x0, y0 + 1) ?? h00;
      const h11 = samplePixelCached(x0 + 1, y0 + 1) ?? h10;
      return THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(h00, h10, txFrac),
        THREE.MathUtils.lerp(h01, h11, txFrac),
        tyFrac
      );
    };

    const lonScale = METERS_PER_DEG_LON_EQ * Math.max(0.15, Math.cos((originLat * Math.PI) / 180));
    const d = 4.5;
    const fxCenter = scratchFxCenter;
    const fxMinus = scratchFxMinus;
    const fxPlus = scratchFxPlus;
    const fyCenter = scratchFyCenter;
    const fyMinus = scratchFyMinus;
    const fyPlus = scratchFyPlus;

    for (let i = 0; i < GRID_N; i++) {
      const coord = -GRID_HALF_M + i * GRID_STEP_M;
      fxCenter[i] = latLonToTileFloat(originLat, originLon + coord / lonScale).fx;
      fxMinus[i] = latLonToTileFloat(originLat, originLon + (coord - d) / lonScale).fx;
      fxPlus[i] = latLonToTileFloat(originLat, originLon + (coord + d) / lonScale).fx;
      fyCenter[i] = latLonToTileFloat(originLat - coord / METERS_PER_DEG_LAT, originLon).fy;
      fyMinus[i] = latLonToTileFloat(originLat - (coord - d) / METERS_PER_DEG_LAT, originLon).fy;
      fyPlus[i] = latLonToTileFloat(originLat - (coord + d) / METERS_PER_DEG_LAT, originLon).fy;
    }

    const baked = this.gridBuf;
    for (let gz = 0; gz < GRID_N; gz++) {
      const z = -GRID_HALF_M + gz * GRID_STEP_M;
      const fyC = fyCenter[gz];
      const fyN = fyMinus[gz];
      const fyS = fyPlus[gz];
      const rowOffset = gz * GRID_N;
      for (let gx = 0; gx < GRID_N; gx++) {
        const x = -GRID_HALF_M + gx * GRID_STEP_M;
        const dist = Math.hypot(x, z);
        if (dist >= 746) {
          baked[rowOffset + gx] = 0;
          continue;
        }
        const fxC = fxCenter[gx];
        const c = sampleTileFloatCached(fxC, fyC);
        if (c === undefined) {
          baked[rowOffset + gx] = 0;
          continue;
        }
        const n = sampleTileFloatCached(fxC, fyN) ?? c;
        const s = sampleTileFloatCached(fxC, fyS) ?? c;
        const w = sampleTileFloatCached(fxMinus[gx], fyC) ?? c;
        const e = sampleTileFloatCached(fxPlus[gx], fyC) ?? c;
        const smoothAbs = c * 0.52 + (n + s + w + e) * 0.12;
        const fade = 1 - THREE.MathUtils.smoothstep(dist, 680, 745);
        baked[rowOffset + gx] = THREE.MathUtils.clamp((smoothAbs - datum) * 1.05, -45, 75) * fade;
      }
    }

    const invStep = 1 / GRID_STEP_M;
    const maxIdx = GRID_N - 2;
    const sampler = (x: number, z: number): number => {
      const gx = (x + GRID_HALF_M) * invStep;
      const gz = (z + GRID_HALF_M) * invStep;
      if (gx < 0 || gz < 0 || gx >= GRID_N - 1 || gz >= GRID_N - 1) return 0;
      const ix = Math.min(maxIdx, Math.floor(gx));
      const iz = Math.min(maxIdx, Math.floor(gz));
      const tx = gx - ix;
      const tz = gz - iz;
      const i00 = iz * GRID_N + ix;
      const h00 = baked[i00];
      const h10 = baked[i00 + 1];
      const h01 = baked[i00 + GRID_N];
      const h11 = baked[i00 + GRID_N + 1];
      const top = h00 + (h10 - h00) * tx;
      const bot = h01 + (h11 - h01) * tx;
      return top + (bot - top) * tz;
    };

    this.cachedSamplerKey = samplerKey;
    this.cachedSamplerFn = sampler;
    return sampler;
  }
}
