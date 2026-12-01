import { describe, expect, it } from 'vitest';
import type { ActorView } from '@ceniza/shared';
import { followTarget } from './follow';

const actor = (id: string, x: number, y: number, extra: Partial<ActorView> = {}) => ({ id, x, y, alive: true, seen: true, ...extra }) as ActorView;
const map = (...a: ActorView[]) => Object.fromEntries(a.map((x) => [x.id, x]));

describe('cámara de quien mira', () => {
  it('sigue a quien se elige mientras viva', () => {
    const actors = map(actor('a', 0, 0), actor('b', 9, 9, { alive: false }));
    expect(followTarget(actors, 'a', null, 0, 0).id).toBe('a');
    expect(followTarget(actors, 'b', null, 0, 0).id).toBeNull();
  });

  it('«la acción»: un combate manda y no se suelta mientras dure', () => {
    const actors = map(actor('a', 0, 0), actor('b', 1, 0), actor('c', 30, 30, { act: 'combate' }), actor('d', 31, 30, { act: 'combate' }));
    const first = followTarget(actors, 'accion', 'a', 1000, 0);
    expect(first.id).toBe('c');
    actors.d = { ...actors.d!, act: 'combate' };
    expect(followTarget(actors, 'accion', 'd', 2000, first.pickedAt).id).toBe('d');
  });

  it('sin combates, la pareja más cercana; y no cambia antes de unos segundos', () => {
    const actors = map(actor('a', 0, 0), actor('b', 40, 40), actor('c', 42, 41));
    const pick = followTarget(actors, 'accion', null, 1000, 0);
    expect(['b', 'c']).toContain(pick.id);
    actors.a = { ...actors.a!, x: 41, y: 40 };
    expect(followTarget(actors, 'accion', pick.id, 3000, pick.pickedAt).id).toBe(pick.id);
  });
});
