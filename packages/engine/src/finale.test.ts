import { describe, expect, it } from 'vitest';
import { ARCHETYPES, defaultCharacter, type Character } from '@ceniza/shared';
import { FINALE_MS, actIntent, actorById, areAllies, createWorld, eliminate, tick, type ActorInit, type World, type WorldEvent, type WorldRules } from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 600_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => {
  const a = ARCHETYPES.find((x) => x.key === 'equilibrado')!;
  return { ...defaultCharacter({ name, seed: name }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
};
const human = (id: string, d: number): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district: d, gender: 'F' });
const USERS = ['u-a', 'u-b', 'u-c', 'u-d'];

function start(): World {
  const w = createWorld({ seed: 'solo-uno', mapSize: 64, actors: ['a', 'b', 'c', 'd'].map((id, i) => human(id, i + 1)), rules: RULES });
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, USERS);
  w.director.nextAt = Infinity;
  // Lejos unos de otros: que nadie se cruce mientras corre el reloj.
  [['a', 5, 5], ['b', 58, 58], ['c', 5, 58], ['d', 58, 5]].forEach(([id, x, y]) => Object.assign(actorById(w, id as string)!, { x, y, route: null }));
  return w;
}
const run = (w: World, ms: number) => {
  const ev: WorldEvent[] = [];
  for (let i = 0; i < ms / 100 && w.phase === 'en_curso'; i++) ev.push(...tick(w, 0, USERS));
  return ev;
};

describe('«Solo puede quedar uno» (0.9.3): una alianza no se reparte la victoria', () => {
  it('si solo quedan los de una alianza, se avisa y al minuto se disuelve; ya no hay alianzas ni pactos nuevos', () => {
    const w = start();
    w.alliances.push({ id: 1, members: ['a', 'b'], since: w.t });
    eliminate(w, 'c', 'abandono');
    expect(w.finale).toBeUndefined();
    const ev = eliminate(w, 'd', 'abandono');
    expect(ev.find((e) => e.type === 'final')).toMatchObject({ type: 'final', phase: 'aviso', members: ['a', 'b'] });
    expect(w.phase).toBe('en_curso');
    expect(areAllies(w, 'a', 'b')).toBe(true);
    const later = run(w, FINALE_MS + 1000);
    expect(later.find((e) => e.type === 'final')).toMatchObject({ type: 'final', phase: 'disuelta' });
    expect(areAllies(w, 'a', 'b')).toBe(false);
    expect(() => actIntent(w, 'a', { type: 'aliarse', target: 'b' })).toThrow(/quedar uno/);
    expect(() => actIntent(w, 'a', { type: 'pacto', target: 'b', min: 5 })).toThrow(/quedar uno/);
  });

  it('no os podéis aliar todos los que quedáis', () => {
    const w = start();
    eliminate(w, 'c', 'abandono');
    eliminate(w, 'd', 'abandono');
    expect(() => actIntent(w, 'a', { type: 'aliarse', target: 'b' })).toThrow(/quedar uno/);
  });

  it('con victoria de distrito no hace falta: los dos últimos del mismo distrito ganan juntos', () => {
    const w = createWorld({ seed: 'distrito', mapSize: 64, actors: [human('a', 1), { ...human('b', 1), gender: 'M' }, human('c', 2)], rules: { ...RULES, districtVictory: true } });
    for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, ['u-a', 'u-b', 'u-c']);
    w.alliances.push({ id: 1, members: ['a', 'b'], since: w.t });
    eliminate(w, 'c', 'abandono');
    expect(w.phase).toBe('terminada');
    expect(w.finale).toBeUndefined();
  });
});
