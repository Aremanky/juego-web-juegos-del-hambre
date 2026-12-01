/**
 * Crear el personaje desde una foto sin GPU (GDD §5.9, paso 3): se lee el retrato ya recortado en un canvas y
 * se asigna a las piezas del catálogo que mejor encajan: tono de piel, color y largo del pelo y barba. Con
 * la cara centrada (así se recortan los retratos) basta con mirar unas zonas fijas. Lo que no se puede leer
 * bien (los ojos, las gafas, la forma de la cara) se deja al jugador. Los modelos de la GPU (puntos de la
 * cara y segmentación) quedan para cuando se instalen en `/models`.
 */
import { HAIR_COLORS, SKIN_TONES, skinOf, type Look } from '@ceniza/shared';

export interface PixelImage {
  width: number;
  height: number;
  /** RGBA, fila a fila (como ImageData). */
  data: ArrayLike<number>;
}

export interface PhotoLook {
  look: Look;
  /** Qué se ha tomado de la foto y qué conviene revisar, para enseñarlo. */
  notes: string[];
}

type RGB = [number, number, number];

function hex(c: string): RGB {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mediana de cada canal en un rectángulo (fracciones de la imagen): aguanta brillos y sombras sueltas. */
function median(img: PixelImage, x0: number, y0: number, x1: number, y1: number): RGB {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const X0 = Math.floor(x0 * img.width);
  const X1 = Math.max(X0 + 1, Math.floor(x1 * img.width));
  const Y0 = Math.floor(y0 * img.height);
  const Y1 = Math.max(Y0 + 1, Math.floor(y1 * img.height));
  for (let y = Y0; y < Y1; y++)
    for (let x = X0; x < X1; x++) {
      const i = (y * img.width + x) * 4;
      if (img.data[i + 3] < 128) continue;
      r.push(img.data[i]);
      g.push(img.data[i + 1]);
      b.push(img.data[i + 2]);
    }
  const mid = (a: number[]) => (a.length ? a.sort((p, q) => p - q)[a.length >> 1] : 0);
  return [mid(r), mid(g), mid(b)];
}

/** Distancia de color «redmean» (barata y bastante fiel a cómo lo vemos). */
export function colorDistance(a: RGB, b: RGB): number {
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const hexRgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Tono continuo de piel (0.9.1) más parecido a un color: el de la escala entera, no solo los ocho del muestrario. */
export function nearestSkinTone(c: RGB): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i <= 100; i++) {
    const d = colorDistance(c, hexRgb(skinOf(i / 100)[0]));
    if (d < bestD) {
      bestD = d;
      best = i / 100;
    }
  }
  return best;
}

function nearest(c: RGB, palette: readonly (readonly [string, string])[]): number {
  let best = 0;
  let d = Infinity;
  palette.forEach(([base], i) => {
    const x = colorDistance(c, hex(base));
    if (x < d) {
      d = x;
      best = i;
    }
  });
  return best;
}

/** Diferencia a partir de la cual dos zonas no son «lo mismo». */
const SAME = 90;

export function lookFromPixels(img: PixelImage): PhotoLook {
  const notes: string[] = [];
  const back = median(img, 0, 0, 0.12, 0.12);
  const back2 = median(img, 0.88, 0, 1, 0.12);
  const skin = median(img, 0.4, 0.45, 0.6, 0.62);
  const top = median(img, 0.35, 0.06, 0.65, 0.2);
  const look: Look = { skin: nearest(skin, SKIN_TONES), skinTone: nearestSkinTone(skin) };
  notes.push('Tono de piel');

  const isBack = (c: RGB) => colorDistance(c, back) < SAME || colorDistance(c, back2) < SAME;
  const hairOnTop = !isBack(top) && colorDistance(top, skin) > SAME;
  if (hairOnTop) {
    look.hairColor = nearest(top, HAIR_COLORS);
    notes.push('Color del pelo');
    // Pelo largo: a los lados de la cara, a la altura de la barbilla, sigue habiendo pelo.
    const sides = [median(img, 0.1, 0.6, 0.22, 0.8), median(img, 0.78, 0.6, 0.9, 0.8)];
    const long = sides.some((c) => colorDistance(c, top) < SAME && colorDistance(c, skin) > SAME);
    look.hairStyle = long ? 'melena' : 'corto';
    notes.push(long ? 'Pelo largo' : 'Pelo corto');
  } else {
    look.hairStyle = 'rapado';
    notes.push('Sin pelo arriba: rapado');
  }

  // Barba: la barbilla más oscura que la piel y más cerca del pelo que de la piel.
  const chin = median(img, 0.42, 0.78, 0.58, 0.9);
  const ref = hairOnTop ? top : median(img, 0.2, 0.3, 0.3, 0.45);
  const darker = (luma(skin) - luma(chin)) / Math.max(1, luma(skin));
  if (darker > 0.18 && colorDistance(chin, ref) < colorDistance(chin, skin)) {
    look.beard = 'corta';
    notes.push('Barba');
  } else if (darker > 0.1 && colorDistance(chin, ref) < colorDistance(chin, skin) * 1.2) {
    look.beard = 'sombra';
    notes.push('Barba de unos días');
  } else look.beard = 'ninguna';
  return { look, notes };
}

/** Carga una foto (de la biblioteca del jugador) en pequeño para analizarla. */
export async function loadPixels(url: string, size = 96): Promise<PixelImage> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  // Recorte cuadrado centrado: el retrato ya viene encuadrado.
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size);
  return { width: size, height: size, data: d.data };
}
