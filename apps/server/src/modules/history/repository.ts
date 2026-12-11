import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AchievementOwnedDTO, HistoryDTO, HistoryEpisodeDTO, HistoryRecordDTO, HistoryTotalsDTO, RivalDTO } from '@ceniza/shared';
import type { DB } from '../../db/client';
import { episodePlayers, episodes, rooms, userAchievements, users } from '../../db/schema';

export const HISTORY_PAGE = 20;
/** Episodios que se leen para los rivales y la mejor racha (los más recientes). */
const RECENT = 500;

/** Historial de un usuario en el juego de acción: totales, récords, episodios, rivales y logros. */
export class HistoryRepository {
  constructor(private readonly db: DB) {}

  async totals(userId: string): Promise<Omit<HistoryTotalsDTO, 'bestStreak'>> {
    const by = (c: string) => sql<number>`coalesce(sum(coalesce((${episodePlayers.stats}->'killsBy'->>${sql.raw(`'${c}'`)})::int, 0)), 0)::int`;
    const [row] = await this.db
      .select({
        episodes: sql<number>`count(*)::int`,
        wins: sql<number>`(count(*) filter (where ${episodePlayers.place} = 1 and ${episodes.players} > 1))::int`,
        top3: sql<number>`(count(*) filter (where ${episodePlayers.place} <= 3))::int`,
        kills: sql<number>`coalesce(sum(${episodePlayers.kills}), 0)::int`,
        abyss: by('abismo'),
        waterfall: by('cascada'),
        avgSurvivedMs: sql<number>`coalesce(avg(${episodePlayers.survivedMs}), 0)::int`,
      })
      .from(episodePlayers)
      .innerJoin(episodes, eq(episodes.id, episodePlayers.episodeId))
      .where(eq(episodePlayers.userId, userId));
    if (!row) return { episodes: 0, wins: 0, top3: 0, kills: 0, abyssKills: 0, avgSurvivedMs: 0 };
    const { abyss, waterfall, ...t } = row;
    return { ...t, abyssKills: abyss + waterfall };
  }

  async record(userId: string, col: 'kills' | 'survivedMs'): Promise<HistoryRecordDTO | null> {
    const c = col === 'kills' ? episodePlayers.kills : episodePlayers.survivedMs;
    const [row] = await this.db
      .select({ value: c, episodeId: episodes.id, at: episodes.endedAt })
      .from(episodePlayers)
      .innerJoin(episodes, eq(episodes.id, episodePlayers.episodeId))
      .where(and(eq(episodePlayers.userId, userId), sql`${c} > 0`))
      .orderBy(desc(c), asc(episodes.endedAt))
      .limit(1);
    return row ? { value: row.value, episodeId: row.episodeId, at: row.at.toISOString() } : null;
  }

  async episodes(userId: string, offset = 0): Promise<{ items: HistoryEpisodeDTO[]; more: boolean }> {
    const killer = alias(episodePlayers, 'killer');
    const rows = await this.db
      .select({
        episodeId: episodes.id,
        endedAt: episodes.endedAt,
        roomName: rooms.name,
        number: episodes.number,
        card: episodePlayers.card,
        place: episodePlayers.place,
        of: episodes.players,
        kills: episodePlayers.kills,
        survivedMs: episodePlayers.survivedMs,
        durationMs: episodes.durationMs,
        winnerName: episodes.winnerName,
        cause: episodePlayers.cause,
        killerCard: killer.card,
      })
      .from(episodePlayers)
      .innerJoin(episodes, eq(episodes.id, episodePlayers.episodeId))
      .innerJoin(rooms, eq(rooms.id, episodes.roomId))
      .leftJoin(killer, and(eq(killer.episodeId, episodePlayers.episodeId), eq(killer.idx, episodePlayers.killerIdx)))
      .where(eq(episodePlayers.userId, userId))
      .orderBy(desc(episodes.endedAt))
      .limit(HISTORY_PAGE + 1)
      .offset(offset);
    const items = rows.slice(0, HISTORY_PAGE).map(({ card, killerCard, endedAt, ...r }: (typeof rows)[number]) => ({
      ...r,
      endedAt: endedAt.toISOString(),
      characterName: card.name,
      killerName: killerCard?.name ?? null,
    }));
    return { items, more: rows.length > HISTORY_PAGE };
  }

  /**
   * Rivales y mejor racha, de los episodios recientes: quién te ha tirado y a quién has tirado tú.
   * Los bots van juntos (cambian de nombre en cada sala).
   */
  async rivalsAndStreak(userId: string): Promise<{ rivals: RivalDTO[]; bestStreak: number }> {
    const mine = await this.db
      .select({ episodeId: episodePlayers.episodeId, idx: episodePlayers.idx, place: episodePlayers.place, killerIdx: episodePlayers.killerIdx, players: episodes.players, endedAt: episodes.endedAt })
      .from(episodePlayers)
      .innerJoin(episodes, eq(episodes.id, episodePlayers.episodeId))
      .where(eq(episodePlayers.userId, userId))
      .orderBy(desc(episodes.endedAt))
      .limit(RECENT);
    let bestStreak = 0;
    let run = 0;
    for (const m of [...mine].reverse()) {
      run = m.place === 1 && m.players > 1 ? run + 1 : 0;
      bestStreak = Math.max(bestStreak, run);
    }
    if (!mine.length) return { rivals: [], bestStreak };
    const ids = mine.map((m: (typeof mine)[number]) => m.episodeId);
    const others = await this.db
      .select({ episodeId: episodePlayers.episodeId, idx: episodePlayers.idx, userId: episodePlayers.userId, kind: episodePlayers.kind, card: episodePlayers.card, killerIdx: episodePlayers.killerIdx, displayName: users.displayName })
      .from(episodePlayers)
      .leftJoin(users, eq(users.id, episodePlayers.userId))
      .where(and(inArray(episodePlayers.episodeId, ids), sql`${episodePlayers.userId} is distinct from ${userId}`));
    const meIn = new Map(mine.map((m: (typeof mine)[number]) => [m.episodeId, m]));
    const order = new Map(ids.map((id: string, i: number) => [id, i]));
    others.sort((a: (typeof others)[number], b: (typeof others)[number]) => order.get(a.episodeId)! - order.get(b.episodeId)!);
    const rivals = new Map<string, RivalDTO>();
    for (const o of others as (typeof others)[number][]) {
      const me = meIn.get(o.episodeId)!;
      const key = o.kind === 'bot' || !o.userId ? 'bots' : o.userId;
      const r = rivals.get(key) ?? { userId: key === 'bots' ? null : o.userId, name: key === 'bots' ? 'Los bots' : (o.displayName ?? o.card.name), episodes: 0, youKilled: 0, killedYou: 0, lastAt: me.endedAt.toISOString() };
      if (!rivals.has(key)) rivals.set(key, r);
      r.episodes++;
      if (o.killerIdx === me.idx) r.youKilled++;
      if (me.killerIdx === o.idx) r.killedYou++;
    }
    // Se queda el nombre del episodio más reciente (los episodios vienen del más nuevo al más viejo).
    const list = [...rivals.values()].sort((a, b) => b.youKilled + b.killedYou - (a.youKilled + a.killedYou) || b.episodes - a.episodes).slice(0, 20);
    return { rivals: list, bestStreak };
  }

  async achievements(userId: string): Promise<AchievementOwnedDTO[]> {
    const rows = await this.db
      .select({ key: userAchievements.key, at: userAchievements.createdAt, episodeId: userAchievements.episodeId })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId))
      .orderBy(asc(userAchievements.createdAt));
    return rows.map((r: (typeof rows)[number]) => ({ key: r.key, at: r.at.toISOString(), episodeId: r.episodeId }));
  }

  async history(userId: string, offset = 0): Promise<HistoryDTO> {
    const [totals, kills, survivedMs, page, rs, achievements] = await Promise.all([
      this.totals(userId),
      this.record(userId, 'kills'),
      this.record(userId, 'survivedMs'),
      this.episodes(userId, offset),
      this.rivalsAndStreak(userId),
      this.achievements(userId),
    ]);
    return {
      totals: { ...totals, bestStreak: rs.bestStreak },
      records: { kills, survivedMs },
      episodes: page.items,
      more: page.more,
      rivals: rs.rivals,
      achievements,
    };
  }
}
