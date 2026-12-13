import { z } from 'zod';
import { cleanText } from './character.js';

/**
 * Configuración de sala del juego de acción (0.13). Base sin valores por defecto para poder parchear.
 * - arena: tamaño de la arena (multiplica el radio que sale del número de jugadores).
 * - muro: cuánto tarda en cerrarse el muro de fuego (o si no hay muro).
 * - disconnectPolicy: quien se desconecta sigue jugando con un bot o cae pasados `disconnectGraceMin` minutos.
 * - fill: qué se hace con los huecos al empezar (preguntar, rellenar con bots o nada). Desde la 0.14 cabe 1 solo.
 */
export const ARENA_SIZES = ['pequena', 'normal', 'grande'] as const;
export type ArenaSize = (typeof ARENA_SIZES)[number];
export const WALL_SPEEDS = ['rapido', 'normal', 'lento', 'sin'] as const;
export type WallSpeed = (typeof WALL_SPEEDS)[number];
export const DISCONNECT_POLICIES = ['bot', 'caer'] as const;
export type DisconnectPolicy = (typeof DISCONNECT_POLICIES)[number];
/** Huecos al empezar: el anfitrión decide en el momento, se rellenan siempre con bots o se juega con los que haya. */
export const FILL_POLICIES = ['preguntar', 'siempre', 'nunca'] as const;
export type FillPolicy = (typeof FILL_POLICIES)[number];

export const RoomConfigBaseSchema = z.object({
  maxParticipants: z.number().int().min(1).max(24),
  arena: z.enum(ARENA_SIZES),
  muro: z.enum(WALL_SPEEDS),
  botsWhoCanAdd: z.enum(['todos', 'anfitrion']),
  botsMaxTotal: z.number().int().min(0).max(23),
  botsMaxPerUser: z.number().int().min(1).max(23),
  humanPriority: z.boolean(),
  disconnectPolicy: z.enum(DISCONNECT_POLICIES),
  disconnectGraceMin: z.number().int().min(1).max(60),
  fill: z.enum(FILL_POLICIES),
  autoStart: z.boolean(),
  seed: z.string().transform(cleanText).pipe(z.string().max(32)),
});
export type RoomConfig = z.infer<typeof RoomConfigBaseSchema>;

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  maxParticipants: 12,
  arena: 'normal',
  muro: 'normal',
  botsWhoCanAdd: 'todos',
  botsMaxTotal: 11,
  botsMaxPerUser: 6,
  humanPriority: true,
  disconnectPolicy: 'bot',
  disconnectGraceMin: 3,
  fill: 'preguntar',
  autoStart: true,
  seed: '',
};

// En un cambio parcial no se rellena el valor por defecto: si no viene, se queda el que había.
export const RoomConfigPatchSchema = RoomConfigBaseSchema.partial();
export type RoomConfigPatch = z.infer<typeof RoomConfigPatchSchema>;

const ARENA_DESDE: Record<string, ArenaSize> = { pequeno: 'pequena', mediano: 'normal', grande: 'grande' };
const MURO_DESDE: Record<string, WallSpeed> = { desactivada: 'sin', lenta: 'lento', normal: 'normal', rapida: 'rapido' };

/** Lo que haya guardado una sala de antes de la 0.13, con los nombres nuevos (lo que no encaja, por defecto). */
function migrar(raw: Record<string, unknown>): Partial<RoomConfig> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(DEFAULT_ROOM_CONFIG)) if (k in raw) out[k] = raw[k];
  if (!('arena' in raw) && typeof raw.mapSize === 'string') out.arena = ARENA_DESDE[raw.mapSize];
  if (!('muro' in raw) && typeof raw.zone === 'string') out.muro = MURO_DESDE[raw.zone];
  if (raw.disconnectPolicy !== 'bot' && raw.disconnectPolicy !== 'caer') out.disconnectPolicy = raw.disconnectPolicy === 'eliminar' ? 'caer' : 'bot';
  for (const k of Object.keys(out) as (keyof RoomConfig)[]) if (!RoomConfigBaseSchema.shape[k].safeParse(out[k]).success) delete out[k];
  return out as Partial<RoomConfig>;
}

/** Aplica un parche sobre una configuración y valida el resultado completo (las salas antiguas se traducen). */
export function mergeRoomConfig(base: RoomConfig | Record<string, unknown>, patch: RoomConfigPatch | undefined): RoomConfig {
  return RoomConfigBaseSchema.parse({ ...DEFAULT_ROOM_CONFIG, ...migrar(base as Record<string, unknown>), ...(patch ?? {}) });
}

export const ARENA_LABEL: Record<ArenaSize, string> = { pequena: 'Pequeña', normal: 'Normal', grande: 'Grande' };
export const WALL_LABEL: Record<WallSpeed, string> = { rapido: 'Rápido', normal: 'Normal', lento: 'Lento', sin: 'Sin muro' };
export const FILL_LABEL: Record<FillPolicy, string> = { preguntar: 'Preguntar al empezar', siempre: 'Rellenar siempre con bots', nunca: 'Jugar con los que haya' };
export const DISCONNECT_LABEL: Record<DisconnectPolicy, string> = { bot: 'Un bot lleva su tributo', caer: 'Cae pasados unos minutos' };

export const RoomNameSchema = z.string().transform(cleanText).pipe(z.string().min(3, 'El nombre de la sala necesita al menos 3 caracteres').max(40));

export const CreateRoomSchema = z.object({
  name: RoomNameSchema,
  config: RoomConfigPatchSchema.optional(),
});

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const RoomCodeSchema = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`), 'Código de sala no válido'));

export type RoomStatus = 'lobby' | 'starting' | 'in_game' | 'paused' | 'finished' | 'closed';

export interface RoomPreviewDTO {
  id: string;
  code: string;
  name: string;
  status: RoomStatus;
  host: { userId: string; displayName: string };
  humans: number;
  bots: number;
  maxParticipants: number;
  createdAt: string;
  isMember: boolean;
}
