/**
 * SD-Turbo en un paso (GDD §17): lo que no depende de la GPU. Planificador Euler con betas «scaled_linear»
 * (0,00085–0,012, 1000 pasos), espaciado «trailing» y predicción de ruido (la configuración del modelo). Con un paso:
 * x0 = x − σ·ε. Para partir de una imagen (img2img), se empieza a mitad del camino.
 */

const TRAIN_STEPS = 1000;
let cumprod: Float64Array | null = null;

export function alphasCumprod(): Float64Array {
  if (cumprod) return cumprod;
  const a = new Float64Array(TRAIN_STEPS);
  const s0 = Math.sqrt(0.00085);
  const s1 = Math.sqrt(0.012);
  let acc = 1;
  for (let i = 0; i < TRAIN_STEPS; i++) {
    const b = (s0 + ((s1 - s0) * i) / (TRAIN_STEPS - 1)) ** 2;
    acc *= 1 - b;
    a[i] = acc;
  }
  return (cumprod = a);
}

/** σ del paso t: √((1 − ᾱ)/ᾱ). */
export function sigmaAt(t: number): number {
  const a = alphasCumprod()[Math.max(0, Math.min(TRAIN_STEPS - 1, Math.round(t)))];
  return Math.sqrt((1 - a) / a);
}

/**
 * Pasos que se dan («trailing»: 999, 499… para 2). Con `strength` < 1 (img2img) se saltan los primeros, como hace
 * diffusers: 2 pasos y fuerza 0,5 dan un único paso en t = 499.
 */
export function timestepsFor(steps: number, strength = 1): number[] {
  const all = Array.from({ length: steps }, (_, i) => Math.round(TRAIN_STEPS - (i * TRAIN_STEPS) / steps) - 1);
  const init = Math.min(steps, Math.floor(steps * strength));
  return all.slice(steps - init);
}

/** Generador con semilla (mulberry32) y normales por Box-Muller: la misma semilla da la misma pieza. */
export function randn(seed: number, n: number): Float32Array {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 2) {
    const u = Math.max(1e-12, rnd());
    const v = rnd();
    const r = Math.sqrt(-2 * Math.log(u));
    out[i] = r * Math.cos(2 * Math.PI * v);
    if (i + 1 < n) out[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return out;
}

export const CLIP_BOS = 49406;
export const CLIP_EOS = 49407;
/** SD 2.x rellena con «!» (id 0), no con el fin de texto. */
export const CLIP_PAD = 0;
export const CLIP_LEN = 77;

/** Fichas de CLIP listas para el codificador: inicio, texto (cortado), fin y relleno hasta 77. */
export function clipIds(text: number[]): Int32Array {
  const ids = text.filter((t) => t !== CLIP_BOS && t !== CLIP_EOS).slice(0, CLIP_LEN - 2);
  const out = new Int32Array(CLIP_LEN).fill(CLIP_PAD);
  out[0] = CLIP_BOS;
  out.set(ids, 1);
  out[ids.length + 1] = CLIP_EOS;
  return out;
}

/** Imagen RGBA (fila a fila) a NCHW en [−1, 1]. */
export function toNCHW(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const out = new Float32Array(3 * w * h);
  const plane = w * h;
  for (let i = 0; i < plane; i++) {
    out[i] = rgba[i * 4] / 127.5 - 1;
    out[plane + i] = rgba[i * 4 + 1] / 127.5 - 1;
    out[2 * plane + i] = rgba[i * 4 + 2] / 127.5 - 1;
  }
  return out;
}

/** NCHW en [−1, 1] a RGBA opaco. */
export function fromNCHW(x: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const plane = w * h;
  for (let i = 0; i < plane; i++) {
    out[i * 4] = (x[i] + 1) * 127.5;
    out[i * 4 + 1] = (x[plane + i] + 1) * 127.5;
    out[i * 4 + 2] = (x[2 * plane + i] + 1) * 127.5;
    out[i * 4 + 3] = 255;
  }
  return out;
}

// ---- media precisión (los modelos de ORT Web van en fp16)
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

/** float32 a float16 (bits), redondeando al par más cercano. */
export function toHalf(v: number): number {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const exp = (x >>> 23) & 0xff;
  let mant = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);
  const e = exp - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    mant |= 0x800000;
    const shift = 14 - e;
    let h = mant >> shift;
    const rem = mant & ((1 << shift) - 1);
    const half = 1 << (shift - 1);
    if (rem > half || (rem === half && h & 1)) h++;
    return sign | h;
  }
  let h = (e << 10) | (mant >> 13);
  const rem = mant & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && h & 1)) h++;
  return sign | h;
}

export function fromHalf(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (m / 1024);
  if (e === 0x1f) return m ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + m / 1024);
}

export function halfArray(a: ArrayLike<number>): Uint16Array {
  const out = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = toHalf(a[i]);
  return out;
}

export function floatArray(a: ArrayLike<number>, half: boolean): Float32Array {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = half ? fromHalf(a[i]) : a[i];
  return out;
}

/** Factor del VAE de SD 2.x. */
export const VAE_SCALE = 0.18215;
