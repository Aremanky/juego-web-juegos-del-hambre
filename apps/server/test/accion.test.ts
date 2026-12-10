import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abandonar, decodificar, type EstadoRed, type FinRed, type InicioRed } from '@ceniza/accion';
import type { LobbyState } from '@ceniza/shared';
import { api, character, connect, register, resetDatabase, sleep, startServer, type Client, type TestServer, type TestUser } from './helpers';

/** Prueba de acción del rediseño (fase 1): sala con `gameEngine: 'accion'`. */
const TIMINGS = { lobbyCountdownMs: 300, presentationMs: 400, countdownMs: 400, snapshotMs: 1000, revanchaMs: 1200, plataformasMs: 600 };

let srv: TestServer;
let host: TestUser;
let guest: TestUser;
let H: Client;
let G: Client;
let roomId = '';

interface Espejo {
  inicios: InicioRed[];
  estados: EstadoRed[];
  fines: FinRed[];
  esperar(pred: () => boolean, ms?: number): Promise<void>;
}

function espejo(c: Client): Espejo {
  const e: Espejo = {
    inicios: [],
    estados: [],
    fines: [],
    async esperar(pred, ms = 5000) {
      const fin = Date.now() + ms;
      while (!pred()) {
        if (Date.now() > fin) throw new Error('timeout en la prueba de acción');
        await sleep(20);
      }
    },
  };
  c.socket.on('accion:inicio', (i: InicioRed) => e.inicios.push(i));
  c.socket.on('accion:estado', (s: EstadoRed) => e.estados.push(s));
  c.socket.on('accion:fin', (f: FinRed) => e.fines.push(f));
  return e;
}

beforeAll(async () => {
  await resetDatabase();
  srv = await startServer({ matchTimings: TIMINGS });
  host = await register(srv.url, 'anfitriona');
  guest = await register(srv.url, 'invitado');
});

afterAll(async () => {
  H?.close();
  G?.close();
  await srv.close();
});

describe('prueba de acción', () => {
  let EH: Espejo;
  let EG: Espejo;

  it('arranca en memoria con humanos y bots, cada uno con su índice', async () => {
    const r = await api(srv.url, '/api/rooms', { body: { name: 'Prueba de acción', config: { gameEngine: 'accion' } }, cookie: host.cookie });
    expect(r.status).toBe(201);
    const code = r.body.room.code as string;
    H = await connect(srv.url, host.cookie);
    G = await connect(srv.url, guest.cookie);
    EH = espejo(H);
    EG = espejo(G);
    const j = await H.emit<LobbyState>('room:join', { code });
    roomId = j.ok ? j.data.room.id : '';
    expect(j.ok && j.data.room.config.gameEngine).toBe('accion');
    await G.emit('room:join', { code });
    expect((await H.emit('lobby:setCharacter', { character: character({ name: 'Kael', gender: 'M', district: 3 }) })).ok).toBe(true);
    expect((await G.emit('lobby:setCharacter', { character: character({ name: 'Nara', gender: 'F', district: null }) })).ok).toBe(true);
    expect((await H.emit('lobby:addBot', { cid: randomUUID() })).ok).toBe(true);
    await sleep(300);
    expect((await H.emit('lobby:addBot', { cid: randomUUID() })).ok).toBe(true);
    await H.emit('lobby:setReady', { ready: true });
    await G.emit('lobby:setReady', { ready: true });
    await H.waitFor((s) => s.room.status === 'in_game', 4000);
    await EH.esperar(() => EH.inicios.length > 0 && EG.inicios.length > 0);
    const ih = EH.inicios.at(-1)!;
    const ig = EG.inicios.at(-1)!;
    expect(ih.jugadores).toHaveLength(4);
    expect(ih.jugadores.filter((p) => p.bot)).toHaveLength(2);
    expect(ih.jugadores[ih.tu].nombre).toBe('Kael');
    expect(ig.jugadores[ig.tu].nombre).toBe('Nara');
    expect(ih.semilla).toBe(ig.semilla);
    // No hay fila de partida: es la prueba en memoria, no el juego de ahora.
    expect(srv.ctx.roomManager.get(roomId)!.match).toBeNull();
  });

  it('manda unas 15 instantáneas por segundo y aplica las entradas tras el gong', async () => {
    const tu = EH.inicios.at(-1)!.tu;
    await EH.esperar(() => EH.estados.some((s) => s.f === 1), 3000);
    const antes = EH.estados.length;
    const x0 = decodificar(EH.estados.at(-1)!).jugadores[tu].x;
    // Corre hacia la derecha medio segundo (30 entradas por segundo, como el cliente).
    for (let s = 1; s <= 15; s++) {
      H.socket.emit('accion:input', { s, mx: 1, my: 0, ax: 1, ay: 0, b: 0 });
      await sleep(33);
    }
    await sleep(500);
    const recibidas = EH.estados.length - antes;
    expect(recibidas).toBeGreaterThan(8);
    expect(recibidas).toBeLessThan(25);
    const ultimo = EH.estados.at(-1)!;
    expect(ultimo.k).toBe(15);
    const vh = decodificar(ultimo).jugadores[tu];
    // El tributo se movía (salvo que una roca le cortase el paso, avanza hacia +x).
    expect(vh.x).not.toBe(x0);
    // Entradas basura se ignoran sin tumbar nada.
    H.socket.emit('accion:input', { s: 'x', mx: 99 });
    H.socket.emit('accion:input', null);
    await sleep(100);
    expect(EH.estados.at(-1)!.k).toBe(15);
  });

  it('solo el anfitrión controla la prueba; quien se va de la sala cae', async () => {
    const r = await G.emit('accion:control', { cmd: 'revancha' });
    expect(r.ok).toBe(false);
    const ig = EG.inicios.at(-1)!;
    expect((await G.emit('room:leave', {})).ok).toBe(true);
    await EH.esperar(() => {
      const s = EH.estados.at(-1);
      return !!s && !decodificar(s).jugadores[ig.tu].vivo;
    });
    const est = srv.ctx.roomManager.get(roomId)!.accion!.est!;
    expect(est.jugadores[ig.tu].causa).toBe('abandono');
  });

  it('al quedar uno en pie manda el resultado y la revancha llega sola, sin quien se fue', async () => {
    const ac = srv.ctx.roomManager.get(roomId)!.accion!;
    const tu = EH.inicios.at(-1)!.tu;
    // Se tumba a los bots a mano para no esperar a que peleen.
    for (const j of ac.est!.jugadores) if (j.idx !== tu && j.vivo) abandonar(ac.est!, j.idx);
    await EH.esperar(() => EH.fines.length > 0, 3000);
    const fin = EH.fines[0];
    expect(fin.episodio).toBe(1);
    expect(fin.ganador).toBe(tu);
    expect(fin.resultados.find((r) => r.i === tu)!.puesto).toBe(1);
    expect(fin.revanchaEn).toBe(1200);
    await EH.esperar(() => EH.inicios.some((i) => i.episodio === 2), 4000);
    const i2 = EH.inicios.find((i) => i.episodio === 2)!;
    expect(i2.jugadores).toHaveLength(3);
    expect(i2.jugadores.some((p) => p.nombre === 'Nara')).toBe(false);
    expect(i2.jugadores[i2.tu].nombre).toBe('Kael');
  });

  it('quien vuelve a conectarse recibe el inicio; «volver a la sala» devuelve la sala a la preparación', async () => {
    const H2 = await connect(srv.url, host.cookie);
    const E2 = espejo(H2);
    const code = H.last().room.code;
    expect((await H2.emit('room:join', { code })).ok).toBe(true);
    await E2.esperar(() => E2.inicios.length > 0);
    expect(E2.inicios[0].episodio).toBe(2);
    const sync = await H2.emit<InicioRed>('accion:sync', {});
    expect(sync.ok && sync.data.episodio).toBe(2);
    H2.close();
    expect((await H.emit('accion:control', { cmd: 'sala' })).ok).toBe(true);
    const s = await H.waitFor((st) => st.room.status === 'lobby');
    expect(s.participants.find((p) => p.userId === host.id)!.ready).toBe(false);
    expect(srv.ctx.roomManager.get(roomId)!.accion).toBeNull();
  });
});
