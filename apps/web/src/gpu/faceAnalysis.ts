/**
 * Crear el personaje desde una foto con la GPU (GDD §5.9, pasos 1 a 3). El modelo de partes de la cara
 * (SegFormer, CelebAMask-HQ) da una etiqueta por píxel; de ahí salen los **puntos de la cara** (centro de cada ojo,
 * cejas, punta de la nariz, comisuras, barbilla, contorno de la mandíbula, orejas y el pelo por arriba y por abajo)
 * y, con ellos y los colores de la foto, los rasgos: forma de la cara, ojos y su color, cejas, nariz, boca, orejas,
 * piel continua, pelo (color, largo, volumen, flequillo), barba y bigote, gafas, gorro y joyas.
 *
 * Todo es puro (sin GPU ni DOM): el worker da el mapa de etiquetas y esto lo interpreta. Lo que no se puede
 * decidir bien se deja como está y se avisa.
 */
import { EYE_COLORS, HAIR_COLORS, SKIN_TONES, skinOf, type Look } from '@ceniza/shared';

/** Etiquetas del modelo (las de su `config.json`, en su orden). */
export const FACE_LABELS = ['background', 'skin', 'nose', 'eye_g', 'l_eye', 'r_eye', 'l_brow', 'r_brow', 'l_ear', 'r_ear', 'mouth', 'u_lip', 'l_lip', 'hair', 'hat', 'ear_r', 'neck_l', 'neck', 'cloth'] as const;
export type FaceLabel = (typeof FACE_LABELS)[number];
export const LABEL = Object.fromEntries(FACE_LABELS.map((k, i) => [k, i])) as Record<FaceLabel, number>;

export interface LabelMap {
  width: number;
  height: number;
  /** Una etiqueta (índice de FACE_LABELS) por píxel, fila a fila. */
  labels: Uint8Array;
}

export interface RGBAImage {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

export interface Pt {
  x: number;
  y: number;
}

/** Puntos de la cara, en fracciones de la imagen (0–1). */
export interface FacePoints {
  eyeL: Pt | null;
  eyeR: Pt | null;
  browL: Pt | null;
  browR: Pt | null;
  /** Lo más alto de las cejas. */
  browTop: number | null;
  noseTip: Pt | null;
  mouthL: Pt | null;
  mouthR: Pt | null;
  chin: Pt | null;
  /** Contorno de la cara de la frente a la barbilla: pares izquierda y derecha por altura. */
  contour: { y: number; l: number; r: number }[];
  earL: Pt | null;
  earR: Pt | null;
  hairTop: number | null;
  hairBottom: number | null;
  face: { x0: number; y0: number; x1: number; y1: number } | null;
}

interface Part {
  n: number;
  sx: number;
  sy: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const emptyPart = (): Part => ({ n: 0, sx: 0, sy: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });

/** Recuento, centro y caja de cada etiqueta, en una pasada. */
function parts(m: LabelMap): Part[] {
  const out = FACE_LABELS.map(emptyPart);
  const { width: w, height: h, labels } = m;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = out[labels[y * w + x]];
      if (!p) continue;
      p.n++;
      p.sx += x;
      p.sy += y;
      if (x < p.x0) p.x0 = x;
      if (x > p.x1) p.x1 = x;
      if (y < p.y0) p.y0 = y;
      if (y > p.y1) p.y1 = y;
    }
  return out;
}

const FACE = new Set([LABEL.skin, LABEL.nose, LABEL.eye_g, LABEL.l_eye, LABEL.r_eye, LABEL.l_brow, LABEL.r_brow, LABEL.mouth, LABEL.u_lip, LABEL.l_lip]);

export function facePoints(m: LabelMap): FacePoints {
  const P = parts(m);
  const { width: w, height: h, labels } = m;
  const c = (k: FaceLabel): Pt | null => (P[LABEL[k]].n ? { x: P[LABEL[k]].sx / P[LABEL[k]].n / w, y: P[LABEL[k]].sy / P[LABEL[k]].n / h } : null);
  // El modelo llama «izquierdo» al de la izquierda de la persona (a la derecha en la foto): se ordenan por x.
  let eyeL = c('l_eye');
  let eyeR = c('r_eye');
  if (eyeL && eyeR && eyeL.x > eyeR.x) [eyeL, eyeR] = [eyeR, eyeL];
  let browL = c('l_brow');
  let browR = c('r_brow');
  if (browL && browR && browL.x > browR.x) [browL, browR] = [browR, browL];
  const browTop = P[LABEL.l_brow].n || P[LABEL.r_brow].n ? Math.min(P[LABEL.l_brow].y0, P[LABEL.r_brow].y0) / h : null;
  const nose = P[LABEL.nose];
  const noseTip = nose.n ? { x: nose.sx / nose.n / w, y: nose.y1 / h } : null;
  // Boca: la de dentro y los labios juntos.
  let mx0 = Infinity;
  let mx1 = -Infinity;
  let my = 0;
  let mn = 0;
  for (const k of [LABEL.mouth, LABEL.u_lip, LABEL.l_lip]) {
    const p = P[k];
    if (!p.n) continue;
    mx0 = Math.min(mx0, p.x0);
    mx1 = Math.max(mx1, p.x1);
    my += p.sy;
    mn += p.n;
  }
  const mouthY = mn ? my / mn / h : null;
  const mouthL = mouthY !== null ? { x: mx0 / w, y: mouthY } : null;
  const mouthR = mouthY !== null ? { x: mx1 / w, y: mouthY } : null;
  // Cara: el contorno de las etiquetas de la cara, fila a fila; la barbilla, su punto más bajo.
  const contour: { y: number; l: number; r: number }[] = [];
  let fy0 = Infinity;
  let fy1 = -Infinity;
  let fx0 = Infinity;
  let fx1 = -Infinity;
  let chin: Pt | null = null;
  for (let y = 0; y < h; y++) {
    let l = -1;
    let r = -1;
    for (let x = 0; x < w; x++)
      if (FACE.has(labels[y * w + x])) {
        if (l < 0) l = x;
        r = x;
      }
    if (l < 0) continue;
    fy0 = Math.min(fy0, y);
    fy1 = Math.max(fy1, y);
    fx0 = Math.min(fx0, l);
    fx1 = Math.max(fx1, r);
    contour.push({ y: y / h, l: l / w, r: r / w });
    chin = { x: (l + r) / 2 / w, y: y / h };
  }
  const step = Math.max(1, Math.round(contour.length / 16));
  const earL0 = c('l_ear');
  const earR0 = c('r_ear');
  const [earL, earR] = earL0 && earR0 && earL0.x > earR0.x ? [earR0, earL0] : [earL0, earR0];
  const hair = P[LABEL.hair];
  return {
    eyeL,
    eyeR,
    browL,
    browR,
    browTop,
    noseTip,
    mouthL,
    mouthR,
    chin,
    contour: contour.filter((_, i) => i % step === 0 || i === contour.length - 1),
    earL,
    earR,
    hairTop: hair.n ? hair.y0 / h : null,
    hairBottom: hair.n ? hair.y1 / h : null,
    face: fy0 <= fy1 ? { x0: fx0 / w, y0: fy0 / h, x1: fx1 / w, y1: fy1 / h } : null,
  };
}

type RGB = [number, number, number];
const hexRgb = (c: string): RGB => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const dist = (a: RGB, b: RGB) => {
  const rm = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
};
const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const nearestIdx = (c: RGB, list: readonly string[]) => list.reduce((best, h, i) => (dist(c, hexRgb(h)) < dist(c, hexRgb(list[best])) ? i : best), 0);

/** Mediana de color de los píxeles de unas etiquetas (con la imagen a otro tamaño que el mapa, se escala). */
function medianOf(m: LabelMap, img: RGBAImage, want: Set<number>, keep: (c: RGB) => boolean = () => true, rect?: { x0: number; y0: number; x1: number; y1: number }): RGB | null {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const sx = img.width / m.width;
  const sy = img.height / m.height;
  const X0 = rect ? Math.floor(rect.x0 * m.width) : 0;
  const X1 = rect ? Math.ceil(rect.x1 * m.width) : m.width;
  const Y0 = rect ? Math.floor(rect.y0 * m.height) : 0;
  const Y1 = rect ? Math.ceil(rect.y1 * m.height) : m.height;
  for (let y = Math.max(0, Y0); y < Math.min(m.height, Y1); y++)
    for (let x = Math.max(0, X0); x < Math.min(m.width, X1); x++) {
      if (!want.has(m.labels[y * m.width + x])) continue;
      const i = (Math.min(img.height - 1, Math.floor(y * sy)) * img.width + Math.min(img.width - 1, Math.floor(x * sx))) * 4;
      const c: RGB = [img.data[i], img.data[i + 1], img.data[i + 2]];
      if (!keep(c)) continue;
      rs.push(c[0]);
      gs.push(c[1]);
      bs.push(c[2]);
    }
  if (rs.length < 4) return null;
  const mid = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
  return [mid(rs), mid(gs), mid(bs)];
}

/** Fracción de una caja (en fracciones de la imagen) cubierta por unas etiquetas. */
function coverage(m: LabelMap, want: Set<number>, x0: number, y0: number, x1: number, y1: number): number {
  let n = 0;
  let k = 0;
  for (let y = Math.max(0, Math.floor(y0 * m.height)); y < Math.min(m.height, Math.ceil(y1 * m.height)); y++)
    for (let x = Math.max(0, Math.floor(x0 * m.width)); x < Math.min(m.width, Math.ceil(x1 * m.width)); x++) {
      n++;
      if (want.has(m.labels[y * m.width + x])) k++;
    }
  return n ? k / n : 0;
}

const round2 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;

export interface GpuPhotoLook {
  look: Look;
  points: FacePoints;
  notes: string[];
  /** Lo que conviene revisar a mano. */
  check: string[];
}

/** Puntos y rasgos de la cara a partir del mapa de etiquetas y la foto. Null si no hay cara. */
export function lookFromParsing(m: LabelMap, img: RGBAImage): GpuPhotoLook | null {
  const P = parts(m);
  const pts = facePoints(m);
  const total = m.width * m.height;
  if (!pts.face || P[LABEL.skin].n < total * 0.02) return null;
  const notes: string[] = [];
  const check: string[] = [];
  const look: Look = {};
  const f = pts.face;
  const faceW = f.x1 - f.x0;
  const faceH = f.y1 - f.y0;

  // Piel: tono continuo y subtono (rojo frente a azul comparado con el del muestrario de ese tono).
  const skinPx = medianOf(m, img, new Set([LABEL.skin]), (c) => luma(c) > 25 && luma(c) < 245);
  if (skinPx) {
    let best = 0;
    for (let i = 1; i <= 100; i++) if (dist(skinPx, hexRgb(skinOf(i / 100)[0])) < dist(skinPx, hexRgb(skinOf(best / 100)[0]))) best = i;
    look.skinTone = best / 100;
    look.skin = nearestIdx(skinPx, SKIN_TONES.map((s) => s[0]));
    const ref = hexRgb(skinOf(look.skinTone)[0]);
    const warm = (skinPx[0] - skinPx[2] - (ref[0] - ref[2])) / 40;
    if (Math.abs(warm) > 0.25) look.skinWarm = Math.round(Math.max(-1, Math.min(1, warm)) * 100) / 100;
    notes.push('Tono de piel');
  }

  // Forma de la cara: alto frente a ancho y anchura de la frente, los pómulos y la mandíbula.
  const widthAt = (y: number) => {
    const row = pts.contour.reduce((b, r) => (Math.abs(r.y - y) < Math.abs(b.y - y) ? r : b), pts.contour[0]);
    return row.r - row.l;
  };
  const eyeY = pts.eyeL && pts.eyeR ? (pts.eyeL.y + pts.eyeR.y) / 2 : f.y0 + faceH * 0.4;
  const browY = pts.browTop ?? f.y0 + faceH * 0.3;
  const mouthY = pts.mouthL?.y ?? f.y0 + faceH * 0.75;
  const cheek = Math.max(widthAt(eyeY), widthAt((eyeY + mouthY) / 2));
  const jaw = widthAt(mouthY);
  const forehead = widthAt(browY);
  const ratio = faceH / Math.max(1e-6, faceW);
  look.face = ratio > 1.45 ? 'alargada' : ratio < 1.15 && jaw / cheek > 0.82 ? 'redonda' : jaw / cheek > 0.9 ? 'cuadrada' : forehead / Math.max(1e-6, jaw) > 1.3 ? 'corazon' : 'ovalada';
  notes.push('Forma de la cara');

  // Ojos: forma por su proporción e inclinación; color, sin la pupila ni el blanco.
  const eyes = [P[LABEL.l_eye], P[LABEL.r_eye]].filter((p) => p.n > 3);
  if (eyes.length) {
    const asp = eyes.reduce((s, p) => s + (p.y1 - p.y0 + 1) / (p.x1 - p.x0 + 1), 0) / eyes.length;
    look.eyes = asp > 0.55 ? 'redondos' : asp < 0.3 ? 'rasgados' : 'almendra';
    const eyeC = medianOf(m, img, new Set([LABEL.l_eye, LABEL.r_eye]), (c) => luma(c) > 30 && luma(c) < 200 && Math.max(...c) - Math.min(...c) > 12);
    if (eyeC) look.eyeColor = nearestIdx(eyeC, EYE_COLORS);
    else check.push('el color de los ojos');
    notes.push('Ojos');
  } else check.push('los ojos (no se ven bien)');

  // Cejas: gruesas o finas por su alto frente a la cara; arqueadas si el centro sube sobre los extremos.
  const brows = [P[LABEL.l_brow], P[LABEL.r_brow]].filter((p) => p.n > 3);
  if (brows.length) {
    const thick = brows.reduce((s, p) => s + p.n / (p.x1 - p.x0 + 1), 0) / brows.length / m.height / Math.max(1e-6, faceH);
    const arch = brows.reduce((s, p) => s + (p.y1 - p.y0 + 1) / (p.x1 - p.x0 + 1), 0) / brows.length;
    look.brows = thick > 0.05 ? 'pobladas' : thick < 0.022 ? 'finas' : arch > 0.42 ? 'arqueadas' : 'rectas';
  }

  // Nariz ancha o recta (de frente no se ve si es aguileña o chata).
  if (P[LABEL.nose].n) look.nose = (P[LABEL.nose].x1 - P[LABEL.nose].x0) / m.width / Math.max(1e-6, faceW) > 0.3 ? 'ancha' : 'recta';

  // Boca: carnosa si los labios son gruesos; sonrisa si las comisuras quedan por encima del centro de los labios.
  const lips = P[LABEL.u_lip].n + P[LABEL.l_lip].n;
  if (lips && pts.mouthL && pts.mouthR) {
    const mw = (pts.mouthR.x - pts.mouthL.x) * m.width;
    const thick = lips / Math.max(1, mw) / m.height / Math.max(1e-6, faceH);
    const lipY = (P[LABEL.u_lip].sy + P[LABEL.l_lip].sy) / lips / m.height;
    const cornerY = cornerHeight(m, pts.mouthL, pts.mouthR);
    look.mouth = thick > 0.075 ? 'carnosa' : cornerY !== null && cornerY < lipY - faceH * 0.012 ? 'sonrisa' : 'neutra';
  }

  // Orejas, si se ven.
  const ears = P[LABEL.l_ear].n + P[LABEL.r_ear].n;
  if (ears) {
    const rel = ears / Math.max(1, P[LABEL.skin].n);
    look.ears = rel > 0.07 ? 'grandes' : rel < 0.02 ? 'pequenas' : 'normales';
  }

  // Rasgos continuos (0.11): medidas de la foto frente a una cara media, de −1 a 1, para que el tributo 3D se le
  // parezca sin quedarse en los prefabricados (separación y tamaño de los ojos, nariz, boca, ancho y mentón).
  const rasgos: NonNullable<Look['rasgos']> = {};
  const medir = (v: number | null, media: number, margen: number) => (v === null || !Number.isFinite(v) ? undefined : Math.round(Math.max(-1, Math.min(1, (v - media) / margen)) * 100) / 100);
  const ojoW = eyes.length ? eyes.reduce((s, p) => s + (p.x1 - p.x0 + 1), 0) / eyes.length / m.width / Math.max(1e-6, faceW) : null;
  const browC = pts.browL && pts.browR ? (pts.browL.y + pts.browR.y) / 2 : null;
  const nose = P[LABEL.nose];
  rasgos.ojosSep = medir(pts.eyeL && pts.eyeR ? Math.abs(pts.eyeR.x - pts.eyeL.x) / faceW : null, 0.44, 0.06);
  rasgos.ojosTam = medir(ojoW, 0.19, 0.05);
  rasgos.ojosAlto = medir(pts.eyeL && pts.eyeR ? -(eyeY - f.y0) / faceH : null, -0.43, 0.07);
  rasgos.cejasAlto = medir(browC !== null && pts.eyeL && pts.eyeR ? (eyeY - browC) / faceH : null, 0.1, 0.04);
  rasgos.narizAncho = medir(nose.n ? (nose.x1 - nose.x0) / m.width / faceW : null, 0.24, 0.07);
  rasgos.narizLargo = medir(pts.noseTip && pts.eyeL && pts.eyeR ? (pts.noseTip.y - eyeY) / faceH : null, 0.22, 0.05);
  rasgos.bocaAncho = medir(pts.mouthL && pts.mouthR ? (pts.mouthR.x - pts.mouthL.x) / faceW : null, 0.36, 0.07);
  rasgos.bocaAlto = medir(pts.mouthL && pts.noseTip ? -(mouthY - pts.noseTip.y) / faceH : null, -0.1, 0.04);
  rasgos.caraAncho = medir(-ratio, -1.3, 0.18);
  rasgos.caraLargo = medir(ratio, 1.3, 0.3);
  rasgos.menton = medir(cheek > 0 ? jaw / cheek : null, 0.85, 0.1);
  for (const k of Object.keys(rasgos) as (keyof typeof rasgos)[]) if (rasgos[k] === undefined) delete rasgos[k];
  if (Object.keys(rasgos).length) {
    look.rasgos = rasgos;
    notes.push('Rasgos finos de la cara (para el 3D)');
  }

  // Pelo: color (sin brillos ni sombras), largo por lo que baja respecto a la barbilla, volumen por su anchura y
  // flequillo por lo que tapa de la frente.
  const hair = P[LABEL.hair];
  const headH = faceH;
  if (hair.n > total * 0.01) {
    const hc = medianOf(m, img, new Set([LABEL.hair]), (c) => luma(c) > 8 && luma(c) < 250);
    if (hc) look.hairColor = nearestIdx(hc, HAIR_COLORS.map((x) => x[0]));
    const bottom = hair.y1 / m.height;
    const chinY = pts.chin?.y ?? f.y1;
    const earY = pts.earL?.y ?? pts.earR?.y ?? eyeY;
    look.hairLen = round2((bottom - earY) / (headH * 1.6) + 0.15);
    const hairW = (hair.x1 - hair.x0 + 1) / m.width;
    look.hairVol = round2((hairW / Math.max(1e-6, faceW) - 1.05) / 0.6 + 0.3);
    if (bottom > chinY + headH * 0.25) look.hairStyle = 'melena';
    else if (look.hairStyle === undefined) look.hairStyle = 'corto';
    // Flequillo: pelo sobre la frente, entre el nacimiento del pelo y las cejas.
    const top = Math.max(f.y0, (pts.hairTop ?? f.y0) + headH * 0.05);
    const band = (x0: number, x1: number) => coverage(m, new Set([LABEL.hair]), x0, top, x1, browY - headH * 0.02);
    const left = band(f.x0 + faceW * 0.15, f.x0 + faceW * 0.5);
    const right = band(f.x0 + faceW * 0.5, f.x1 - faceW * 0.15);
    const overEye = Math.max(coverage(m, new Set([LABEL.hair]), f.x0 + faceW * 0.15, browY, f.x0 + faceW * 0.45, eyeY), coverage(m, new Set([LABEL.hair]), f.x0 + faceW * 0.55, browY, f.x1 - faceW * 0.15, eyeY));
    look.fringe = overEye > 0.45 ? 'largo' : Math.min(left, right) > 0.55 ? 'recto' : Math.max(left, right) > 0.55 ? 'lado' : 'ninguno';
    notes.push('Color, largo y volumen del pelo');
    if (look.fringe !== 'ninguno') notes.push('Flequillo');
  } else {
    look.hairStyle = 'rapado';
    notes.push('Sin pelo arriba: rapado');
  }

  // Barba y bigote: oscuro (pelo o sombra) bajo la boca y entre la nariz y el labio, dentro del contorno.
  if (skinPx && pts.mouthL && pts.mouthR && pts.chin) {
    const dark = (c: RGB) => luma(c) < luma(skinPx) * 0.72;
    const beardBox = { x0: pts.mouthL.x - faceW * 0.08, y0: mouthY + headH * 0.04, x1: pts.mouthR.x + faceW * 0.08, y1: pts.chin.y };
    const beard = darkShare(m, img, beardBox, dark);
    if (beard > 0.55) look.beard = (hair.y1 / m.height > pts.chin.y + headH * 0.08 && coverage(m, new Set([LABEL.hair]), beardBox.x0, pts.chin.y, beardBox.x1, pts.chin.y + headH * 0.12) > 0.4) ? 'larga' : 'corta';
    else if (beard > 0.3) look.beard = 'sombra';
    else look.beard = 'ninguna';
    if (pts.noseTip) {
      const mo = darkShare(m, img, { x0: pts.mouthL.x, y0: pts.noseTip.y + headH * 0.01, x1: pts.mouthR.x, y1: mouthY - headH * 0.03 }, dark);
      look.moustache = mo > 0.5 ? 'poblado' : mo > 0.3 ? 'fino' : 'ninguno';
    }
    if (look.beard !== 'ninguna') notes.push('Barba');
  }

  // Complementos: gafas, gorro, pendientes y collar.
  const g = P[LABEL.eye_g];
  if (g.n > P[LABEL.skin].n * 0.015) {
    look.glasses = (g.y1 - g.y0 + 1) / (g.x1 - g.x0 + 1) > 0.36 ? 'redondas' : 'cuadradas';
    notes.push('Gafas');
    check.push('la forma de las gafas');
  } else look.glasses = 'ninguna';
  const hat = P[LABEL.hat];
  if (hat.n > P[LABEL.skin].n * 0.08) {
    look.hat = (hat.x1 - hat.x0 + 1) / m.width > faceW * 1.45 ? 'sombrero' : 'gorro';
    notes.push('Gorro o sombrero');
  }
  if (P[LABEL.ear_r].n > 6) {
    look.jewel = 'pendientes';
    notes.push('Pendientes');
  } else if (P[LABEL.neck_l].n > 20) {
    look.jewel = 'collar';
    notes.push('Collar');
  }
  return { look, points: pts, notes, check };
}

/** Altura media de las comisuras (los extremos de la boca), para ver si sonríe. */
function cornerHeight(m: LabelMap, l: Pt, r: Pt): number | null {
  const want = new Set([LABEL.mouth, LABEL.u_lip, LABEL.l_lip]);
  const ys: number[] = [];
  for (const p of [l, r]) {
    const x = Math.round(p.x * (m.width - 1));
    const xs = p === l ? [x, x + 1, x + 2] : [x, x - 1, x - 2];
    for (const xx of xs) {
      let sum = 0;
      let n = 0;
      for (let y = 0; y < m.height; y++)
        if (want.has(m.labels[y * m.width + xx])) {
          sum += y;
          n++;
        }
      if (n) ys.push(sum / n / m.height);
    }
  }
  return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : null;
}

/** Fracción de píxeles oscuros en una caja (de la foto, sin contar el fondo). */
function darkShare(m: LabelMap, img: RGBAImage, box: { x0: number; y0: number; x1: number; y1: number }, dark: (c: RGB) => boolean): number {
  let n = 0;
  let k = 0;
  const sx = img.width / m.width;
  const sy = img.height / m.height;
  for (let y = Math.max(0, Math.floor(box.y0 * m.height)); y < Math.min(m.height, Math.ceil(box.y1 * m.height)); y++)
    for (let x = Math.max(0, Math.floor(box.x0 * m.width)); x < Math.min(m.width, Math.ceil(box.x1 * m.width)); x++) {
      const lab = m.labels[y * m.width + x];
      if (lab === LABEL.background || lab === LABEL.cloth || lab === LABEL.u_lip || lab === LABEL.l_lip || lab === LABEL.mouth) continue;
      const i = (Math.min(img.height - 1, Math.floor(y * sy)) * img.width + Math.min(img.width - 1, Math.floor(x * sx))) * 4;
      n++;
      if (dark([img.data[i], img.data[i + 1], img.data[i + 2]])) k++;
    }
  return n ? k / n : 0;
}

/** Une las máscaras por etiqueta que da transformers.js (`{ label, mask }`) en un solo mapa. */
export function labelMapFromMasks(masks: { label: string; mask: { width: number; height: number; data: ArrayLike<number> } }[]): LabelMap | null {
  const first = masks.find((x) => x.mask);
  if (!first) return null;
  const { width, height } = first.mask;
  const labels = new Uint8Array(width * height);
  for (const { label, mask } of masks) {
    const id = (LABEL as Record<string, number | undefined>)[label];
    if (id === undefined || id === LABEL.background) continue;
    const d = mask.data;
    for (let i = 0; i < labels.length; i++) if (d[i] > 127) labels[i] = id;
  }
  return { width, height, labels };
}
