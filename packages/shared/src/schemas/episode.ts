import type { FrameKey } from '../game/cosmetics.js';
import type { Look, Portrait } from './character.js';

/**
 * Episodios del juego de acción (0.13): lo que se guarda de cada uno para el historial, la página de resumen,
 * los logros y la encuesta. Las causas son las del motor (@ceniza/accion), que no depende de este paquete.
 */
export const EPISODE_CAUSES = ['golpe', 'flecha', 'lanza', 'bomba', 'abismo', 'cascada', 'muro', 'mina', 'lanzado', 'abandono'] as const;
export type EpisodeCause = (typeof EPISODE_CAUSES)[number];

/** Cómo cayó, en minúscula para ir detrás del nombre («Ana, al abismo»). */
export const EPISODE_CAUSE_LABEL: Record<EpisodeCause, string> = {
  golpe: 'a golpes',
  flecha: 'de un flechazo',
  lanza: 'ensartado',
  bomba: 'por una bomba',
  abismo: 'al abismo',
  cascada: 'por la cascada',
  muro: 'contra el muro',
  mina: 'por la mina de su plataforma',
  lanzado: 'lanzado por los aires',
  abandono: 'abandonó',
};

export function isEpisodeCause(c: unknown): c is EpisodeCause {
  return typeof c === 'string' && (EPISODE_CAUSES as readonly string[]).includes(c);
}

/** Lo que no queda en el puesto ni en las bajas y hace falta para los logros. */
export interface EpisodeStatsDTO {
  /** Bajas acreditadas, por cómo cayó la víctima. */
  killsBy: Partial<Record<EpisodeCause, number>>;
  chests: number;
  /** Cogió alguna vez sartén, arco, lanza o bomba. */
  weapons: boolean;
  firstBlood: boolean;
}

/** Cómo se ve un participante en el resumen (retrato del momento del episodio). */
export interface EpisodeCardDTO {
  name: string;
  color: string;
  district: number;
  frame: FrameKey;
  portrait: Portrait | null;
  look: Look | null;
}

export interface EpisodePlayerDTO extends EpisodeCardDTO {
  participantId: string;
  kind: 'human' | 'bot';
  userId: string | null;
  place: number;
  kills: number;
  cause: EpisodeCause | null;
  /** Nombre de quien se llevó la baja. */
  killerName: string | null;
  survivedMs: number;
  stats: EpisodeStatsDTO;
}

export interface EpisodeSummaryDTO {
  id: string;
  roomName: string;
  roomCode: string;
  /** Número de episodio dentro de la tanda de la sala. */
  number: number;
  endedAt: string;
  durationMs: number;
  winnerName: string | null;
  /** Ordenados por puesto. */
  players: EpisodePlayerDTO[];
  /** Logros conseguidos en este episodio, por id de usuario. */
  achievements: Record<string, string[]>;
}

/** Lo que manda el servidor al terminar de guardar un episodio (a cada uno, sus logros nuevos). */
export interface EpisodeSavedDTO {
  episodio: number;
  id: string;
  achievements: string[];
}

export interface HistoryTotalsDTO {
  episodes: number;
  wins: number;
  top3: number;
  kills: number;
  /** Bajas tirando a alguien al abismo o a la cascada. */
  abyssKills: number;
  /** Media de tiempo en la arena. */
  avgSurvivedMs: number;
  /** Mejor racha de victorias seguidas. */
  bestStreak: number;
}

export interface HistoryRecordDTO {
  value: number;
  episodeId: string;
  at: string;
}

export interface HistoryEpisodeDTO {
  episodeId: string;
  endedAt: string;
  roomName: string;
  number: number;
  characterName: string;
  place: number;
  of: number;
  kills: number;
  survivedMs: number;
  durationMs: number;
  winnerName: string | null;
  cause: EpisodeCause | null;
  killerName: string | null;
}

/** Con quién te has cruzado: bajas entre vosotros (los bots, juntos). */
export interface RivalDTO {
  /** Otro usuario, o null para «los bots». */
  userId: string | null;
  name: string;
  episodes: number;
  youKilled: number;
  killedYou: number;
  lastAt: string;
}

export interface AchievementOwnedDTO {
  key: string;
  at: string;
  episodeId: string | null;
}

export interface HistoryDTO {
  totals: HistoryTotalsDTO;
  records: { kills: HistoryRecordDTO | null; survivedMs: HistoryRecordDTO | null };
  episodes: HistoryEpisodeDTO[];
  /** Hay más episodios que pedir con `offset`. */
  more: boolean;
  rivals: RivalDTO[];
  achievements: AchievementOwnedDTO[];
}
