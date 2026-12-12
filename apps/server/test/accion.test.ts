import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abandonar, decodificar, type EstadoRed, type FinRed, type InicioRed } from '@ceniza/accion';
import type { EpisodeSavedDTO, EpisodeSummaryDTO, HistoryDTO, LobbyState } from '@ceniza/shared';
import { api, character, connect, register, resetDatabase, sleep, startServer, type Client, type TestServer, type TestUser } from './helpers';

/** El juego de acción: episodios en memoria, resultados guardados, encuesta, historial y logros. */
const TIMINGS = { lobbyCountdownMs: 300, revanchaMs: 1200, plataformasMs: 600, ceremoniaEscala: 0.01 };

let srv: TestServer;
let host: TestUser;
let guest: TestUser;
let outsider: TestUser;
let H: Client;
let G: Client;
let roomId = '';

interface Espejo {
  inicios: InicioRed[];
  estados: EstadoRed[];
  fines: FinRed[];
  guardados: EpisodeSavedDTO[];
  esperar(pred: () => boolean, ms?: number): Promise<void>;
}

function espejo(c: Client): Espejo {
  const e: Espejo = {
    inicios: [],
    estados: [],
    fines: [],
    guardados: [],
    async esperar(pred, ms = 5000) {
      const fin = Date.now() + ms;
      while (!pred()) {
        if (Date.now() > fin) throw new Error('timeout en el juego de acción');
        await sleep(20);
      }
    },
  };
  c.socket.on('accion:inicio', (i: InicioRed) => e.inicios.push(i));
  c.socket.on('accion:estado', (s: EstadoRed) => e.estados.push(s));
  c.socket.on('accion:fin', (f: FinRed) => e.fines.push(f));
  c.socket.on('accion:guardado', (g: EpisodeSavedDTO) => e.guardados.push(g));
  return e;
}

beforeAll(async () => {
  await resetDatabase();
  srv = await startServer({ matchTimings: TIMINGS });
  host = await register(srv.url, 'anfitriona');
  guest = await register(srv.url, 'invitado');
  outsider = await register(srv.url, 'ajena');
});

afterAll(async () => {
  H?.close();
  G?.close();
  await srv.close();
});

describe('juego de acción', () => {
  let EH: Espejo;
  let EG: Espejo;

  it('arranca en memoria con humanos y bots, cada uno con su índice', async () => {
    const r = await api(srv.url, '/api/rooms', { body: { name: 'Prueba de acción', config: { arena: 'pequena', fill: 'nunca' } }, cookie: host.cookie });
    expect(r.status).toBe(201);
    const code = r.body.room.code as string;
    H = await connect(srv.url, host.cookie);
    G = await connect(srv.url, guest.cookie);
    EH = espejo(H);
    EG = espejo(G);
    const j = await H.emit<LobbyState>('room:join', { code });
    roomId = j.ok ? j.data.room.id : '';
    expect(j.ok && j.data.room.config.arena).toBe('pequena');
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
    // La arena pequeña es más pequeña que la normal para el mismo número de jugadores.
    expect(srv.ctx.roomManager.get(roomId)!.accion!.est!.arena.r).toBeLessThan(25 + 2.3 * 4);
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

  it('guarda el episodio y da los logros; el resumen solo lo ve quien estuvo en la sala', async () => {
    await EH.esperar(() => EH.guardados.some((g) => g.episodio === 1), 3000);
    const g = EH.guardados.find((x) => x.episodio === 1)!;
    const res = await api<{ summary: EpisodeSummaryDTO }>(srv.url, `/api/episodes/${g.id}`, { cookie: host.cookie });
    expect(res.status).toBe(200);
    const sum = res.body.summary;
    expect(sum).toMatchObject({ number: 1, roomName: 'Prueba de acción', winnerName: 'Kael' });
    expect(sum.players.map((p) => p.place)).toEqual([1, 2, 3, 4]);
    const me = sum.players[0];
    expect(me).toMatchObject({ name: 'Kael', kind: 'human', userId: host.id, kills: 0, cause: null });
    expect(sum.players.find((p) => p.name === 'Nara')).toMatchObject({ kind: 'human', cause: 'abandono' });
    expect(sum.players.filter((p) => p.kind === 'bot')).toHaveLength(2);
    // Gana sin bajas (a los bots se les ha tumbado a mano): Campeón y Sombra; A puño limpio si no cogió armas.
    expect(g.achievements).toEqual(expect.arrayContaining(['campeon', 'sombra']));
    expect(g.achievements.includes('punoLimpio')).toBe(!me.stats.weapons);
    expect(sum.achievements[host.id]?.sort()).toEqual([...g.achievements].sort());
    // Nara se fue de la sala, pero estuvo: lo ve. Quien no estuvo, no.
    expect((await api(srv.url, `/api/episodes/${g.id}`, { cookie: guest.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/episodes/${g.id}`, { cookie: outsider.cookie })).status).toBe(403);
    // La anfitriona es administradora: uno que no existe da 404.
    expect((await api(srv.url, `/api/episodes/${randomUUID()}`, { cookie: host.cookie })).status).toBe(404);
  });

  it('encuesta: responde quien jugó, se puede cambiar y la administración ve el agregado', async () => {
    const id = EH.guardados.find((x) => x.episodio === 1)!.id;
    const answer = { favorite: 'Cuando Nara se fue', bored: 'nunca', understood: 'nocai', duration: 'bien', again: 'si' };
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { body: answer, cookie: outsider.cookie })).status).toBe(403);
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { body: { ...answer, duration: 'eterna' }, cookie: host.cookie })).status).toBe(400);
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { cookie: host.cookie })).body).toEqual({ feedback: null });
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { body: answer, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { body: { ...answer, duration: 'corta' }, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { body: { ...answer, understood: 'si', again: 'quiza' }, cookie: guest.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/episodes/${id}/feedback`, { cookie: host.cookie })).body.feedback).toMatchObject({ duration: 'corta', again: 'si' });
    const agg = await api(srv.url, '/api/admin/feedback', { cookie: host.cookie });
    expect(agg.status).toBe(200);
    expect(agg.body.feedback).toMatchObject({ responses: 2, duration: { corta: 1, bien: 1, larga: 0 }, again: { si: 1, quiza: 1, no: 0 }, players: 2 });
    expect(agg.body.feedback.metrics.episodes).toBeGreaterThanOrEqual(1);
    expect(agg.body.feedback.metrics.causes.abandono).toBe(100);
    expect((await api(srv.url, '/api/admin/feedback', { cookie: guest.cookie })).status).toBe(403);
  });

  it('el historial suma el episodio, los rivales y los logros; la administración lo lista', async () => {
    const id = EH.guardados.find((x) => x.episodio === 1)!.id;
    const h = await api<HistoryDTO>(srv.url, '/api/history', { cookie: host.cookie });
    expect(h.status).toBe(200);
    expect(h.body.totals).toMatchObject({ wins: 1, kills: 0, bestStreak: 1 });
    expect(h.body.episodes.at(-1)).toMatchObject({ episodeId: id, place: 1, of: 4, characterName: 'Kael', winnerName: 'Kael', cause: null });
    expect(h.body.rivals.find((r) => r.userId === guest.id)).toMatchObject({ name: 'invitado', episodes: 1, youKilled: 0, killedYou: 0 });
    expect(h.body.rivals.find((r) => r.userId === null)).toMatchObject({ name: 'Los bots' });
    expect(h.body.achievements.map((a) => a.key)).toEqual(expect.arrayContaining(['campeon', 'sombra']));
    const gh = await api<HistoryDTO>(srv.url, '/api/history', { cookie: guest.cookie });
    expect(gh.body.totals).toMatchObject({ episodes: 1, wins: 0 });
    expect(gh.body.episodes[0]).toMatchObject({ cause: 'abandono', characterName: 'Nara' });
    const a = await api(srv.url, '/api/admin/episodes', { cookie: host.cookie });
    expect(a.body.episodes.find((e: { id: string }) => e.id === id)).toMatchObject({ number: 1, players: 4, winnerName: 'Kael' });
    expect((await api(srv.url, '/api/admin/episodes', { cookie: guest.cookie })).status).toBe(403);
  });

  it('una pieza de logro solo la lleva quien lo tiene', async () => {
    const look = { hat: 'corona' as const };
    const denied = await api(srv.url, '/api/characters', { body: { data: character({ name: 'Coronada', look }) }, cookie: guest.cookie });
    expect(denied.status).toBe(400);
    expect(denied.body.error.message).toMatch(/Campeón/);
    const ok = await api(srv.url, '/api/characters', { body: { data: character({ name: 'Coronado', look }) }, cookie: host.cookie });
    expect(ok.status).toBe(201);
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
