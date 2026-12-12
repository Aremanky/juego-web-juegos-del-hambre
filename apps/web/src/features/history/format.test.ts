import { describe, expect, it } from 'vitest';
import { clockText, dateText, durationText, minutesText, pct } from './format';

describe('formato del historial', () => {
  it('reloj de episodio y duraciones', () => {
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

  it('fechas: sin fecha o inválida, una raya', () => {
    expect(dateText(null)).toBe('—');
    expect(dateText('no-es-fecha')).toBe('—');
    expect(dateText('2026-12-11T10:00:00Z')).toMatch(/2026/);
  });
});
