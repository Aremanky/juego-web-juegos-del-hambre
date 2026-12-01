/// <reference lib="webworker" />
/**
 * Worker de la GPU del navegador (GDD §17): partes de la cara, retrato pintado y piezas nuevas con SD-Turbo. La
 * biblioteca (transformers.js) y ONNX Runtime Web se cargan en tiempo de ejecución desde `/models/lib/` (los baja la
 * instalación, como los modelos): no van en el paquete de la web y no se usa ningún servicio externo. Va en un
 * worker para que la interfaz no se trabe; los modelos se guardan en la caché del navegador la primera vez.
 */
import { MODELS_URL, RUNTIME_URLS } from '@ceniza/shared';
import { labelMapFromMasks } from './faceAnalysis';
import { VAE_SCALE, clipIds, floatArray, fromNCHW, halfArray, randn, sigmaAt, timestepsFor, toNCHW } from './sdTurbo';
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

// ---------------------------------------------------------------- piezas nuevas (SD-Turbo, un paso)
const SD = 'schmuell/sd-turbo-ort-web/';
const sessions = new Map<string, Promise<Lib>>();
let tokenizer: Promise<Lib> | null = null;

function sdSession(id: number, name: 'text_encoder' | 'unet' | 'vae_decoder' | 'vae_encoder', o: Lib): Promise<Lib> {
  const overrides: Record<string, Record<string, number>> = {
    text_encoder: { batch_size: 1 },
    unet: { batch_size: 1, num_channels: 4, height: 64, width: 64, sequence_length: 77 },
    vae_decoder: { batch_size: 1, num_channels_latent: 4, height_latent: 64, width_latent: 64 },
    vae_encoder: { batch_size: 1, num_channels: 3, height: 512, width: 512 },
  };
  let p = sessions.get(name);
  if (!p) {
    p = modelBytes(id, `${SD}${name}/model.onnx`, name === 'unet' ? 'el modelo de imagen (1,7 GB, solo la primera vez)' : `el modelo de imagen (${name})`).then((b) =>
      o.InferenceSession.create(b, { executionProviders: ['webgpu'], freeDimensionOverrides: overrides[name], graphOptimizationLevel: 'all' }),
    );
    sessions.set(name, p);
  }
  return p;
}

/** Tipo de una entrada (fp16 en estos modelos); si la sesión no lo dice, media precisión. */
function inputType(s: Lib, name: string): 'float16' | 'float32' {
  const meta = (s.inputMetadata as { name: string; type?: string }[] | undefined)?.find((m) => m.name === name);
  return meta?.type === 'float32' ? 'float32' : 'float16';
}

function tensorOf(o: Lib, s: Lib, name: string, data: Float32Array, dims: number[]): Lib {
  return inputType(s, name) === 'float16' ? new o.Tensor('float16', halfArray(data), dims) : new o.Tensor('float32', data, dims);
}

async function floats(t: Lib): Promise<Float32Array> {
  const d = await t.getData();
  return floatArray(d, t.type === 'float16');
}

async function generate(req: Extract<GpuRequest, { job: 'pieza' }>) {
  const o = await ort();
  const T = await transformers();
  tokenizer ??= T.AutoTokenizer.from_pretrained('Xenova/clip-vit-base-patch16');
  const tok = await tokenizer;
  const enc = await tok(req.prompt.toLowerCase());
  const ids = clipIds(Array.from(enc.input_ids.data as ArrayLike<number | bigint>, (v) => Number(v)));
  const te = await sdSession(req.id, 'text_encoder', o);
  post({ id: req.id, progress: { stage: 'Entendiendo la descripción' } });
  const emb = (await te.run({ input_ids: new o.Tensor('int32', ids, [1, 77]) }))[te.outputNames[0]];
  const unet = await sdSession(req.id, 'unet', o);
  const dec = await sdSession(req.id, 'vae_decoder', o);
  const n = 4 * 64 * 64;
  const noise = randn(req.seed, n);
  let t = 999;
  const noisy = new Float32Array(n);
  if (req.init) {
    // Desde la foto: se codifica, y se parte de un paso intermedio (cuanta menos fuerza, más se parece a la foto).
    const ve = await sdSession(req.id, 'vae_encoder', o);
    post({ id: req.id, progress: { stage: 'Leyendo la foto' } });
    const encOut = (await ve.run({ [ve.inputNames[0]]: tensorOf(o, ve, ve.inputNames[0], toNCHW(req.init, 512, 512), [1, 3, 512, 512]) }))[ve.outputNames[0]];
    const lat = await floats(encOut);
    t = timestepsFor(2, req.strength)[0] ?? 999;
    const sg = sigmaAt(t);
    for (let i = 0; i < n; i++) noisy[i] = lat[i] * VAE_SCALE + sg * noise[i];
  } else {
    const sg = sigmaAt(t);
    for (let i = 0; i < n; i++) noisy[i] = noise[i] * sg;
  }
  const sigma = sigmaAt(t);
  const scaled = noisy.map((v) => v / Math.sqrt(sigma * sigma + 1));
  post({ id: req.id, progress: { stage: 'Dibujando la pieza' } });
  const eps = await floats(
    (
      await unet.run({
        sample: tensorOf(o, unet, 'sample', scaled, [1, 4, 64, 64]),
        timestep: new o.Tensor('int64', BigInt64Array.from([BigInt(t)]), [1]),
        encoder_hidden_states: emb,
      })
    )[unet.outputNames[0]],
  );
  const x0 = new Float32Array(n);
  for (let i = 0; i < n; i++) x0[i] = (noisy[i] - sigma * eps[i]) / VAE_SCALE;
  const img = await floats((await dec.run({ [dec.inputNames[0]]: tensorOf(o, dec, dec.inputNames[0], x0, [1, 4, 64, 64]) }))[dec.outputNames[0]]);
  const px = fromNCHW(img, 512, 512);
  post({ id: req.id, ok: true, result: { job: 'pieza', width: 512, height: 512, data: px } }, [px.buffer]);
}

self.onmessage = (e: MessageEvent<GpuRequest>) => {
  const req = e.data;
  const run = req.job === 'cara' ? faceParse(req) : req.job === 'estilo' ? stylize(req) : generate(req);
  run.catch((err: unknown) => {
    // Si falla al cargar, que el siguiente intento vuelva a empezar.
    if (req.job === 'cara') segmenter = null;
    if (req.job === 'estilo') styleSession = null;
    if (req.job === 'pieza') sessions.clear();
    post({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  });
};
