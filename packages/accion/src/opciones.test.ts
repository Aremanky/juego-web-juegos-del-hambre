import { describe, expect, it } from 'vitest';
import { MURO, radioMuro, seg } from './config';
import { crearPartida } from './sim';

const jugadores = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `j${i}`, nombre: `J${i}`, bot: true }));

describe('opciones de la sala en la partida', () => {
  it('el tamaño de la arena escala su radio', () => {
    const normal = crearPartida(5, jugadores(8)).arena.r;
    expect(crearPartida(5, jugadores(8), undefined, { escalaArena: 0.85 }).arena.r).toBeLessThan(normal);
    expect(crearPartida(5, jugadores(8), undefined, { escalaArena: 1.2 }).arena.r).toBeGreaterThan(normal);
  });

  it('el ritmo del muro estira o encoge la espera; sin muro no se cierra nunca', () => {
    const n = 8;
    const r = 40;
    const espera = seg(MURO.espera + MURO.esperaPorJugador * n);
    // Justo después de la espera normal: el normal ya cierra, el lento aún no.
    const t = espera + seg(10);
    expect(radioMuro(t, n, r)).toBeLessThan(r + 1);
    expect(radioMuro(t, n, r, 1.5)).toBe(r + 1);
    expect(radioMuro(t, n, r, 0.6)).toBeLessThan(radioMuro(t, n, r));
    expect(radioMuro(seg(3600), n, r, Infinity)).toBe(r + 1);
  });

  it('sin opciones, todo como siempre', () => {
    const a = crearPartida(9, jugadores(6));
    expect(a.ritmoMuro).toBe(1);
    expect(a.arena).toEqual(crearPartida(9, jugadores(6), undefined, { escalaArena: 1 }).arena);
  });
});
