import { describe, expect, it } from 'vitest';
import { HZ } from './config';
import { entradaBot } from './bots';
import { crearPartida, paso } from './sim';
import { Marcador, resultadoEpisodio } from './resumen';

/** Episodio entero de bots, mirando los eventos de cada paso como hace el servidor. */
function episodio(semilla: number, n: number) {
  const est = crearPartida(
    semilla,
    Array.from({ length: n }, (_, i) => ({ id: `b${i}`, nombre: `Bot ${i}`, bot: true, dificultad: 2 })),
  );
  const m = new Marcador(n);
  for (let t = 0; t < HZ * 60 * 12 && est.fase !== 'fin'; t++) {
    paso(
      est,
      est.jugadores.map((j) => (j.vivo ? entradaBot(est, j) : undefined)),
    );
    m.observar(est.eventos);
    est.eventos.length = 0;
  }
  return { est, r: resultadoEpisodio(est, m) };
}

describe('resumen del episodio', () => {
  it('cuadra con el motor: bajas, puestos, primera sangre y tiempos', () => {
    for (const semilla of [3, 11, 29]) {
      const { est, r } = episodio(semilla, 6);
      expect(est.fase).toBe('fin');
      expect(r.duracionMs).toBe(Math.round((est.tick * 1000) / HZ));
      for (const j of r.jugadores) {
        const porCausa = Object.values(j.stats.bajasPor).reduce((a, b) => a + (b ?? 0), 0);
        expect(porCausa).toBe(j.bajas);
        expect(j.sobrevivioMs).toBeLessThanOrEqual(r.duracionMs);
        expect(j.puesto).toBeGreaterThanOrEqual(1);
      }
      const primeras = r.jugadores.filter((j) => j.stats.primeraSangre).length;
      expect(primeras).toBe(r.jugadores.some((j) => j.bajas > 0) ? 1 : 0);
      if (r.ganador >= 0) {
        expect(r.jugadores[r.ganador].puesto).toBe(1);
        expect(r.jugadores[r.ganador].causa).toBeNull();
        expect(r.jugadores[r.ganador].sobrevivioMs).toBe(r.duracionMs);
      }
      expect(new Set(r.jugadores.map((j) => j.puesto)).size).toBe(r.jugadores.length);
    }
  });

  it('apunta cofres y armas cogidas por quien las coge', () => {
    const m = new Marcador(2);
    m.observar([
      { k: 'cofre', x: 0, y: 0, a: 1 },
      { k: 'coger', x: 0, y: 0, a: 1, s: 'flechas', v: 3 },
      { k: 'coger', x: 0, y: 0, a: 0, s: 'pan' },
      { k: 'muerte', x: 0, y: 0, a: -1, b: 0, v: 2, s: 'muro' },
      { k: 'muerte', x: 0, y: 0, a: 1, b: 0, v: 2, s: 'abismo' },
      { k: 'coger', x: 0, y: 0, a: 1, s: 'sarten' },
    ]);
    expect(m.jugadores[0]).toEqual({ bajasPor: {}, cofres: 0, armas: false, primeraSangre: false });
    expect(m.jugadores[1]).toEqual({ bajasPor: { abismo: 1 }, cofres: 1, armas: true, primeraSangre: true });
  });
});
