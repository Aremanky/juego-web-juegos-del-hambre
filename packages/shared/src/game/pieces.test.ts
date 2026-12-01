import { describe, expect, it } from 'vitest';
import { MAX_DECALS, PIECE_PX, PIECE_SLOTS, piecePrompt, wearDecal } from './pieces.js';
import { LookSchema } from '../schemas/character.js';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe('piezas generadas: ranuras (0.9.2)', () => {
  it('hay gafas y tocados además de marcas y emblemas, cada una con su tamaño', () => {
    expect([...PIECE_SLOTS]).toEqual(['marca', 'emblema', 'gafas', 'tocado']);
    for (const s of PIECE_SLOTS) expect(PIECE_PX[s]).toBeGreaterThanOrEqual(48);
  });

  it('la descripción del jugador va en una indicación del estilo del juego, limpia y corta', () => {
    const p = piecePrompt('gafas', '  unas gafas de aviador\u0000 con alas  ');
    expect(p).toContain('unas gafas de aviador con alas');
    expect(p).toMatch(/glasses/);
    expect(p).toMatch(/plain white background/);
    expect(piecePrompt('tocado', 'x'.repeat(200)).length).toBeLessThan(260);
  });

  it('ponerse una pieza: de gafas y de tocado solo una a la vez; como mucho MAX_DECALS', () => {
    let d = wearDecal([], { id: id(1), slot: 'gafas' });
    d = wearDecal(d, { id: id(2), slot: 'gafas' });
    expect(d.map((x) => x.id)).toEqual([id(2)]);
    d = wearDecal(d, { id: id(3), slot: 'marca' });
    d = wearDecal(d, { id: id(4), slot: 'marca' });
    d = wearDecal(d, { id: id(5), slot: 'tocado' });
    d = wearDecal(d, { id: id(6), slot: 'emblema' });
    expect(d.length).toBeLessThanOrEqual(MAX_DECALS);
    expect(d.filter((x) => x.slot === 'gafas').length).toBeLessThanOrEqual(1);
    expect(LookSchema.safeParse({ decals: d }).success).toBe(true);
    expect(d.find((x) => x.slot === 'marca')!.y).toBe(3);
  });
});
