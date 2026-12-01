import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { aggregateFeedback, type AdminFeedbackDTO, type MatchFeedback } from '@ceniza/shared';
import type { DB } from '../../db/client';
import { matchFeedback, matchParticipants, matches } from '../../db/schema';

/** Partidas terminadas que entran en el agregado (las más recientes). */
const RECENT = 100;

/** Encuesta al terminar una partida y métricas de diversión (0.9.3). */
export class FeedbackRepository {
  constructor(private readonly db: DB) {}

  /** Solo responde quien jugó la partida (humano) y cuando ya ha terminado. */
  async canAnswer(matchId: string, userId: string): Promise<'ok' | 'no-jugo' | 'sin-terminar'> {
    const [row] = await this.db
      .select({ status: matches.status, n: sql<number>`count(${matchParticipants.userId})::int` })
      .from(matches)
      .leftJoin(matchParticipants, and(eq(matchParticipants.matchId, matches.id), eq(matchParticipants.userId, userId)))
      .where(eq(matches.id, matchId))
      .groupBy(matches.status);
    if (!row || !row.n) return 'no-jugo';
    return row.status === 'terminada' ? 'ok' : 'sin-terminar';
  }

  async save(matchId: string, userId: string, f: MatchFeedback): Promise<void> {
    await this.db
      .insert(matchFeedback)
      .values({ matchId, userId, ...f })
      .onConflictDoUpdate({ target: [matchFeedback.matchId, matchFeedback.userId], set: { ...f, createdAt: new Date() } });
  }

  async mine(matchId: string, userId: string): Promise<MatchFeedback | null> {
    const [row] = await this.db
      .select({ favorite: matchFeedback.favorite, bored: matchFeedback.bored, understood: matchFeedback.understood, decisions: matchFeedback.decisions, again: matchFeedback.again })
      .from(matchFeedback)
      .where(and(eq(matchFeedback.matchId, matchId), eq(matchFeedback.userId, userId)));
    return row ?? null;
  }

  async aggregate(): Promise<AdminFeedbackDTO> {
    const answers = await this.db
      .select({ favorite: matchFeedback.favorite, bored: matchFeedback.bored, understood: matchFeedback.understood, decisions: matchFeedback.decisions, again: matchFeedback.again, createdAt: matchFeedback.createdAt })
      .from(matchFeedback)
      .orderBy(desc(matchFeedback.createdAt))
      .limit(1000);
    const recent = await this.db
      .select({ summary: matches.summary })
      .from(matches)
      .where(and(eq(matches.status, 'terminada'), isNotNull(matches.summary)))
      .orderBy(desc(matches.endedAt))
      .limit(RECENT);
    // Repetición: jugadores humanos con alguna partida terminada y cuántos tienen más de una.
    const [rep] = await this.db
      .select({
        players: sql<number>`count(*)::int`,
        repeaters: sql<number>`(count(*) filter (where n > 1))::int`,
      })
      .from(
        this.db
          .select({ userId: matchParticipants.userId, n: sql<number>`count(*)::int`.as('n') })
          .from(matchParticipants)
          .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
          .where(and(isNotNull(matchParticipants.userId), eq(matches.status, 'terminada')))
          .groupBy(matchParticipants.userId)
          .as('per_user'),
      );
    return aggregateFeedback(
      answers.map(({ createdAt, ...a }) => ({ ...a, at: createdAt.toISOString() })),
      recent.flatMap((r) => (r.summary ? [r.summary] : [])),
      { players: rep?.players ?? 0, repeaters: rep?.repeaters ?? 0 },
    );
  }
}
