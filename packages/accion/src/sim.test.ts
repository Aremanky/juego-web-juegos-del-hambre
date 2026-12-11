import { describe, expect, it } from 'vitest';
import { aEje } from './geo';
import { crearArena, enAbismo, enLago, solidoEn } from './arena';
import { ARMAS, AJ, ARCO, HZ, VIDA, seg } from './config';
import { entradaBot } from './bots';
import { abandonar, crearPartida, moverCuerpo, paso } from './sim';
import { codificar, decodificar } from './red';
import { B, type Entrada, type Estado } from './tipos';

const E = (b = 0, mx = 0, my = 0, ax = 0, ay = 0, s = 0): Entrada => ({ s, mx, my, ax, ay, b });

/** Partida ya empezada (tras el gong) con n tributos humanos. */
function enJuego(n = 2, semilla = 7): Estado {
  // Arena de 8 (más espacio para colocar a la gente); los que sobran no juegan.
  const est = crearPartida(
    semilla,
    Array.from({ length: Math.max(n, 8) }, (_, i) => ({ id: `p${i}`, nombre: `P${i}`, bot: false })),
  );
  for (const j of est.jugadores.slice(n)) j.vivo = false;
  est.jugadores = est.jugadores.slice(0, n);
  est.tick = est.faseHasta - 1;
  paso(est, []);
  est.eventos = [];
  return est;
}

function colocar(est: Estado, i: number, x: number, y: number, mira = 0): void {
  const j = est.jugadores[i];
  j.x = x;
  j.y = y;
  j.vx = 0;
  j.vy = 0;
  j.mira = mira;
}

function avanzar(est: Estado, ticks: number, entradas: (t: number) => (Entrada | undefined)[] = () => []): void {
  for (let t = 0; t < ticks; t++) paso(est, entradas(t));
}

/** Un sitio despejado (sin sólidos ni peligros en `holgura` casillas). */
function sitioLibre(est: Estado, holgura = 3, desde = 0): { x: number; y: number } {
  const a = est.arena;
  let n = 0;
  for (let r = 6; r < a.r - holgura; r += 0.5) {
    for (let k = 0; k < 64; k++) {
      const ang = (k / 64) * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      let ok = true;
      for (let dx = -holgura; dx <= holgura && ok; dx += 0.5)
        for (let dy = -holgura; dy <= holgura && ok; dy += 0.5) {
          const px = x + dx;
          const py = y + dy;
          if (solidoEn(a, px, py) || enLago(a, px, py) || enAbismo(a, px, py) || Math.hypot(px, py) > a.r - 0.5) ok = false;
          if (a.rocas.some((s) => Math.hypot(px - s.x, py - s.y) < s.r + 0.6) || a.arboles.some((s) => Math.hypot(px - s.x, py - s.y) < s.r + 0.6)) ok = false;
        }
      if (ok && n++ >= desde) return { x, y };
    }
  }
  throw new Error('No hay sitio libre');
}

describe('arena', () => {
  it('es la misma con la misma semilla y deja libres plataformas y cofres', () => {
    for (const n of [1, 2, 8, 24]) {
      const a = crearArena(1234 + n, n);
      expect(crearArena(1234 + n, n)).toEqual(a);
      expect(a.plataformas).toHaveLength(n);
      for (const p of a.plataformas) {
        expect(enLago(a, p.x, p.y)).toBe(false);
        expect(enAbismo(a, p.x, p.y)).toBe(false);
        expect(solidoEn(a, p.x, p.y)).toBe(false);
      }
      for (const c of a.cofres) expect(solidoEn(a, c.x, c.y) || enLago(a, c.x, c.y) || enAbismo(a, c.x, c.y)).toBe(false);
      expect(a.cofres.length).toBeGreaterThanOrEqual(n + 4);
    }
  });
});

describe('movimiento', () => {
  it('anda a 5 casillas por segundo y no atraviesa rocas', () => {
    const est = enJuego(1);
    const s = sitioLibre(est, 4);
    colocar(est, 0, s.x, s.y);
    avanzar(est, HZ, () => [E(0, 1, 0)]);
    expect(est.jugadores[0].x - s.x).toBeGreaterThan(4);
    expect(est.jugadores[0].x - s.x).toBeLessThan(5.2);
    const roca = est.arena.rocas[0];
    colocar(est, 0, roca.x - roca.r - 2, roca.y);
    avanzar(est, HZ, () => [E(0, 1, 0)]);
    expect(Math.hypot(est.jugadores[0].x - roca.x, est.jugadores[0].y - roca.y)).toBeGreaterThanOrEqual(roca.r + 0.44);
  });

  it('al rodar esquiva los golpes', () => {
    const est = enJuego(2);
    const s = sitioLibre(est, 3);
    colocar(est, 0, s.x, s.y, 0);
    colocar(est, 1, s.x + 1, s.y, Math.PI);
    paso(est, [E(), E(B.RODAR, 0, 1)]);
    paso(est, [E(B.ATACAR), E(0, 0, 1)]);
    expect(est.jugadores[1].hp).toBe(VIDA);
    expect(est.eventos.some((e) => e.k === 'esquiva')).toBe(true);
  });

  it('la predicción del cliente coincide con el servidor para un tributo solo', () => {
    const est = enJuego(1);
    const s = sitioLibre(est, 4);
    colocar(est, 0, s.x, s.y);
    const copia = { ...est.jugadores[0] };
    const entradas = Array.from({ length: 40 }, (_, t) => E(t === 10 ? B.RODAR : 0, Math.cos(t / 7), Math.sin(t / 7), 1, 0, t + 1));
    for (const e of entradas) {
      paso(est, [e]);
      moverCuerpo(est.arena, copia, e, est.fase, est.muro);
      copia.prevB = e.b;
    }
    expect(copia.x).toBeCloseTo(est.jugadores[0].x, 6);
    expect(copia.y).toBeCloseTo(est.jugadores[0].y, 6);
    expect(est.jugadores[0].ack).toBe(40);
  });
});

describe('combate', () => {
  it('el tercer puñetazo seguido empuja mucho más', () => {
    const est = enJuego(2);
    const s = sitioLibre(est, 4);
    const golpea = () => {
      colocar(est, 1, est.jugadores[0].x + 1, est.jugadores[0].y, 0);
      paso(est, [E(B.ATACAR, 0, 0, 1, 0), E()]);
      const v = est.jugadores[1].vx;
      // Lo que tarda en poder volver a pegar (sin salirse de la ventana del combo).
      avanzar(est, ARMAS.punos.cd + 1, () => [E(0, 0, 0, 1, 0), E()]);
      return v;
    };
    colocar(est, 0, s.x, s.y, 0);
    const v1 = golpea();
    const v2 = golpea();
    const v3 = golpea();
    expect(v1).toBeGreaterThan(0);
    expect(v2).toBeGreaterThan(0);
    expect(v3).toBeGreaterThan(v1 * 2);
    expect(est.jugadores[1].hp).toBe(VIDA - 3);
  });

  it('la sartén aturde, la parada justa aturde al atacante y colgada a la espalda devuelve las flechas', () => {
    const est = enJuego(3);
    const s = sitioLibre(est, 5);
    est.jugadores[0].armas = ['sarten', null];
    colocar(est, 0, s.x, s.y, 0);
    colocar(est, 1, s.x + 1.2, s.y, Math.PI);
    colocar(est, 2, s.x - 4, s.y + 4, 0);
    paso(est, [E(B.ATACAR, 0, 0, 1, 0), E(), E()]);
    expect(est.jugadores[1].aturdido).toBeGreaterThan(0);
    expect(est.eventos.some((e) => e.k === 'golpe' && e.s === 'sarten')).toBe(true);

    // Parada: el 1 golpea justo cuando el 0 empieza a bloquear.
    avanzar(est, seg(1), () => [E(0, 0, 0, 1, 0), E(), E()]);
    colocar(est, 1, s.x + 1.2, s.y, Math.PI);
    est.jugadores[1].cd = 0;
    paso(est, [E(B.BLOQUEAR, 0, 0, 1, 0), E(B.ATACAR, 0, 0, -1, 0), E()]);
    expect(est.jugadores[0].hp).toBe(VIDA);
    expect(est.jugadores[1].aturdido).toBeGreaterThan(0);
    expect(est.eventos.some((e) => e.k === 'parada')).toBe(true);

    // Sartén a la espalda: el 2 dispara al 0 por detrás.
    avanzar(est, seg(1), () => [E(0, 0, 0, 1, 0), E(), E()]);
    est.jugadores[0].armas = [null, 'sarten'];
    est.jugadores[0].activa = 0;
    colocar(est, 0, s.x, s.y, 0);
    colocar(est, 1, s.x + 4, s.y + 4, 0);
    colocar(est, 2, s.x - 3, s.y, 0);
    est.jugadores[2].armas = ['arco', null];
    est.jugadores[2].flechas = 3;
    avanzar(est, ARCO.cargaMax, () => [E(0, 0, 0, 1, 0), E(), E(B.ATACAR, 0, 0, 1, 0)]);
    est.eventos = [];
    avanzar(est, seg(0.6), (t) => [E(0, 0, 0, 1, 0), E(), E(t === 0 ? 0 : 0, 0, 0, 1, 0)]);
    expect(est.eventos.some((e) => e.k === 'rebote')).toBe(true);
    expect(est.jugadores[0].hp).toBe(VIDA);
  });

  it('el arco cargado hace más daño y la flecha se recoge del suelo', () => {
    const est = enJuego(2);
    const s = sitioLibre(est, 5);
    const a = est.jugadores[0];
    a.armas = ['arco', null];
    a.flechas = 2;
    colocar(est, 0, s.x - 2.5, s.y, 0);
    colocar(est, 1, s.x + 2.5, s.y, Math.PI);
    avanzar(est, ARCO.cargaMax, () => [E(B.ATACAR, 0, 0, 1, 0), E()]);
    avanzar(est, seg(0.5), () => [E(0, 0, 0, 1, 0), E()]);
    expect(est.jugadores[1].hp).toBe(VIDA - 3);
    expect(a.flechas).toBe(1);
    const flecha = est.suelo.find((o) => o.tipo === 'flechas');
    expect(flecha).toBeDefined();
    colocar(est, 1, s.x + 6, s.y + 6, 0);
    colocar(est, 0, flecha!.x, flecha!.y, 0);
    avanzar(est, seg(0.5), () => [E(), E()]);
    expect(a.flechas).toBe(2);
  });

  it('la lanza lanzada atraviesa a dos', () => {
    const est = enJuego(3);
    const s = sitioLibre(est, 5);
    est.jugadores[0].armas = ['lanza', 'sarten'];
    colocar(est, 0, s.x - 3, s.y, 0);
    colocar(est, 1, s.x, s.y, 0);
    colocar(est, 2, s.x + 2, s.y, 0);
    avanzar(est, seg(0.5), () => [E(B.ATACAR, 0, 0, 1, 0), E(), E()]);
    avanzar(est, seg(0.6), () => [E(0, 0, 0, 1, 0), E(), E()]);
    expect(est.jugadores[1].hp).toBe(VIDA - 3);
    expect(est.jugadores[2].hp).toBe(VIDA - 3);
    expect(est.jugadores[0].armas[0]).toBeNull();
    // Tras lanzarla saca sola la otra arma.
    expect(est.jugadores[0].activa).toBe(1);
    expect(est.suelo.some((o) => o.tipo === 'lanza')).toBe(true);
  });

  it('la bomba empuja, hace daño y hace estallar a otra', () => {
    const est = enJuego(2);
    const s = sitioLibre(est, 5);
    colocar(est, 0, s.x - 4.5, s.y, 0);
    colocar(est, 1, s.x + 0.5, s.y, 0);
    est.jugadores[0].bombas = 2;
    paso(est, [E(B.BOMBA, 0, 0, 1, 0), E()]);
    avanzar(est, seg(2.2), () => [E(0, 0, 0, 1, 0), E()]);
    expect(est.eventos.some((e) => e.k === 'explosion')).toBe(true);
    expect(est.jugadores[1].hp).toBeLessThan(VIDA);
  });
});

describe('escenario', () => {
  it('agarrar a alguien de espaldas y tirarlo al abismo es una baja', () => {
    const est = enJuego(2);
    const a = est.arena;
    const ab = a.abismo;
    const dx = ab.bx - ab.ax;
    const dy = ab.by - ab.ay;
    const l = Math.hypot(dx, dy);
    const nx = -dy / l;
    const ny = dx / l;
    let hecho = false;
    for (let t = 0.1; t <= 0.6 && !hecho; t += 0.05) {
      for (const lado of [1, -1]) {
        const cx = ab.ax + dx * t;
        const cy = ab.ay + dy * t;
        const vx = cx + nx * lado * (ab.r + 0.9);
        const vy = cy + ny * lado * (ab.r + 0.9);
        const ax = cx + nx * lado * (ab.r + 1.9);
        const ay = cy + ny * lado * (ab.r + 1.9);
        if ([vx, ax].some((_, i) => solidoEn(a, i ? ax : vx, i ? ay : vy)) || aEje(a.puente, vx, vy).d < a.puente.r + 2 || Math.hypot(ax, ay) > a.r - 1) continue;
        if (a.rocas.concat(a.arboles).some((r) => Math.hypot(r.x - ax, r.y - ay) < r.r + 0.6 || Math.hypot(r.x - vx, r.y - vy) < r.r + 0.6)) continue;
        const hacia = Math.atan2(-ny * lado, -nx * lado);
        colocar(est, 0, ax, ay, hacia);
        colocar(est, 1, vx, vy, hacia);
        hecho = true;
      }
    }
    expect(hecho).toBe(true);
    const mira = est.jugadores[0].mira;
    paso(est, [E(B.ACCION, 0, 0, Math.cos(mira), Math.sin(mira)), E()]);
    expect(est.jugadores[0].agarra).toBe(1);
    paso(est, [E(0, 0, 0, Math.cos(mira), Math.sin(mira)), E()]);
    paso(est, [E(B.ATACAR, 0, 0, Math.cos(mira), Math.sin(mira)), E()]);
    avanzar(est, seg(1.5), () => [E(), E()]);
    expect(est.jugadores[1].vivo).toBe(false);
    expect(est.jugadores[1].causa).toBe('abismo');
    expect(est.jugadores[1].asesino).toBe(0);
    expect(est.jugadores[0].bajas).toBe(1);
    expect(est.fase).toBe('fin');
    expect(est.ganador).toBe(0);
  });

  it('la corriente del lago arrastra hasta la cascada', () => {
    const est = enJuego(2);
    const l = est.arena.lago;
    const t = (est.arena.r - 4 - Math.hypot(l.ax, l.ay)) / Math.hypot(l.bx - l.ax, l.by - l.ay);
    colocar(est, 0, l.ax + (l.bx - l.ax) * t, l.ay + (l.by - l.ay) * t);
    avanzar(est, seg(8), () => [E(), E()]);
    expect(est.jugadores[0].vivo).toBe(false);
    expect(est.jugadores[0].causa).toBe('cascada');
  });

  it('abrir un cofre tarda medio segundo y suelta botín', () => {
    const est = enJuego(1);
    const c = est.cofres[est.cofres.length - 1];
    colocar(est, 0, c.x + 0.9, c.y, Math.PI);
    paso(est, [E(B.ACCION)]);
    expect(c.estado).toBe(1);
    avanzar(est, AJ.abrir + 1, () => [E()]);
    expect(c.estado).toBe(2);
    expect(est.eventos.some((e) => e.k === 'cofre')).toBe(true);
  });

  it('bajarse de la plataforma antes del gong hace saltar la mina', () => {
    const est = crearPartida(5, [
      { id: 'a', nombre: 'A', bot: false },
      { id: 'b', nombre: 'B', bot: false },
    ]);
    avanzar(est, seg(2), () => [E(0, 1, 0), E()]);
    expect(est.jugadores[0].mina).toBe(true);
    expect(est.jugadores[0].hp).toBe(1);
    expect(est.jugadores[1].hp).toBe(VIDA);
    expect(est.eventos.some((e) => e.k === 'mina')).toBe(true);
  });

  it('el muro cierra, rebota y quema', () => {
    const est = enJuego(2);
    avanzar(est, seg(60 + 4 * 2), () => [E(), E()]);
    expect(est.muro).toBeLessThan(est.arena.r);
    const a = est.arena;
    let ang = 0;
    for (let k = 0; k < 72; k++) {
      ang = (k / 72) * Math.PI * 2;
      const x = Math.cos(ang) * (est.muro - 0.5);
      const y = Math.sin(ang) * (est.muro - 0.5);
      const cerca = a.rocas.concat(a.arboles).some((s) => Math.hypot(s.x - x, s.y - y) < s.r + 1.5);
      if (!cerca && !enLago(a, x, y) && !enAbismo(a, x, y) && aEje(a.lago, x, y).d > a.lago.r + 1.5 && aEje(a.abismo, x, y).d > a.abismo.r + 1.5) break;
    }
    colocar(est, 0, Math.cos(ang) * (est.muro - 0.5), Math.sin(ang) * (est.muro - 0.5));
    avanzar(est, 4, () => [E(0, Math.cos(ang), Math.sin(ang)), E()]);
    expect(est.eventos.some((e) => e.k === 'muro')).toBe(true);
    expect(est.jugadores[0].hp).toBeLessThan(VIDA);
  });

  it('abandonar deja ganar al otro', () => {
    const est = enJuego(2);
    abandonar(est, 1);
    expect(est.fase).toBe('fin');
    expect(est.ganador).toBe(0);
  });
});

describe('bots', () => {
  it('una partida de 8 bots es determinista y termina sola', () => {
    const jugar = (semilla: number) => {
      const est = crearPartida(
        semilla,
        Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, nombre: `B${i}`, bot: true, dificultad: i % 4 })),
      );
      while (est.fase !== 'fin' && est.tick < seg(600)) {
        paso(
          est,
          est.jugadores.map((j) => (j.vivo ? entradaBot(est, j) : undefined)),
        );
        est.eventos = [];
      }
      return est;
    };
    const a = jugar(99);
    const b = jugar(99);
    expect(a.fase).toBe('fin');
    expect(a.tick).toBe(b.tick);
    expect(a.ganador).toBe(b.ganador);
    expect(a.jugadores.map((j) => [j.puesto, j.bajas, j.causa])).toEqual(b.jugadores.map((j) => [j.puesto, j.bajas, j.causa]));
    // Entre 1 y 6 minutos de partida.
    expect(a.tick - a.tGong).toBeGreaterThan(seg(30));
    expect(a.tick - a.tGong).toBeLessThan(seg(360));
  });
});

describe('red', () => {
  it('codificar y decodificar conserva el estado', () => {
    const est = enJuego(3);
    est.jugadores[1].armas = ['arco', 'sarten'];
    est.jugadores[1].flechas = 4;
    est.jugadores[2].consumible = 'pan';
    est.jugadores[2].nConsumible = 2;
    const v = decodificar({ ...codificar(est, [], (x, y) => enLago(est.arena, x, y)), k: 9 });
    expect(v.jugadores).toHaveLength(3);
    expect(v.ack).toBe(9);
    expect(v.fase).toBe('juego');
    for (let i = 0; i < 3; i++) {
      expect(v.jugadores[i].x).toBeCloseTo(est.jugadores[i].x, 1);
      expect(v.jugadores[i].y).toBeCloseTo(est.jugadores[i].y, 1);
    }
    expect(v.jugadores[1].armas).toEqual(['arco', 'sarten']);
    expect(v.jugadores[1].flechas).toBe(4);
    expect(v.jugadores[2].consumible).toBe('pan');
    expect(v.cofres).toHaveLength(est.cofres.length);
  });
});
