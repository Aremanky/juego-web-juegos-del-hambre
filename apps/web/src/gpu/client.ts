/**
 * La interfaz habla con el worker de la GPU por aquí: un trabajo cada vez, con su avance. El worker vive mientras
 * se use (los modelos cargados se quedan) y se cierra con `disposeGpu`.
 */
import type { JobMode } from './caps';
import type { GpuProgress, GpuRequest, GpuResponse, GpuResult, Pixels } from './protocol';

export type Progress = GpuProgress['progress'];

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (r: GpuResult) => void; reject: (e: Error) => void; onProgress?: (p: Progress) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./gpu.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<GpuResponse | GpuProgress>) => {
    const m = e.data;
    const p = pending.get(m.id);
    if (!p) return;
    if ('progress' in m) return p.onProgress?.(m.progress);
    pending.delete(m.id);
    if (m.ok) p.resolve(m.result);
    else p.reject(new Error(m.error));
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || 'El worker de la GPU se ha parado'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

type Without<T> = T extends unknown ? Omit<T, 'id'> : never;

function run<T extends GpuResult['job']>(req: Without<GpuRequest> & { job: T }, transfer: Transferable[], onProgress?: (p: Progress) => void): Promise<Extract<GpuResult, { job: T }>> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: GpuResult) => void, reject, onProgress });
    getWorker().postMessage({ ...req, id }, transfer);
  });
}

/** Partes de la cara de una foto (una etiqueta por píxel). */
export function parseFace(image: Pixels, mode: JobMode, onProgress?: (p: Progress) => void) {
  const copy = new Uint8ClampedArray(image.data);
  return run({ job: 'cara', mode, image: { ...image, data: copy } }, [copy.buffer], onProgress);
}

/** Retrato pintado de una foto de 512×512. */
export function stylizePortrait(image: Pixels, mode: JobMode, onProgress?: (p: Progress) => void) {
  const copy = new Uint8ClampedArray(image.data);
  return run({ job: 'estilo', mode, image: { ...image, data: copy } }, [copy.buffer], onProgress);
}

/** Imagen de 512×512 para una pieza nueva (desde una descripción y, si se da, una foto). */
export function generatePieceImage(req: { prompt: string; seed: number; init: Uint8ClampedArray | null; strength: number }, mode: JobMode, onProgress?: (p: Progress) => void) {
  const init = req.init ? new Uint8ClampedArray(req.init) : null;
  return run({ job: 'pieza', mode, ...req, init }, init ? [init.buffer] : [], onProgress);
}

/** Cierra el worker y suelta los modelos cargados. */
export function disposeGpu(): void {
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error('Cancelado'));
  pending.clear();
}

/** Texto del avance para enseñarlo («Bajando el modelo de la cara: 45 %»). */
export function progressText(p: Progress | null): string {
  if (!p) return '';
  if (p.total && p.loaded !== undefined) return `${p.stage}: ${Math.min(100, Math.round((p.loaded / p.total) * 100))} %`;
  if (p.loaded !== undefined) return `${p.stage}: ${Math.round(p.loaded / 1048576)} MB`;
  return `${p.stage}…`;
}

/** Carga una imagen (de la biblioteca del jugador) a un tamaño cuadrado, centrada y recortada. */
export async function loadSquare(url: string, size: number): Promise<Pixels> {
  const img = new Image();
  img.decoding = 'async';
  img.crossOrigin = 'use-credentials';
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
  return { width: size, height: size, data: g.getImageData(0, 0, size, size).data };
}

/** Píxeles a PNG (para subir el retrato pintado o una pieza). */
export async function pngOf(p: Pixels): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = p.width;
  c.height = p.height;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se ha podido crear la imagen'))), 'image/png'));
}
