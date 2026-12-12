import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

// En desarrollo se lee el .env de la raíz del repo; en producción systemd inyecta EnvironmentFile.
for (const p of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
  if (existsSync(p)) {
    process.loadEnvFile(p);
    break;
  }
}

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().default('postgres://ceniza:ceniza@127.0.0.1:5432/ceniza'),
  APP_NAME: z.string().default('Los Juegos de la Ceniza'),
  PUBLIC_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  TRUST_PROXY: z.string().default('loopback'),
  UPLOAD_DIR: z.string().default('./var/uploads'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(50).default(12),
  MAX_PHOTOS_PER_USER: z.coerce.number().int().min(1).max(500).default(40),
  MAX_TEMPLATES_PER_USER: z.coerce.number().int().min(1).max(500).default(30),
  MODELS_DIR: z.string().default('./var/models'),
  REGISTRATION_CODE: z.string().optional(),
  ADMIN_USERNAMES: z.string().default(''),
  SERVE_STATIC: bool.default(false),
  STATIC_DIR: z.string().default('../web/dist'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  EXTRA_ALLOWED_ORIGINS: z.string().default(''),
  // Cuenta atrás de la sala cuando todos están preparados (ms). Se acorta en las pruebas.
  MATCH_LOBBY_COUNTDOWN_MS: z.coerce.number().int().min(0).max(60_000).default(5000),
  // Juego de acción: cuenta atrás en las plataformas y espera hasta la revancha (solo para pruebas).
  ACCION_PLATAFORMAS_MS: z.coerce.number().int().min(200).optional(),
  ACCION_REVANCHA_MS: z.coerce.number().int().min(500).optional(),
  /** Multiplica los tiempos de la Cosecha y la Entrevista (las pruebas los acortan). */
  CEREMONIA_ESCALA: z.coerce.number().min(0.001).max(10).default(1),
  /** Duración de la galería de tiro (las pruebas la acortan). */
  PATIO_GALERIA_MS: z.coerce.number().int().min(1000).optional(),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Configuración no válida:', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  process.exit(1);
}
const env = parsed.data;

function parseTrustProxy(v: string): boolean | string | number {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return v; // 'loopback', '127.0.0.1', CIDR…
}

export const config = {
  ...env,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  uploadDir: resolve(env.UPLOAD_DIR),
  modelsDir: resolve(env.MODELS_DIR),
  staticDir: resolve(env.STATIC_DIR),
  maxUploadBytes: Math.round(env.MAX_UPLOAD_MB * 1024 * 1024),
  trustProxy: parseTrustProxy(env.TRUST_PROXY),
  registrationCode: env.REGISTRATION_CODE?.trim() || null,
  adminUsernames: new Set(env.ADMIN_USERNAMES.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)),
  extraOrigins: new Set(env.EXTRA_ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)),
  sessionTtlMs: env.SESSION_TTL_DAYS * 24 * 3600 * 1000,
  matchTimings: <{ lobbyCountdownMs: number; plataformasMs?: number; revanchaMs?: number; ceremoniaEscala?: number; galeriaMs?: number; fillQuestionMs?: number }>{
    galeriaMs: env.PATIO_GALERIA_MS,
    lobbyCountdownMs: env.MATCH_LOBBY_COUNTDOWN_MS,
    ceremoniaEscala: env.CEREMONIA_ESCALA,
    plataformasMs: env.ACCION_PLATAFORMAS_MS,
    revanchaMs: env.ACCION_REVANCHA_MS,
  },
};
export type AppConfig = typeof config;
