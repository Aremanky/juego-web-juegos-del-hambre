import { describe, expect, it } from 'vitest';
import { ARCHETYPES, PARTIAL, defaultCharacter, sectorOf, type Character } from '@ceniza/shared';
import { T, actIntent, actorById, createWorld, seenBy, tick, type ActorInit, type World, type WorldEvent, type WorldRules } from './index.js';

const RULES = (visibility: WorldRules['visibility']): WorldRules => ({ visibility, pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 });
const char = (name: string): Character => {
  const a = ARCHETYPES.find((x) => x.key === 'equilibrado')!;
  return { ...defaultCharacter({ name, seed: name }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
};
const human = (id: string, district: number): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district, gender: 'F' });
const USERS = ['u-a', 'u-b', 'u-c', 'u-d'];

function start(mode: WorldRules['visibility']): World {
  const w = createWorld({ seed: 'vista', mapSize: 96, actors: ['a', 'b', 'c', 'd'].map((id, i) => human(id, i + 1)), rules: RULES(mode) });
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, USERS);
  w.director.nextAt = Infinity;
  // Pradera llana para que el terreno no cambie la vista.
  w.map.tiles.fill(T.PRADERA);
  const put = (id: string, x: number, y: number) => Object.assign(actorById(w, id)!, { x, y, route: null, busy: null, stance: 'normal' });
  put('a', 20, 40);
  put('b', 35, 40); // a 15 casillas
  put('c', 45, 40); // a 25
  put('d', 80, 80);
  return w;
}
const run = (w: World, ms: number) => {
  const ev: WorldEvent[] = [];
  for (let i = 0; i < ms / 100 && w.phase === 'en_curso'; i++) ev.push(...tick(w, 0, USERS));
  return ev;
};

describe('tres modos de visibilidad (0.9.3)', () => {
  it('arena abierta: todos; información parcial: los cercanos (18 de día, 12 de noche); niebla: solo la vista', () => {
    const open = start('visible');
    expect([...seenBy(open, actorById(open, 'a')!)].sort()).toEqual(['b', 'c', 'd']);
    const partial = start('parcial');
    expect([...seenBy(partial, actorById(partial, 'a')!)]).toEqual(['b']);
    partial.night = true;
    expect(PARTIAL.nightRadius).toBeLessThan(15);
    expect([...seenBy(partial, actorById(partial, 'a')!)]).toEqual([]);
    const fog = start('niebla');
    expect([...seenBy(fog, actorById(fog, 'a')!)]).toEqual([]);
  });

  it('con información parcial hay rumores: cada 2 min, de alguien distinto, con su sector y su marca', () => {
    const w = start('parcial');
    const ev = run(w, PARTIAL.rumorFirstMs + 2 * PARTIAL.rumorEveryMs + 1500);
    const rumors = ev.filter((e): e is Extract<WorldEvent, { type: 'rumor' }> => e.type === 'rumor');
    expect(rumors.length).toBe(3);
    expect(new Set(rumors.map((r) => r.actorId)).size).toBe(3);
    const r = rumors[0];
    const who = actorById(w, r.actorId)!;
    expect(r.sector).toBe(sectorOf(w.map.size, r.x, r.y));
    expect(Math.hypot(r.x - who.x, r.y - who.y)).toBeLessThan(w.map.size / 12);
    expect(w.marks.some((m) => m.kind === 'posicion' && m.actorId === rumors[2].actorId)).toBe(true);
    // Sin información parcial, no hay rumores.
    expect(run(start('visible'), PARTIAL.rumorFirstMs + 1500).some((e) => e.type === 'rumor')).toBe(false);
  });

  it('una pelea deja un rastro de ruido en el mapa (información parcial), sin nombre', () => {
    const w = start('parcial');
    Object.assign(actorById(w, 'b')!, { x: 21, y: 40 });
    actIntent(w, 'a', { type: 'atacar', target: 'b' });
    run(w, 300);
    const noise = w.marks.find((m) => m.kind === 'ruido');
    expect(noise).toBeTruthy();
    expect(noise!.actorId).toBeUndefined();
    expect(Math.hypot(noise!.x - 20.5, noise!.y - 40)).toBeLessThanOrEqual(3);
    const open = start('visible');
    Object.assign(actorById(open, 'b')!, { x: 21, y: 40 });
    actIntent(open, 'a', { type: 'atacar', target: 'b' });
    run(open, 300);
    expect(open.marks.some((m) => m.kind === 'ruido')).toBe(false);
  });
});
