/// <reference lib="webworker" />
/**
 * Worker de la GPU del navegador: partes de la cara (de la foto al personaje) y retrato pintado. La
 * biblioteca (transformers.js) y ONNX Runtime Web se cargan en tiempo de ejecución desde `/models/lib/` (los baja la
 * instalación, como los modelos): no van en el paquete de la web y no se usa ningún servicio externo. Va en un
 * worker para que la interfaz no se trabe; los modelos se guardan en la caché del navegador la primera vez.
 */
import { MODELS_URL, RUNTIME_URLS } from '@ceniza/shared';
import { labelMapFromMasks } from './faceAnalysis';
import { fromNCHW, toNCHW } from './tensor';
import type { GpuRequest, GpuResponse, GpuProgress } from './protocol';

/* eslint-disable @typescript-eslint/no-explicit-any -- las bibliotecas se cargan en tiempo de ejecución, sin tipos */
type Lib = any;

let tf: Promise<Lib> | null = null;
let ortP: Promise<Lib> | null = null;

const isolated = (self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated === true;

function transformers(): Promise<Lib> {
  tf ??= import(/* @vite-ignore */ RUNTIME_URLS.transformers).then((m: Lib) => {
    m.env.localModelPath = MODELS_URL;
    m.env.allowRemoteModels = false;
    m.env.allowLocalModels = true;
    m.env.useBrowserCache = true;
    const wasm = m.env.backends?.onnx?.wasm;
    if (wasm) {
      wasm.wasmPaths = RUNTIME_URLS.wasm;
      // Sin aislamiento entre orígenes no hay SharedArrayBuffer: un solo hilo.
      if (!isolated) wasm.numThreads = 1;
    }
    return m;
  });
  return tf;
}

function ort(): Promise<Lib> {
  ortP ??= import(/* @vite-ignore */ RUNTIME_URLS.ort).then((o: Lib) => {
    o.env.wasm.wasmPaths = RUNTIME_URLS.wasm;
    if (!isolated) o.env.wasm.numThreads = 1;
    return o;
  });
  return ortP;
}

const post = (m: GpuResponse | GpuProgress, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

/** Bytes de un modelo, de la caché del navegador o del servidor (y se guardan para la próxima vez). */
async function modelBytes(id: number, path: string, label: string): Promise<Uint8Array> {
  const url = MODELS_URL + path;
  const cache = typeof caches !== 'undefined' ? await caches.open('ceniza-modelos') : null;
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok || !res.body) throw new Error(`No se ha podido bajar ${label} del servidor (${res.status})`);
  const total = Number(res.headers.get('content-length') ?? 0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (Date.now() - last > 300) {
      last = Date.now();
      post({ id, progress: { stage: `Bajando ${label}`, loaded: got, total } });
    }
  }
  const bytes = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) {
    bytes.set(c, o);
    o += c.length;
  }
  await cache?.put(url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => undefined);
  return bytes;
}

// ---------------------------------------------------------------- partes de la cara
let segmenter: Promise<Lib> | null = null;

async function faceParse(req: Extract<GpuRequest, { job: 'cara' }>) {
  const T = await transformers();
  segmenter ??= T.pipeline('image-segmentation', 'Xenova/face-parsing', {
    device: req.mode.device,
    dtype: req.mode.dtype,
    progress_callback: (p: { status?: string; loaded?: number; total?: number; file?: string }) => {
      if (p.status === 'progress') post({ id: req.id, progress: { stage: 'Bajando el modelo de la cara', loaded: p.loaded, total: p.total } });
    },
  });
  const seg = await segmenter;
  post({ id: req.id, progress: { stage: 'Leyendo la cara' } });
  const { width, height, data } = req.image;
  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
  }
  const out: { label: string; mask: { width: number; height: number; data: ArrayLike<number> } }[] = await seg(new T.RawImage(rgb, width, height, 3));
  const map = labelMapFromMasks(out);
  if (!map) throw new Error('El modelo no ha devuelto nada');
  post({ id: req.id, ok: true, result: { job: 'cara', width: map.width, height: map.height, labels: map.labels } }, [map.labels.buffer]);
}

// ---------------------------------------------------------------- retrato pintado (AnimeGANv2)
let styleSession: Promise<Lib> | null = null;

async function stylize(req: Extract<GpuRequest, { job: 'estilo' }>) {
  const o = await ort();
  styleSession ??= modelBytes(req.id, 'akhaliq/AnimeGANv2-ONNX/face_paint_512_v2_0.onnx', 'el modelo del retrato').then((b) =>
    o.InferenceSession.create(b, { executionProviders: req.mode.device === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'], graphOptimizationLevel: 'all' }),
  );
  const s = await styleSession;
  post({ id: req.id, progress: { stage: 'Pintando el retrato' } });
  const { width, height, data } = req.image;
  const input = new o.Tensor('float32', toNCHW(data, width, height), [1, 3, height, width]);
  const r = await s.run({ [s.inputNames[0]]: input });
  const out = r[s.outputNames[0]];
  const px = fromNCHW((await out.getData()) as Float32Array, width, height);
  post({ id: req.id, ok: true, result: { job: 'estilo', width, height, data: px } }, [px.buffer]);
}

self.onmessage = (e: MessageEvent<GpuRequest>) => {
  const req = e.data;
  const run = req.job === 'cara' ? faceParse(req) : stylize(req);
  run.catch((err: unknown) => {
    // Si falla al cargar, que el siguiente intento vuelva a empezar.
    if (req.job === 'cara') segmenter = null;
    if (req.job === 'estilo') styleSession = null;
    post({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  });
};
