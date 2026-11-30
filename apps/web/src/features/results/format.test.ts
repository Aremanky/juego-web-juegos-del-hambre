import { describe, expect, it } from 'vitest';
import type { TimelineEntryDTO } from '@ceniza/shared';
import { clockText, durationText, filterTimeline, minutesText, pct } from './format';

describe('formato de los resultados', () => {
  it('reloj de partida y duraciones', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(75_400)).toBe('1:15');
    expect(clockText(3_725_000)).toBe('1:02:05');
    expect(durationText(45_000)).toBe('45 s');
    expect(durationText(7 * 60_000 + 15_000)).toBe('7 min 15 s');
    expect(durationText(2 * 3_600_000 + 5 * 60_000)).toBe('2 h 5 min');
    expect(durationText(3 * 86_400_000 + 4_000_000)).toBe('3 d 1 h');
    expect(minutesText(24 * 60_000 + 40_000)).toBe('25 min');
    expect(minutesText(45_000)).toBe('45 s');
    expect(pct(3, 4)).toBe('75 %');
    expect(pct(0, 0)).toBe('—');
  });

  it('la cronología se filtra por tipo y por participante', () => {
    const tl: TimelineEntryDTO[] = [
      { t: 0, kind: 'inicio', text: 'Empiezan', actors: [] },
      { t: 10, kind: 'primeraSangre', text: 'a elimina a b', actors: ['b', 'a'] },
      { t: 20, kind: 'alianza', text: 'a y c', actors: ['a', 'c'] },
      { t: 30, kind: 'eliminado', text: 'c cae', actors: ['c'] },
      { t: 40, kind: 'fin', text: 'gana a', actors: ['a'] },
    ];
    expect(filterTimeline(tl, null, null)).toHaveLength(5);
    // «Caídas» incluye la primera sangre.
    expect(filterTimeline(tl, 'caidas', null).map((e) => e.t)).toEqual([10, 30]);
    expect(filterTimeline(tl, null, 'c').map((e) => e.t)).toEqual([20, 30]);
    expect(filterTimeline(tl, 'social', 'a').map((e) => e.t)).toEqual([20]);
    expect(filterTimeline(tl, 'arena', null).map((e) => e.t)).toEqual([0, 40]);
  });
});
