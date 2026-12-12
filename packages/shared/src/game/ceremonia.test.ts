import { describe, expect, it } from 'vitest';
import { PREGUNTAS, RESPUESTA_MAX, elegirPregunta, favorDeNota, notaDeBot, respuestasDeBots } from './ceremonia.js';
import { DEFAULT_ROOM_CONFIG, mergeRoomConfig } from '../schemas/room.js';
import { AnswerPayload } from '../schemas/lobby.js';
import { Rng } from '../util/rng.js';

describe('ceremonia', () => {
  it('cada pregunta tiene al menos tres respuestas de bots, en una línea', () => {
    expect(PREGUNTAS.length).toBeGreaterThanOrEqual(25);
    for (const p of PREGUNTAS) {
      expect(p.bots.length).toBeGreaterThanOrEqual(3);
      for (const b of p.bots) expect(b.length).toBeLessThanOrEqual(RESPUESTA_MAX);
    }
  });

  it('no repite pregunta hasta que han salido todas', () => {
    const rng = new Rng('preguntas');
    const usadas = new Set<number>();
    const vistas = new Set<number>();
    for (let i = 0; i < PREGUNTAS.length; i++) vistas.add(elegirPregunta(rng, usadas));
    expect(vistas.size).toBe(PREGUNTAS.length);
    // Agotadas, se vuelve a empezar.
    elegirPregunta(rng, usadas);
    expect(usadas.size).toBe(1);
  });

  it('los bots contestan lo justo para que haya donde elegir', () => {
    expect(respuestasDeBots(1, 23)).toBe(3);
    expect(respuestasDeBots(4, 20)).toBe(2);
    expect(respuestasDeBots(8, 16)).toBe(0);
    expect(respuestasDeBots(1, 1)).toBe(1);
  });

  it('la nota da de 1 a 4 de favor; los bots sacan de 3 a 9', () => {
    expect(favorDeNota(null)).toBe(0);
    expect(favorDeNota(1)).toBe(1);
    expect(favorDeNota(12)).toBe(4);
    const rng = new Rng('bots');
    for (let i = 0; i < 200; i++) {
      const n = notaDeBot(rng);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(9);
    }
  });

  it('la respuesta se limpia y tiene tope', () => {
    expect(AnswerPayload.parse({ text: '  hola \n  mundo ' }).text).toBe('hola mundo');
    expect(AnswerPayload.safeParse({ text: '   ' }).success).toBe(false);
    expect(AnswerPayload.safeParse({ text: 'x'.repeat(RESPUESTA_MAX + 1) }).success).toBe(false);
  });
});

describe('sala de 1 a 24', () => {
  it('admite un solo participante y pregunta por los huecos por defecto', () => {
    expect(mergeRoomConfig(DEFAULT_ROOM_CONFIG, { maxParticipants: 1 }).maxParticipants).toBe(1);
    expect(DEFAULT_ROOM_CONFIG.fill).toBe('preguntar');
    // Una sala guardada antes de la 0.14 (sin la opción) pregunta.
    const { fill: _, ...vieja } = DEFAULT_ROOM_CONFIG;
    expect(mergeRoomConfig(vieja, undefined).fill).toBe('preguntar');
    expect(() => mergeRoomConfig(DEFAULT_ROOM_CONFIG, { maxParticipants: 0 })).toThrow();
  });
});
