import { z } from 'zod';

/**
 * Encuesta al terminar una partida (0.9.3, auditoría de diversión): cinco preguntas rápidas para saber qué gusta,
 * cuándo aburre, si se entiende por qué se cae y si se volvería a jugar. Se responde una vez por partida (se puede
 * cambiar la respuesta); la administración ve el agregado.
 */
export const BORED_KEYS = ['nunca', 'inicio', 'mitad', 'final', 'mirando'] as const;
export type BoredKey = (typeof BORED_KEYS)[number];
export const BORED_LABEL: Record<BoredKey, string> = { nunca: 'No me aburrí', inicio: 'Al principio', mitad: 'A mitad', final: 'Al final', mirando: 'Mirando tras caer' };

export const UNDERSTOOD_KEYS = ['si', 'masomenos', 'no', 'nocai'] as const;
export type UnderstoodKey = (typeof UNDERSTOOD_KEYS)[number];
export const UNDERSTOOD_LABEL: Record<UnderstoodKey, string> = { si: 'Sí', masomenos: 'Más o menos', no: 'No', nocai: 'No caí' };

export const AGAIN_KEYS = ['si', 'quiza', 'no'] as const;
export type AgainKey = (typeof AGAIN_KEYS)[number];
export const AGAIN_LABEL: Record<AgainKey, string> = { si: 'Sí', quiza: 'Quizá', no: 'No' };

export const FEEDBACK_QUESTIONS = {
  favorite: '¿Cuál fue tu momento favorito?',
  bored: '¿Cuándo te aburriste?',
  understood: '¿Entendiste por qué te eliminaron?',
  decisions: '¿Tomaste decisiones interesantes? (1 nada, 5 muchas)',
  again: '¿Volverías a jugar?',
} as const;

export const MatchFeedbackSchema = z.object({
  favorite: z.string().trim().max(200).default(''),
  bored: z.enum(BORED_KEYS),
  understood: z.enum(UNDERSTOOD_KEYS),
  decisions: z.number().int().min(1).max(5),
  again: z.enum(AGAIN_KEYS),
});
export type MatchFeedback = z.infer<typeof MatchFeedbackSchema>;

/** Agregado para la administración: respuestas y métricas de las últimas partidas terminadas. */
export interface AdminFeedbackDTO {
  responses: number;
  bored: Record<BoredKey, number>;
  understood: Record<UnderstoodKey, number>;
  again: Record<AgainKey, number>;
  /** Cuántos han respondido 1, 2, 3, 4 y 5. */
  decisions: number[];
  decisionsAvg: number | null;
  favorites: { text: string; at: string }[];
  metrics: {
    matches: number;
    durationMin: number | null;
    /** Media por jugador humano. */
    firstMeetMin: number | null;
    idlePct: number | null;
    searches: number | null;
    fights: number | null;
    /** Por partida. */
    alliances: number | null;
    betrayals: number | null;
    /** De los que caen antes del final, qué parte del tiempo restante se quedan mirando. */
    watchedPct: number | null;
  };
  /** Jugadores con alguna partida y cuántos han jugado más de una (repetición). */
  players: number;
  repeaters: number;
}

/** Lo mínimo de un resumen que hace falta para las métricas (así sirve con resúmenes viejos, sin `metrics`). */
export interface FunSummary {
  durationMs: number;
  participants: { kind: 'human' | 'bot'; place: number | null; survivedMs: number; stats: { fights: number; alliances: number; betrayals: number }; metrics?: { metMs: number | null; idleMs: number; searches: number; watchedMs: number } }[];
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Agregado de la encuesta y de las métricas (para la administración). */
export function aggregateFeedback(answers: (MatchFeedback & { at: string })[], summaries: FunSummary[], players: { players: number; repeaters: number }): AdminFeedbackDTO {
  const count = <K extends string>(keys: readonly K[], pick: (a: MatchFeedback) => K) => Object.fromEntries(keys.map((k) => [k, answers.filter((a) => pick(a) === k).length])) as Record<K, number>;
  const humans = summaries.flatMap((s) => s.participants.filter((p) => p.kind === 'human' && p.metrics).map((p) => ({ p, s })));
  const fallen = humans.filter(({ p, s }) => p.place !== 1 && s.durationMs - p.survivedMs > 30_000);
  return {
    responses: answers.length,
    bored: count(BORED_KEYS, (a) => a.bored),
    understood: count(UNDERSTOOD_KEYS, (a) => a.understood),
    again: count(AGAIN_KEYS, (a) => a.again),
    decisions: [1, 2, 3, 4, 5].map((n) => answers.filter((a) => a.decisions === n).length),
    decisionsAvg: round(avg(answers.map((a) => a.decisions))),
    favorites: answers
      .filter((a) => a.favorite)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 20)
      .map((a) => ({ text: a.favorite, at: a.at })),
    metrics: {
      matches: summaries.length,
      durationMin: round(avg(summaries.map((s) => s.durationMs / 60_000))),
      firstMeetMin: round(avg(humans.flatMap(({ p }) => (p.metrics!.metMs === null ? [] : [p.metrics!.metMs / 60_000])))),
      idlePct: round(avg(humans.filter(({ p }) => p.survivedMs > 0).map(({ p }) => (100 * p.metrics!.idleMs) / p.survivedMs)), 0),
      searches: round(avg(humans.map(({ p }) => p.metrics!.searches))),
      fights: round(avg(humans.map(({ p }) => p.stats.fights))),
      alliances: round(avg(summaries.map((s) => s.participants.reduce((n, p) => n + p.stats.alliances, 0) / 2))),
      betrayals: round(avg(summaries.map((s) => s.participants.reduce((n, p) => n + p.stats.betrayals, 0)))),
      watchedPct: round(avg(fallen.map(({ p, s }) => Math.min(100, (100 * p.metrics!.watchedMs) / (s.durationMs - p.survivedMs)))), 0),
    },
    ...players,
  };
}
