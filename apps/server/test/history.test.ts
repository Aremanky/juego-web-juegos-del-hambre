import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { HistoryDTO, LobbyState, MatchSummaryDTO } from '@ceniza/shared';
import { matchParticipants, matches } from '../src/db/schema';
import { guardAdminChange } from '../src/modules/admin/service';
import { api, character, connect, register, resetDatabase, sleep, startServer, type Client, type TestServer, type TestUser } from './helpers';

const TIMINGS = { lobbyCountdownMs: 300, presentationMs: 400, countdownMs: 400, snapshotMs: 1000 };
let srv: TestServer;
let host: TestUser;
let guest: TestUser;
let outsider: TestUser;
let H: Client;
let G: Client;
let matchId: string;

beforeAll(async () => {
  await resetDatabase();
  srv = await startServer({ matchTimings: TIMINGS });
  host = await register(srv.url, 'cronista'); // el primero es administrador
  guest = await register(srv.url, 'rival');
  outsider = await register(srv.url, 'ajena');
});

afterAll(async () => {
  H?.close();
  G?.close();
  await srv.close();
});

describe('resultados, historial y logros (fase 10)', () => {
  it('al terminar se guarda el resumen con estadísticas y logros', async () => {
    const r = await api(srv.url, '/api/rooms', { body: { name: 'Arena de la fase 10', config: { mapSize: 'pequeno' } }, cookie: host.cookie });
    const code = r.body.room.code as string;
    H = await connect(srv.url, host.cookie);
    G = await connect(srv.url, guest.cookie);
    const j = await H.emit<LobbyState>('room:join', { code });
    const roomId = j.ok ? j.data.room.id : '';
    await G.emit('room:join', { code });
    await H.emit('lobby:setCharacter', { character: character({ name: 'Kael', gender: 'M', district: 3 }) });
    await G.emit('lobby:setCharacter', { character: character({ name: 'Nara', gender: 'F', district: null }) });
    await H.emit('lobby:setReady', { ready: true });
    await G.emit('lobby:setReady', { ready: true });
    await H.waitFor((s) => s.room.status === 'in_game', 4000);
    const rt = srv.ctx.roomManager.get(roomId)!;
    for (let i = 0; i < 80 && rt.match?.world.phase !== 'en_curso'; i++) await sleep(50);
    expect((await G.emit('match:forfeit')).ok).toBe(true);
    await H.waitFor((s) => s.room.status === 'finished', 4000);
    const [row] = await srv.ctx.db.select().from(matches).where(eq(matches.roomId, roomId));
    matchId = row.id;
    let summary: MatchSummaryDTO | null = null;
    for (let i = 0; i < 40 && !summary; i++) {
      const res = await api(srv.url, `/api/matches/${matchId}/summary`, { cookie: host.cookie });
      if (res.status === 200) summary = res.body.summary;
      else await sleep(100);
    }
    expect(summary).not.toBeNull();
    const me = summary!.participants.find((p) => p.userId === host.id)!;
    expect(summary!.winnerId).toBe(me.id);
    expect(summary!.participants).toHaveLength(2);
    expect(summary!.roomName).toBe('Arena de la fase 10');
    expect(summary!.timeline[summary!.timeline.length - 1].kind).toBe('fin');
    // Gana sin combatir: Superviviente y Sombra.
    expect(summary!.achievements?.[me.id]?.sort()).toEqual(['sombra', 'superviviente']);
    const parts = await srv.ctx.db.select().from(matchParticipants).where(eq(matchParticipants.matchId, matchId));
    expect(parts.every((p) => p.stats !== null)).toBe(true);
  });

  it('solo quien estuvo en la sala (o un administrador) ve los resultados', async () => {
    expect((await api(srv.url, `/api/matches/${matchId}/summary`, { cookie: guest.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/matches/${matchId}/summary`, { cookie: outsider.cookie })).status).toBe(403);
  });

  it('encuesta al terminar (0.9.3): responde quien jugó, se puede cambiar y la administración ve el agregado', async () => {
    const answer = { favorite: 'Cuando Nara se rindió', bored: 'nunca', understood: 'nocai', decisions: 4, again: 'si' };
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { body: answer, cookie: outsider.cookie })).status).toBe(403);
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { body: { ...answer, decisions: 9 }, cookie: host.cookie })).status).toBe(400);
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { cookie: host.cookie })).body).toEqual({ feedback: null });
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { body: answer, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { body: { ...answer, decisions: 5 }, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { body: { ...answer, understood: 'si', again: 'quiza' }, cookie: guest.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/matches/${matchId}/feedback`, { cookie: host.cookie })).body.feedback).toMatchObject({ decisions: 5, again: 'si' });
    const agg = await api(srv.url, '/api/admin/feedback', { cookie: host.cookie });
    expect(agg.status).toBe(200);
    expect(agg.body.feedback).toMatchObject({ responses: 2, decisionsAvg: 4.5, again: { si: 1, quiza: 1, no: 0 }, players: 2, repeaters: 0 });
    expect(agg.body.feedback.metrics.matches).toBe(1);
    expect((await api(srv.url, '/api/admin/feedback', { cookie: guest.cookie })).status).toBe(403);
  });

  it('el historial suma la partida, la relación con el rival y los logros', async () => {
    const h = await api<HistoryDTO>(srv.url, '/api/history', { cookie: host.cookie });
    expect(h.status).toBe(200);
    expect(h.body.totals).toMatchObject({ matches: 1, wins: 1, top3: 1 });
    expect(h.body.matches[0]).toMatchObject({ matchId, place: 1, of: 2, characterName: 'Kael', winnerName: 'Kael' });
    expect(h.body.relations[0]).toMatchObject({ userId: guest.id, name: 'rival', matches: 1 });
    expect(h.body.achievements.map((a) => a.key).sort()).toEqual(['sombra', 'superviviente']);
    const g = await api<HistoryDTO>(srv.url, '/api/history', { cookie: guest.cookie });
    expect(g.body.totals).toMatchObject({ matches: 1, wins: 0 });
    expect(g.body.matches[0].cause).toBe('abandono');
  });

  it('una pieza de logro solo la lleva quien lo tiene', async () => {
    const look = { hat: 'corona' as const };
    const denied = await api(srv.url, '/api/characters', { body: { data: character({ name: 'Coronada', look }) }, cookie: guest.cookie });
    expect(denied.status).toBe(400);
    expect(denied.body.error.message).toMatch(/Superviviente/);
    const ok = await api(srv.url, '/api/characters', { body: { data: character({ name: 'Coronado', look }) }, cookie: host.cookie });
    expect(ok.status).toBe(201);
  });
});

describe('administración (fase 10)', () => {
  it('no se puede quitar el rol ni desactivar uno mismo, ni dejar el servidor sin administradores', () => {
    expect(guardAdminChange({ actorId: 'a', targetId: 'a', targetRole: 'admin', admins: 3, change: 'quitar' })).toMatch(/a ti mismo/);
    expect(guardAdminChange({ actorId: 'a', targetId: 'a', targetRole: 'admin', admins: 3, change: 'desactivar' })).toMatch(/tu propia cuenta/);
    expect(guardAdminChange({ actorId: 'a', targetId: 'b', targetRole: 'admin', admins: 1, change: 'quitar' })).toMatch(/al menos un/);
    expect(guardAdminChange({ actorId: 'a', targetId: 'b', targetRole: 'admin', admins: 2, change: 'quitar' })).toBeNull();
    expect(guardAdminChange({ actorId: 'a', targetId: 'b', targetRole: 'user', admins: 1, change: 'desactivar' })).toBeNull();
  });

  it('solo para administradores: resumen, usuarios, salas y partidas', async () => {
    expect((await api(srv.url, '/api/admin/overview', { cookie: guest.cookie })).status).toBe(403);
    const o = await api(srv.url, '/api/admin/overview', { cookie: host.cookie });
    expect(o.status).toBe(200);
    expect(o.body.users).toMatchObject({ total: 3, admins: 1 });
    expect(o.body.matches.finished).toBe(1);
    const u = await api(srv.url, '/api/admin/users?q=riv', { cookie: host.cookie });
    expect(u.body.users.map((x: { username: string }) => x.username)).toEqual(['rival']);
    expect(u.body.users[0]).toMatchObject({ matches: 1, wins: 0, role: 'user' });
    expect(u.body.more).toBe(false);
    const all = await api(srv.url, '/api/admin/users?offset=1', { cookie: host.cookie });
    expect(all.body.users).toHaveLength(2);
    const m = await api(srv.url, '/api/admin/matches', { cookie: host.cookie });
    expect(m.body.matches[0]).toMatchObject({ id: matchId, status: 'terminada', participants: 2, winnerName: 'Kael' });
  });

  it('cambiar el rol, desactivar y reactivar una cuenta', async () => {
    expect((await api(srv.url, `/api/admin/users/${host.id}/role`, { body: { role: 'user' }, cookie: host.cookie })).status).toBe(409);
    expect((await api(srv.url, `/api/admin/users/${guest.id}/role`, { body: { role: 'admin' }, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/admin/users/${guest.id}/role`, { body: { role: 'user' }, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, `/api/admin/users/${outsider.id}/disable`, { body: {}, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, '/api/auth/me', { cookie: outsider.cookie })).status).toBe(401);
    const login = await api(srv.url, '/api/auth/login', { body: { username: 'ajena', password: 'contraseña-larga' } });
    expect(login.status).toBe(403);
    expect((await api(srv.url, `/api/admin/users/${outsider.id}/enable`, { body: {}, cookie: host.cookie })).status).toBe(200);
    expect((await api(srv.url, '/api/auth/login', { body: { username: 'ajena', password: 'contraseña-larga' } })).status).toBe(200);
  });

  it('cerrar una sala desde la administración', async () => {
    const r = await api(srv.url, '/api/rooms', { body: { name: 'Sala para cerrar', config: { mapSize: 'pequeno' } }, cookie: guest.cookie });
    const code = r.body.room.code as string;
    const C = await connect(srv.url, guest.cookie);
    const j = await C.emit<LobbyState>('room:join', { code });
    const roomId = j.ok ? j.data.room.id : '';
    const closed = C.waitEvent('room:closed', 4000);
    expect((await api(srv.url, `/api/admin/rooms/${roomId}/close`, { body: {}, cookie: host.cookie })).status).toBe(200);
    expect((await closed).roomId).toBe(roomId);
    const list = await api(srv.url, '/api/admin/rooms', { cookie: host.cookie });
    expect(list.body.rooms.find((x: { id: string }) => x.id === roomId).status).toBe('closed');
    C.close();
  });
});
