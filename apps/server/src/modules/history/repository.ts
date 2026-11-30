import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { relationsFrom, type AchievementOwnedDTO, type CareerRelationDTO, type HistoryDTO, type HistoryMatchDTO, type HistoryRecordDTO, type HistoryTotalsDTO, type SummaryForHistory } from '@ceniza/shared';
import type { DB } from '../../db/client';
import { matchParticipants, matches, rooms, userAchievements, users } from '../../db/schema';

export const HISTORY_PAGE = 20;
/** Partidas que se leen para el historial de relaciones (las más recientes). */
const RELATION_MATCHES = 200;
const RECORD_KEYS = ['kills', 'dealt', 'survivedMs', 'favor'] as const;

/** Historial de un usuario (GDD §14): totales, récords, partidas, relaciones y logros. */
export class HistoryRepository {
  constructor(private readonly db: DB) {}

  private mine(userId: string) {
    return and(eq(matchParticipants.userId, userId), eq(matches.status, 'terminada'));
  }

  async totals(userId: string): Promise<HistoryTotalsDTO> {
    const n = (k: string) => sql<number>`coalesce(sum((${matchParticipants.stats}->>${sql.raw(`'${k}'`)})::int), 0)::int`;
    const [row] = await this.db
      .select({
        matches: sql<number>`count(*)::int`,
        wins: sql<number>`(count(*) filter (where ${matchParticipants.place} = 1))::int`,
        top3: sql<number>`(count(*) filter (where ${matchParticipants.place} <= 3))::int`,
        kills: n('kills'),
        betrayals: n('betrayals'),
        avgSurvivedMs: sql<number>`coalesce(avg((${matchParticipants.stats}->>'survivedMs')::int), 0)::int`,
        dealt: n('dealt'),
        crafted: n('crafted'),
        distance: n('distance'),
      })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .where(this.mine(userId));
    return row ?? { matches: 0, wins: 0, top3: 0, kills: 0, betrayals: 0, avgSurvivedMs: 0, dealt: 0, crafted: 0, distance: 0 };
  }

  async records(userId: string): Promise<HistoryDTO['records']> {
    const out = {} as HistoryDTO['records'];
    for (const k of RECORD_KEYS) {
      const v = sql<number>`((${matchParticipants.stats}->>${sql.raw(`'${k}'`)})::int)`;
      const [row] = await this.db
        .select({ value: v, matchId: matchParticipants.matchId, at: matches.endedAt })
        .from(matchParticipants)
        .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
        .where(and(this.mine(userId), isNotNull(matchParticipants.stats)))
        .orderBy(desc(v), asc(matches.endedAt))
        .limit(1);
      out[k] = row && row.value > 0 ? ({ value: row.value, matchId: row.matchId, at: (row.at ?? new Date()).toISOString() } satisfies HistoryRecordDTO) : null;
    }
    return out;
  }

  async matches(userId: string, offset = 0): Promise<HistoryMatchDTO[]> {
    const rows = await this.db
      .select({
        matchId: matches.id,
        endedAt: matches.endedAt,
        roomName: rooms.name,
        characterName: sql<string>`${matchParticipants.character}->>'name'`,
        place: matchParticipants.place,
        cause: matchParticipants.cause,
        of: sql<number>`(select count(*)::int from match_participants x where x.match_id = ${matches.id})`,
        kills: sql<number>`coalesce((${matchParticipants.stats}->>'kills')::int, 0)`,
        survivedMs: sql<number>`coalesce((${matchParticipants.stats}->>'survivedMs')::int, ${matchParticipants.eliminatedAtMs}, 0)`,
        winnerName: sql<string | null>`(select x.character->>'name' from match_participants x where x.match_id = ${matches.id} and x.participant_id = ${matches.winnerParticipantId})`,
      })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .innerJoin(rooms, eq(rooms.id, matches.roomId))
      .where(this.mine(userId))
      .orderBy(sql`${matches.endedAt} desc nulls last`)
      .limit(HISTORY_PAGE)
      .offset(offset);
    return rows.map((r: Omit<HistoryMatchDTO, 'endedAt'> & { endedAt: Date | null }) => ({ ...r, endedAt: (r.endedAt ?? new Date(0)).toISOString() }));
  }

  /** Relaciones con otros usuarios, sacadas de los resúmenes (sin cronología) de las últimas partidas. */
  async relations(userId: string): Promise<CareerRelationDTO[]> {
    const rows = await this.db
      .select({ summary: sql<SummaryForHistory | null>`${matches.summary} - 'timeline' - 'highlights'`, endedAt: matches.endedAt })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .where(and(this.mine(userId), isNotNull(matches.summary)))
      .orderBy(sql`${matches.endedAt} desc nulls last`)
      .limit(RELATION_MATCHES);
    const items = (rows as { summary: SummaryForHistory | null; endedAt: Date | null }[]).filter((r) => r.summary).map((r) => ({ ...r.summary!, endedAt: (r.endedAt ?? new Date(0)).toISOString() }));
    const rel = relationsFrom(userId, items);
    // El nombre de cada usuario, el de ahora (no el del personaje de aquella partida).
    const ids = rel.map((r) => r.userId).filter((x): x is string => !!x);
    if (ids.length) {
      const found = (await this.db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, ids))) as { id: string; name: string }[];
      const names = new Map(found.map((u) => [u.id, u.name] as const));
      for (const r of rel) if (r.userId && names.has(r.userId)) r.name = names.get(r.userId)!;
    }
    return rel;
  }

  async achievements(userId: string): Promise<AchievementOwnedDTO[]> {
    const rows = await this.db
      .select({ key: userAchievements.key, at: userAchievements.createdAt, matchId: userAchievements.matchId })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId))
      .orderBy(asc(userAchievements.createdAt));
    return rows.map((r: { key: string; at: Date; matchId: string | null }) => ({ key: r.key, at: r.at.toISOString(), matchId: r.matchId }));
  }

  async history(userId: string, offset = 0): Promise<HistoryDTO> {
    const [totals, records, list, relations, achievements] = await Promise.all([this.totals(userId), this.records(userId), this.matches(userId, offset), this.relations(userId), this.achievements(userId)]);
    return { totals, records, matches: list, relations, achievements };
  }
}
