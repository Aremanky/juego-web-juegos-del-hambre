/**
 * Qué se ve de los demás (GDD §7.4). Tres modos desde la 0.9.3:
 * - **Arena abierta** (`visible`): se ve a todos los que no estén escondidos. Para empezar y para partidas rápidas.
 * - **Información parcial** (`parcial`, el de siempre): se ve a los aliados y a quien está cerca (más lejos que la vista,
 *   sin importar el terreno: se oye, se intuye). De los demás llegan rumores de la Audiencia y rastros de ruido.
 * - **Niebla de guerra** (`niebla`): solo lo que alcanza la vista de cada uno (y la de sus aliados).
 */
export const VISIBILITY_MODES = ['visible', 'parcial', 'niebla'] as const;
export type VisibilityMode = (typeof VISIBILITY_MODES)[number];

export const VISIBILITY_LABEL: Record<VisibilityMode, string> = { visible: 'Arena abierta', parcial: 'Información parcial', niebla: 'Niebla de guerra' };
export const VISIBILITY_HINT: Record<VisibilityMode, string> = {
  visible: 'Se ve a todos los que no estén escondidos. Para empezar o para partidas rápidas.',
  parcial: 'Ves a tus aliados y a quien anda cerca; de los demás, rumores y ruidos. Lo recomendado.',
  niebla: 'Solo ves lo que alcanza tu vista y la de tus aliados. Para quien ya conoce la arena.',
};

export const PARTIAL = {
  /** Casillas a las que se nota a alguien (de día y de noche), sin importar el terreno. */
  dayRadius: 18,
  nightRadius: 12,
  /** Rumores de la Audiencia: el primero al minuto y medio de empezar, luego cada 2 min. */
  rumorFirstMs: 90_000,
  rumorEveryMs: 120_000,
  /** Lo que dura la marca del rumor y la de un ruido en el mapa. */
  rumorMs: 25_000,
  noiseMs: 20_000,
} as const;

const SECTOR_LETTERS = 'ABCDEFGHIJKL';

/** Sector de la retícula del holograma (columnas A–L, filas 1–12), p. ej. «D4». */
export function sectorOf(size: number, x: number, y: number): string {
  const c = Math.min(11, Math.max(0, Math.floor((x * 12) / size)));
  const r = Math.min(11, Math.max(0, Math.floor((y * 12) / size)));
  return `${SECTOR_LETTERS[c]}${r + 1}`;
}

/** Centro de un sector (en casillas): donde se marca un rumor, sin dar la posición exacta. */
export function sectorCenter(size: number, x: number, y: number): { x: number; y: number } {
  const step = size / 12;
  const c = Math.min(11, Math.max(0, Math.floor(x / step)));
  const r = Math.min(11, Math.max(0, Math.floor(y / step)));
  return { x: Math.round((c + 0.5) * step), y: Math.round((r + 0.5) * step) };
}
