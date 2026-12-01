import { describe, expect, it } from 'vitest';
import { ARCHETYPES, defaultCharacter, type Character } from '@ceniza/shared';
import { createWorld, eliminate, predict, predictionState, predictionsSummary, tick, type ActorInit, type World, type WorldRules } from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => {
  const a = ARCHETYPES.find((x) => x.key === 'equilibrado')!;
  return { ...defaultCharacter({ name, seed: name }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
};
const human = (id: string, d: number): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district: d, gender: 'F' });

function start(): World {
  const actors = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => human(id, i + 1));
  const w = createWorld({ seed: 'pronosticos', mapSize: 64, actors, rules: RULES });
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, actors.map((a) => a.userId!));
  w.director.nextAt = Infinity;
  return w;
}

describe('pronósticos de los que miran (0.9.3)', () => {
  it('solo pronostica quien ya no juega (caído o espectador), y sobre alguien vivo', () => {
    const w = start();
    expect(() => predict(w, 'u-a', 'Ana', 'ganador', 'b')).toThrow(/miran/);
    eliminate(w, 'a', 'abandono');
    expect(() => predict(w, 'u-a', 'Ana', 'ganador', 'a')).toThrow(/vivo/);
    predict(w, 'u-a', 'Ana', 'ganador', 'b');
    predict(w, 'u-x', 'Xavi', 'siguiente', 'c'); // espectador que nunca jugó
    expect(predictionState(w, 'u-a')).toEqual({ ganador: 'b', siguiente: null, hits: 0, tries: 0 });
  });

  it('«quién cae el siguiente» se resuelve en la próxima caída; el ganador, al final; y salen en el resumen', () => {
    const w = start();
    eliminate(w, 'a', 'abandono');
    predict(w, 'u-a', 'Ana', 'siguiente', 'c');
    predict(w, 'u-a', 'Ana', 'ganador', 'f');
    const ev = eliminate(w, 'c', 'abandono');
    expect(ev.some((e) => e.type === 'pronostico' && e.userId === 'u-a' && e.result === 'acierto')).toBe(true);
    expect(predictionState(w, 'u-a')).toMatchObject({ siguiente: null, hits: 1, tries: 1 });
    predict(w, 'u-a', 'Ana', 'siguiente', 'b');
    eliminate(w, 'd', 'abandono');
    expect(predictionState(w, 'u-a')).toMatchObject({ hits: 1, tries: 2 });
    // Con tres o menos, el ganador ya no se cambia.
    eliminate(w, 'b', 'abandono');
    expect(() => predict(w, 'u-a', 'Ana', 'ganador', 'e')).toThrow(/quedan/);
    eliminate(w, 'e', 'abandono');
    expect(w.phase).toBe('terminada');
    const s = predictionsSummary(w);
    expect(s).toEqual([{ userId: 'u-a', name: 'Ana', hits: 2, tries: 3, winner: 'f', winnerHit: true }]);
  });
});
