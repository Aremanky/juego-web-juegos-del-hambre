import { existsSync, mkdirSync } from 'node:fs';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context';
import { SESSION_COOKIE } from '../auth/routes';

/**
 * Modelos de la GPU de los jugadores (GDD §17): `MODELS_DIR` servido en `/models/`. Los baja la instalación
 * (`npm run models`). Solo para usuarios con sesión (son unos gigas: que no los descargue cualquiera). El navegador los
 * guarda en su caché; `manifest.json` siempre se revalida, porque dice qué hay instalado.
 */
export async function registerModelRoutes(app: FastifyInstance, ctx: AppContext) {
  const dir = ctx.config.modelsDir;
  // Se crea la carpeta si no está: así lo que se baje después (npm run models) se sirve sin reiniciar.
  try {
    mkdirSync(dir, { recursive: true });
  } catch {
    // Sin permiso: se responde que no están instalados.
  }
  await app.register(async (scope) => {
    scope.addHook('onRequest', async (req, reply) => {
      const token = req.cookies[SESSION_COOKIE];
      const res = token ? await ctx.auth.resolve(token) : null;
      if (!res) return reply.code(401).header('Cache-Control', 'no-store').send({ error: { code: 'unauthorized', message: 'Inicia sesión para usar los modelos' } });
    });
    if (!existsSync(dir)) {
      scope.get('/models/*', async (_req, reply) =>
        reply.code(404).header('Cache-Control', 'no-cache').send({ error: { code: 'not_found', message: 'Los modelos no están instalados en el servidor (npm run models)' } }),
      );
      return;
    }
    await scope.register(fastifyStatic, {
      root: dir,
      prefix: '/models/',
      decorateReply: false,
      index: false,
      list: false,
      setHeaders: (res, path) => {
        res.header('Cache-Control', path.endsWith('manifest.json') ? 'private, no-cache' : 'private, max-age=604800');
        res.header('X-Content-Type-Options', 'nosniff');
        if (path.endsWith('.onnx')) res.header('Content-Type', 'application/octet-stream');
        if (path.endsWith('.wasm')) res.header('Content-Type', 'application/wasm');
        if (path.endsWith('.mjs') || path.endsWith('.js')) res.header('Content-Type', 'text/javascript; charset=utf-8');
      },
    });
  });
}
