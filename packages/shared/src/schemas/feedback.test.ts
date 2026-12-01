import { describe, expect, it } from 'vitest';
import { MatchFeedbackSchema, aggregateFeedback } from './feedback.js';

describe('encuesta al terminar (0.9.3)', () => {
  it('acepta cinco respuestas válidas y recorta el texto libre', () => {
    const f = MatchFeedbackSchema.parse({ favorite: '  la traición del final  ', bored: 'mirando', understood: 'si', decisions: 4, again: 'si' });
    expect(f.favorite).toBe('la traición del final');
  });
  it('rechaza valores fuera de lugar', () => {
    expect(MatchFeedbackSchema.safeParse({ bored: 'siempre', understood: 'si', decisions: 4, again: 'si' }).success).toBe(false);
    expect(MatchFeedbackSchema.safeParse({ bored: 'nunca', understood: 'si', decisions: 6, again: 'si' }).success).toBe(false);
    expect(MatchFeedbackSchema.safeParse({ bored: 'nunca', understood: 'si', decisions: 3, again: 'si', favorite: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('agregado para la administración', () => {
  it('cuenta respuestas y saca medias de las métricas de los humanos', () => {
    const at = '2026-12-01T10:00:00Z';
    const answers = [
      { favorite: 'la traición', bored: 'nunca', understood: 'si', decisions: 5, again: 'si', at },
      { favorite: '', bored: 'mirando', understood: 'no', decisions: 2, again: 'quiza', at },
    ] as const;
    const m = (metMs: number | null, idleMs: number, watchedMs: number) => ({ metMs, idleMs, searches: 4, watchedMs });
    const summary = {
      durationMs: 30 * 60_000,
      participants: [
        { kind: 'human' as const, place: 1, survivedMs: 30 * 60_000, stats: { fights: 3, alliances: 1, betrayals: 1 }, metrics: m(60_000, 3 * 60_000, 0) },
        { kind: 'human' as const, place: 2, survivedMs: 10 * 60_000, stats: { fights: 1, alliances: 1, betrayals: 0 }, metrics: m(180_000, 60_000, 10 * 60_000) },
        { kind: 'bot' as const, place: 3, survivedMs: 5 * 60_000, stats: { fights: 9, alliances: 0, betrayals: 0 } },
      ],
    };
    const a = aggregateFeedback([...answers], [summary], { players: 3, repeaters: 1 });
    expect(a.responses).toBe(2);
    expect(a.bored).toMatchObject({ nunca: 1, mirando: 1, inicio: 0 });
    expect(a.decisions).toEqual([0, 1, 0, 0, 1]);
    expect(a.decisionsAvg).toBe(3.5);
    expect(a.favorites).toEqual([{ text: 'la traición', at }]);
    expect(a.metrics).toMatchObject({ matches: 1, durationMin: 30, firstMeetMin: 2, fights: 2, alliances: 1, betrayals: 1, watchedPct: 50, searches: 4 });
    expect(a.metrics.idlePct).toBe(10); // (10 % + 10 %) / 2
    expect(a).toMatchObject({ players: 3, repeaters: 1 });
  });
});
