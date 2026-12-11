import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { forbidden, notFound, parseOrThrow } from '../../lib/errors';
import { requireUser } from '../auth/routes';

const IdParam = z.object({ id: z.uuid() });
const PageQuery = z.object({ offset: z.coerce.number().int().min(0).max(100_000).default(0) });

/** Resumen de un episodio, historial del usuario y sus logros. */
export function registerHistoryRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/api/episodes/:id', { preHandler: requireUser }, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    if (req.user!.role !== 'admin' && !(await ctx.episodes.canView(id, req.user!.id))) throw forbidden('Solo quien estuvo en la sala puede ver este episodio');
    const summary = await ctx.episodes.summary(id);
    if (!summary) throw notFound('No existe ese episodio');
    return { summary };
  });

  app.get('/api/history', { preHandler: requireUser }, async (req) => {
    const { offset } = parseOrThrow(PageQuery, req.query ?? {});
    return ctx.history.history(req.user!.id, offset);
  });

  app.get('/api/achievements', { preHandler: requireUser }, async (req) => ({ owned: await ctx.history.achievements(req.user!.id) }));
}
