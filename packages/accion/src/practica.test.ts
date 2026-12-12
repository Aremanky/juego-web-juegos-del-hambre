import { describe, expect, it } from 'vitest';
import { enAbismo } from './arena';
import { seg } from './config';
import { codificar, decodificar } from './red';
import { NOTA_TRAMOS, PRACTICA, crearGaleria, crearPatio, entrarPatio, notaDeLosJueces, pasoPractica, salirPatio } from './practica';
import { B, type Entrada, type Estado } from './tipos';

const E = (b = 0, ax = 1, ay = 0): Entrada => ({ s: 0, mx: 0, my: 0, ax, ay, b });

function correr(est: Estado, pasos: number, entrada?: (est: Estado) => (Entrada | undefined)[]): void {
  for (let i = 0; i < pasos && est.fase !== 'fin'; i++) {
    pasoPractica(est, entrada?.(est) ?? []);
    est.eventos.length = 0;
  }
}

describe('galería de tiro', () => {
  it('cuenta atrás de 3 s, 30 s de tiro y termina sola', () => {
    const est = crearGaleria({ id: 'a', nombre: 'Ana', bot: false });
    expect(est.modo).toBe('galeria');
    expect(est.jugadores.filter((j) => j.muneco)).toHaveLength(PRACTICA.munecos);
    expect(est.jugadores[0].armas).toEqual(['arco', 'lanza']);
    correr(est, seg(32));
    expect(est.fase).toBe('juego');
    correr(est, seg(2));
    expect(est.fase).toBe('fin');
    expect(est.tick).toBe(PRACTICA.galeriaCuenta + PRACTICA.galeriaDur);
  });

  it('pegar a un muñeco da puntos y derribarlo da más; vuelve a salir', () => {
    const est = crearGaleria({ id: 'a', nombre: 'Ana', bot: false });
    correr(est, PRACTICA.galeriaCuenta + 1);
    const t = est.jugadores[0];
    t.activa = 1; // lanza
    const m = est.jugadores[1];
    const pegar = () => {
      // El muñeco, quieto delante del tirador.
      m.x = t.x + 1.2;
      m.y = t.y;
      m.vx = m.vy = 0;
      m.paseo = { x: m.x, y: m.y, hasta: est.tick + 100 };
    };
    let golpes = 0;
    for (let i = 0; i < 400 && est.galeria!.derribos === 0; i++) {
      pegar();
      pasoPractica(est, [E(i % 24 < 2 ? B.ATACAR : 0)]);
      golpes += est.eventos.filter((e) => e.k === 'golpe').length;
      est.eventos.length = 0;
    }
    expect(golpes).toBeGreaterThan(0);
    expect(est.galeria!.derribos).toBe(1);
    expect(est.galeria!.puntos).toBeGreaterThanOrEqual(PRACTICA.puntosDerribo + 3);
    correr(est, PRACTICA.munecoVuelve + 2);
    expect(est.jugadores[1].vivo).toBe(true);
  });

  it('la red lleva los puntos y lo que queda', () => {
    const est = crearGaleria({ id: 'a', nombre: 'Ana', bot: false });
    est.galeria!.puntos = 17;
    correr(est, 10);
    const v = decodificar({ ...codificar(est, [], () => false), k: 0 });
    expect(v.galeria).toEqual({ puntos: 17, restante: est.galeria!.hasta - est.tick });
  });

  it('la nota va de 1 a 12 y nunca baja con más puntos', () => {
    expect(notaDeLosJueces(0)).toBe(1);
    expect(notaDeLosJueces(NOTA_TRAMOS[NOTA_TRAMOS.length - 1])).toBe(12);
    expect(notaDeLosJueces(999)).toBe(12);
    let antes = 1;
    for (let p = 0; p < 80; p++) {
      const n = notaDeLosJueces(p);
      expect(n).toBeGreaterThanOrEqual(antes);
      antes = n;
    }
  });
});

describe('patio', () => {
  it('se entra sin cuenta atrás ni muro, y no termina aunque quede uno', () => {
    const est = crearPatio();
    expect(est.fase).toBe('juego');
    const a = entrarPatio(est, { id: 'a', nombre: 'Ana', bot: false });
    expect(a).toBe(0);
    correr(est, seg(5));
    expect(est.fase).toBe('juego');
    expect(est.muro).toBeGreaterThan(est.arena.r);
  });

  it('quien cae vuelve a los 2 s sin nada; quien se va, no', () => {
    const est = crearPatio();
    const a = entrarPatio(est, { id: 'a', nombre: 'Ana', bot: false });
    const b = entrarPatio(est, { id: 'b', nombre: 'Bea', bot: false });
    const ja = est.jugadores[a];
    ja.armas = ['sarten', null];
    // Al abismo.
    const ab = est.arena.abismo;
    for (let k = 0; k <= 20; k++) {
      const x = ab.ax + ((ab.bx - ab.ax) * k) / 20;
      const y = ab.ay + ((ab.by - ab.ay) * k) / 20;
      if (enAbismo(est.arena, x, y)) {
        ja.x = x;
        ja.y = y;
        break;
      }
    }
    correr(est, 1);
    expect(est.jugadores[a].vivo).toBe(false);
    correr(est, PRACTICA.vuelve + 2);
    expect(est.jugadores[a].vivo).toBe(true);
    expect(est.jugadores[a].armas).toEqual([null, null]);
    salirPatio(est, b);
    correr(est, PRACTICA.vuelve * 3);
    expect(est.jugadores[b].vivo).toBe(false);
    // Vuelve a entrar: recupera su sitio en la lista.
    expect(entrarPatio(est, { id: 'b', nombre: 'Bea', bot: false })).toBe(b);
    expect(est.jugadores[b].vivo).toBe(true);
  });

  it('los cofres se cierran otra vez a los 10 s de abrirse', () => {
    const est = crearPatio();
    entrarPatio(est, { id: 'a', nombre: 'Ana', bot: false });
    est.cofres[0].estado = 2;
    est.cofres[0].abiertoT = est.tick;
    correr(est, PRACTICA.cofreVuelve + 1);
    expect(est.cofres[0].estado).toBe(0);
  });
});
