import { describe, expect, it } from 'vitest';
import { TAUNT_COOLDOWN_MS, TAUNT_MS, defaultCharacter, type Act, type Character, type PersonalityKey } from '@ceniza/shared';
import { actIntent, actorById, afterFightTaunt, computeView, createWorld, tick, type ActorInit, type ActorState, type World, type WorldEvent, type WorldRules } from './index.js';

const RULES: WorldRules = { visibility: 'niebla', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => defaultCharacter({ name, seed: name });
const human = (id: string): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district: 2, gender: 'F' });
const bot = (id: string, personality: PersonalityKey): ActorInit => ({ id, kind: 'bot', userId: null, character: char(id), district: 3, gender: 'M', bot: { difficulty: 'normal', personality, playstyle: 'equilibrado' } });
const A = (w: World, id: string) => actorById(w, id)!;
const put = (a: ActorState, x: number, y: number) => Object.assign(a, { x, y, route: null });
const act = (w: World, id: string, a: Act) => actIntent(w, id, a);

function start(actors: ActorInit[]): { w: World; run: (ms: number) => WorldEvent[] } {
  const w = createWorld({ seed: 'burla', mapSize: 64, actors, rules: RULES });
  const users = () => w.actors.filter((a) => a.userId && a.alive).map((a) => a.userId!);
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, users());
  // Que los bots no piensen ni se muevan solos en estas pruebas.
  for (const a of w.actors) a.nextThinkAt = Infinity;
  const run = (ms: number) => {
    const ev: WorldEvent[] = [];
    for (let i = 0; i < ms / 100; i++) ev.push(...tick(w, 0, users()));
    return ev;
  };
  return { w, run };
}

const tauntOf = (w: World, viewer: string, id: string) => computeView(w, viewer).actors.find((x) => x.id === id)?.taunt;

describe('gesto de burla (GDD §5.9)', () => {
  it('lo ven quienes te ven, dura lo que el gesto y tiene una espera', () => {
    const { w, run } = start([human('aa'), human('bb'), human('cc')]);
    const o = w.map.center;
    put(A(w, 'aa'), o.x, o.y);
    put(A(w, 'bb'), o.x + 3, o.y);
    put(A(w, 'cc'), o.x + 40 > 63 ? o.x - 28 : o.x + 28, o.y);
    const ev = act(w, 'aa', { type: 'burla' });
    expect(ev).toEqual([{ type: 'burla', actorId: 'aa', to: null }]);
    const at = w.t;
    expect(tauntOf(w, 'u-bb', 'aa')).toBe(at);
    expect(tauntOf(w, 'u-aa', 'aa')).toBe(at);
    // Quien no te ve no sabe nada (ni siquiera que estás).
    expect(tauntOf(w, 'u-cc', 'aa')).toBeUndefined();
    expect(() => act(w, 'aa', { type: 'burla' })).toThrow(/Espera/);
    run(TAUNT_MS + 100);
    expect(tauntOf(w, 'u-bb', 'aa')).toBeUndefined();
    run(TAUNT_COOLDOWN_MS - TAUNT_MS);
    expect(act(w, 'aa', { type: 'burla', target: 'bb' })).toEqual([{ type: 'burla', actorId: 'aa', to: 'bb' }]);
  });

  it('para la marcha, no se puede escondido y solo de alguien a quien ves', () => {
    const { w } = start([human('aa'), human('bb'), human('cc')]);
    const o = w.map.center;
    const a = A(w, 'aa');
    put(a, o.x, o.y);
    put(A(w, 'bb'), o.x + 2, o.y);
    put(A(w, 'cc'), o.x - 28, o.y);
    expect(() => act(w, 'aa', { type: 'burla', target: 'cc' })).toThrow(/No ves/);
    expect(() => act(w, 'aa', { type: 'burla', target: 'aa' })).toThrow();
    a.route = { cells: [o.x, o.y, o.x + 1, o.y, o.x + 2, o.y + 1], times: [w.t, w.t + 1000, w.t + 2000] };
    act(w, 'aa', { type: 'burla', target: 'bb' });
    expect(a.route === null || a.route.times[a.route.times.length - 1] <= w.t + 1000).toBe(true);
    a.tauntAt = undefined;
    a.stance = 'esconder';
    expect(() => act(w, 'aa', { type: 'burla' })).toThrow(/[Ee]scondid/);
  });

  it('un bot provocador se burla a veces de quien huye de él; uno pacífico, nunca; sin tocar el azar del mundo', () => {
    const { w } = start([bot('fiero', 'agresivo'), bot('manso', 'pacifico'), human('hh')]);
    const o = w.map.center;
    put(A(w, 'fiero'), o.x, o.y);
    put(A(w, 'manso'), o.x + 1, o.y);
    put(A(w, 'hh'), o.x + 2, o.y);
    const before = JSON.stringify(w.rng);
    let fiero = 0;
    let manso = 0;
    for (let i = 0; i < 40; i++) {
      w.tick += 1;
      w.t += TAUNT_COOLDOWN_MS;
      fiero += afterFightTaunt(w, 'fiero', 'hh', 'huye').length;
      manso += afterFightTaunt(w, 'manso', 'hh', 'huye').length;
    }
    expect(fiero).toBeGreaterThan(5);
    expect(fiero).toBeLessThan(40);
    expect(manso).toBe(0);
    expect(JSON.stringify(w.rng)).toBe(before);
    // Ni de un humano ganador (el humano decide) ni en tablas.
    expect(afterFightTaunt(w, 'hh', 'fiero', 'huye')).toEqual([]);
    expect(afterFightTaunt(w, 'fiero', 'hh', 'tablas')).toEqual([]);
  });
});
