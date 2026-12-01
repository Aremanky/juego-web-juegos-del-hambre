import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MatchFeedbackSchema } from '@ceniza/shared';
import type { AppContext } from '../../context';
import { forbidden, invalidState, parseOrThrow } from '../../lib/errors';
import { requireAdmin, requireUser } from '../auth/routes';

const IdParam = z.object({ id: z.uuid() });

/** Encuesta al terminar una partida (0.9.3) y su agregado en la administración. */
export function registerFeedbackRoutes(app: FastifyInstance, ctx: AppContext) {
  const check = async (matchId: string, userId: string) => {
    const can = await ctx.feedback.canAnswer(matchId, userId);
    if (can === 'no-jugo') throw forbidden('Solo responde quien jugó la partida');
    if (can === 'sin-terminar') throw invalidState('La partida aún no ha terminado');
  };

  app.get('/api/matches/:id/feedback', { preHandler: requireUser }, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    await check(id, req.user!.id);
    return { feedback: await ctx.feedback.mine(id, req.user!.id) };
  });

  app.post('/api/matches/:id/feedback', { preHandler: requireUser }, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    const body = parseOrThrow(MatchFeedbackSchema, req.body);
    await check(id, req.user!.id);
    await ctx.feedback.save(id, req.user!.id, body);
    return { ok: true };
  });

  app.get('/api/admin/feedback', { preHandler: requireAdmin }, async () => ({ feedback: await ctx.feedback.aggregate() }));
}
