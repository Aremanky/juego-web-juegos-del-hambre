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

  it('la ruta prevista rodea las trampas ajenas que ves, no las de tu alianza (0.9.2)', () => {
    const map = generateMap('capas-trampas', 48);
    const S = map.size;
    let c = { x: 0, y: 0 };
    for (let y = 6; y < S - 6 && !c.x; y++) for (let x = 4; x < S - 8; x++) if ([-2, -1, 0, 1, 2].every((dy) => [0, 1, 2, 3, 4].every((d) => map.tiles[(y + dy) * S + x + d] === T.PRADERA))) { c = { x, y }; break; }
    expect(c.x).toBeGreaterThan(0);
    const me = { id: 'a', alive: true, x: c.x, y: c.y, route: null, move: { speed: 1, costs: undefined } } as unknown as ActorView;
    const cellsOf = (p: ReturnType<typeof previewFor>) => {
      const out: string[] = [];
      for (let i = 0; i < p!.route!.cells.length; i += 2) out.push(`${p!.route!.cells[i]},${p!.route!.cells[i + 1]}`);
      return out;
    };
    useMatch.setState({ flood: [], rubble: [], props: [{ id: 1, kind: 'trampa', x: c.x + 2, y: c.y }] });
    expect(cellsOf(previewFor(map, me, { x: c.x + 4, y: c.y }, 0))).not.toContain(`${c.x + 2},${c.y}`);
    // La de tu alianza llega con dueño: no hace falta rodearla.
    useMatch.setState({ props: [{ id: 1, kind: 'trampa', x: c.x + 2, y: c.y, owner: 'a' }] });
    expect(cellsOf(previewFor(map, me, { x: c.x + 4, y: c.y }, 0))).toContain(`${c.x + 2},${c.y}`);
    useMatch.setState({ props: [] });
  });

  it('la noche eterna se reconoce solo cuando está activa', () => {
    expect(eternalNight([{ id: 1, key: 'noche', phase: 'activo', startsAt: 0, until: 9 }])).toBe(true);
    expect(eternalNight([{ id: 1, key: 'noche', phase: 'aviso', startsAt: 0, until: 9 }])).toBe(false);
  });
});
