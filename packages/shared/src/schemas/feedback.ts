import { z } from 'zod';
import { EPISODE_CAUSES, type EpisodeCause } from './episode.js';

/**
 * Encuesta al terminar un episodio (0.13): cinco preguntas rápidas para saber qué gusta, cuándo aburre, si se
 * entiende por qué se cae, si la duración encaja y si se volvería a jugar. Una respuesta por episodio y usuario
 * (se puede cambiar); la administración ve el agregado.
 */
export const BORED_KEYS = ['nunca', 'inicio', 'mitad', 'final', 'mirando'] as const;
export type BoredKey = (typeof BORED_KEYS)[number];
export const BORED_LABEL: Record<BoredKey, string> = { nunca: 'No me aburrí', inicio: 'Al principio', mitad: 'A mitad', final: 'Al final', mirando: 'Mirando tras caer' };

export const UNDERSTOOD_KEYS = ['si', 'masomenos', 'no', 'nocai'] as const;
export type UnderstoodKey = (typeof UNDERSTOOD_KEYS)[number];
export const UNDERSTOOD_LABEL: Record<UnderstoodKey, string> = { si: 'Sí', masomenos: 'Más o menos', no: 'No', nocai: 'No caí' };

export const DURATION_KEYS = ['corta', 'bien', 'larga'] as const;
export type DurationKey = (typeof DURATION_KEYS)[number];
export const DURATION_LABEL: Record<DurationKey, string> = { corta: 'Corta', bien: 'Bien', larga: 'Larga' };

export const AGAIN_KEYS = ['si', 'quiza', 'no'] as const;
export type AgainKey = (typeof AGAIN_KEYS)[number];
export const AGAIN_LABEL: Record<AgainKey, string> = { si: 'Sí', quiza: 'Quizá', no: 'No' };

export const FEEDBACK_QUESTIONS = {
  favorite: '¿Cuál fue tu momento favorito?',
  bored: '¿Cuándo te aburriste?',
  understood: '¿Entendiste por qué caíste?',
  duration: '¿Qué tal la duración del episodio?',
  again: '¿Volverías a jugar?',
} as const;

export const EpisodeFeedbackSchema = z.object({
  favorite: z.string().trim().max(200).default(''),
  bored: z.enum(BORED_KEYS),
  understood: z.enum(UNDERSTOOD_KEYS),
  duration: z.enum(DURATION_KEYS),
  again: z.enum(AGAIN_KEYS),
});
export type EpisodeFeedback = z.infer<typeof EpisodeFeedbackSchema>;

/** Agregado para la administración: respuestas y datos de los últimos episodios. */
export interface AdminFeedbackDTO {
  responses: number;
  bored: Record<BoredKey, number>;
  understood: Record<UnderstoodKey, number>;
  duration: Record<DurationKey, number>;
  again: Record<AgainKey, number>;
  favorites: { text: string; at: string }[];
  metrics: {
    episodes: number;
    durationMin: number | null;
    /** Bajas acreditadas por episodio. */
    killsPerEpisode: number | null;
    /** De cada 100 caídas, cuántas por cada causa. */
    causes: Record<EpisodeCause, number>;
  };
  /** Jugadores con algún episodio y cuántos han jugado más de uno (repetición). */
  players: number;
  repeaters: number;
}

/** Lo mínimo de un episodio que hace falta para los datos de la administración. */
export interface FunEpisode {
  durationMs: number;
  kills: number;
  causes: (EpisodeCause | null)[];
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Agregado de la encuesta y de los datos de los episodios (para la administración). */
export function aggregateFeedback(answers: (EpisodeFeedback & { at: string })[], episodes: FunEpisode[], players: { players: number; repeaters: number }): AdminFeedbackDTO {
  const count = <K extends string>(keys: readonly K[], pick: (a: EpisodeFeedback) => K) => Object.fromEntries(keys.map((k) => [k, answers.filter((a) => pick(a) === k).length])) as Record<K, number>;
  const fallen = episodes.flatMap((e) => e.causes.filter((c): c is EpisodeCause => c != null));
  const causes = Object.fromEntries(EPISODE_CAUSES.map((c) => [c, fallen.length ? Math.round((fallen.filter((x) => x === c).length / fallen.length) * 100) : 0])) as Record<EpisodeCause, number>;
  return {
    responses: answers.length,
    bored: count(['nunca', 'inicio', 'mitad', 'final', 'mirando'], (a) => a.bored),
    understood: count(['si', 'masomenos', 'no', 'nocai'], (a) => a.understood),
    duration: count(['corta', 'bien', 'larga'], (a) => a.duration),
    again: count(['si', 'quiza', 'no'], (a) => a.again),
    favorites: answers
      .filter((a) => a.favorite.trim())
      .slice(0, 30)
      .map((a) => ({ text: a.favorite.trim(), at: a.at })),
    metrics: {
      episodes: episodes.length,
      durationMin: round(avg(episodes.map((e) => e.durationMs / 60_000))),
      killsPerEpisode: round(avg(episodes.map((e) => e.kills))),
      causes,
    },
    players: players.players,
    repeaters: players.repeaters,
  };
}
