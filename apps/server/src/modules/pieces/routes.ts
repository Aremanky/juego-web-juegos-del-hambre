import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { PIECE_SLOTS } from '@ceniza/shared';
import type { AppContext } from '../../context';
import { badRequest, notFound, parseOrThrow } from '../../lib/errors';
import { requireUser } from '../auth/routes';

const IdParam = z.object({ id: z.uuid() });
const Fields = z.object({ slot: z.enum(PIECE_SLOTS), label: z.string().max(80).default('') });

/** 0.9.1: piezas generadas con la GPU del jugador (GDD §5.9). */
export function registerPieceRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/api/pieces', { preHandler: requireUser }, async (req) => ({ pieces: await ctx.pieces.list(req.user!.id) }));

  app.post('/api/pieces', { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (req, reply) => {
    if (!req.isMultipart()) throw badRequest('Se esperaba multipart/form-data');
    let file: Buffer | null = null;
    const fields: Record<string, string> = {};
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        if (file) throw badRequest('Solo se admite una imagen por subida');
        file = await part.toBuffer();
      } else fields[part.fieldname] = String(part.value ?? '');
    }
    if (!file?.length) throw badRequest('Falta la imagen de la pieza');
    const { slot, label } = parseOrThrow(Fields, fields);
    reply.code(201);
    return { piece: await ctx.pieces.create(req.user!.id, slot, label, file) };
  });

  app.delete('/api/pieces/:id', { preHandler: requireUser }, async (req) => {
    const { id } = parseOrThrow(IdParam, req.params);
    await ctx.pieces.remove(req.user!.id, id);
    return { ok: true };
  });

  // La imagen la ve cualquiera con sesión (va en la figura de su dueño en la partida). Una pieza no cambia nunca.
  app.get('/api/pieces/:file', { preHandler: requireUser, config: { rateLimit: { max: 1200, timeWindow: '1 minute' } } }, async (req, reply) => {
    const file = (req.params as { file?: string }).file ?? '';
    const { id } = parseOrThrow(IdParam, { id: file.replace(/\.png$/, '') });
    const owner = await ctx.pieces.owner(id);
    if (!owner) throw notFound('Pieza no encontrada');
    const path = ctx.pieces.filePath(owner, id);
    const st = await stat(path).catch(() => null);
    if (!st) throw notFound('Archivo no disponible');
    reply.header('Cache-Control', 'private, max-age=31536000, immutable');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.type('image/png');
    reply.header('Content-Length', st.size);
    return reply.send(createReadStream(path));
  });
}
