import { describe, expect, it } from 'vitest';
import { B, codificar, crearPartida, decodificar, enLago, paso, type Entrada, type Estado } from '@ceniza/accion';
import { Controles } from './controles';
import { Efectos } from './efectos';
import { Prediccion } from './prediccion';
import { fraseMuerte, TEXTO_CAUSA } from './textos';

const vista = (est: Estado, ack = 0) => decodificar({ ...codificar(est, [], (x, y) => enLago(est.arena, x, y)), k: ack });

/** Partida de dos tras el gong (sin cuenta atrás en las plataformas). */
function partida(): Estado {
  const est = crearPartida(42, [
    { id: 'a', nombre: 'Ana', bot: false },
    { id: 'b', nombre: 'Bot', bot: true },
  ], 1);
  paso(est, []);
  paso(est, []);
  return est;
}

describe('predicción del movimiento propio', () => {
  it('repitiendo las entradas pendientes llega al mismo sitio que el servidor', () => {
    const est = partida();
    const pred = new Prediccion();
    pred.servidor(vista(est).jugadores[0], 0, est.arena, 'juego', est.muro);
    const entradas: Entrada[] = Array.from({ length: 24 }, (_, i) => ({ s: i + 1, mx: i < 12 ? 1 : 0.4, my: i < 12 ? 0 : 1, ax: 1, ay: 0, b: i === 6 ? B.RODAR : 0 }));
    for (const e of entradas) pred.entrada(e, est.arena, 'juego', est.muro);
    // El servidor solo ha procesado 10: llega su instantánea y se repiten las 14 que faltan.
    for (const e of entradas.slice(0, 10)) paso(est, [e]);
    const antesX = pred.x;
    const antesY = pred.y;
    pred.servidor(vista(est, 10).jugadores[0], 10, est.arena, 'juego', est.muro);
    // Sin corrección visible: el resto de la simulación coincide (salvo el redondeo a centésimas de la red).
    expect(Math.hypot(pred.x - antesX, pred.y - antesY)).toBeLessThan(0.05);
    for (const e of entradas.slice(10)) paso(est, [e]);
    expect(Math.hypot(pred.cuerpo!.x - est.jugadores[0].x, pred.cuerpo!.y - est.jugadores[0].y)).toBeLessThan(0.05);
  });

  it('una corrección pequeña se come poco a poco y una grande se acepta de golpe', () => {
    const est = partida();
    const pred = new Prediccion();
    const v = vista(est).jugadores[0];
    pred.servidor(v, 0, est.arena, 'juego', est.muro);
    pred.servidor({ ...v, x: v.x + 0.5 }, 0, est.arena, 'juego', est.muro);
    expect(pred.errX).toBeCloseTo(-0.5, 5);
    for (let i = 0; i < 30; i++) pred.suavizar(1 / 60);
    expect(Math.abs(pred.errX)).toBeLessThan(0.01);
    pred.servidor({ ...v, x: v.x + 6 }, 0, est.arena, 'juego', est.muro);
    expect(pred.errX).toBe(0);
  });
});

describe('jugo', () => {
  it('dos parones seguidos: manda el que acaba más tarde y luego el tiempo vuelve a 1', () => {
    const fx = new Efectos();
    fx.paron(60, 1000);
    fx.paron(45, 1030);
    expect(fx.escalaTiempo(1070)).toBeLessThan(0.1);
    expect(fx.escalaTiempo(1076)).toBe(1);
    // Nunca más de 150 ms.
    fx.paron(5000, 2000);
    expect(fx.escalaTiempo(2151)).toBe(1);
  });

  it('el temblor decae a cero y el estirón vuelve exactamente a 1', () => {
    const fx = new Efectos();
    fx.sacudir(1);
    fx.estirar(3, 1.3, 0.7);
    for (let i = 0; i < 60; i++) fx.actualizar(1 / 60, 1 / 60);
    expect(fx.trauma).toBe(0);
    expect(fx.temblor()).toEqual([0, 0, 0]);
    expect(fx.escalaDe(3)).toEqual([1, 1]);
  });

  it('sin temblor en las opciones no tiembla, y sin destellos solo queda un tinte flojo', () => {
    const fx = new Efectos({ temblor: 0, destellos: false });
    fx.sacudir(1);
    fx.destellar(0.8);
    expect(fx.trauma).toBe(0);
    expect(fx.destello).toBeLessThanOrEqual(0.12);
  });

  it('las partículas tienen tope y desaparecen al acabar su vida', () => {
    const fx = new Efectos();
    for (let i = 0; i < 50; i++) fx.rafaga(0, 0, 20, { color: '#fff', vel: 3, tam: 0.1, vida: 0.3 });
    expect(fx.particulas.length).toBeLessThanOrEqual(420);
    for (let i = 0; i < 40; i++) fx.actualizar(1 / 60, 1 / 60);
    expect(fx.particulas.length).toBe(0);
  });
});

describe('controles', () => {
  const el = { addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLElement;
  const nuevo = () => new Controles(el, { jugadorEnPantalla: () => ({ x: 100, y: 100 }), activa: () => 0, autoApuntar: () => [0, 1] });

  it('un toque más corto que una muestra no se pierde', () => {
    const c = nuevo();
    c.pulsar(B.ATACAR);
    c.soltar(B.ATACAR);
    expect(c.muestra().b & B.ATACAR).toBeTruthy();
    expect(c.muestra().b & B.ATACAR).toBe(0);
  });

  it('mantener sigue pulsado en cada muestra; un pulso dura una sola', () => {
    const c = nuevo();
    c.pulsar(B.BLOQUEAR);
    c.pulso(B.CAMBIAR);
    const a = c.muestra();
    const b = c.muestra();
    expect(a.b & B.BLOQUEAR && b.b & B.BLOQUEAR).toBeTruthy();
    expect(a.b & B.CAMBIAR).toBeTruthy();
    expect(b.b & B.CAMBIAR).toBe(0);
  });

  it('el joystick se limita a 1 y en el móvil apunta solo al rival más cercano', () => {
    const c = nuevo();
    c.modo = 'tactil';
    c.joyX = 1;
    c.joyY = 1;
    const m = c.muestra();
    expect(Math.hypot(m.mx, m.my)).toBeCloseTo(1, 2);
    expect([m.ax, m.ay]).toEqual([0, 1]);
    c.apuntarTactil = { x: -30, y: 0 };
    expect(c.muestra().ax).toBe(-1);
  });
});

describe('textos', () => {
  it('cada causa tiene rótulo y la frase nombra a quien tumba', () => {
    const js = [
      { id: 'a', nombre: 'Ana', distrito: 1, color: '#fff', bot: false },
      { id: 'b', nombre: 'Bea', distrito: 2, color: '#000', bot: true },
    ];
    expect(fraseMuerte(js, 0, 1, 'abismo')).toBe('Ana tira a Bea al abismo');
    expect(fraseMuerte(js, -1, 1, 'cascada')).toBe('Bea se va por la cascada');
    expect(fraseMuerte(js, 1, 1, 'bomba')).toBe('Bea se come su propia bomba');
    for (const c of Object.keys(TEXTO_CAUSA)) expect(TEXTO_CAUSA[c as keyof typeof TEXTO_CAUSA].length).toBeGreaterThan(2);
  });
});
