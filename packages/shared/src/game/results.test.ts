import { describe, expect, it } from 'vitest';
import { LookSchema } from '../schemas/character.js';
import type { MatchSummaryDTO, ResultParticipantDTO, ResultStatsDTO } from '../schemas/results.js';
import { careerAchievements, lockedPieces, matchAchievements, withoutLockedPieces } from './achievements.js';
import { relationsFrom } from './history.js';

const zero: ResultStatsDTO = { kills: 0, dealt: 0, taken: 0, fights: 0, found: 0, crafted: 0, alliances: 0, betrayals: 0, favor: 0, distance: 0, regions: 0, escapes: 0 };
function p(id: string, over: Partial<ResultParticipantDTO> = {}, stats: Partial<ResultStatsDTO> = {}): ResultParticipantDTO {
  return { id, kind: 'human', userId: `u-${id}`, name: id.toUpperCase(), epithet: null, color: '#8c3b2e', frame: 'sencillo', portrait: { kind: 'generated', seed: id }, look: null, district: 1, gender: 'F', place: 2, cause: 'combate', killerId: null, survivedMs: 60_000, stats: { ...zero, ...stats }, objective: null, loyal: false, ...over };
}
function summary(participants: ResultParticipantDTO[], over: Partial<MatchSummaryDTO> = {}): MatchSummaryDTO {
  return { v: 1, matchId: 'm', seed: 's', durationMs: 60_000, winnerId: participants[0]?.id ?? null, coWinnerId: null, regions: 8, participants, highlights: [], timeline: [], pairs: [], ...over };
}

describe('logros (GDD §14)', () => {
  it('cada logro de partida sale con su condición, y solo para humanos', () => {
    const s = summary(
      [
        p('a', { place: 1, cause: null, loyal: true, objective: { key: 'traidor', done: true } }, { kills: 3, crafted: 5, favor: 80, regions: 6, fights: 2 }),
        p('b', {}, { betrayals: 1, favor: 80 }),
        p('c', { kind: 'bot', userId: null, place: 3 }, { kills: 4 }),
      ],
      { highlights: [{ key: 'primeraSangre', title: '', text: '', actors: ['a', 'b'], t: 1 }] },
    );
    expect(matchAchievements(s, 'a').sort()).toEqual(['artesano', 'cazador', 'cumplidor', 'explorador', 'favorito', 'fiel', 'primeraSangre', 'superviviente'].sort());
    expect(matchAchievements(s, 'b').sort()).toEqual(['favorito', 'traidor']);
    expect(matchAchievements(s, 'c')).toEqual([]);
    expect(matchAchievements(s, 'nadie')).toEqual([]);
  });

  it('victoria de distrito: los dos ganan, y sin combatir son Sombra', () => {
    const s = summary([p('a', { place: 1, cause: null }), p('b', { place: 1, cause: null }, { fights: 1 })], { coWinnerId: 'b' });
    expect(matchAchievements(s, 'a')).toEqual(['superviviente', 'sombra']);
    expect(matchAchievements(s, 'b')).toEqual(['superviviente']);
  });

  it('por debajo de los umbrales no hay logro', () => {
    const s = summary([p('a', { place: 2 }, { favor: 59, crafted: 4, kills: 2, regions: 5 })]);
    expect(matchAchievements(s, 'a')).toEqual([]);
    expect(careerAchievements({ matches: 9, wins: 4 })).toEqual([]);
    expect(careerAchievements({ matches: 10, wins: 5 })).toEqual(['veterano', 'leyenda']);
  });

  it('las piezas de logros piden su logro; los bots se quedan sin ellas', () => {
    const look = LookSchema.parse({ hat: 'corona', glasses: 'redondas', jewel: 'medalla', marks: [{ k: 'sangre', x: 2, y: -1 }, { k: 'pecas', x: 0, y: 2 }] });
    expect(lockedPieces(look, new Set()).sort()).toEqual(['primeraSangre', 'superviviente', 'veterano']);
    expect(lockedPieces(look, new Set(['superviviente', 'veterano', 'primeraSangre']))).toEqual([]);
    expect(lockedPieces(null, new Set())).toEqual([]);
    const bot = withoutLockedPieces(look);
    expect(bot).toMatchObject({ hat: undefined, glasses: 'redondas', jewel: undefined, marks: [{ k: 'pecas', x: 0, y: 2 }] });
    expect(lockedPieces(bot, new Set())).toEqual([]);
    expect(LookSchema.safeParse({ marks: Array.from({ length: 5 }, () => ({ k: 'lunar', x: 0, y: 0 })) }).success).toBe(false);
    expect(LookSchema.safeParse({ marks: [{ k: 'lunar', x: 11, y: 0 }] }).success).toBe(false);
  });
});

describe('relaciones entre partidas', () => {
  it('suma alianzas, traiciones y bajas en los dos sentidos y agrupa a los bots', () => {
    const one = summary([p('a1', { userId: 'yo' }), p('b1', { userId: 'ana', name: 'Ana' }), p('x1', { kind: 'bot', userId: null })], {
      pairs: [
        { a: 'a1', b: 'b1', allied: true, pacts: 1 },
        { a: 'b1', b: 'a1', betrayed: 1, killed: 1 },
        { a: 'a1', b: 'x1', killed: 1 },
      ],
    });
    const two = summary([p('a2', { userId: 'yo' }), p('b2', { userId: 'ana', name: 'Ana la Roja' })], { pairs: [{ a: 'a2', b: 'b2', betrayed: 1 }] });
    const rel = relationsFrom('yo', [
      { ...one, endedAt: '2026-11-01T10:00:00Z' },
      { ...two, endedAt: '2026-11-02T10:00:00Z' },
    ]);
    expect(rel).toHaveLength(2);
    expect(rel[0]).toMatchObject({ userId: 'ana', name: 'Ana la Roja', matches: 2, allied: 1, pacts: 1, betrayedYou: 1, killedYou: 1, youBetrayed: 1, youKilled: 0, lastAt: '2026-11-02T10:00:00Z' });
    expect(rel[1]).toMatchObject({ userId: null, name: 'Bots', matches: 1, youKilled: 1 });
    expect(relationsFrom('otro', [{ ...one, endedAt: '2026-11-01T10:00:00Z' }])).toEqual([]);
  });
});
