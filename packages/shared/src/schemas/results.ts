/**
 * Resultados de una partida, historial y logros (GDD §14). El resumen lo calcula el motor al terminar
 * (`summarizeMatch`) y el servidor lo guarda tal cual: es lo que enseñan la pantalla final, la página de la
 * partida y, sin la cronología, el historial de relaciones entre partidas.
 */
import type { Gender } from '../game/districts.js';
import type { MatchStage } from '../game/director.js';
import type { ObjectiveKey } from '../game/favor.js';
import type { Look, Portrait } from './character.js';
import type { EliminationCause } from './match.js';

export const CAUSE_LABEL: Record<EliminationCause, string> = {
  abandono: 'Abandono',
  desconexion: 'Desconexión',
  combate: 'En combate',
  sed: 'Sed',
  hambre: 'Hambre',
  heridas: 'Heridas',
  zona: 'La zona',
  evento: 'La arena',
  trampa: 'Una trampa',
  explosivo: 'Una explosión',
};

export interface ResultStatsDTO {
  kills: number;
  /** Daño hecho y recibido (combate, trampas y explosivos; recibido también el de la arena). */
  dealt: number;
  taken: number;
  /** Duelos en los que ha peleado. */
  fights: number;
  /** Unidades de objetos encontrados (buscar, puntos de interés, alijo, suelo) y fabricados. */
  found: number;
  crafted: number;
  /** Alianzas en las que ha entrado y traiciones que ha cometido. */
  alliances: number;
  betrayals: number;
  favor: number;
  /** Casillas recorridas. */
  distance: number;
  regions: number;
  /** Huidas logradas de un combate. */
  escapes: number;
}

export interface ResultParticipantDTO {
  id: string;
  kind: 'human' | 'bot';
  userId: string | null;
  name: string;
  epithet: string | null;
  color: string;
  frame: string;
  portrait: Portrait;
  look: Look | null;
  /** Foto de victoria del personaje (solo la rellena el servidor, y solo si la tiene). */
  victoryPhoto?: Portrait | null;
  district: number;
  gender: Gender;
  place: number | null;
  cause: EliminationCause | null;
  killerId: string | null;
  /** Tiempo en la arena desde que empezó la partida. */
  survivedMs: number;
  stats: ResultStatsDTO;
  objective: { key: ObjectiveKey; done: boolean } | null;
  /** Cayó o ganó dentro de su alianza sin haber abandonado ni traicionado nunca. */
  loyal: boolean;
  /** 0.9.3, solo humanos: métricas de diversión (primer encuentro, tiempo parado, búsquedas, tiempo mirando). */
  metrics?: ResultMetricsDTO;
}

export interface ResultMetricsDTO {
  /** Desde el inicio hasta ver a alguien a 10 casillas, pelear o recibir o hacer una oferta; null si nunca. */
  metMs: number | null;
  /** Vivo y conectado sin andar, sin acción y sin combate. */
  idleMs: number;
  searches: number;
  /** Caído y conectado mientras seguía la partida. */
  watchedMs: number;
}

export type HighlightKey = 'primeraSangre' | 'traicion' | 'alianza' | 'huida' | 'dano' | 'bajas';

export interface HighlightDTO {
  key: HighlightKey;
  title: string;
  text: string;
  /** Protagonistas: el primero es quien hace (o huye); los demás, a quién. */
  actors: string[];
  t: number | null;
  value?: number;
}

export type TimelineKind = 'inicio' | 'etapa' | 'zona' | 'evento' | 'primeraSangre' | 'eliminado' | 'alianza' | 'traicion' | 'pacto' | 'fin';

export interface TimelineEntryDTO {
  /** Ms de juego desde el comienzo de la partida (no del reloj de la presentación). */
  t: number;
  kind: TimelineKind;
  text: string;
  actors: string[];
  /** Dónde pasó (casillas), si se sabe; `r` es el radio de la zona o del evento. */
  x?: number;
  y?: number;
  r?: number;
  stage?: MatchStage;
}

/** Parejas que han tenido algo que ver: para el historial de relaciones entre partidas. */
export interface PairDTO {
  a: string;
  b: string;
  /** Aliados en algún momento, traiciones y bajas de a sobre b, pactos firmados y trueques. */
  allied?: boolean;
  betrayed?: number;
  killed?: number;
  pacts?: number;
  trades?: number;
}

export interface MatchSummaryDTO {
  v: 1;
  matchId: string;
  seed: string;
  /** Lado del mapa en casillas, para volver a generarlo con la semilla (desde la 0.9.1). */
  mapSize?: number;
  durationMs: number;
  winnerId: string | null;
  coWinnerId: string | null;
  /** Regiones del mapa (para el porcentaje de exploración). */
  regions: number;
  participants: ResultParticipantDTO[];
  highlights: HighlightDTO[];
  timeline: TimelineEntryDTO[];
  pairs: PairDTO[];
  /** Fecha de cierre y nombre de la sala (los rellena el servidor). */
  endedAt?: string;
  roomName?: string;
  /** Logros conseguidos en esta partida, por id de participante (los rellena el servidor). */
  achievements?: Record<string, string[]>;
  /** 0.9.3: pronósticos de los que miraban (aciertos y si acertaron el ganador). */
  predictions?: { userId: string; name: string; hits: number; tries: number; winner: string | null; winnerHit: boolean }[];
}

export interface HistoryTotalsDTO {
  matches: number;
  wins: number;
  top3: number;
  kills: number;
  betrayals: number;
  /** Media de tiempo en la arena. */
  avgSurvivedMs: number;
  dealt: number;
  crafted: number;
  distance: number;
}

export interface HistoryRecordDTO {
  value: number;
  matchId: string;
  at: string;
}

export interface HistoryMatchDTO {
  matchId: string;
  endedAt: string;
  roomName: string;
  characterName: string;
  place: number | null;
  of: number;
  kills: number;
  survivedMs: number;
  winnerName: string | null;
  cause: EliminationCause | null;
}

export interface CareerRelationDTO {
  /** Otro usuario, o null para «los bots» agrupados. */
  userId: string | null;
  name: string;
  matches: number;
  allied: number;
  youBetrayed: number;
  betrayedYou: number;
  youKilled: number;
  killedYou: number;
  pacts: number;
  lastAt: string;
}

export interface AchievementOwnedDTO {
  key: string;
  at: string;
  matchId: string | null;
}

export interface HistoryDTO {
  totals: HistoryTotalsDTO;
  records: { kills: HistoryRecordDTO | null; dealt: HistoryRecordDTO | null; survivedMs: HistoryRecordDTO | null; favor: HistoryRecordDTO | null };
  matches: HistoryMatchDTO[];
  relations: CareerRelationDTO[];
  achievements: AchievementOwnedDTO[];
}
