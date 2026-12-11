import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { EpisodeFeedbackSchema } from '@ceniza/shared';
import type { AppContext } from '../../context';
import { forbidden, parseOrThrow } from '../../lib/errors';
import { requireAdmin, requireUser } from '../auth/routes';

const IdParam = z.object({ id: z.uuid() });

/** Encuesta al terminar un episodio y su agregado en la administración. */
export function registerFeedbackRoutes(app: FastifyInstance, ctx: AppContext) {
  const check = async (episodeId: string, userId: string) => {
    if (!(await ctx.episodes.played(episodeId, userId))) throw forbidden('Solo responde quien jugó el episodio');
  };

  app.get('/api/episodes/:id/feedback', { preHandler: requireUser }, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    await check(id, req.user!.id);
    return { feedback: await ctx.feedback.mine(id, req.user!.id) };
  });

  app.post('/api/episodes/:id/feedback', { preHandler: requireUser }, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    const body = parseOrThrow(EpisodeFeedbackSchema, req.body);
    await check(id, req.user!.id);
    await ctx.feedback.save(id, req.user!.id, body);
    return { ok: true };
  });

  app.get('/api/admin/feedback', { preHandler: requireAdmin }, async () => ({ feedback: await ctx.feedback.aggregate() }));
}
