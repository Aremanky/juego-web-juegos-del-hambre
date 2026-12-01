import { describe, expect, it } from 'vitest';
import { ARCHETYPES, defaultCharacter, type Character } from '@ceniza/shared';
import { T, actorById, createWorld, eliminate, setConnected, statsFor, summarizeMatch, tick, type ActorInit, type World, type WorldRules } from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 600_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => {
  const a = ARCHETYPES.find((x) => x.key === 'equilibrado')!;
  return { ...defaultCharacter({ name, seed: name }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
};
const human = (id: string, d: number): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district: d, gender: 'F' });
const bot = (id: string, d: number): ActorInit => ({ id, kind: 'bot', userId: null, character: char(id), district: d, gender: 'M', bot: { difficulty: 'normal', personality: 'pacifico', playstyle: 'equilibrado' } });
const USERS = ['u-a', 'u-b', 'u-c', 'u-d'];

function start(): World {
  const w = createWorld({ seed: 'metricas', mapSize: 96, actors: [...['a', 'b', 'c', 'd'].map((id, i) => human(id, i + 1)), bot('e', 5)], rules: RULES });
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, USERS);
  w.director.nextAt = Infinity;
  w.map.tiles.fill(T.PRADERA);
  return w;
}
const put = (w: World, id: string, x: number, y: number) => Object.assign(actorById(w, id)!, { x, y, route: null, busy: null, stance: 'normal' });
const run = (w: World, ms: number) => {
  for (let i = 0; i < ms / 100 && w.phase === 'en_curso'; i++) tick(w, 0, USERS);
};

describe('métricas de diversión por partida (0.9.3)', () => {
  it('primer encuentro, tiempo parado y tiempo mirando tras caer; solo de los humanos', () => {
    const w = start();
    put(w, 'a', 10, 10);
    put(w, 'b', 80, 80);
    put(w, 'c', 10, 80);
    put(w, 'd', 80, 10);
    put(w, 'e', 48, 48);
    const a = actorById(w, 'a')!;
    run(w, 3000);
    expect(statsFor(a).met).toBeUndefined();
    expect(statsFor(a).idle).toBeGreaterThanOrEqual(2000);
    // Alguien a menos de 10 casillas: primer encuentro.
    put(w, 'b', 16, 12);
    run(w, 1200);
    expect(statsFor(a).met).toBeGreaterThan(0);
    // Caer y seguir conectado: tiempo mirando. Desconectado no cuenta.
    eliminate(w, 'c', 'abandono');
    run(w, 2000);
    setConnected(w, 'd', false);
    eliminate(w, 'd', 'abandono');
    run(w, 2000);
    const s = summarizeMatch(w, [], { matchId: 'm' });
    const by = (id: string) => s.participants.find((p) => p.id === id)!;
    expect(by('c').metrics!.watchedMs).toBeGreaterThanOrEqual(2000);
    expect(by('d').metrics!.watchedMs).toBe(0);
    expect(by('a').metrics!.metMs).toBeGreaterThan(0);
    expect(by('a').metrics!.idleMs).toBeGreaterThanOrEqual(2000);
    expect(by('a').metrics!.searches).toBe(0);
    expect(by('e').metrics).toBeUndefined();
  });
});
