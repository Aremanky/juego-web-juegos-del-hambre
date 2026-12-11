/**
 * Logros del juego de acción (0.13). Cada uno desbloquea una pieza de apariencia, que no da ninguna ventaja.
 * Solo los ganan los humanos: los de un episodio salen de su resultado; los de carrera, del historial.
 */
import type { Look } from '../schemas/character.js';
import type { EpisodeStatsDTO } from '../schemas/episode.js';
import { GLASSES_LABEL, HAT_LABEL, JEWEL_LABEL, MARK_LABEL } from './appearance.js';

export const ACHIEVEMENT_KEYS = ['primeraSangre', 'campeon', 'racha', 'leyenda', 'sombra', 'punoLimpio', 'alAbismo', 'dinamitero', 'ojoDeHalcon', 'cazador', 'saqueador', 'veterano'] as const;
export type AchievementKey = (typeof ACHIEVEMENT_KEYS)[number];

export type PieceSlot = 'hat' | 'glasses' | 'jewel' | 'mark';

export interface AchievementInfo {
  name: string;
  desc: string;
  piece: { slot: PieceSlot; key: string; label: string };
}

export const HUNTER_MIN = 3;
export const LOOTER_MIN = 4;
export const STREAK_WINS = 2;
export const LEGEND_WINS = 5;
export const VETERAN_EPISODES = 10;

export const ACHIEVEMENTS: Record<AchievementKey, AchievementInfo> = {
  primeraSangre: { name: 'Primera sangre', desc: 'Haz la primera baja de un episodio.', piece: { slot: 'mark', key: 'sangre', label: MARK_LABEL.sangre } },
  campeon: { name: 'Campeón', desc: 'Gana un episodio.', piece: { slot: 'hat', key: 'corona', label: HAT_LABEL.corona } },
  racha: { name: 'Racha', desc: `Gana ${STREAK_WINS} episodios seguidos.`, piece: { slot: 'hat', key: 'laurel', label: HAT_LABEL.laurel } },
  leyenda: { name: 'Leyenda', desc: `Gana ${LEGEND_WINS} episodios.`, piece: { slot: 'hat', key: 'yelmo', label: HAT_LABEL.yelmo } },
  sombra: { name: 'Sombra', desc: 'Gana un episodio sin hacer ninguna baja.', piece: { slot: 'hat', key: 'velo', label: HAT_LABEL.velo } },
  punoLimpio: { name: 'A puño limpio', desc: 'Gana un episodio sin coger ningún arma.', piece: { slot: 'jewel', key: 'brazalete', label: JEWEL_LABEL.brazalete } },
  alAbismo: { name: 'Al abismo', desc: 'Tira a alguien al abismo o a la cascada.', piece: { slot: 'glasses', key: 'antifaz', label: GLASSES_LABEL.antifaz } },
  dinamitero: { name: 'Dinamitero', desc: 'Haz una baja con una bomba o una mina.', piece: { slot: 'glasses', key: 'taller', label: GLASSES_LABEL.taller } },
  ojoDeHalcon: { name: 'Ojo de halcón', desc: 'Haz una baja con una flecha.', piece: { slot: 'jewel', key: 'insignia', label: JEWEL_LABEL.insignia } },
  cazador: { name: 'Cazador', desc: `Haz ${HUNTER_MIN} bajas en un episodio.`, piece: { slot: 'jewel', key: 'colmillos', label: JEWEL_LABEL.colmillos } },
  saqueador: { name: 'Saqueador', desc: `Abre ${LOOTER_MIN} cofres en un episodio.`, piece: { slot: 'jewel', key: 'brujula', label: JEWEL_LABEL.brujula } },
  veterano: { name: 'Veterano', desc: `Juega ${VETERAN_EPISODES} episodios.`, piece: { slot: 'jewel', key: 'medalla', label: JEWEL_LABEL.medalla } },
};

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

/** Logros de un episodio para un participante humano según su resultado. */
export function episodeAchievements(p: { kind: 'human' | 'bot'; place: number; kills: number; stats: EpisodeStatsDTO }, players: number): AchievementKey[] {
  if (p.kind !== 'human') return [];
  const out: AchievementKey[] = [];
  const by = (c: keyof EpisodeStatsDTO['killsBy']) => p.stats.killsBy[c] ?? 0;
  // Ganar solo cuenta si había alguien más en la arena.
  const won = p.place === 1 && players > 1;
  if (p.stats.firstBlood) out.push('primeraSangre');
  if (won) out.push('campeon');
  if (won && p.kills === 0) out.push('sombra');
  if (won && !p.stats.weapons) out.push('punoLimpio');
  if (by('abismo') + by('cascada') > 0) out.push('alAbismo');
  if (by('bomba') + by('mina') > 0) out.push('dinamitero');
  if (by('flecha') > 0) out.push('ojoDeHalcon');
  if (p.kills >= HUNTER_MIN) out.push('cazador');
  if (p.stats.chests >= LOOTER_MIN) out.push('saqueador');
  return out;
}

/** Logros de carrera, con los totales ya contando el episodio que acaba de terminar. */
export function careerAchievements(t: { episodes: number; wins: number; streak: number }): AchievementKey[] {
  const out: AchievementKey[] = [];
  if (t.streak >= STREAK_WINS) out.push('racha');
  if (t.wins >= LEGEND_WINS) out.push('leyenda');
  if (t.episodes >= VETERAN_EPISODES) out.push('veterano');
  return out;
}
