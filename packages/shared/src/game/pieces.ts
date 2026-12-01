/**
 * Piezas generadas (GDD §5.9, pasos 4 y 5): cuando ninguna pieza del catálogo encaja, el editor crea una con el
 * modelo de imagen de la GPU del jugador, la recorta a la plantilla de su ranura y la controla (transparencia,
 * tamaño, paleta) antes de guardarla en el servidor como «pieza generada», igual que una foto.
 *
 * Ranuras: marcas de la cara (tatuajes, pinturas, cicatrices singulares), emblemas del pecho y, desde la 0.9.2, gafas
 * y tocados singulares (lo que no está en el catálogo: unas gafas de aviador, una corona de astas…). Son calcomanías
 * pegadas a un hueso (la cabeza o el torso), así que valen para todas las animaciones sin redibujarlas.
 */
export const PIECE_SLOTS = ['marca', 'emblema', 'gafas', 'tocado'] as const;
export type PieceSlotGen = (typeof PIECE_SLOTS)[number];

/** Lado en píxeles de cada ranura (cuadrada, PNG con transparencia). */
export const PIECE_PX: Record<PieceSlotGen, number> = { marca: 48, emblema: 64, gafas: 64, tocado: 64 };
/** Tamaño máximo del PNG que acepta el servidor. */
export const PIECE_MAX_BYTES = 48 * 1024;
/** Piezas generadas que puede llevar a la vez un personaje (gafas y tocado, una de cada). */
export const MAX_DECALS = 4;
/** Ranuras de las que solo se lleva una. */
export const SINGLE_SLOTS: readonly PieceSlotGen[] = ['gafas', 'tocado'];

export const PIECE_SLOT_LABEL: Record<PieceSlotGen, string> = { marca: 'Marca de la cara', emblema: 'Emblema del pecho', gafas: 'Gafas', tocado: 'Tocado' };
/** Ejemplos para el campo de la descripción. */
export const PIECE_SLOT_HINT: Record<PieceSlotGen, string> = {
  marca: 'Una golondrina, tres rayas, una llama…',
  emblema: 'Un lobo aullando, un sol negro…',
  gafas: 'Gafas de aviador, monóculo de latón…',
  tocado: 'Corona de astas, diadema de plumas…',
};

/** Lo que se le pide al modelo de imagen según la ranura (en inglés: así lo entiende SD-Turbo). */
const SLOT_PROMPT: Record<PieceSlotGen, string> = {
  marca: 'small tattoo design',
  emblema: 'round badge emblem',
  gafas: 'pair of glasses, front view, symmetrical, centered horizontally',
  tocado: 'headpiece worn on top of the head, front view, symmetrical',
};

/**
 * Indicación para el modelo: la descripción del jugador (limpia y corta) en el estilo del juego. La usan el editor y,
 * cuando se encarga a otro, el servidor: así nadie puede colar otra cosa en el trabajo.
 */
export function piecePrompt(slot: PieceSlotGen, desc: string): string {
  const clean = desc
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${clean}, ${SLOT_PROMPT[slot]}, flat colors, bold dark outline, simple shapes, game icon, centered, plain white background`;
}

/** Dónde empieza cada pieza al ponérsela (en décimas de su ranura): las marcas, en la mejilla. */
const START_Y: Partial<Record<PieceSlotGen, number>> = { marca: 3 };

/** Ponerse una pieza: si su ranura es de una sola (gafas, tocado), sustituye a la que hubiera; como mucho MAX_DECALS. */
export function wearDecal<T extends { id: string; slot: PieceSlotGen; x: number; y: number; s?: number }>(decals: readonly T[], p: { id: string; slot: PieceSlotGen }): (T | { id: string; slot: PieceSlotGen; x: number; y: number })[] {
  const kept = decals.filter((d) => d.id !== p.id && !(SINGLE_SLOTS.includes(p.slot) && d.slot === p.slot));
  return [...kept, { id: p.id, slot: p.slot, x: 0, y: START_Y[p.slot] ?? 0 }].slice(-MAX_DECALS);
}

export interface PieceDTO {
  id: string;
  slot: PieceSlotGen;
  label: string;
  createdAt: string;
}
