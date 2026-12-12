import { describe, expect, it } from 'vitest';
import { CharacterSchema, DEFAULT_ROOM_CONFIG, Rng, RoomCodeSchema, RoomConfigPatchSchema, avatarSvg, createBot, defaultCharacter, mergeRoomConfig } from '../index.js';

describe('personaje', () => {
  it('el esquema limpia texto y rechaza datos inválidos', () => {
    const c = defaultCharacter({ name: '  Kira \n la   Roja ' });
    expect(CharacterSchema.parse(c).name).toBe('Kira la Roja');
    expect(CharacterSchema.safeParse({ ...c, color: 'red' }).success).toBe(false);
  });

  it('los personajes guardados antes de la 0.13 siguen valiendo (lo del juego antiguo se ignora)', () => {
    const antiguo = { ...defaultCharacter({ name: 'Kael' }), attributes: { potencia: 5 }, abilities: ['carrera', 'forrajeo'], strategy: {}, look: { hat: 'gorro', decals: [] } };
    const c = CharacterSchema.parse(antiguo);
    expect(c.name).toBe('Kael');
    expect('attributes' in c || 'abilities' in c || 'strategy' in c).toBe(false);
    expect(c.look).toEqual({ hat: 'gorro' });
  });
});

describe('bots', () => {
  it('nombre, color, marco y aspecto al azar, sin repetir nombres ocupados', () => {
    const rng = new Rng('names');
    const taken = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const b = createBot({ rng, gender: 'F', district: null, takenNames: taken });
      expect(CharacterSchema.safeParse(b).success).toBe(true);
      expect(taken.has(b.name.toLowerCase())).toBe(false);
      taken.add(b.name.toLowerCase());
      expect(b.portrait.kind).toBe('generated');
      expect(b.look).toBeTruthy();
    }
  });

  it('la misma semilla da el mismo bot', () => {
    const a = createBot({ rng: new Rng('x'), gender: 'M', district: 4, takenNames: new Set() });
    const b = createBot({ rng: new Rng('x'), gender: 'M', district: 4, takenNames: new Set() });
    expect(a).toEqual(b);
    expect(a.district).toBe(4);
  });
});

describe('configuración de sala', () => {
  it('parche sin perder valores y con límites', () => {
    const c = mergeRoomConfig(DEFAULT_ROOM_CONFIG, { muro: 'lento' });
    expect(c.muro).toBe('lento');
    expect(c.maxParticipants).toBe(DEFAULT_ROOM_CONFIG.maxParticipants);
    expect(() => mergeRoomConfig(DEFAULT_ROOM_CONFIG, { maxParticipants: 99 })).toThrow();
    expect(RoomConfigPatchSchema.safeParse({ muro: 'turbo' }).success).toBe(false);
  });

  it('las salas guardadas antes de la 0.13 se traducen a las opciones nuevas', () => {
    const antigua = { maxParticipants: 8, pace: 'larga', zone: 'desactivada', mapSize: 'grande', disconnectPolicy: 'eliminar', disconnectGraceMin: 7, visibility: 'parcial', attributePoints: 28, gameEngine: 'accion', seed: 'hola' };
    const c = mergeRoomConfig(antigua, undefined);
    expect(c).toMatchObject({ maxParticipants: 8, arena: 'grande', muro: 'sin', disconnectPolicy: 'caer', disconnectGraceMin: 7, seed: 'hola' });
    expect(Object.keys(c).sort()).toEqual(Object.keys(DEFAULT_ROOM_CONFIG).sort());
    // «Piloto» y «proteger» pasan a que un bot lleve el tributo; lo que no encaja vuelve al valor por defecto.
    expect(mergeRoomConfig({ disconnectPolicy: 'piloto', mapSize: 'enorme' }, undefined)).toMatchObject({ disconnectPolicy: 'bot', arena: 'normal' });
  });
});

describe('utilidades', () => {
  it('el RNG es determinista y reanudable', () => {
    const a = new Rng('x');
    const seq = [a.next(), a.next(), a.next()];
    const b = new Rng('x');
    expect([b.next(), b.next(), b.next()]).toEqual(seq);
    const c = new Rng(a.state());
    expect(c.next()).toBe(a.next());
  });

  it('el avatar es SVG determinista', () => {
    expect(avatarSvg('abc')).toBe(avatarSvg('abc'));
    expect(avatarSvg('abc')).not.toBe(avatarSvg('abd'));
    expect(avatarSvg('abc').startsWith('<svg')).toBe(true);
  });

  it('códigos de sala normalizados', () => {
    expect(RoomCodeSchema.parse(' abc234 ')).toBe('ABC234');
    expect(RoomCodeSchema.safeParse('ABC10O').success).toBe(false);
  });
});
