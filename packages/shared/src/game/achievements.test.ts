import { describe, expect, it } from 'vitest';
import { LookSchema } from '../schemas/character.js';
import type { EpisodeStatsDTO } from '../schemas/episode.js';
import { ACHIEVEMENTS, ACHIEVEMENT_KEYS, careerAchievements, episodeAchievements, lockedPieces, withoutLockedPieces } from './achievements.js';

const stats = (s: Partial<EpisodeStatsDTO> = {}): EpisodeStatsDTO => ({ killsBy: {}, chests: 0, weapons: false, firstBlood: false, ...s });
const human = (place: number, kills: number, s: Partial<EpisodeStatsDTO> = {}) => ({ kind: 'human' as const, place, kills, stats: stats(s) });

describe('logros del juego de acción', () => {
  it('cada logro da una pieza distinta', () => {
    const pieces = ACHIEVEMENT_KEYS.map((k) => `${ACHIEVEMENTS[k].piece.slot}:${ACHIEVEMENTS[k].piece.key}`);
    expect(new Set(pieces).size).toBe(12);
  });

  it('ganar sin bajas y sin armas da campeón, sombra y a puño limpio', () => {
    expect(episodeAchievements(human(1, 0), 6)).toEqual(['campeon', 'sombra', 'punoLimpio']);
    expect(episodeAchievements(human(1, 0, { weapons: true }), 6)).toEqual(['campeon', 'sombra']);
    // Solo en la arena no se gana nada.
    expect(episodeAchievements(human(1, 0), 1)).toEqual([]);
  });

  it('las bajas cuentan por cómo cayó la víctima', () => {
    const p = human(3, 3, { firstBlood: true, killsBy: { cascada: 1, mina: 1, flecha: 1 }, chests: 4, weapons: true });
    expect(episodeAchievements(p, 8)).toEqual(['primeraSangre', 'alAbismo', 'dinamitero', 'ojoDeHalcon', 'cazador', 'saqueador']);
    expect(episodeAchievements(human(2, 2, { killsBy: { golpe: 2 }, chests: 3 }), 8)).toEqual([]);
  });

  it('los bots no ganan logros', () => {
    expect(episodeAchievements({ ...human(1, 5, { firstBlood: true }), kind: 'bot' }, 4)).toEqual([]);
  });

  it('los de carrera salen de los totales', () => {
    expect(careerAchievements({ episodes: 9, wins: 4, streak: 1 })).toEqual([]);
    expect(careerAchievements({ episodes: 10, wins: 5, streak: 2 })).toEqual(['racha', 'leyenda', 'veterano']);
  });

  it('las piezas de logros piden su logro; los bots se quedan sin ellas', () => {
    const look = LookSchema.parse({ hat: 'corona', glasses: 'redondas', jewel: 'medalla', marks: [{ k: 'sangre', x: 2, y: -1 }, { k: 'pecas', x: 0, y: 2 }] });
    expect(lockedPieces(look, new Set()).sort()).toEqual(['campeon', 'primeraSangre', 'veterano']);
    expect(lockedPieces(look, new Set(['campeon', 'veterano', 'primeraSangre']))).toEqual([]);
    expect(lockedPieces(null, new Set())).toEqual([]);
    const bot = withoutLockedPieces(look);
    expect(bot).toMatchObject({ hat: undefined, glasses: 'redondas', jewel: undefined, marks: [{ k: 'pecas', x: 0, y: 2 }] });
    expect(lockedPieces(bot, new Set())).toEqual([]);
  });
});
