/**
 * Modelos de la GPU de los jugadores (GDD §17). Se descargan una vez en la instalación a `MODELS_DIR` (servido en
 * `/models/`) y el navegador los guarda en su caché. Nada sale a servicios externos al jugar: la biblioteca
 * (transformers.js) y ONNX Runtime Web también van ahí, con sus `.wasm`.
 *
 * Este catálogo lo usan el script de descarga (`scripts/models.ts`) y la web (qué hay instalado y dónde).
 */

/** Grupos: se pueden instalar por separado. `difusion` es el grande (unos 2,6 GB). */
export const MODEL_GROUPS = ['base', 'cara', 'estilo', 'difusion', 'lenguaje'] as const;
export type ModelGroup = (typeof MODEL_GROUPS)[number];

export interface NpmAsset {
  kind: 'npm';
  pkg: string;
  version: string;
  /** Rutas dentro del paquete (sin `package/`). */
  files: string[];
  /** Carpeta de destino dentro de `lib/`. */
  to: string;
}

export interface HfAsset {
  kind: 'hf';
  repo: string;
  revision: string;
  files: string[];
  /** sha256 conocidos (además del que da Hugging Face al descargar). */
  sha256?: Record<string, string>;
}

export type ModelAsset = NpmAsset | HfAsset;

export interface ModelEntry {
  id: ModelId;
  group: ModelGroup;
  title: string;
  /** Para qué se usa en el juego. */
  use: string;
  license: string;
  licenseUrl: string;
  assets: ModelAsset[];
  /** Tamaño aproximado de la descarga, en MB. */
  approxMB: number;
}

export type ModelId = 'runtime' | 'faceParsing' | 'portraitStyle' | 'sdTurbo' | 'clipTokenizer' | 'botLanguage';

/** Versiones fijadas: la de ONNX Runtime Web es exactamente la que lleva dentro transformers.js 4.2.0. */
export const TRANSFORMERS_VERSION = '4.2.0';
export const ORT_WEB_VERSION = '1.26.0-dev.20260416-b7804b056c';

export const MODEL_CATALOG: readonly ModelEntry[] = [
  {
    id: 'runtime',
    group: 'base',
    title: 'transformers.js y ONNX Runtime Web',
    use: 'Ejecutar los modelos en el navegador (WebGPU o WASM).',
    license: 'Apache-2.0 (transformers.js) y MIT (ONNX Runtime)',
    licenseUrl: 'https://github.com/huggingface/transformers.js/blob/main/LICENSE',
    approxMB: 92,
    assets: [
      { kind: 'npm', pkg: '@huggingface/transformers', version: TRANSFORMERS_VERSION, files: ['dist/transformers.min.js'], to: 'transformers' },
      {
        kind: 'npm',
        pkg: 'onnxruntime-web',
        version: ORT_WEB_VERSION,
        files: [
          'dist/ort.webgpu.min.mjs',
          'dist/ort-wasm-simd-threaded.jsep.mjs',
          'dist/ort-wasm-simd-threaded.jsep.wasm',
          'dist/ort-wasm-simd-threaded.asyncify.mjs',
          'dist/ort-wasm-simd-threaded.asyncify.wasm',
          'dist/ort-wasm-simd-threaded.mjs',
          'dist/ort-wasm-simd-threaded.wasm',
        ],
        to: 'ort',
      },
    ],
  },
  {
    id: 'faceParsing',
    group: 'cara',
    title: 'Partes de la cara (SegFormer, CelebAMask-HQ)',
    use: 'Segmentar piel, pelo, ojos, cejas, nariz, boca, orejas, gafas y gorro, y sacar de ahí los puntos de la cara.',
    license: 'Modelo sin licencia propia; entrenado con CelebAMask-HQ (solo uso no comercial)',
    licenseUrl: 'https://github.com/switchablenorms/CelebAMask-HQ',
    approxMB: 262,
    assets: [
      {
        kind: 'hf',
        repo: 'Xenova/face-parsing',
        revision: 'main',
        files: ['config.json', 'preprocessor_config.json', 'onnx/model_fp16.onnx', 'onnx/model_quantized.onnx'],
        sha256: { 'onnx/model_quantized.onnx': '5bab9bfb3cb979f3098ac3b934b1641dbf87f835e0b03c2ca6d88dcf18c83d27' },
      },
    ],
  },
  {
    id: 'portraitStyle',
    group: 'estilo',
    title: 'Retrato pintado (AnimeGANv2, face_paint_512_v2)',
    use: 'El retrato estilizado para la interfaz.',
    license: 'MIT (animegan2-pytorch)',
    licenseUrl: 'https://github.com/bryandlee/animegan2-pytorch/blob/main/LICENSE',
    approxMB: 9,
    assets: [{ kind: 'hf', repo: 'akhaliq/AnimeGANv2-ONNX', revision: 'main', files: ['face_paint_512_v2_0.onnx'] }],
  },
  {
    id: 'sdTurbo',
    group: 'difusion',
    title: 'SD-Turbo para ONNX Runtime Web (fp16)',
    use: 'Generar piezas nuevas (marcas y emblemas) en un paso, solo con WebGPU potente.',
    license: 'Stability AI Non-Commercial Research Community License (uso privado no comercial)',
    licenseUrl: 'https://huggingface.co/stabilityai/sd-turbo/blob/main/LICENSE.md',
    approxMB: 2580,
    assets: [{ kind: 'hf', repo: 'schmuell/sd-turbo-ort-web', revision: 'main', files: ['text_encoder/model.onnx', 'unet/model.onnx', 'vae_decoder/model.onnx', 'vae_encoder/model.onnx'] }],
  },
  {
    id: 'clipTokenizer',
    group: 'difusion',
    title: 'Tokenizador CLIP',
    use: 'Pasar a fichas la descripción de la pieza para SD-Turbo.',
    license: 'MIT (CLIP)',
    licenseUrl: 'https://github.com/openai/CLIP/blob/main/LICENSE',
    approxMB: 4,
    assets: [{ kind: 'hf', repo: 'Xenova/clip-vit-base-patch16', revision: 'main', files: ['tokenizer.json', 'tokenizer_config.json'] }],
  },
  {
    id: 'botLanguage',
    group: 'lenguaje',
    title: 'Qwen2.5-0.5B-Instruct (q4f16)',
    use: 'Frases de los bots con su carácter, en la GPU del anfitrión de la sala.',
    license: 'Apache-2.0',
    licenseUrl: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/blob/main/LICENSE',
    approxMB: 495,
    assets: [{ kind: 'hf', repo: 'onnx-community/Qwen2.5-0.5B-Instruct', revision: 'main', files: ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_q4f16.onnx'] }],
  },
];

/** Rutas en el navegador. `/models/` es también el `localModelPath` de transformers.js (repo/archivo debajo). */
export const MODELS_URL = '/models/';
export const RUNTIME_URLS = {
  transformers: '/models/lib/transformers/transformers.min.js',
  ort: '/models/lib/ort/ort.webgpu.min.mjs',
  wasm: '/models/lib/ort/',
  manifest: '/models/manifest.json',
} as const;

/** Lo que el script de descarga deja escrito en `MODELS_DIR/manifest.json`. */
export interface InstalledModels {
  v: 1;
  at: string;
  models: Partial<Record<ModelId, { group: ModelGroup; files: { path: string; bytes: number; sha256?: string }[]; revision?: string }>>;
}

const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/** Dónde queda cada archivo dentro de `MODELS_DIR` (y de `/models/`). */
export function localPath(asset: ModelAsset, file: string): string {
  return asset.kind === 'npm' ? `lib/${asset.to}/${basename(file)}` : `${asset.repo}/${file}`;
}

export function hfUrl(repo: string, revision: string, file: string): string {
  return `https://huggingface.co/${repo}/resolve/${encodeURIComponent(revision)}/${file.split('/').map(encodeURIComponent).join('/')}`;
}

/** Tarball de un paquete del registro de npm (también los de ámbito, como `@huggingface/transformers`). */
export function npmTarballUrl(pkg: string, version: string): string {
  return `https://registry.npmjs.org/${pkg}/-/${basename(pkg)}-${version}.tgz`;
}

/** `sha512-<base64>` (integridad de npm) a hexadecimal. */
export function integrityHex(integrity: string): { algo: string; hex: string } | null {
  const m = /^(sha\d+)-([A-Za-z0-9+/=]+)$/.exec(integrity.trim());
  if (!m) return null;
  // Base64 a mano: el paquete compartido no supone ni el navegador (atob) ni Node (Buffer).
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bits = 0;
  let acc = 0;
  let hex = '';
  for (const ch of m[2].replace(/=+$/, '')) {
    acc = (acc << 6) | A.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      hex += ((acc >> bits) & 0xff).toString(16).padStart(2, '0');
    }
  }
  return { algo: m[1], hex };
}

/** Grupos a descargar según los argumentos (`--grupos a,b`, `--sin-difusion`). Por defecto, todos. */
export function groupsToInstall(args: { grupos?: string | null; sinDifusion?: boolean }): ModelGroup[] {
  const asked = args.grupos ? args.grupos.split(',').map((s) => s.trim()).filter(Boolean) : [...MODEL_GROUPS];
  const bad = asked.filter((g) => !(MODEL_GROUPS as readonly string[]).includes(g));
  if (bad.length) throw new Error(`Grupo de modelos desconocido: ${bad.join(', ')} (hay ${MODEL_GROUPS.join(', ')})`);
  const out = new Set(asked as ModelGroup[]);
  // Sin la base no funciona nada.
  out.add('base');
  if (args.sinDifusion) out.delete('difusion');
  return MODEL_GROUPS.filter((g) => out.has(g));
}

/** Qué hay instalado de cada modelo, según el manifiesto que sirve `/models/manifest.json`. */
export function installedIds(m: InstalledModels | null | undefined): Set<ModelId> {
  return new Set(Object.keys(m?.models ?? {}) as ModelId[]);
}
