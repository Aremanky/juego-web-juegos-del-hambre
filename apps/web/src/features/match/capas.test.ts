import { describe, expect, it } from 'vitest';
import { generateMap, T } from '@ceniza/engine';
import type { ActorView } from '@ceniza/shared';
import { useMatch } from '../../stores/match';
import { eternalNight } from './art/arena';
import { previewFor } from './plan';

describe('capas de la partida en el cliente (fases 8 y 9 completas)', () => {
  it('la vista previa de la ruta respeta los derrumbes y cuenta lo inundado como agua', () => {
    const map = generateMap('capas-cliente', 48);
    const S = map.size;
    // Una casilla de tierra con tierra a su derecha.
    let c = { x: 0, y: 0 };
    for (let y = 4; y < S - 4 && !c.x; y++) for (let x = 4; x < S - 6; x++) if ([0, 1, 2, 3].every((d) => map.tiles[y * S + x + d] === T.PRADERA)) { c = { x, y }; break; }
    const me = { id: 'a', alive: true, x: c.x, y: c.y, route: null, move: { speed: 1, costs: undefined } } as unknown as ActorView;
    useMatch.setState({ flood: [], rubble: [] });
    const free = previewFor(map, me, { x: c.x + 3, y: c.y }, 0)!;
    expect(free.error).toBeNull();
    useMatch.setState({ rubble: [c.y * S + c.x + 3] });
    expect(previewFor(map, me, { x: c.x + 3, y: c.y }, 0)!.error).not.toBeNull();
    useMatch.setState({ rubble: [], flood: [c.y * S + c.x + 1, c.y * S + c.x + 2] });
    const wet = previewFor(map, me, { x: c.x + 3, y: c.y }, 0)!;
    expect(wet.error).toBeNull();
    expect(wet.eta!).toBeGreaterThan(free.eta!);
    useMatch.setState({ flood: [], rubble: [] });
  });

  it('la noche eterna se reconoce solo cuando está activa', () => {
    expect(eternalNight([{ id: 1, key: 'noche', phase: 'activo', startsAt: 0, until: 9 }])).toBe(true);
    expect(eternalNight([{ id: 1, key: 'noche', phase: 'aviso', startsAt: 0, until: 9 }])).toBe(false);
  });
});
