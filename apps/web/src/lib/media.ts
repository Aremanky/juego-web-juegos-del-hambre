import { EYE_COLORS, HAIR_COLORS, SKIN_TONES, STREAK_COLORS, avatarDataUri, photoUrl, resolveMarks, skinOf, type CameoLook, type Look, type Portrait } from '@ceniza/shared';

/** Lo del editor de apariencia que también se ve en el camafeo. */
export function cameoLook(look: Look | null | undefined): CameoLook | null {
  if (!look) return null;
  // 0.9.1: con tono continuo o subtono, la piel sale de `skinOf` (sin tono, sobre el del muestrario o el medio).
  const skin = look.skinTone != null || look.skinWarm ? skinOf(look.skinTone ?? (look.skin ?? 3) / (SKIN_TONES.length - 1), look.skinWarm ?? 0) : look.skin != null ? SKIN_TONES[look.skin] : undefined;
  const hair = look.hairColor != null ? HAIR_COLORS[look.hairColor] : undefined;
  return {
    hairStyle: look.hairStyle,
    skin: skin?.[0],
    skinShade: skin?.[1],
    hair: hair?.[0],
    hairShade: hair?.[1],
    outfit: look.outfit,
    trim: look.trim,
    accessory: look.accessory,
    // Fase 10: cara, vello, marcas y complementos.
    face: look.face,
    eyes: look.eyes,
    eyeColor: look.eyeColor != null ? EYE_COLORS[look.eyeColor] : undefined,
    brows: look.brows,
    nose: look.nose,
    mouth: look.mouth,
    ears: look.ears,
    wrinkles: look.wrinkles,
    beard: look.beard,
    moustache: look.moustache,
    marks: look.marks?.length ? resolveMarks(look.marks, skin?.[1] ?? SKIN_TONES[3][1]) : undefined,
    hat: look.hat,
    glasses: look.glasses,
    jewel: look.jewel,
    // 0.9.1: peinado paramétrico y cortes de ropa.
    hairLen: look.hairLen,
    hairVol: look.hairVol,
    hairPart: look.hairPart,
    fringe: look.fringe,
    streaks: look.streaks,
    streakColor: look.streaks && look.streaks !== 'ninguna' ? STREAK_COLORS[look.streakColor ?? 0] : undefined,
    outfitStyle: look.outfitStyle,
    decals: look.decals?.length ? look.decals.flatMap((d) => {
      const href = pieceUri(d.id);
      return href ? [{ slot: d.slot, x: d.x, y: d.y, s: d.s, href }] : [];
    }) : undefined,
  };
}

/**
 * Piezas generadas para el camafeo, como `data:` (un SVG suelto no carga imágenes de fuera). Se piden la primera vez;
 * al llegar sube la versión y el camafeo se vuelve a hacer en el siguiente pintado.
 */
const pieceUris = new Map<string, string | null>();
let pieceVer = 0;
export function pieceUri(id: string): string | null {
  const got = pieceUris.get(id);
  if (got !== undefined || typeof fetch === 'undefined') return got ?? null;
  pieceUris.set(id, null);
  void fetch(`/api/pieces/${id}.png`, { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => (b ? blobToDataUri(b) : null))
    .then((u) => {
      if (!u) return;
      pieceUris.set(id, u);
      pieceVer++;
    })
    .catch(() => undefined);
  return null;
}

/** Recién guardada, la pieza ya se tiene: no hace falta pedirla. */
export function primePieceUri(id: string, uri: string): void {
  pieceUris.set(id, uri);
  pieceVer++;
}

export function blobToDataUri(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/** Camafeos ya generados: la lista de participantes se vuelve a pintar con cada fotograma del servidor (10 por
 * segundo) y rehacer el SVG de cada uno en cada vuelta era trabajo tirado. */
const cameos = new Map<string, string>();

export function portraitSrc(p: Portrait | null | undefined, color: string, size = 64, look?: Look | null): string {
  if (!p) return avatarDataUri('anonimo', color);
  if (p.kind === 'photo') return photoUrl(p.photoId, size > 120 ? 'avatar' : 'marker', p.v);
  const key = `${p.seed}|${color}|${look ? JSON.stringify(look) : ''}${look?.decals?.length ? `|p${pieceVer}` : ''}`;
  let uri = cameos.get(key);
  if (!uri) {
    uri = avatarDataUri(p.seed, color, cameoLook(look));
    if (cameos.size > 400) cameos.clear();
    cameos.set(key, uri);
  }
  return uri;
}

export function photoRefSrc(ref: { id: string; v: number } | null | undefined, fallbackSeed: string, size = 64): string {
  if (!ref) return avatarDataUri(fallbackSeed, '#c9a24b');
  return photoUrl(ref.id, size > 120 ? 'avatar' : 'marker', ref.v);
}

/** Normaliza una foto en el navegador: aplica la orientación EXIF, reduce a ≤2560 px y la pasa a JPEG.
 *  También convierte HEIC si el navegador sabe decodificarlo (Safari). */
export async function normalizeImageFile(file: File): Promise<{ blob: Blob; url: string; width: number; height: number }> {
  if (file.size > 40 * 1024 * 1024) throw new Error('La imagen es demasiado grande (máximo 40 MB antes de optimizar).');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Tu navegador no puede abrir esta imagen. Prueba con JPG o PNG.');
  }
  const max = 2560;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la imagen');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo comprimir la imagen'))), 'image/jpeg', 0.92));
  return { blob, url: URL.createObjectURL(blob), width, height };
}
