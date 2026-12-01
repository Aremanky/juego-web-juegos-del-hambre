/**
 * Control automático de una pieza generada (GDD §5.9, paso 5): de la imagen del modelo (512×512, fondo liso) a la
 * calcomanía de su ranura. Se reduce, se quita el fondo, se recorta a la plantilla de la ranura (su máscara), se deja
 * en una paleta corta y se comprueba que tiene forma, que no se sale de la ranura y que no está vacía. Al ser una
 * calcomanía pegada a un hueso, si no se sale de la ranura no se rompe en ninguna animación.
 */
import { PIECE_PX, type PieceSlotGen } from '@ceniza/shared';

/**
 * Máscara de la ranura (0–1): óvalo suave para las marcas; círculo de bordes suaves para los emblemas; una banda
 * ancha y baja para las gafas (0.9.2); para los tocados, la mitad de arriba (lo que va sobre la cabeza).
 */
const MASK: Record<PieceSlotGen, { rx: number; ry: number; cy: number }> = {
  marca: { rx: 0.46, ry: 0.4, cy: 0.5 },
  emblema: { rx: 0.47, ry: 0.47, cy: 0.5 },
  gafas: { rx: 0.48, ry: 0.22, cy: 0.5 },
  tocado: { rx: 0.48, ry: 0.36, cy: 0.42 },
};
export function slotMask(slot: PieceSlotGen, size = PIECE_PX[slot]): Float32Array {
  const m = new Float32Array(size * size);
  const c = (size - 1) / 2;
  const { rx, ry, cy } = MASK[slot];
  const yc = cy * (size - 1);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot((x - c) / (rx * size), (y - yc) / (ry * size));
      m[y * size + x] = Math.max(0, Math.min(1, (1 - d) * 8));
    }
  return m;
}

type RGB = [number, number, number];

/** Media por áreas: de `src` (cuadrada, RGBA) a `size`×`size`. */
export function downscale(src: ArrayLike<number>, srcSize: number, size: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  const k = srcSize / size;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0, 0];
      let n = 0;
      for (let yy = Math.floor(y * k); yy < Math.floor((y + 1) * k); yy++)
        for (let xx = Math.floor(x * k); xx < Math.floor((x + 1) * k); xx++) {
          const i = (yy * srcSize + xx) * 4;
          for (let c = 0; c < 4; c++) acc[c] += src[i + c];
          n++;
        }
      for (let c = 0; c < 4; c++) out[(y * size + x) * 4 + c] = acc[c] / Math.max(1, n);
    }
  return out;
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Color del fondo: la mediana del borde de la imagen. */
export function borderColor(img: ArrayLike<number>, size: number): RGB {
  const ch: number[][] = [[], [], []];
  for (let i = 0; i < size; i++)
    for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]]) {
      const p = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) ch[c].push(img[p + c]);
    }
  return ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1]) as RGB;
}

/** Recorta: lo que se parece al fondo se vuelve transparente, y todo fuera de la máscara de la ranura. */
export function cutout(src: ArrayLike<number>, srcSize: number, slot: PieceSlotGen): Uint8ClampedArray {
  const size = PIECE_PX[slot];
  const img = downscale(src, srcSize, size);
  const bg = borderColor(img, size);
  const mask = slotMask(slot, size);
  for (let i = 0; i < size * size; i++) {
    const c: RGB = [img[i * 4], img[i * 4 + 1], img[i * 4 + 2]];
    const a = Math.max(0, Math.min(1, (dist(c, bg) - 22) / 40)) * mask[i];
    img[i * 4 + 3] = Math.round(a * 255);
  }
  return img;
}

/** Paleta corta (k-medias con arranque fijo por luminosidad): el estilo del juego son pocos colores planos. */
export function quantize(img: Uint8ClampedArray, k = 10): Uint8ClampedArray {
  const px: RGB[] = [];
  for (let i = 0; i < img.length; i += 4) if (img[i + 3] > 32) px.push([img[i], img[i + 1], img[i + 2]]);
  if (!px.length) return img;
  const byLuma = [...px].sort((a, b) => a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11 - (b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11));
  let centers: RGB[] = Array.from({ length: Math.min(k, px.length) }, (_, i) => [...byLuma[Math.floor(((i + 0.5) / Math.min(k, px.length)) * byLuma.length)]] as RGB);
  const nearest = (c: RGB) => centers.reduce((b, ctr, i) => (dist(c, ctr) < dist(c, centers[b]) ? i : b), 0);
  for (let it = 0; it < 6; it++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const c of px) {
      const j = nearest(c);
      sum[j][0] += c[0];
      sum[j][1] += c[1];
      sum[j][2] += c[2];
      sum[j][3]++;
    }
    centers = centers.map((ctr, j) => (sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : ctr) as RGB);
  }
  const out = new Uint8ClampedArray(img);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] <= 32) {
      out[i + 3] = 0;
      continue;
    }
    const c = centers[nearest([out[i], out[i + 1], out[i + 2]])];
    out[i] = c[0];
    out[i + 1] = c[1];
    out[i + 2] = c[2];
  }
  return out;
}

export interface PieceCheck {
  ok: boolean;
  /** Parte de la ranura cubierta (0–1). */
  coverage: number;
  /** Opacidad máxima en el borde de la ranura (0–255). */
  edge: number;
  colors: number;
  problems: string[];
}

/** Comprueba la pieza ya recortada y con su paleta. */
export function checkPiece(img: Uint8ClampedArray, slot: PieceSlotGen): PieceCheck {
  const size = PIECE_PX[slot];
  let sum = 0;
  let edge = 0;
  const colors = new Set<number>();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const a = img[i + 3];
      sum += a / 255;
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) edge = Math.max(edge, a);
      if (a > 32) colors.add((img[i] << 16) | (img[i + 1] << 8) | img[i + 2]);
    }
  const coverage = sum / (size * size);
  const maskArea = slotMask(slot, size).reduce((s, v) => s + v, 0) / (size * size);
  const problems: string[] = [];
  if (img.length !== size * size * 4) problems.push('No tiene el tamaño de la ranura');
  if (coverage < 0.05) problems.push('Ha salido casi vacía');
  if (coverage > maskArea * 0.95) problems.push('Llena toda la ranura y no tiene forma');
  if (edge > 8) problems.push('Se sale de la ranura');
  if (colors.size > 16) problems.push('Tiene demasiados colores');
  return { ok: problems.length === 0, coverage, edge, colors: colors.size, problems };
}

/** Del resultado del modelo a la pieza lista para guardar, con su comprobación. */
export function finishPiece(src: ArrayLike<number>, srcSize: number, slot: PieceSlotGen): { rgba: Uint8ClampedArray; check: PieceCheck } {
  const rgba = quantize(cutout(src, srcSize, slot));
  return { rgba, check: checkPiece(rgba, slot) };
}
