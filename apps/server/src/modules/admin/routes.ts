import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { parseOrThrow } from '../../lib/errors';
import { requireAdmin } from '../auth/routes';
import { AdminService } from './service';

const IdParam = z.object({ id: z.uuid() });
const UsersQuery = z.object({ q: z.string().max(40).default(''), offset: z.coerce.number().int().min(0).max(100_000).default(0) });
const RoleBody = z.object({ role: z.enum(['user', 'admin']) });

/** Fase 10: panel de administración. Todo exige el rol de administrador. */
export function registerAdminRoutes(app: FastifyInstance, ctx: AppContext) {
  const admin = new AdminService(ctx.db, ctx.auth, ctx.roomManager, () => ctx.io?.engine.clientsCount ?? 0);
  const opts = { preHandler: requireAdmin };
  app.get('/api/admin/overview', opts, async () => admin.overview());
  app.get('/api/admin/users', opts, async (req) => {
    const { q, offset } = parseOrThrow(UsersQuery, req.query ?? {});
    return { users: await admin.users(q, offset) };
  });
  app.post('/api/admin/users/:id/role', opts, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    const { role } = parseOrThrow(RoleBody, req.body);
    await admin.setRole(req.user!.id, id, role);
    return { ok: true };
  });
  app.post('/api/admin/users/:id/disable', opts, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    await admin.setDisabled(req.user!.id, id, true);
    ctx.events.emit('user:sessionsRevoked', { userId: id });
    return { ok: true };
  });
  app.post('/api/admin/users/:id/enable', opts, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    await admin.setDisabled(req.user!.id, id, false);
    return { ok: true };
  });
  app.get('/api/admin/rooms', opts, async () => ({ rooms: await admin.rooms() }));
  app.post('/api/admin/rooms/:id/close', opts, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    await admin.closeRoom(id);
    return { ok: true };
  });
  app.get('/api/admin/matches', opts, async () => ({ matches: await admin.matches() }));
}
