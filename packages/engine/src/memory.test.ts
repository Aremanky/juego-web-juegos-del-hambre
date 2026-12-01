import { describe, expect, it } from 'vitest';
import { ARCHETYPES, defaultCharacter, type Character } from '@ceniza/shared';
import { T, acceptsOffer, actorById, addProp, bondOf, createWorld, logRelation, tick, type ActorInit, type World, type WorldEvent, type WorldRules } from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => {
  const a = ARCHETYPES.find((x) => x.key === 'equilibrado')!;
  return { ...defaultCharacter({ name, seed: name }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
};
const bot = (id: string, d: number): ActorInit => ({ id, kind: 'bot', userId: null, character: char(id), district: d, gender: 'M', bot: { difficulty: 'normal', personality: 'cooperativo', playstyle: 'equilibrado' } });
const human = (id: string, d: number): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district: d, gender: 'F' });

function start(actors: ActorInit[]): World {
  const w = createWorld({ seed: 'memoria', mapSize: 64, actors, rules: RULES });
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, actors.filter((a) => a.userId).map((a) => a.userId!));
  w.director.nextAt = Infinity;
  return w;
}

describe('memoria social de los bots (0.9.3)', () => {
  it('recuerdan quién les salvó, les regaló o les robó, y eso pesa al aceptar una alianza', () => {
    // Seis en la arena: con tres o menos, al final, nadie se alía.
    const w = start([bot('b', 2), human('salvador', 3), human('ladron', 4), human('x', 5), human('y', 6), human('z', 7)]);
    const b = actorById(w, 'b')!;
    logRelation(w, 'rescate', 'salvador', 'b');
    logRelation(w, 'regalo', 'salvador', 'b');
    logRelation(w, 'robo', 'ladron', 'b');
    expect(bondOf(w, b, 'salvador')).toBeGreaterThan(0.5);
    expect(bondOf(w, b, 'ladron')).toBeLessThan(-0.4);
    // Lo que hizo con otros no cuenta como hecho a él.
    expect(bondOf(w, actorById(w, 'salvador')!, 'b')).toBe(0);
    let yes = 0;
    let yesThief = 0;
    for (let i = 0; i < 60; i++) {
      if (acceptsOffer(w, b, actorById(w, 'salvador')!)) yes++;
      if (acceptsOffer(w, b, actorById(w, 'ladron')!)) yesThief++;
    }
    expect(yes).toBeGreaterThan(yesThief + 20);
  });
});

describe('explorar da información (0.9.3)', () => {
  it('al llegar a un lugar nuevo se ven las trampas ajenas de alrededor', () => {
    const w = start([human('a', 2), human('b', 3)]);
    w.t += 60_000;
    const a = actorById(w, 'a')!;
    const poi = w.map.pois.find((p) => p.id !== 0 && p.kind !== 'manantial') ?? w.map.pois[1];
    for (let y = poi.y - 4; y <= poi.y + 4; y++) for (let x = poi.x - 4; x <= poi.x + 4; x++) if (x >= 0 && y >= 0 && x < w.map.size && y < w.map.size) w.map.tiles[y * w.map.size + x] = T.PRADERA;
    const trap = addProp(w, { kind: 'trampa', x: poi.x + 3, y: poi.y, owner: 'b', sub: 'lazo', known: [] });
    a.explored = 1; // solo la explanada
    Object.assign(a, { x: poi.x, y: poi.y, route: null });
    const ev: WorldEvent[] = tick(w, 0, ['u-a', 'u-b']);
    expect(ev.some((e) => e.type === 'descubre' && e.actorId === 'a')).toBe(true);
    expect(trap.known).toContain('a');
    expect(ev.some((e) => e.type === 'nota' && e.actorId === 'a' && /trampa/.test(e.text))).toBe(true);
  });
});
