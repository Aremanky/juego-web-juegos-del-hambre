import { describe, expect, it } from 'vitest';
import { VISIBILITY_MODES, sectorCenter, sectorOf } from './visibility.js';
import { DEFAULT_ROOM_CONFIG, RoomConfigBaseSchema } from '../schemas/room.js';

describe('visibilidad (0.9.3)', () => {
  it('tres modos y la información parcial por defecto', () => {
    expect([...VISIBILITY_MODES]).toEqual(['visible', 'parcial', 'niebla']);
    expect(DEFAULT_ROOM_CONFIG.visibility).toBe('parcial');
    expect(RoomConfigBaseSchema.safeParse({ ...DEFAULT_ROOM_CONFIG, visibility: 'parcial' }).success).toBe(true);
  });

  it('sectores de la retícula: columnas A–L y filas 1–12', () => {
    expect(sectorOf(96, 0, 0)).toBe('A1');
    expect(sectorOf(96, 95, 95)).toBe('L12');
    expect(sectorOf(96, 30, 50)).toBe('D7');
    const c = sectorCenter(96, 30, 50);
    expect(sectorOf(96, c.x, c.y)).toBe('D7');
  });
});
