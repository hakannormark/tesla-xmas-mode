const TILE_PX = 256;

export interface ElevationWorkerRequest {
  type: 'tile';
  reqId: number;
  url: string;
}

export type ElevationWorkerResponse =
  | { type: 'ok'; reqId: number; buffer: ArrayBuffer }
  | { type: 'error'; reqId: number }
  | { type: 'unsupported'; reqId: number };

const workerSelf = globalThis as unknown as {
  onmessage: ((ev: MessageEvent<ElevationWorkerRequest>) => void) | null;
  postMessage: (data: ElevationWorkerResponse, transfer?: Transferable[]) => void;
};

let decodeCanvas: OffscreenCanvas | null = null;
let decodeCtx: OffscreenCanvasRenderingContext2D | null = null;
let decodeChecked = false;
let decodeSupported = false;

function getDecodeContext(): OffscreenCanvasRenderingContext2D | null {
  if (!decodeChecked) {
    decodeChecked = true;
    if (typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') {
      try {
        decodeCanvas = new OffscreenCanvas(TILE_PX, TILE_PX);
        decodeCtx = decodeCanvas.getContext('2d', { willReadFrequently: true });
        decodeSupported = !!decodeCtx;
      } catch {
        decodeSupported = false;
        decodeCanvas = null;
        decodeCtx = null;
      }
    }
  }
  return decodeSupported ? decodeCtx : null;
}

async function fetchAndDecodeTile(url: string): Promise<'unsupported' | Float32Array | null> {
  const ctx = getDecodeContext();
  if (!ctx) return 'unsupported';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (!response.ok) return null;
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      ctx.clearRect(0, 0, TILE_PX, TILE_PX);
      ctx.drawImage(bitmap, 0, 0, TILE_PX, TILE_PX);
    } finally {
      bitmap.close();
    }
    const { data } = ctx.getImageData(0, 0, TILE_PX, TILE_PX);
    const heights = new Float32Array(TILE_PX * TILE_PX);
    for (let i = 0, p = 0; i < heights.length; i++, p += 4) {
      heights[i] = data[p] * 256 + data[p + 1] + data[p + 2] / 256 - 32768;
    }
    return heights;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

workerSelf.onmessage = (ev: MessageEvent<ElevationWorkerRequest>) => {
  const msg = ev.data;
  if (!msg || msg.type !== 'tile') return;
  const reqId = msg.reqId;

  void fetchAndDecodeTile(msg.url).then((result) => {
    if (result === 'unsupported') {
      workerSelf.postMessage({ type: 'unsupported', reqId });
      return;
    }
    if (!result) {
      workerSelf.postMessage({ type: 'error', reqId });
      return;
    }
    const buf = result.buffer as ArrayBuffer;
    workerSelf.postMessage({ type: 'ok', reqId, buffer: buf }, [buf]);
  });
};
