/**
 * Piezas generadas (GDD §5.9, pasos 4 y 5): cuando ninguna pieza del catálogo encaja, el editor crea una con el
 * modelo de imagen de la GPU del jugador, la recorta a la plantilla de su ranura y la controla (transparencia,
 * tamaño, paleta) antes de guardarla en el servidor como «pieza generada», igual que una foto.
 *
 * Ranuras: marcas de la cara (tatuajes, pinturas, cicatrices singulares) y emblemas del pecho. Son calcomanías
 * pegadas a un hueso (la cabeza o el torso), así que valen para todas las animaciones sin redibujarlas.
 */
export const PIECE_SLOTS = ['marca', 'emblema'] as const;
export type PieceSlotGen = (typeof PIECE_SLOTS)[number];

/** Lado en píxeles de cada ranura (cuadrada, PNG con transparencia). */
export const PIECE_PX: Record<PieceSlotGen, number> = { marca: 48, emblema: 64 };
/** Tamaño máximo del PNG que acepta el servidor. */
export const PIECE_MAX_BYTES = 48 * 1024;
/** Piezas generadas que puede llevar a la vez un personaje. */
export const MAX_DECALS = 2;

export const PIECE_SLOT_LABEL: Record<PieceSlotGen, string> = { marca: 'Marca de la cara', emblema: 'Emblema del pecho' };

export interface PieceDTO {
  id: string;
  slot: PieceSlotGen;
  label: string;
  createdAt: string;
}
