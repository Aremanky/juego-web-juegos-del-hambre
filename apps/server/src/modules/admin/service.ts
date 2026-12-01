import { and, desc, eq, gt, ilike, ne, or, sql } from 'drizzle-orm';
import { APP_VERSION, type AdminMatchDTO, type AdminOverviewDTO, type AdminRoomDTO, type AdminUserDTO, type AdminUsersPageDTO, type UserRole } from '@ceniza/shared';
import type { DB } from '../../db/client';
import { matches, photos, rooms, users } from '../../db/schema';
import type { AuthService } from '../auth/service';
import type { RoomManager } from '../rooms/manager';
import { invalidState, notFound } from '../../lib/errors';

const PAGE = 50;

/**
 * Lo que no se puede hacer con un cambio de rol o una desactivación: quitártelo a ti (te quedarías fuera) ni
 * dejar el servidor sin administradores. Devuelve el motivo, o null si se puede.
 */
export function guardAdminChange(o: { actorId: string; targetId: string; targetRole: UserRole; admins: number; change: 'quitar' | 'desactivar' }): string | null {
  if (o.actorId === o.targetId) return o.change === 'quitar' ? 'No puedes quitarte el rol de administrador a ti mismo.' : 'No puedes desactivar tu propia cuenta.';
  if (o.targetRole === 'admin' && o.admins <= 1) return 'Tiene que quedar al menos un administrador.';
  return null;
}

export class AdminService {
  constructor(
    private readonly db: DB,
    private readonly auth: AuthService,
    private readonly roomManager: RoomManager,
    private readonly sockets: () => number,
  ) {}

  async overview(): Promise<AdminOverviewDTO> {
    const week = new Date(Date.now() - 7 * 86_400_000);
    const day = new Date(Date.now() - 86_400_000);
    const [u] = await this.db
      .select({
        total: sql<number>`count(*)::int`,
        admins: sql<number>`(count(*) filter (where ${users.role} = 'admin'))::int`,
        disabled: sql<number>`(count(*) filter (where ${users.disabledAt} is not null))::int`,
        newThisWeek: sql<number>`(count(*) filter (where ${users.createdAt} > ${week}))::int`,
      })
      .from(users);
    const [r] = await this.db
      .select({
        lobby: sql<number>`(count(*) filter (where ${rooms.status} in ('lobby', 'starting')))::int`,
        inGame: sql<number>`(count(*) filter (where ${rooms.status} in ('in_game', 'paused')))::int`,
        finished: sql<number>`(count(*) filter (where ${rooms.status} = 'finished'))::int`,
        closed: sql<number>`(count(*) filter (where ${rooms.status} = 'closed'))::int`,
      })
      .from(rooms);
    const [m] = await this.db
      .select({
        live: sql<number>`(count(*) filter (where ${matches.status} <> 'terminada'))::int`,
        finished: sql<number>`(count(*) filter (where ${matches.status} = 'terminada'))::int`,
        today: sql<number>`(count(*) filter (where ${matches.status} = 'terminada' and ${matches.endedAt} > ${day}))::int`,
      })
      .from(matches);
    const [p] = await this.db.select({ n: sql<number>`count(*)::int` }).from(photos);
    return {
      version: APP_VERSION,
      uptimeS: Math.round(process.uptime()),
      users: u ?? { total: 0, admins: 0, disabled: 0, newThisWeek: 0 },
      rooms: { ...(r ?? { lobby: 0, inGame: 0, finished: 0, closed: 0 }), loaded: this.roomManager.loadedCount },
      matches: m ?? { live: 0, finished: 0, today: 0 },
      photos: p?.n ?? 0,
      sockets: this.sockets(),
    };
  }

  /** Una página de usuarios (los más nuevos primero); `more` dice si hay más detrás. */
  async users(q: string, offset: number): Promise<AdminUsersPageDTO> {
    const term = q.trim();
    const like = `%${term.replace(/[%_\\]/g, (c) => '\\' + c)}%`;
    // En una consulta de una sola tabla, Drizzle escribe sus columnas sin la tabla: dentro de la subconsulta, "id"
    // sería el de matches y las cuentas saldrían a 0. Por eso va "users"."id" escrito a mano.
    const rows = await this.db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        createdAt: users.createdAt,
        lastLoginAt: users.lastLoginAt,
        disabledAt: users.disabledAt,
        matches: sql<number>`(select count(*)::int from match_participants mp join matches m on m.id = mp.match_id where mp.user_id = "users"."id" and m.status = 'terminada')`,
        wins: sql<number>`(select count(*)::int from match_participants mp join matches m on m.id = mp.match_id where mp.user_id = "users"."id" and m.status = 'terminada' and mp.place = 1)`,
      })
      .from(users)
      .where(term ? or(ilike(users.username, like), ilike(users.displayName, like)) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(PAGE + 1)
      .offset(offset);
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    const list = rows.slice(0, PAGE).map((r: Omit<AdminUserDTO, 'createdAt' | 'lastLoginAt' | 'disabledAt'> & { createdAt: Date; lastLoginAt: Date | null; disabledAt: Date | null }) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      lastLoginAt: iso(r.lastLoginAt),
      disabledAt: iso(r.disabledAt),
    }));
    return { users: list, more: rows.length > PAGE };
  }

  private async target(id: string) {
    const [row] = await this.db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, id));
    if (!row) throw notFound('Usuario no encontrado');
    const [{ n }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.role, 'admin'), sql`${users.disabledAt} is null`))) as [{ n: number }];
    return { row: row as { id: string; role: UserRole }, admins: n };
  }

  async setRole(actorId: string, id: string, role: UserRole): Promise<void> {
    const { row, admins } = await this.target(id);
    if (row.role === role) return;
    if (role === 'user') {
      const why = guardAdminChange({ actorId, targetId: id, targetRole: row.role, admins, change: 'quitar' });
      if (why) throw invalidState(why);
    }
    await this.db.update(users).set({ role }).where(eq(users.id, id));
    this.auth.invalidateUser(id);
  }

  /** Desactivar cierra todas sus sesiones (y con ellas sus sockets); reactivar le deja volver a entrar. */
  async setDisabled(actorId: string, id: string, disabled: boolean): Promise<void> {
    const { row, admins } = await this.target(id);
    if (disabled) {
      const why = guardAdminChange({ actorId, targetId: id, targetRole: row.role, admins, change: 'desactivar' });
      if (why) throw invalidState(why);
    }
    await this.db.update(users).set({ disabledAt: disabled ? new Date() : null }).where(eq(users.id, id));
    if (disabled) await this.auth.revokeAllForUser(id);
    else this.auth.invalidateUser(id);
  }

  async rooms(): Promise<AdminRoomDTO[]> {
    const loaded = new Map(this.roomManager.loaded().map((rt) => [rt.id, rt]));
    const rows = await this.db
      .select({ id: rooms.id, code: rooms.code, name: rooms.name, status: rooms.status, updatedAt: rooms.updatedAt })
      .from(rooms)
      .where(or(ne(rooms.status, 'closed'), gt(rooms.updatedAt, new Date(Date.now() - 86_400_000))))
      .orderBy(desc(rooms.updatedAt))
      .limit(PAGE);
    const out: AdminRoomDTO[] = (rows as { id: string; code: string; name: string; status: string; updatedAt: Date }[]).map((r) => {
      const rt = loaded.get(r.id);
      loaded.delete(r.id);
      return { id: r.id, code: r.code, name: rt?.name ?? r.name, status: rt?.status ?? r.status, loaded: !!rt, humans: rt?.counts.humans ?? 0, bots: rt?.counts.bots ?? 0, sockets: rt?.socketCount ?? 0, phase: rt?.match?.world.phase ?? null, updatedAt: r.updatedAt.toISOString() };
    });
    for (const rt of loaded.values()) out.unshift({ id: rt.id, code: rt.code, name: rt.name, status: rt.status, loaded: true, humans: rt.counts.humans, bots: rt.counts.bots, sockets: rt.socketCount, phase: rt.match?.world.phase ?? null, updatedAt: new Date(rt.lastActivity).toISOString() });
    return out;
  }

  async closeRoom(id: string): Promise<void> {
    const rt = this.roomManager.get(id) ?? (await this.roomManager.load(id));
    if (!rt) throw notFound('Sala no encontrada');
    if (rt.status === 'closed') return;
    await rt.adminClose();
  }

  async matches(): Promise<AdminMatchDTO[]> {
    const rows = await this.db
      .select({
        id: matches.id,
        roomName: rooms.name,
        status: matches.status,
        startedAt: matches.startedAt,
        endedAt: matches.endedAt,
        participants: sql<number>`(select count(*)::int from match_participants x where x.match_id = ${matches.id})`,
        winnerName: sql<string | null>`(select x.character->>'name' from match_participants x where x.match_id = ${matches.id} and x.participant_id = ${matches.winnerParticipantId})`,
      })
      .from(matches)
      .innerJoin(rooms, eq(rooms.id, matches.roomId))
      .orderBy(desc(matches.startedAt))
      .limit(30);
    return (rows as (Omit<AdminMatchDTO, 'startedAt' | 'endedAt'> & { startedAt: Date; endedAt: Date | null })[]).map((r) => ({ ...r, startedAt: r.startedAt.toISOString(), endedAt: r.endedAt ? r.endedAt.toISOString() : null }));
  }
}
