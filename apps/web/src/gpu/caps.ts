/**
 * Qué puede hacer la GPU de este navegador (GDD §17): WebGPU, media precisión (f16), tamaño máximo de búfer y
 * memoria, más qué modelos hay instalados en el servidor (`/models/manifest.json`). Con eso se elige, para cada
 * trabajo, WebGPU, WASM o nada (y se dice por qué).
 */
import { RUNTIME_URLS, installedIds, type InstalledModels, type ModelId } from '@ceniza/shared';

export type GpuJob = 'cara' | 'estilo' | 'pieza' | 'lenguaje';

export interface GpuCaps {
  webgpu: boolean;
  /** `shader-f16`: hace falta para los modelos en media precisión. */
  f16: boolean;
  /** Búfer más grande que deja pedir el adaptador, en MB. */
  maxBufferMB: number;
  /** `navigator.deviceMemory` (redondeada por el navegador) o null si no la da. */
  memoryGB: number | null;
  mobile: boolean;
  adapter: string | null;
  installed: Set<ModelId>;
}

export type JobMode = { device: 'webgpu' | 'wasm'; dtype: 'fp16' | 'fp32' | 'q8' | 'q4f16' };

export const JOB_MODELS: Record<GpuJob, ModelId[]> = {
  cara: ['runtime', 'faceParsing'],
  estilo: ['runtime', 'portraitStyle'],
  pieza: ['runtime', 'sdTurbo', 'clipTokenizer'],
  lenguaje: ['runtime', 'botLanguage'],
};

const enoughMemory = (caps: GpuCaps, gb: number) => caps.memoryGB === null || caps.memoryGB >= gb;

/**
 * Cómo hacer un trabajo aquí. La cara y el retrato van también por WASM (más despacio); las piezas (SD-Turbo, unos
 * 2,6 GB en media precisión) y el modelo de lenguaje solo con WebGPU y f16.
 */
export function modeFor(job: GpuJob, caps: GpuCaps): JobMode | null {
  if (!JOB_MODELS[job].every((id) => caps.installed.has(id))) return null;
  switch (job) {
    case 'cara':
      if (caps.webgpu && caps.f16) return { device: 'webgpu', dtype: 'fp16' };
      return enoughMemory(caps, 2) ? { device: 'wasm', dtype: 'q8' } : null;
    case 'estilo':
      return caps.webgpu ? { device: 'webgpu', dtype: 'fp32' } : { device: 'wasm', dtype: 'fp32' };
    case 'pieza':
      return caps.webgpu && caps.f16 && caps.maxBufferMB >= 1024 && enoughMemory(caps, 8) && !caps.mobile ? { device: 'webgpu', dtype: 'fp16' } : null;
    case 'lenguaje':
      return caps.webgpu && caps.f16 && enoughMemory(caps, 4) ? { device: 'webgpu', dtype: 'q4f16' } : null;
  }
}

/** Por qué no se puede (para decírselo al jugador), o null si se puede. */
export function whyNot(job: GpuJob, caps: GpuCaps): string | null {
  if (modeFor(job, caps)) return null;
  if (!JOB_MODELS[job].every((id) => caps.installed.has(id))) return 'Los modelos no están instalados en el servidor';
  if (!caps.webgpu) return 'Este navegador no tiene WebGPU';
  if (!caps.f16) return 'La GPU no admite media precisión (f16)';
  if (job === 'pieza' && caps.mobile) return 'Generar piezas necesita un ordenador con una GPU potente';
  if (job === 'pieza' && caps.maxBufferMB < 1024) return 'La GPU no deja reservar memoria suficiente para el modelo';
  return 'No hay memoria suficiente en este equipo';
}

interface GpuAdapterLike {
  features: { has(f: string): boolean };
  limits: { maxBufferSize: number };
  info?: { vendor?: string; architecture?: string; description?: string };
}

let cached: Promise<GpuCaps> | null = null;

/** Se mide una vez por sesión. */
export function detectCaps(): Promise<GpuCaps> {
  cached ??= (async () => {
    const nav = navigator as unknown as { gpu?: { requestAdapter(o?: { powerPreference?: string }): Promise<GpuAdapterLike | null> }; deviceMemory?: number; userAgentData?: { mobile?: boolean } };
    let adapter: GpuAdapterLike | null = null;
    try {
      adapter = (await nav.gpu?.requestAdapter({ powerPreference: 'high-performance' })) ?? null;
    } catch {
      adapter = null;
    }
    let installed = new Set<ModelId>();
    try {
      const r = await fetch(RUNTIME_URLS.manifest, { credentials: 'same-origin', cache: 'no-cache' });
      if (r.ok) installed = installedIds((await r.json()) as InstalledModels);
    } catch {
      // Sin manifiesto: no hay modelos.
    }
    const info = adapter?.info;
    return {
      webgpu: !!adapter,
      f16: !!adapter?.features.has('shader-f16'),
      maxBufferMB: adapter ? Math.floor(adapter.limits.maxBufferSize / 1048576) : 0,
      memoryGB: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
      mobile: nav.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent),
      adapter: info ? [info.vendor, info.architecture || info.description].filter(Boolean).join(' ') || null : null,
      installed,
    };
  })();
  return cached;
}

/** Para las pruebas y para volver a mirar tras instalar los modelos. */
export function resetCaps(): void {
  cached = null;
}
