import { describe, expect, it } from 'vitest';
import { EpisodeFeedbackSchema, aggregateFeedback } from './feedback.js';

describe('encuesta al terminar un episodio', () => {
  it('acepta cinco respuestas válidas y recorta el texto libre', () => {
    const f = EpisodeFeedbackSchema.parse({ favorite: '  el empujón al abismo  ', bored: 'mirando', understood: 'si', duration: 'bien', again: 'si' });
    expect(f.favorite).toBe('el empujón al abismo');
  });
  it('rechaza valores fuera de lugar', () => {
    expect(EpisodeFeedbackSchema.safeParse({ bored: 'siempre', understood: 'si', duration: 'bien', again: 'si' }).success).toBe(false);
    expect(EpisodeFeedbackSchema.safeParse({ bored: 'nunca', understood: 'si', duration: 'eterna', again: 'si' }).success).toBe(false);
    expect(EpisodeFeedbackSchema.safeParse({ bored: 'nunca', understood: 'si', duration: 'corta', again: 'si', favorite: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('agregado para la administración', () => {
  it('cuenta respuestas y saca medias y reparto de causas de los episodios', () => {
    const at = '2026-12-01T10:00:00Z';
    const answers = [
      { favorite: 'la sartén', bored: 'nunca', understood: 'si', duration: 'bien', again: 'si', at },
      { favorite: '', bored: 'mirando', understood: 'no', duration: 'larga', again: 'quiza', at },
    ] as const;
    const episodes = [
      { durationMs: 3 * 60_000, kills: 3, causes: ['abismo', 'golpe', 'abismo', null] as const },
      { durationMs: 2 * 60_000, kills: 1, causes: ['muro', null] as const },
    ];
    const a = aggregateFeedback([...answers], episodes.map((e) => ({ ...e, causes: [...e.causes] })), { players: 3, repeaters: 1 });
    expect(a.responses).toBe(2);
    expect(a.bored).toMatchObject({ nunca: 1, mirando: 1, inicio: 0 });
    expect(a.duration).toEqual({ corta: 0, bien: 1, larga: 1 });
    expect(a.favorites).toEqual([{ text: 'la sartén', at }]);
    expect(a.metrics).toMatchObject({ episodes: 2, durationMin: 2.5, killsPerEpisode: 2 });
    expect(a.metrics.causes).toMatchObject({ abismo: 50, golpe: 25, muro: 25, flecha: 0 });
    expect(a).toMatchObject({ players: 3, repeaters: 1 });
  });

  it('sin datos no inventa medias', () => {
    const a = aggregateFeedback([], [], { players: 0, repeaters: 0 });
    expect(a.metrics).toMatchObject({ episodes: 0, durationMin: null, killsPerEpisode: null });
    expect(a.metrics.causes.abismo).toBe(0);
  });
});
