import { and, asc, desc, eq, sql } from 'drizzle-orm';
import {
  careerAchievements,
  episodeAchievements,
  type EpisodeCardDTO,
  type EpisodeCause,
  type EpisodeStatsDTO,
  type EpisodeSummaryDTO,
} from '@ceniza/shared';
import type { DB } from '../../db/client';
import { episodePlayers, episodes, roomParticipants, rooms, userAchievements } from '../../db/schema';

export interface EpisodePlayerInput {
  idx: number;
  participantId: string;
  kind: 'human' | 'bot';
  userId: string | null;
  card: EpisodeCardDTO;
  place: number;
  kills: number;
  cause: EpisodeCause | null;
  /** Índice de quien se llevó la baja, o null. */
  killerIdx: number | null;
  survivedMs: number;
  stats: EpisodeStatsDTO;
}

export interface EpisodeInput {
  roomId: string;
  number: number;
  seed: number;
  startedAt: Date;
  durationMs: number;
  winnerName: string | null;
  players: EpisodePlayerInput[];
}

/** Partidas que se miran para la racha de victorias (las más recientes). */
const STREAK_WINDOW = 50;

/** Episodios terminados del juego de acción: se guardan al acabar y dan los logros. */
export class EpisodeRepository {
  constructor(private readonly db: DB) {}

  /** Guarda el episodio y reparte los logros; devuelve su id y los logros nuevos de cada usuario. */
  async save(e: EpisodeInput): Promise<{ id: string; achievements: Map<string, string[]> }> {
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(episodes)
        .values({ roomId: e.roomId, number: e.number, seed: e.seed, startedAt: e.startedAt, durationMs: e.durationMs, players: e.players.length, winnerName: e.winnerName })
        .returning({ id: episodes.id });
      if (e.players.length) await tx.insert(episodePlayers).values(e.players.map((p) => ({ episodeId: row!.id, ...p })));
      return row!.id;
    });
    const achievements = new Map<string, string[]>();
    for (const p of e.players) {
      if (p.kind !== 'human' || !p.userId) continue;
      const keys = [...episodeAchievements(p, e.players.length), ...careerAchievements(await this.career(p.userId))];
      if (!keys.length) continue;
      // Cada usuario gana cada logro una vez: solo vuelven los que se estrenan ahora.
      const won = await this.db
        .insert(userAchievements)
        .values(keys.map((key) => ({ userId: p.userId!, key, episodeId: id })))
        .onConflictDoNothing()
        .returning({ key: userAchievements.key });
      if (won.length) achievements.set(p.userId, won.map((w: { key: string }) => w.key));
    }
    return { id, achievements };
  }

  /** Totales de carrera con el último episodio ya contado: episodios, victorias y racha actual. */
  async career(userId: string): Promise<{ episodes: number; wins: number; streak: number }> {
    const won = sql<boolean>`${episodePlayers.place} = 1 and ${episodes.players} > 1`;
    const [t] = await this.db
      .select({ n: sql<number>`count(*)::int`, wins: sql<number>`(count(*) filter (where ${won}))::int` })
      .from(episodePlayers)
      .innerJoin(episodes, eq(episodes.id, episodePlayers.episodeId))
      .where(eq(episodePlayers.userId, userId));
    const recent = await this.db
      .select({ won })
      .from(episodePlayers)
      .innerJoin(episodes, eq(episodes.id, episodePlayers.episodeId))
      .where(eq(episodePlayers.userId, userId))
      .orderBy(desc(episodes.endedAt))
      .limit(STREAK_WINDOW);
    let streak = 0;
    for (const r of recent as { won: boolean }[]) {
      if (!r.won) break;
      streak++;
    }
    return { episodes: t?.n ?? 0, wins: t?.wins ?? 0, streak };
  }

  /** Resumen de un episodio para su página: clasificación, bajas, cómo cayó cada uno y logros. */
  async summary(id: string): Promise<EpisodeSummaryDTO | null> {
    const [ep] = await this.db
      .select({ id: episodes.id, number: episodes.number, endedAt: episodes.endedAt, durationMs: episodes.durationMs, winnerName: episodes.winnerName, roomName: rooms.name, roomCode: rooms.code })
      .from(episodes)
      .innerJoin(rooms, eq(rooms.id, episodes.roomId))
      .where(eq(episodes.id, id));
    if (!ep) return null;
    const ps = await this.db.select().from(episodePlayers).where(eq(episodePlayers.episodeId, id)).orderBy(asc(episodePlayers.place));
    const byIdx = new Map(ps.map((p: typeof episodePlayers.$inferSelect) => [p.idx, p]));
    const won = await this.db.select({ userId: userAchievements.userId, key: userAchievements.key }).from(userAchievements).where(eq(userAchievements.episodeId, id));
    const achievements: Record<string, string[]> = {};
    for (const a of won as { userId: string; key: string }[]) (achievements[a.userId] ??= []).push(a.key);
    return {
      id: ep.id,
      roomName: ep.roomName,
      roomCode: ep.roomCode,
      number: ep.number,
      endedAt: ep.endedAt.toISOString(),
      durationMs: ep.durationMs,
      winnerName: ep.winnerName,
      players: ps.map((p: typeof episodePlayers.$inferSelect) => ({
        ...p.card,
        participantId: p.participantId,
        kind: p.kind,
        userId: p.userId,
        place: p.place,
        kills: p.kills,
        cause: p.cause,
        killerName: p.killerIdx != null ? (byIdx.get(p.killerIdx)?.card.name ?? null) : null,
        survivedMs: p.survivedMs,
        stats: p.stats,
      })),
      achievements,
    };
  }

  /** Quien ha estado en la sala del episodio (jugando o mirando) puede ver su resumen. */
  async canView(id: string, userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(episodes)
      .innerJoin(roomParticipants, and(eq(roomParticipants.roomId, episodes.roomId), eq(roomParticipants.userId, userId)))
      .where(eq(episodes.id, id));
    return (row?.n ?? 0) > 0;
  }

  /** Jugó el episodio (para la encuesta). */
  async played(id: string, userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(episodePlayers)
      .where(and(eq(episodePlayers.episodeId, id), eq(episodePlayers.userId, userId)));
    return (row?.n ?? 0) > 0;
  }
}
