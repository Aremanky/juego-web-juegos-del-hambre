import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LobbyState } from '@ceniza/shared';
import { guardAdminChange } from '../src/modules/admin/service';
import { api, connect, register, resetDatabase, startServer, type TestServer, type TestUser } from './helpers';

let srv: TestServer;
let host: TestUser;
let guest: TestUser;
let outsider: TestUser;

beforeAll(async () => {
  await resetDatabase();
  srv = await startServer();
  host = await register(srv.url, 'cronista'); // el primero es administrador
  guest = await register(srv.url, 'rival');
  outsider = await register(srv.url, 'ajena');
});

afterAll(async () => {
  await srv.close();
});

describe('administración (fase 10)', () => {
  it('no se puede quitar el rol ni desactivar uno mismo, ni dejar el servidor sin administradores', () => {
    expect(guardAdminChange({ actorId: 'a', targetId: 'a', targetRole: 'admin', admins: 3, change: 'quitar' })).toMatch(/a ti mismo/);
    expect(guardAdminChange({ actorId: 'a', targetId: 'a', targetRole: 'admin', admins: 3, change: 'desactivar' })).toMatch(/tu propia cuenta/);
    expect(guardAdminChange({ actorId: 'a', targetId: 'b', targetRole: 'admin', admins: 1, change: 'quitar' })).toMatch(/al menos un/);
    expect(guardAdminChange({ actorId: 'a', targetId: 'b', targetRole: 'admin', admins: 2, change: 'quitar' })).toBeNull();
    expect(guardAdminChange({ actorId: 'a', targetId: 'b', targetRole: 'user', admins: 1, change: 'desactivar' })).toBeNull();
  });

  it('solo para administradores: resumen y usuarios', async () => {
    expect((await api(srv.url, '/api/admin/overview', { cookie: guest.cookie })).status).toBe(403);
    const o = await api(srv.url, '/api/admin/overview', { cookie: host.cookie });
    expect(o.status).toBe(200);
    expect(o.body.users).toMatchObject({ total: 3, admins: 1 });
    expect(o.body.episodes).toEqual({ total: 0, today: 0, live: 0 });
    const u = await api(srv.url, '/api/admin/users?q=riv', { cookie: host.cookie });
    expect(u.body.users.map((x: { username: string }) => x.username)).toEqual(['rival']);
    expect(u.body.users[0]).toMatchObject({ episodes: 0, wins: 0, role: 'user' });
    expect(u.body.more).toBe(false);
    const all = await api(srv.url, '/api/admin/users?offset=1', { cookie: host.cookie });
    expect(all.body.users).toHaveLength(2);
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
