import { sql } from 'drizzle-orm';
import { bigint, bigserial, boolean, index, integer, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AgainKey, BoredKey, BotSettings, Character, Crop, DurationKey, EpisodeCardDTO, EpisodeCause, EpisodeStatsDTO, MatchSummaryDTO, ResultStatsDTO, RoomConfig, UnderstoodKey } from '@ceniza/shared';
import type { WorldJSON } from '@ceniza/engine';

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    username: text('username').notNull(),
    usernameLower: text('username_lower').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').$type<'user' | 'admin'>().notNull().default('user'),
    defaultPhotoId: uuid('default_photo_id').references((): AnyPgColumn => photos.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().defaultNow(),
    lastLoginAt: ts('last_login_at'),
    disabledAt: ts('disabled_at'),
  },
  (t) => [uniqueIndex('users_username_lower_uq').on(t.usernameLower)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(), // sha256(token) en hex: el token en claro nunca se guarda
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
    expiresAt: ts('expires_at').notNull(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
    userAgent: text('user_agent'),
    ip: text('ip'),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
);

export const photos = pgTable(
  'photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    label: text('label').notNull().default(''),
    tags: jsonb('tags').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    bytes: integer('bytes').notNull(),
    crop: jsonb('crop').$type<Crop>().notNull(),
    version: integer('version').notNull().default(1),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('photos_user_idx').on(t.userId)],
);

export const characterTemplates = pgTable(
  'character_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    data: jsonb('data').$type<Character>().notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    lastUsedAt: ts('last_used_at'),
  },
  (t) => [index('templates_user_idx').on(t.userId)],
);

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    hostUserId: uuid('host_user_id')
      .notNull()
      .references(() => users.id),
    status: text('status').$type<'lobby' | 'starting' | 'in_game' | 'paused' | 'finished' | 'closed'>().notNull().default('lobby'),
    config: jsonb('config').$type<RoomConfig>().notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    startedAt: ts('started_at'),
    finishedAt: ts('finished_at'),
  },
  (t) => [uniqueIndex('rooms_code_uq').on(t.code), index('rooms_status_idx').on(t.status)],
);

export const roomParticipants = pgTable(
  'room_participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'human' | 'bot'>().notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    addedByUserId: uuid('added_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    character: jsonb('character').$type<Character | null>(),
    bot: jsonb('bot').$type<BotSettings | null>(),
    slotDistrict: smallint('slot_district'),
    slotGender: text('slot_gender').$type<'M' | 'F' | null>(),
    ready: boolean('ready').notNull().default(false),
    status: text('status').$type<'active' | 'left' | 'kicked'>().notNull().default('active'),
    lastEditedBy: text('last_edited_by'),
    joinedAt: ts('joined_at').notNull().defaultNow(),
    leftAt: ts('left_at'),
  },
  (t) => [
    index('rp_room_idx').on(t.roomId),
    index('rp_user_idx').on(t.userId),
    // Defensa en profundidad: además del control en memoria, la BD impide plazas duplicadas.
    uniqueIndex('rp_slot_uq').on(t.roomId, t.slotDistrict, t.slotGender).where(sql`status = 'active' and slot_district is not null`),
    uniqueIndex('rp_human_uq').on(t.roomId, t.userId).where(sql`kind = 'human' and status = 'active'`),
  ],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    channel: text('channel').$type<'global' | 'room'>().notNull(),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    system: boolean('system').notNull().default(false),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('chat_channel_room_idx').on(t.channel, t.roomId, t.id)],
);

// ─────────────────────────── partidas (fase 4) ───────────────────────────
export const matches = pgTable(
  'matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    seed: text('seed').notNull(),
    status: text('status').$type<'presentacion' | 'cuenta_atras' | 'en_curso' | 'terminada'>().notNull(),
    config: jsonb('config').$type<RoomConfig>().notNull(),
    /** Instantánea completa del mundo (PRNG incluido) para recuperar la partida tras un reinicio. */
    snapshot: jsonb('snapshot').$type<WorldJSON>().notNull(),
    snapshotAt: ts('snapshot_at').notNull().defaultNow(),
    startedAt: ts('started_at').notNull().defaultNow(),
    endedAt: ts('ended_at'),
    winnerParticipantId: uuid('winner_participant_id'),
    /** Fase 10: resumen para la pantalla final, la página de la partida y el historial. */
    summary: jsonb('summary').$type<MatchSummaryDTO>(),
  },
  (t) => [
    index('matches_room_idx').on(t.roomId),
    // Una sola partida viva por sala.
    uniqueIndex('matches_active_uq').on(t.roomId).where(sql`status <> 'terminada'`),
  ],
);

export const matchParticipants = pgTable(
  'match_participants',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    participantId: uuid('participant_id')
      .notNull()
      .references(() => roomParticipants.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'human' | 'bot'>().notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    character: jsonb('character').$type<Character>().notNull(),
    district: smallint('district').notNull(),
    gender: text('gender').$type<'M' | 'F'>().notNull(),
    place: smallint('place'),
    cause: text('cause').$type<'abandono' | 'desconexion' | 'combate' | 'sed' | 'hambre' | 'heridas' | 'zona' | 'evento' | 'trampa' | 'explosivo' | null>(),
    eliminatedAtMs: integer('eliminated_at_ms'),
    /** Fase 10: estadísticas de la partida, para sumar el historial con SQL. */
    stats: jsonb('stats').$type<ResultStatsDTO & { survivedMs: number }>(),
  },
  (t) => [uniqueIndex('mp_pk').on(t.matchId, t.participantId), index('mp_user_idx').on(t.userId)],
);

export const matchEvents = pgTable(
  'match_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    tick: integer('tick').notNull(),
    t: integer('t').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('me_match_idx').on(t.matchId, t.id)],
);

// ─────────────────────────── episodios del juego de acción (0.13) ───────────────────────────
/** Un episodio terminado: la partida en sí vive en memoria; aquí queda su resultado. */
export const episodes = pgTable(
  'episodes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    /** Número de episodio dentro de la tanda de la sala. */
    number: integer('number').notNull(),
    seed: bigint('seed', { mode: 'number' }).notNull(),
    startedAt: ts('started_at').notNull(),
    endedAt: ts('ended_at').notNull().defaultNow(),
    durationMs: integer('duration_ms').notNull(),
    players: smallint('players').notNull(),
    winnerName: text('winner_name'),
  },
  (t) => [index('episodes_room_idx').on(t.roomId), index('episodes_ended_idx').on(t.endedAt)],
);

/** Resultado de cada participante en un episodio (también los bots, para el resumen). */
export const episodePlayers = pgTable(
  'episode_players',
  {
    episodeId: uuid('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    /** Índice del jugador en el motor (para saber quién tiró a quién). */
    idx: smallint('idx').notNull(),
    /** Participante de la sala (sin clave ajena: los bots que se quitan desaparecen de la sala, no del historial). */
    participantId: uuid('participant_id').notNull(),
    kind: text('kind').$type<'human' | 'bot'>().notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    card: jsonb('card').$type<EpisodeCardDTO>().notNull(),
    place: smallint('place').notNull(),
    kills: smallint('kills').notNull(),
    cause: text('cause').$type<EpisodeCause | null>(),
    killerIdx: smallint('killer_idx'),
    survivedMs: integer('survived_ms').notNull(),
    stats: jsonb('stats').$type<EpisodeStatsDTO>().notNull(),
  },
  (t) => [uniqueIndex('episode_players_pk').on(t.episodeId, t.idx), index('episode_players_user_idx').on(t.userId)],
);

/** Encuesta de cinco preguntas al terminar un episodio (una respuesta por episodio y usuario). */
export const episodeFeedback = pgTable(
  'episode_feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    episodeId: uuid('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    favorite: text('favorite').notNull().default(''),
    bored: text('bored').$type<BoredKey>().notNull(),
    understood: text('understood').$type<UnderstoodKey>().notNull(),
    duration: text('duration').$type<DurationKey>().notNull(),
    again: text('again').$type<AgainKey>().notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('episode_feedback_uq').on(t.episodeId, t.userId)],
);

/** Logros de cada usuario (uno de cada, el de la primera vez). */
export const userAchievements = pgTable(
  'user_achievements',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    matchId: uuid('match_id').references(() => matches.id, { onDelete: 'set null' }),
    episodeId: uuid('episode_id').references(() => episodes.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('ua_pk').on(t.userId, t.key)],
);

/** 0.9.1: piezas generadas con la GPU del jugador (marcas y emblemas). El PNG va en UPLOAD_DIR/pieces. */
export const generatedPieces = pgTable(
  'generated_pieces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    slot: text('slot').notNull(),
    label: text('label').notNull().default(''),
    bytes: integer('bytes').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('pieces_user_idx').on(t.userId)],
);

/** 0.9.3: encuesta de cinco preguntas al terminar una partida (una respuesta por partida y usuario). */
export const matchFeedback = pgTable(
  'match_feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    favorite: text('favorite').notNull().default(''),
    bored: text('bored').$type<BoredKey>().notNull(),
    understood: text('understood').$type<UnderstoodKey>().notNull(),
    decisions: smallint('decisions').notNull(),
    again: text('again').$type<AgainKey>().notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('feedback_match_user_uq').on(t.matchId, t.userId)],
);
