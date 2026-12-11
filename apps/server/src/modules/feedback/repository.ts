import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { aggregateFeedback, type AdminFeedbackDTO, type EpisodeCause, type EpisodeFeedback } from '@ceniza/shared';
import type { DB } from '../../db/client';
import { episodeFeedback, episodePlayers, episodes } from '../../db/schema';

/** Episodios que entran en los datos de la administración (los más recientes). */
const RECENT = 200;

/** Encuesta al terminar un episodio y datos de diversión para la administración. */
export class FeedbackRepository {
  constructor(private readonly db: DB) {}

  async save(episodeId: string, userId: string, f: EpisodeFeedback): Promise<void> {
    await this.db
      .insert(episodeFeedback)
      .values({ episodeId, userId, ...f })
      .onConflictDoUpdate({ target: [episodeFeedback.episodeId, episodeFeedback.userId], set: { ...f, createdAt: new Date() } });
  }

  async mine(episodeId: string, userId: string): Promise<EpisodeFeedback | null> {
    const [row] = await this.db
      .select({ favorite: episodeFeedback.favorite, bored: episodeFeedback.bored, understood: episodeFeedback.understood, duration: episodeFeedback.duration, again: episodeFeedback.again })
      .from(episodeFeedback)
      .where(and(eq(episodeFeedback.episodeId, episodeId), eq(episodeFeedback.userId, userId)));
    return row ?? null;
  }

  async aggregate(): Promise<AdminFeedbackDTO> {
    const answers = await this.db
      .select({ favorite: episodeFeedback.favorite, bored: episodeFeedback.bored, understood: episodeFeedback.understood, duration: episodeFeedback.duration, again: episodeFeedback.again, createdAt: episodeFeedback.createdAt })
      .from(episodeFeedback)
      .orderBy(desc(episodeFeedback.createdAt))
      .limit(1000);
    const recent = await this.db
      .select({
        durationMs: episodes.durationMs,
        kills: sql<number>`coalesce(sum(${episodePlayers.kills}), 0)::int`,
        causes: sql<(EpisodeCause | null)[]>`coalesce(array_agg(${episodePlayers.cause}), '{}')`,
      })
      .from(episodes)
      .leftJoin(episodePlayers, eq(episodePlayers.episodeId, episodes.id))
      .groupBy(episodes.id)
      .orderBy(desc(episodes.endedAt))
      .limit(RECENT);
    // Repetición: jugadores humanos con algún episodio y cuántos tienen más de uno.
    const [rep] = await this.db
      .select({
        players: sql<number>`count(*)::int`,
        repeaters: sql<number>`(count(*) filter (where n > 1))::int`,
      })
      .from(
        this.db
          .select({ userId: episodePlayers.userId, n: sql<number>`count(*)::int`.as('n') })
          .from(episodePlayers)
          .where(isNotNull(episodePlayers.userId))
          .groupBy(episodePlayers.userId)
          .as('per_user'),
      );
    return aggregateFeedback(
      answers.map(({ createdAt, ...a }: (typeof answers)[number]) => ({ ...a, at: createdAt.toISOString() })),
      recent,
      { players: rep?.players ?? 0, repeaters: rep?.repeaters ?? 0 },
    );
  }
}
