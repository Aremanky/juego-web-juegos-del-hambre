import { afterEach, describe, expect, it } from 'vitest';
import { AccionRuntime, type AccionHost, type OpcionesAccion } from '../src/modules/accion/runtime';

/** El bucle del juego de acción sin servidor: un humano sin conexión y un bot. */
function sala(opciones: OpcionesAccion) {
  const host: AccionHost = {
    sockets: () => [],
    isOnline: () => false,
    emit: () => undefined,
    onFin: async () => null,
  };
  const rt = new AccionRuntime(
    [
      { id: 'h', userId: 'u1', nombre: 'Kael', distrito: 1, color: '#d9652e' },
      { id: 'b', userId: null, nombre: 'Bot', distrito: 2, color: '#4b7bb0' },
    ],
    host,
    60_000,
    0,
    opciones,
  );
  rt.empezar(7);
  return rt;
}

let rt: AccionRuntime | null = null;
afterEach(() => rt?.dispose());

describe('quien se desconecta', () => {
  it('con «un bot lleva su tributo» sigue en la arena', () => {
    rt = sala({ arena: 'normal', muro: 'normal', desconexion: 'bot', graciaMs: 0 });
    for (let i = 0; i < 10; i++) rt.tick();
    expect(rt.est!.jugadores[0].vivo).toBe(true);
  });

  it('con «cae pasados unos minutos» cae al acabar la gracia, como si abandonara', () => {
    rt = sala({ arena: 'normal', muro: 'normal', desconexion: 'caer', graciaMs: 0 });
    rt.tick();
    expect(rt.est!.jugadores[0].vivo).toBe(false);
    expect(rt.est!.jugadores[0].causa).toBe('abandono');
  });

  it('las opciones de arena y muro llegan al motor', () => {
    rt = sala({ arena: 'grande', muro: 'sin', desconexion: 'bot', graciaMs: 60_000 });
    expect(rt.est!.ritmoMuro).toBe(Infinity);
    const grande = rt.est!.arena.r;
    rt.dispose();
    rt = sala({ arena: 'pequena', muro: 'rapido', desconexion: 'bot', graciaMs: 60_000 });
    expect(rt.est!.arena.r).toBeLessThan(grande);
    expect(rt.est!.ritmoMuro).toBeLessThan(1);
  });
});
