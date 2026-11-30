import { careerAchievements, matchAchievements, type EliminationCause, type MatchSummaryDTO } from '@ceniza/shared';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Character, MatchPhase, RoomConfig } from '@ceniza/shared';
import { restoreWorld, summarizeMatch, type World, type WorldEvent, type WorldJSON } from '@ceniza/engine';
import type { DB } from '../../db/client';
import { matchEvents, matchParticipants, matches, roomParticipants, rooms, userAchievements } from '../../db/schema';

/** Eventos del registro que entran en el resumen (los demás no cambian nada de la pantalla final). */
const SUMMARY_EVENTS = ['fase', 'etapa', 'zona', 'evento', 'eliminado', 'alianza', 'traicion', 'pacto', 'respuesta', 'fin'];

export type MatchRow = typeof matches.$inferSelect;
export type MatchParticipantRow = typeof matchParticipants.$inferSelect;

export interface NewMatchParticipant {
  participantId: string;
  kind: 'human' | 'bot';
  userId: string | null;
  character: Character;
  district: number;
  gender: 'M' | 'F';
}

export interface MatchEventInsert {
  tick: number;
  t: number;
  type: string;
  payload: Record<string, unknown>;
}

/** Persistencia de partidas: instantáneas para recuperar tras un reinicio, participantes y registro de eventos. */
export class MatchRepository {
  constructor(private readonly db: DB) {}

  async create(values: { roomId: string; seed: string; config: RoomConfig; snapshot: WorldJSON; status: MatchPhase }, participants: NewMatchParticipant[]): Promise<MatchRow> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(matches).values(values).returning();
      if (participants.length) await tx.insert(matchParticipants).values(participants.map((p) => ({ ...p, matchId: row.id })));
      return row;
    });
  }

  async active(roomId: string): Promise<MatchRow | undefined> {
    const [row] = await this.db
      .select()
      .from(matches)
      .where(and(eq(matches.roomId, roomId), ne(matches.status, 'terminada')))
      .orderBy(desc(matches.startedAt))
      .limit(1);
    return row;
  }

  async latest(roomId: string): Promise<MatchRow | undefined> {
    const [row] = await this.db.select().from(matches).where(eq(matches.roomId, roomId)).orderBy(desc(matches.startedAt)).limit(1);
    return row;
  }

  async saveSnapshot(id: string, status: MatchPhase, snapshot: WorldJSON): Promise<void> {
    await this.db.update(matches).set({ status, snapshot, snapshotAt: new Date() }).where(eq(matches.id, id));
  }

  async finish(id: string, snapshot: WorldJSON, winnerParticipantId: string | null, results: { participantId: string; place: number | null; cause: EliminationCause | null; eliminatedAtMs: number | null }[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(matches).set({ status: 'terminada', snapshot, snapshotAt: new Date(), endedAt: new Date(), winnerParticipantId }).where(eq(matches.id, id));
      for (const r of results) {
        await tx
          .update(matchParticipants)
          .set({ place: r.place, cause: r.cause, eliminatedAtMs: r.eliminatedAtMs })
          .where(and(eq(matchParticipants.matchId, id), eq(matchParticipants.participantId, r.participantId)));
      }
    });
  }

  async addEvents(matchId: string, rows: MatchEventInsert[]): Promise<void> {
    if (!rows.length) return;
    await this.db.insert(matchEvents).values(rows.map((r) => ({ ...r, matchId })));
  }

  async events(matchId: string): Promise<(typeof matchEvents.$inferSelect)[]> {
    return this.db.select().from(matchEvents).where(eq(matchEvents.matchId, matchId)).orderBy(matchEvents.id);
  }

  async participants(matchId: string): Promise<MatchParticipantRow[]> {
    return this.db.select().from(matchParticipants).where(eq(matchParticipants.matchId, matchId));
  }

  // ------------------------------------------------------------------ fase 10: resumen y logros
  private building = new Map<string, Promise<MatchSummaryDTO>>();

  /**
   * Calcula el resumen de una partida terminada, guarda las estadísticas de cada participante, concede los
   * logros y lo deja en `matches.summary`. Si ya se está calculando, devuelve ese mismo cálculo.
   */
  finalize(id: string, world: World): Promise<MatchSummaryDTO> {
    let p = this.building.get(id);
    if (!p) {
      p = this.build(id, world).finally(() => this.building.delete(id));
      this.building.set(id, p);
    }
    return p;
  }

  private async build(id: string, world: World): Promise<MatchSummaryDTO> {
    const rows = await this.db
      .select({ t: matchEvents.t, payload: matchEvents.payload })
      .from(matchEvents)
      .where(and(eq(matchEvents.matchId, id), inArray(matchEvents.type, SUMMARY_EVENTS)))
      .orderBy(matchEvents.id);
    const summary = summarizeMatch(world, rows.map((r: { t: number; payload: Record<string, unknown> }) => ({ t: r.t, e: r.payload as unknown as WorldEvent })), { matchId: id });
    const [meta] = await this.db.select({ roomName: rooms.name, endedAt: matches.endedAt }).from(matches).innerJoin(rooms, eq(rooms.id, matches.roomId)).where(eq(matches.id, id));
    summary.roomName = meta?.roomName ?? '';
    summary.endedAt = (meta?.endedAt ?? new Date()).toISOString();
    const parts = await this.participants(id);
    const byId = new Map(parts.map((r) => [r.participantId, r]));
    for (const p of summary.participants) {
      const photo = byId.get(p.id)?.character.victoryPhoto;
      if (p.place === 1 && photo) p.victoryPhoto = photo;
    }
    await this.db.transaction(async (tx) => {
      for (const p of summary.participants) {
        await tx
          .update(matchParticipants)
          .set({ stats: { ...p.stats, survivedMs: p.survivedMs } })
          .where(and(eq(matchParticipants.matchId, id), eq(matchParticipants.participantId, p.id)));
      }
    });
    // Logros: los de la partida y los de carrera (con esta ya contada). Cada usuario gana cada uno una vez.
    for (const p of summary.participants) {
      if (p.kind !== 'human' || !p.userId) continue;
      const [career] = await this.db
        .select({ n: sql<number>`count(*)::int`, wins: sql<number>`(count(*) filter (where ${matchParticipants.place} = 1))::int` })
        .from(matchParticipants)
        .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
        .where(and(eq(matchParticipants.userId, p.userId), eq(matches.status, 'terminada')));
      const keys = [...matchAchievements(summary, p.id), ...careerAchievements({ matches: career?.n ?? 0, wins: career?.wins ?? 0 })];
      if (keys.length) await this.db.insert(userAchievements).values(keys.map((key) => ({ userId: p.userId!, key, matchId: id }))).onConflictDoNothing();
    }
    // Los que se estrenan en esta partida (así da igual cuántas veces se calcule).
    const won = await this.db.select({ userId: userAchievements.userId, key: userAchievements.key }).from(userAchievements).where(eq(userAchievements.matchId, id));
    const achievements: Record<string, string[]> = {};
    for (const a of won as { userId: string; key: string }[]) {
      const p = summary.participants.find((x) => x.userId === a.userId);
      if (p) (achievements[p.id] ??= []).push(a.key);
    }
    summary.achievements = achievements;
    await this.db.update(matches).set({ summary }).where(eq(matches.id, id));
    return summary;
  }

  /** El resumen de una partida terminada; si aún no estaba (un reinicio a destiempo), se calcula ahora. */
  async summary(id: string): Promise<MatchSummaryDTO | null> {
    const [row] = await this.db.select({ status: matches.status, summary: matches.summary, snapshot: matches.snapshot }).from(matches).where(eq(matches.id, id));
    if (!row || row.status !== 'terminada') return null;
    return row.summary ?? this.finalize(id, restoreWorld(row.snapshot));
  }

  /** Quien estuvo en la sala de la partida (jugando o mirando) puede ver sus resultados. */
  async canView(id: string, userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(matches)
      .innerJoin(roomParticipants, and(eq(roomParticipants.roomId, matches.roomId), eq(roomParticipants.userId, userId)))
      .where(eq(matches.id, id));
    return (row?.n ?? 0) > 0;
  }
}
