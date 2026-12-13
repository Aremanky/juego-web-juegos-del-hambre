import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { B, decodificar, type EstadoRed, type InicioRed } from '@ceniza/accion';
import type { CeremoniaState, GaleriaResultadoDTO, LobbyState } from '@ceniza/shared';
import { api, character, connect, register, resetDatabase, sleep, startServer, type Client, type TestServer, type TestUser } from './helpers';

/** Fase 2, bloque 3: sala de 1 a 24 con relleno de bots, patio y galería de tiro, Cosecha y Entrevista. */
const TIMINGS = { lobbyCountdownMs: 300, revanchaMs: 60_000, plataformasMs: 400, ceremoniaEscala: 0.3, fillQuestionMs: 4000, galeriaMs: 1500 };

let srv: TestServer;
let ana: TestUser;
let bea: TestUser;
const abiertos: Client[] = [];

const me = (s: LobbyState) => s.participants.find((p) => p.id === s.me.participantId)!;

async function sala(user: TestUser, config: Record<string, unknown>): Promise<string> {
  const r = await api(srv.url, '/api/rooms', { body: { name: 'Sala del bloque 3', config }, cookie: user.cookie });
  expect(r.status).toBe(201);
  return r.body.room.code as string;
}

async function cliente(user: TestUser, code: string): Promise<Client> {
  const c = await connect(srv.url, user.cookie);
  abiertos.push(c);
  expect((await c.emit('room:join', { code })).ok).toBe(true);
  return c;
}

/** Último estado de la ceremonia que cumple la condición. */
async function ceremonia(c: Client, pred: (s: CeremoniaState) => boolean, ms = 8000): Promise<CeremoniaState> {
  const fin = Date.now() + ms;
  for (;;) {
    const s = [...c.events].reverse().find((e) => e.event === 'ceremonia:estado' && e.payload && pred(e.payload));
    if (s) return s.payload as CeremoniaState;
    if (Date.now() > fin) throw new Error('timeout esperando la ceremonia');
    await sleep(20);
  }
}

async function evento<T>(c: Client, nombre: string, pred: (p: T) => boolean, ms = 8000): Promise<T> {
  const fin = Date.now() + ms;
  for (;;) {
    const e = [...c.events].reverse().find((x) => x.event === nombre && pred(x.payload));
    if (e) return e.payload as T;
    if (Date.now() > fin) throw new Error(`timeout esperando ${nombre}`);
    await sleep(20);
  }
}

beforeAll(async () => {
  await resetDatabase();
  srv = await startServer({ matchTimings: TIMINGS });
  ana = await register(srv.url, 'ana_b3');
  bea = await register(srv.url, 'bea_b3');
});

afterAll(async () => {
  for (const c of abiertos) c.close();
  await srv.close();
});

describe('sala de 1 a 24', () => {
  it('con un solo tributo y sin bots se puede jugar (la sala admite 1)', async () => {
    const code = await sala(ana, { maxParticipants: 1, fill: 'preguntar' });
    const A = await cliente(ana, code);
    expect((await A.emit('lobby:setCharacter', { character: character({ name: 'Ana', gender: 'F', district: 2 }) })).ok).toBe(true);
    // Sala llena: no hay huecos y no se pregunta nada.
    expect((await A.emit('lobby:forceStart')).ok).toBe(true);
    await A.waitFor((s) => s.room.status === 'in_game');
    const c = await ceremonia(A, (s) => s.fase === 'responder');
    expect(c.entrevista?.seVota).toBe(false);
    expect((await A.emit('ceremonia:answer', { text: '  Una   sartén  ' })).ok).toBe(true);
    const r = await ceremonia(A, (s) => s.fase === 'resultado');
    expect(r.entrevista?.respuestas.find((x) => x.tuya)?.texto).toBe('Una sartén');
    // Con un solo humano no se vota: contestar ya da favor.
    expect(r.favor.find((f) => f.nombre === 'Ana')!.favor).toBeGreaterThanOrEqual(1);
    const ini = await evento<InicioRed>(A, 'accion:inicio', () => true);
    expect(ini.jugadores).toHaveLength(1);
    A.close();
  });

  it('si quedan huecos pregunta al anfitrión; «sí» los rellena con bots', async () => {
    const code = await sala(ana, { maxParticipants: 4, fill: 'preguntar' });
    const A = await cliente(ana, code);
    const Bc = await cliente(bea, code);
    await A.emit('lobby:setCharacter', { character: character({ name: 'Ana', gender: 'F', district: 2 }) });
    await Bc.emit('lobby:setCharacter', { character: character({ name: 'Bea', gender: 'F', district: 5 }) });
    expect((await A.emit('lobby:forceStart')).ok).toBe(true);
    const q = await A.waitFor((s) => !!s.start.fillQuestion);
    expect(q.start.fillQuestion!.slots).toBe(2);
    expect(q.room.status).toBe('lobby');
    // Solo responde el anfitrión.
    const no = await Bc.emit('lobby:fill', { fill: true });
    expect(no.ok).toBe(false);
    expect((await A.emit('lobby:fill', { fill: true })).ok).toBe(true);
    const s = await A.waitFor((x) => x.room.status === 'in_game');
    expect(s.participants.filter((p) => p.kind === 'bot')).toHaveLength(2);
    // Vuelta a la sala para la siguiente prueba.
    await ceremonia(A, (c) => c.fase === 'cosecha');
    expect((await A.emit('accion:control', { cmd: 'sala' })).ok).toBe(true);
    await A.waitFor((x) => x.room.status === 'lobby');
    A.close();
    Bc.close();
  });

  it('«no» empieza con los que hay', async () => {
    const code = await sala(ana, { maxParticipants: 6, fill: 'preguntar' });
    const A = await cliente(ana, code);
    await A.emit('lobby:setCharacter', { character: character({ name: 'Ana', gender: 'F', district: 2 }) });
    await A.emit('lobby:forceStart');
    await A.waitFor((s) => !!s.start.fillQuestion);
    expect((await A.emit('lobby:fill', { fill: false })).ok).toBe(true);
    const s = await A.waitFor((x) => x.room.status === 'in_game');
    expect(s.participants).toHaveLength(1);
    await A.emit('accion:control', { cmd: 'sala' });
    A.close();
  });
});

describe('Cosecha y Entrevista', () => {
  it('voluntario, respuestas, votos y favor; el episodio sale con los distritos cambiados', async () => {
    const code = await sala(ana, { maxParticipants: 2, fill: 'nunca' });
    const A = await cliente(ana, code);
    const Bc = await cliente(bea, code);
    await A.emit('lobby:setCharacter', { character: character({ name: 'Ana', gender: 'F', district: 2 }) });
    await Bc.emit('lobby:setCharacter', { character: character({ name: 'Bea', gender: 'F', district: 9 }) });
    await A.emit('lobby:forceStart');
    // La Cosecha nombra los distritos de uno en uno.
    const primera = await ceremonia(A, (c) => c.fase === 'cosecha' && c.tributos.length >= 1);
    expect(primera.tributos[0].ficha.district).toBe(2);
    const todos = await ceremonia(Bc, (c) => c.fase === 'cosecha' && c.tributos.length === 2);
    expect(todos.puedesPresentarte).toBe(true);
    const anaId = todos.tributos.find((t) => t.nombre === 'Ana')!.id;
    const beaId = todos.tributos.find((t) => t.nombre === 'Bea')!.id;
    // No por uno mismo; sí por otra de su género.
    expect((await Bc.emit('ceremonia:volunteer', { tributeId: beaId })).ok).toBe(false);
    expect((await Bc.emit('ceremonia:volunteer', { tributeId: anaId })).ok).toBe(true);
    const tras = await ceremonia(A, (c) => c.tributos.some((t) => t.voluntarioPor === 'Bea'));
    expect(tras.tributos.find((t) => t.nombre === 'Bea')!.ficha.district).toBe(2);
    expect(tras.tributos.find((t) => t.nombre === 'Ana')!.ficha.district).toBe(9);
    // Solo una vez.
    expect((await Bc.emit('ceremonia:volunteer', { tributeId: anaId })).ok).toBe(false);
    // Las plazas de la sala cambian (y se guardan).
    const lobby = await A.waitFor((s) => me(s).slot.district === 9);
    expect(lobby.participants.find((p) => p.displayName === 'bea_b3')!.slot.district).toBe(2);

    // La Entrevista: cada uno ve solo la suya mientras se responde.
    const preg = await ceremonia(A, (c) => c.fase === 'responder');
    expect(preg.entrevista!.pregunta.length).toBeGreaterThan(5);
    expect((await A.emit('ceremonia:vote', { answerId: 0 })).ok).toBe(false);
    expect((await A.emit('ceremonia:answer', { text: 'x'.repeat(81) })).ok).toBe(false);
    expect((await A.emit('ceremonia:answer', { text: 'Con una gallina' })).ok).toBe(true);
    const mia = await ceremonia(Bc, (c) => c.fase === 'responder' && c.entrevista!.faltan === 1);
    expect(mia.entrevista!.respuestas).toHaveLength(0);
    // Al responder todos, se pasa a votar sin esperar.
    expect((await Bc.emit('ceremonia:answer', { text: 'Llorando' })).ok).toBe(true);
    const votar = await ceremonia(A, (c) => c.fase === 'votar');
    expect(votar.entrevista!.respuestas).toHaveLength(2);
    expect(votar.entrevista!.respuestas.every((r) => r.autor === undefined)).toBe(true);
    const propia = votar.entrevista!.respuestas.find((r) => r.tuya)!;
    const ajena = votar.entrevista!.respuestas.find((r) => !r.tuya)!;
    expect((await A.emit('ceremonia:vote', { answerId: propia.id })).ok).toBe(false);
    expect((await A.emit('ceremonia:vote', { answerId: ajena.id })).ok).toBe(true);
    const deBea = (await ceremonia(Bc, (c) => c.fase === 'votar')).entrevista!.respuestas.find((r) => !r.tuya)!;
    expect((await Bc.emit('ceremonia:vote', { answerId: deBea.id })).ok).toBe(true);
    const res = await ceremonia(A, (c) => c.fase === 'resultado');
    const rs = res.entrevista!.respuestas;
    expect(rs.find((r) => r.autor === 'Ana')!.votos).toBe(1);
    expect(rs.find((r) => r.autor === 'Bea')!.ganadora).toBe(true);
    // Bea: voluntaria (2) + un voto (1) + ganadora empatada (2).
    expect(res.favor.find((f) => f.nombre === 'Bea')!.favor).toBe(5);
    expect(res.favor.find((f) => f.nombre === 'Ana')!.favor).toBe(3);
    // Termina la ceremonia y empieza el episodio, con los distritos de después.
    const ini = await evento<InicioRed>(A, 'accion:inicio', () => true);
    expect(ini.jugadores.find((j) => j.nombre === 'Bea')!.distrito).toBe(2);
    expect(ini.jugadores.find((j) => j.nombre === 'Ana')!.distrito).toBe(9);
    expect(await evento(A, 'ceremonia:estado', (p) => p === null)).toBeNull();
    await A.emit('accion:control', { cmd: 'sala' });
    A.close();
    Bc.close();
  });
});

describe('patio y galería de tiro', () => {
  it('se sale al patio, se mueve, se hace la galería y la nota queda en la sala', async () => {
    const code = await sala(ana, { maxParticipants: 4, fill: 'nunca' });
    const A = await cliente(ana, code);
    expect((await A.emit('patio:enter')).ok).toBe(false); // sin personaje
    await A.emit('lobby:setCharacter', { character: character({ name: 'Ana', gender: 'F', district: 2 }) });
    expect((await A.emit('patio:galeria')).ok).toBe(false); // hay que estar en el patio
    expect((await A.emit('patio:enter')).ok).toBe(true);
    const ini = await evento<InicioRed>(A, 'accion:inicio', (i) => i.modo === 'patio');
    expect(ini.jugadores[ini.tu].nombre).toBe('Ana');
    await A.waitFor((s) => me(s).inPatio);
    const sync = await A.emit<InicioRed>('accion:sync');
    expect(sync.ok && sync.data.modo).toBe('patio');
    // Se mueve con las mismas entradas que en la partida.
    const antes = decodificar(await evento<EstadoRed>(A, 'accion:estado', () => true)).jugadores[ini.tu];
    for (let s = 1; s <= 30; s++) {
      A.socket.emit('accion:input', { s, mx: 1, my: 0, ax: 1, ay: 0, b: 0 });
      await sleep(33);
    }
    await sleep(150);
    const despues = decodificar(await evento<EstadoRed>(A, 'accion:estado', () => true)).jugadores[ini.tu];
    expect(Math.hypot(despues.x - antes.x, despues.y - antes.y)).toBeGreaterThan(1);

    // La galería: él y cuatro muñecos; dispara un poco y termina sola.
    expect((await A.emit('patio:galeria')).ok).toBe(true);
    const gal = await evento<InicioRed>(A, 'accion:inicio', (i) => i.modo === 'galeria');
    expect(gal.jugadores).toHaveLength(5);
    for (let s = 100; s < 160; s++) {
      A.socket.emit('accion:input', { s, mx: 0, my: 0, ax: 1, ay: 0, b: s % 20 < 10 ? B.ATACAR : 0 });
      await sleep(33);
    }
    const r = await evento<GaleriaResultadoDTO>(A, 'patio:galeria', () => true, 10_000);
    expect(r.nota).toBeGreaterThanOrEqual(1);
    expect(r.nota).toBeLessThanOrEqual(12);
    expect(r.mejor).toBe(r.nota);
    const conNota = await A.waitFor((s) => me(s).nota === r.nota);
    expect(conNota.participants[0].nota).toBe(r.nota);
    // Vuelve al patio: después del resultado llega otra vez el inicio del patio.
    const k = A.events.findIndex((e) => e.event === 'patio:galeria');
    expect(A.events.slice(k).some((e) => e.event === 'accion:inicio' && e.payload.modo === 'patio')).toBe(true);

    // Al empezar el juego se cierra el patio y la Cosecha enseña la nota.
    await A.emit('lobby:forceStart');
    const s = await A.waitFor((x) => x.room.status === 'in_game');
    expect(me(s).inPatio).toBe(false);
    const c = await ceremonia(A, (x) => x.tributos.length === 1);
    expect(c.tributos[0].nota).toBe(r.nota);
    await A.emit('accion:control', { cmd: 'sala' });
    A.close();
  });
});
