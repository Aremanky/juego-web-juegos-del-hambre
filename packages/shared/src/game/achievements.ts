/**
 * Logros (GDD §14). Cada uno desbloquea una pieza de apariencia, que no da ninguna ventaja de juego. Solo los
 * ganan los humanos: los de una partida salen de su resumen; los de carrera, de los totales del historial.
 */
import type { Look } from '../schemas/character.js';
import type { MatchSummaryDTO } from '../schemas/results.js';
import { GLASSES_LABEL, HAT_LABEL, JEWEL_LABEL, MARK_LABEL } from './appearance.js';

export const ACHIEVEMENT_KEYS = ['primeraSangre', 'superviviente', 'sombra', 'traidor', 'fiel', 'artesano', 'favorito', 'explorador', 'cazador', 'cumplidor', 'veterano', 'leyenda'] as const;
export type AchievementKey = (typeof ACHIEVEMENT_KEYS)[number];

export type PieceSlot = 'hat' | 'glasses' | 'jewel' | 'mark';

export interface AchievementInfo {
  name: string;
  desc: string;
  piece: { slot: PieceSlot; key: string; label: string };
}

export const ACHIEVEMENTS: Record<AchievementKey, AchievementInfo> = {
  primeraSangre: { name: 'Primera sangre', desc: 'Haz la primera baja de una partida.', piece: { slot: 'mark', key: 'sangre', label: MARK_LABEL.sangre } },
  superviviente: { name: 'Superviviente', desc: 'Gana una partida.', piece: { slot: 'hat', key: 'corona', label: HAT_LABEL.corona } },
  sombra: { name: 'Sombra', desc: 'Gana una partida sin combatir.', piece: { slot: 'hat', key: 'velo', label: HAT_LABEL.velo } },
  traidor: { name: 'Traidor', desc: 'Traiciona a un aliado.', piece: { slot: 'glasses', key: 'antifaz', label: GLASSES_LABEL.antifaz } },
  fiel: { name: 'Fiel hasta el final', desc: 'Entra en una alianza y no la abandones ni la traiciones en toda la partida.', piece: { slot: 'jewel', key: 'brazalete', label: JEWEL_LABEL.brazalete } },
  artesano: { name: 'Artesano', desc: 'Fabrica 5 objetos en una partida.', piece: { slot: 'glasses', key: 'taller', label: GLASSES_LABEL.taller } },
  favorito: { name: 'Favorito del público', desc: 'Consigue el mayor favor de la partida, con 60 o más.', piece: { slot: 'hat', key: 'laurel', label: HAT_LABEL.laurel } },
  explorador: { name: 'Explorador', desc: 'Descubre tres cuartas partes de las regiones de la arena.', piece: { slot: 'jewel', key: 'brujula', label: JEWEL_LABEL.brujula } },
  cazador: { name: 'Cazador', desc: 'Haz 3 bajas en una partida.', piece: { slot: 'jewel', key: 'colmillos', label: JEWEL_LABEL.colmillos } },
  cumplidor: { name: 'Cumplidor', desc: 'Cumple tu objetivo secreto.', piece: { slot: 'jewel', key: 'insignia', label: JEWEL_LABEL.insignia } },
  veterano: { name: 'Veterano', desc: 'Juega 10 partidas.', piece: { slot: 'jewel', key: 'medalla', label: JEWEL_LABEL.medalla } },
  leyenda: { name: 'Leyenda', desc: 'Gana 5 partidas.', piece: { slot: 'hat', key: 'yelmo', label: HAT_LABEL.yelmo } },
};

export const FAVORITE_MIN = 60;
export const CRAFTER_MIN = 5;
export const HUNTER_MIN = 3;
export const EXPLORER_SHARE = 0.75;
export const VETERAN_MATCHES = 10;
export const LEGEND_WINS = 5;

export function isAchievementKey(k: string): k is AchievementKey {
  return (ACHIEVEMENT_KEYS as readonly string[]).includes(k);
}

/** El logro que desbloquea una pieza, o null si es libre. */
export function pieceLock(slot: PieceSlot, key: string): AchievementKey | null {
  for (const k of ACHIEVEMENT_KEYS) if (ACHIEVEMENTS[k].piece.slot === slot && ACHIEVEMENTS[k].piece.key === key) return k;
  return null;
}

/** Logros que faltan para llevar esa apariencia (vacío si se puede). */
export function lockedPieces(look: Look | null | undefined, owned: ReadonlySet<string>): AchievementKey[] {
  if (!look) return [];
  const need = new Set<AchievementKey>();
  const check = (slot: PieceSlot, key: string | undefined) => {
    const k = key ? pieceLock(slot, key) : null;
    if (k && !owned.has(k)) need.add(k);
  };
  check('hat', look.hat);
  check('glasses', look.glasses);
  check('jewel', look.jewel);
  for (const m of look.marks ?? []) check('mark', m.k);
  return [...need];
}

/** Quita lo bloqueado (para los bots, que nadie se ha ganado). */
export function withoutLockedPieces<T extends Look | null | undefined>(look: T, owned: ReadonlySet<string> = new Set()): T {
  if (!look || !lockedPieces(look, owned).length) return look;
  const free = (slot: PieceSlot, key: string | undefined) => !key || !pieceLock(slot, key) || owned.has(pieceLock(slot, key)!);
  return {
    ...look,
    hat: free('hat', look.hat) ? look.hat : undefined,
    glasses: free('glasses', look.glasses) ? look.glasses : undefined,
    jewel: free('jewel', look.jewel) ? look.jewel : undefined,
    marks: look.marks?.filter((m) => free('mark', m.k)),
  } as T;
}

/** Logros de una partida para un participante (humano) según su resumen. */
export function matchAchievements(s: MatchSummaryDTO, participantId: string): AchievementKey[] {
  const p = s.participants.find((x) => x.id === participantId);
  if (!p || p.kind !== 'human') return [];
  const out: AchievementKey[] = [];
  const won = p.place === 1;
  if (s.highlights.find((h) => h.key === 'primeraSangre')?.actors[0] === p.id) out.push('primeraSangre');
  if (won) out.push('superviviente');
  if (won && p.stats.fights === 0) out.push('sombra');
  if (p.stats.betrayals > 0) out.push('traidor');
  if (p.loyal) out.push('fiel');
  if (p.stats.crafted >= CRAFTER_MIN) out.push('artesano');
  const topFavor = Math.max(...s.participants.map((x) => x.stats.favor));
  if (p.stats.favor >= FAVORITE_MIN && p.stats.favor === topFavor) out.push('favorito');
  if (s.regions > 0 && p.stats.regions >= Math.ceil(s.regions * EXPLORER_SHARE)) out.push('explorador');
  if (p.stats.kills >= HUNTER_MIN) out.push('cazador');
  if (p.objective?.done) out.push('cumplidor');
  return out;
}

/** Logros de carrera, con los totales ya contando la partida que acaba de terminar. */
export function careerAchievements(t: { matches: number; wins: number }): AchievementKey[] {
  const out: AchievementKey[] = [];
  if (t.matches >= VETERAN_MATCHES) out.push('veterano');
  if (t.wins >= LEGEND_WINS) out.push('leyenda');
  return out;
}
