import { describe, expect, it } from 'vitest';
import type { TimelineEntryDTO } from '@ceniza/shared';
import { artMapOf, isLocated, placeOf, summaryMap, trailOf } from './mapMarks';

const e = (t: number, kind: TimelineEntryDTO['kind'], actors: string[], x?: number, y?: number): TimelineEntryDTO => ({ t, kind, text: kind, actors, ...(x !== undefined ? { x, y } : {}) });

describe('cronología en el mapa', () => {
  it('el mapa sale de la semilla y el tamaño; sin tamaño (antes de la 0.9.1), no hay mapa', () => {
    expect(summaryMap({ seed: 's' })).toBeNull();
    const m = summaryMap({ seed: 's', mapSize: 64 })!;
    expect(m.size).toBe(64);
    // La misma semilla da el mismo mapa que en la partida.
    expect(summaryMap({ seed: 's', mapSize: 64 })!.tiles).toEqual(m.tiles);
    const art = artMapOf('s', m);
    expect(art.tiles).toBe(m.tiles);
    expect(art.rivers.every((r) => r.length % 2 === 0)).toBe(true);
    expect(art.rivers.flat().length).toBe(m.rivers.reduce((n, r) => n + r.length * 2, 0));
  });

  it('cada entrada con sitio dice en qué región pasó', () => {
    const m = summaryMap({ seed: 'regiones', mapSize: 64 })!;
    const inicio = e(0, 'inicio', [], m.center.x, m.center.y);
    expect(isLocated(inicio)).toBe(true);
    expect(isLocated(e(5, 'etapa', []))).toBe(false);
    expect(placeOf(m, inicio as never)).toBe(m.pois[0].name);
    const far = m.pois[m.pois.length - 1];
    expect(placeOf(m, e(9, 'eliminado', ['a'], far.x, far.y) as never)).toBe(far.name);
  });

  it('el recorrido de un participante sigue sus sitios en orden, sin la zona ni repetir el mismo sitio', () => {
    const list = [e(0, 'inicio', [], 32, 32), e(1, 'alianza', ['a', 'b'], 10, 10), e(2, 'zona', ['a'], 5, 5), e(3, 'pacto', ['a', 'c'], 10, 10), e(4, 'traicion', ['b', 'a'], 20, 12), e(5, 'eliminado', ['c'], 1, 1), e(6, 'eliminado', ['a', 'b'], 21, 12)];
    expect(trailOf(list, 'a')).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 12 },
      { x: 21, y: 12 },
    ]);
    expect(trailOf(list, 'nadie')).toEqual([]);
  });
});
