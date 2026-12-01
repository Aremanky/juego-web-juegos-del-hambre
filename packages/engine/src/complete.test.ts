import { describe, expect, it } from 'vitest';
import { EVENT_KEYS, addItem, defaultCharacter, type Act, type Character, type EventKey, type ItemKey } from '@ceniza/shared';
import {
  T,
  actIntent,
  actorById,
  arenaMap,
  combatView,
  computeView,
  createWorld,
  eliminate,
  forceEvent,
  hashWorld,
  inBounds,
  moveIntent,
  planRoute,
  propsFor,
  seenBy,
  snapshotFor,
  tick,
  tileAt,
  visionAt,
  type ActorInit,
  type ActorState,
  type World,
  type WorldEvent,
  type WorldRules,
} from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100, pace: 'estandar', zone: 'normal', events: 'media' };
const char = (name: string, over: Partial<Character> = {}): Character => ({ ...defaultCharacter({ name, seed: name }), ...over });
const human = (id: string, district = 2, over: Partial<Character> = {}): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id, over), district, gender: 'F' });
function start(actors: ActorInit[], rules: Partial<WorldRules> = {}, seed = 'completa', size = 64): World {
  const w = createWorld({ seed, mapSize: size, actors, rules: { ...RULES, ...rules } });
  const users = actors.filter((a) => a.userId).map((a) => a.userId!);
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, users);
  // Sin eventos al azar: cada prueba lanza los suyos.
  w.director.nextAt = Infinity;
  for (const a of w.actors) a.obj = null;
  return w;
}
function run(w: World, ms: number): WorldEvent[] {
  const users = w.actors.filter((a) => a.userId && a.alive).map((a) => a.userId!);
  const ev: WorldEvent[] = [];
  for (let i = 0; i < ms / 100 && w.phase === 'en_curso'; i++) ev.push(...tick(w, 0, users));
  return ev;
}
const act = (w: World, id: string, a: Act) => actIntent(w, id, a);
const A = (w: World, id: string) => actorById(w, id)!;
const put = (a: ActorState, x: number, y: number) => Object.assign(a, { x, y, route: null });
const give = (a: ActorState, k: ItemKey, n = 1) => addItem(a.inv, k, n, 99);
function findCell(w: World, ok: (x: number, y: number) => boolean): { x: number; y: number } {
  for (let y = 3; y < w.map.size - 3; y++) for (let x = 3; x < w.map.size - 3; x++) if (ok(x, y)) return { x, y };
  throw new Error('no hay casilla');
}
const land = (w: World, x: number, y: number) => inBounds(w.map, x, y) && [T.PRADERA, T.CAMINO, T.BOSQUE].includes(tileAt(w.map, x, y) as never);
const open3 = (w: World) => findCell(w, (x, y) => [0, 1, 2, 3].every((dx) => land(w, x + dx, y) && land(w, x + dx, y + 1)));

describe('fuego, frío y refugio (GDD §4 y §8)', () => {
  it('encender un fuego, cocinar solo a su lado y que la lluvia lo apague (salvo bajo un refugio)', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    const c = open3(w);
    put(a, c.x, c.y);
    put(A(w, 'b'), c.x + 30 > w.map.size - 2 ? 1 : c.x + 30, c.y);
    a.inv = [];
    give(a, 'pescado');
    give(a, 'madera', 3);
    expect(() => act(w, 'a', { type: 'fabricar', recipe: 'asar' })).toThrow(/fuego/);
    expect(() => act(w, 'a', { type: 'fuego' })).toThrow(/yesca/);
    give(a, 'yesca');
    expect(() => act(w, 'a', { type: 'fuego' })).toThrow(/encendedor|pedernal/);
    give(a, 'pedernal');
    act(w, 'a', { type: 'fuego' });
    run(w, 6000);
    expect(w.props.filter((p) => p.kind === 'fuego')).toHaveLength(1);
    expect(computeView(w, 'u-a').actors.find((x) => x.id === 'a')!.self!.fire_here).toBe(true);
    act(w, 'a', { type: 'fabricar', recipe: 'asar' });
    run(w, 14_000);
    expect(a.inv.some((s) => s.k === 'pescadoAsado')).toBe(true);
    forceEvent(w, 'lluvia');
    run(w, 12_000);
    expect(w.props.filter((p) => p.kind === 'fuego')).toHaveLength(0);
  });

  it('de noche en la montaña se pasa frío, salvo junto al fuego o con la chaqueta', () => {
    const w = start([human('a'), human('b')], {}, 'frio', 96);
    const a = A(w, 'a');
    const m = findCell(w, (x, y) => tileAt(w.map, x, y) === T.MONTANA);
    put(a, m.x, m.y);
    w.nightUntil = w.t + 60_000;
    run(w, 3000);
    expect((a.fx.frio ?? 0) > w.t).toBe(true);
    give(a, 'chaqueta');
    act(w, 'a', { type: 'equipar', item: 'chaqueta' });
    run(w, 1500);
    expect(a.fx.frio).toBeUndefined();
  });

  it('el refugio deja esconderse en campo abierto y resguarda de la helada', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    const c = findCell(w, (x, y) => tileAt(w.map, x, y) === T.PRADERA);
    put(a, c.x, c.y);
    expect(() => act(w, 'a', { type: 'postura', stance: 'esconder' })).toThrow(/esconderse/);
    give(a, 'refugio');
    act(w, 'a', { type: 'montar' });
    run(w, 9000);
    expect(w.props.some((p) => p.kind === 'refugio' && p.owner === 'a')).toBe(true);
    act(w, 'a', { type: 'postura', stance: 'esconder' });
    run(w, 3000);
    expect(a.stance).toBe('esconder');
  });
});

describe('trampas, humo, bengalas, explosivos y antorcha (GDD §6 y §8)', () => {
  it('una trampa de lazo atrapa al rival, no a su dueño ni a su alianza, y solo la ven ellos', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => A(w, id));
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 3, p.y + 1);
    put(c, p.x + 3, p.y);
    w.alliances.push({ id: 99, members: ['a', 'c'], since: w.t });
    give(a, 'trampaLazo');
    act(w, 'a', { type: 'trampa', item: 'trampaLazo' });
    run(w, 7000);
    const trap = w.props.find((x) => x.kind === 'trampa')!;
    expect(trap).toBeTruthy();
    expect(propsFor(w, 'u-a').some((x) => x.kind === 'trampa')).toBe(true);
    expect(propsFor(w, 'u-c').some((x) => x.kind === 'trampa')).toBe(true);
    expect(propsFor(w, 'u-b').some((x) => x.kind === 'trampa')).toBe(false);
    // La aliada pasa por encima sin que salte; el rival, no.
    put(c, trap.x, trap.y);
    run(w, 300);
    expect(w.props.includes(trap)).toBe(true);
    put(c, p.x + 3, p.y);
    const hp0 = b.hp;
    put(b, trap.x, trap.y);
    run(w, 300);
    expect(w.props.includes(trap)).toBe(false);
    expect((b.fx.atrapado ?? 0) > w.t).toBe(true);
    expect(b.hp).toBeLessThan(hp0);
    expect(() => moveIntent(w, 'b', { x: trap.x + 2, y: trap.y })).toThrow(/atrapado/);
  });

  it('buscar descubre las trampas cercanas', () => {
    const w = start([human('a'), human('b')]);
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const p = open3(w);
    put(a, p.x, p.y);
    give(a, 'trampaPinchos');
    a.build!.attributes.ingenio = 6;
    act(w, 'a', { type: 'trampa', item: 'trampaPinchos' });
    run(w, 7000);
    put(a, p.x + 20 < w.map.size - 2 ? p.x + 20 : 2, p.y);
    put(b, p.x + 1, p.y + 1);
    w.searched = [];
    act(w, 'b', { type: 'buscar' });
    run(w, 9000);
    expect(propsFor(w, 'u-b').some((x) => x.kind === 'trampa')).toBe(true);
  });

  it('el humo tapa a quien está dentro y en combate sirve para escapar', () => {
    const w = start([human('a'), human('b')]);
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 1, p.y);
    act(w, 'b', { type: 'atacar', target: 'a' });
    expect(a.enc).not.toBeNull();
    give(a, 'humo');
    act(w, 'a', { type: 'usar', item: 'humo' });
    expect(a.enc).toBeNull();
    expect(w.encounters).toHaveLength(0);
    run(w, 3000);
    expect(seenBy(w, b).has('a')).toBe(false);
  });

  it('la bengala deja ver a todos a quien está escondido dentro', () => {
    const w = start([human('a'), human('b')], { visibility: 'niebla' });
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const forest = findCell(w, (x, y) => tileAt(w.map, x, y) === T.DENSO);
    put(b, forest.x, forest.y);
    b.stance = 'esconder';
    const q = findCell(w, (x, y) => land(w, x, y) && Math.hypot(x - forest.x, y - forest.y) > 10 && Math.hypot(x - forest.x, y - forest.y) < 13);
    put(a, q.x, q.y);
    expect(seenBy(w, a).has('b')).toBe(false);
    give(a, 'bengala');
    act(w, 'a', { type: 'lanzar', item: 'bengala', x: forest.x, y: forest.y });
    expect(seenBy(w, a).has('b')).toBe(true);
  });

  it('el explosivo estalla a los 2 s, hiere alrededor y la baja es de quien lo lanzó', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => A(w, id));
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 3, p.y);
    put(c, p.x + 3, p.y + 1);
    give(a, 'explosivo');
    b.hp = 10;
    const hpc = c.hp;
    act(w, 'a', { type: 'lanzar', item: 'explosivo', x: p.x + 3, y: p.y });
    run(w, 1500);
    expect(b.alive).toBe(true);
    const ev = run(w, 1000);
    expect(ev.some((e) => e.type === 'explosion')).toBe(true);
    expect(b.alive).toBe(false);
    expect(b.cause).toBe('explosivo');
    expect(a.kills).toBe(1);
    expect(c.hp).toBeLessThan(hpc);
  });

  it('la antorcha alumbra de noche, impide esconderse y se consume', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    w.night = true;
    w.nightUntil = w.t + 600_000;
    const v0 = visionAt(w, a, a);
    give(a, 'antorcha');
    act(w, 'a', { type: 'usar', item: 'antorcha' });
    expect(visionAt(w, a, a)).toBeGreaterThan(v0);
    a.inv.find((s) => s.k === 'antorcha')!.u = 3;
    run(w, 4000);
    expect(a.inv.some((s) => s.k === 'antorcha')).toBe(false);
    expect(a.torch).toBe(false);
  });
});

describe('pactos, trueques, información, robo e historial (GDD §6 y §10)', () => {
  it('pacto de no agresión: atacar lo rompe (−15 de reputación) y cumplirlo da reputación', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => A(w, id));
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 1, p.y);
    put(c, p.x + 2, p.y + 1);
    act(w, 'a', { type: 'pacto', target: 'b', min: 5 });
    act(w, 'b', { type: 'responder', offer: w.offers[0].id, yes: true });
    expect(w.pacts).toHaveLength(1);
    const rep = a.rep;
    const ev = act(w, 'a', { type: 'atacar', target: 'b' });
    expect(ev.some((e) => e.type === 'pacto' && e.result === 'roto')).toBe(true);
    expect(a.rep).toBe(rep - 15);
    expect(w.relations.some((r) => r.kind === 'pactoRoto' && r.pub)).toBe(true);
    // Pacto que se cumple.
    act(w, 'c', { type: 'pacto', target: 'b', min: 5 });
    act(w, 'b', { type: 'responder', offer: w.offers.find((o) => o.from === 'c')!.id, yes: true });
    const repc = c.rep;
    w.pacts.find((x) => x.a === 'c' || x.b === 'c')!.until = w.t + 500;
    run(w, 1500);
    expect(c.rep).toBe(repc + 3);
  });

  it('trueque atómico: cambian los dos objetos o ninguno', () => {
    const w = start([human('a'), human('b')]);
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 1, p.y);
    a.inv = [];
    b.inv = [];
    give(a, 'racion');
    give(b, 'vendas');
    act(w, 'a', { type: 'trueque', target: 'b', give: 'racion', get: 'vendas' });
    act(w, 'b', { type: 'responder', offer: w.offers[0].id, yes: true });
    expect(a.inv.map((s) => s.k)).toEqual(['vendas']);
    expect(b.inv.map((s) => s.k)).toEqual(['racion']);
    expect(w.relations.some((r) => r.kind === 'trueque')).toBe(true);
    // Sin lo pedido, no se cambia nada.
    act(w, 'a', { type: 'trueque', target: 'b', give: 'vendas', get: 'cuchillo' });
    expect(() => act(w, 'b', { type: 'responder', offer: w.offers[0].id, yes: true })).toThrow();
    expect(a.inv.map((s) => s.k)).toEqual(['vendas']);
  });

  it('compartir información pasa las regiones descubiertas y robar a un aliado es traición', () => {
    const w = start([human('a'), human('b')]);
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 1, p.y);
    a.explored = 0b1111;
    b.explored = 0b0001;
    act(w, 'a', { type: 'informar', target: 'b' });
    expect(b.explored & 0b1111).toBe(0b1111);
    w.alliances.push({ id: 7, members: ['a', 'b'], since: w.t });
    give(b, 'racion');
    act(w, 'a', { type: 'robar', target: 'b' });
    const ev = run(w, 3500);
    expect(ev.some((e) => e.type === 'traicion' && e.by === 'a')).toBe(true);
    expect(w.relations.some((r) => r.kind === 'traicion' && r.a === 'a')).toBe(true);
    expect(computeView(w, 'u-b').actors.find((x) => x.id === 'b')!.self!.relations!.length).toBeGreaterThan(0);
  });
});

describe('combates de más de dos (GDD §9.9)', () => {
  it('dos contra dos son dos duelos; tres contra uno, un duelo y dos que flanquean; al caer uno, relevo', () => {
    const w = start(['a', 'b', 'c', 'd'].map((id) => human(id)));
    const ids = ['a', 'b', 'c', 'd'];
    const p = open3(w);
    ids.forEach((id, i) => put(A(w, id), p.x + (i % 2), p.y + Math.floor(i / 2)));
    w.alliances.push({ id: 1, members: ['a', 'b'], since: w.t }, { id: 2, members: ['c', 'd'], since: w.t });
    act(w, 'a', { type: 'atacar', target: 'c' });
    const e = w.encounters[0];
    expect(e.sides[0].sort()).toEqual(['a', 'b']);
    expect(e.sides[1].sort()).toEqual(['c', 'd']);
    expect(e.duels).toHaveLength(2);
    const v = combatView(w, A(w, 'b'))!;
    expect(v.support).toBe(false);
    expect(v.roster).toHaveLength(4);

    const w2 = start(['a', 'b', 'c', 'd'].map((id) => human(id)), {}, 'tres');
    const q = open3(w2);
    ids.forEach((id, i) => put(A(w2, id), q.x + (i % 2), q.y + Math.floor(i / 2)));
    w2.alliances.push({ id: 1, members: ['a', 'b', 'c'], since: w2.t });
    act(w2, 'a', { type: 'atacar', target: 'd' });
    const e2 = w2.encounters[0];
    expect(e2.duels).toHaveLength(1);
    expect(combatView(w2, A(w2, 'b'))!.support).toBe(true);
    // Si cae quien peleaba con d, otro de su bando toma el relevo.
    A(w2, 'a').hp = 1;
    e2.duels[0].combat.fighters[0].hp = 1;
    for (let i = 0; i < 40 && A(w2, 'a').alive && w2.encounters.length; i++) run(w2, 2500);
    if (!A(w2, 'a').alive && w2.encounters.length) expect(w2.encounters[0].duels[0].a === 'b' || w2.encounters[0].duels[0].a === 'c').toBe(true);
  });
});

describe('favor, mecenas, objetivos y victoria de distrito (GDD §2, §5.7 y §11)', () => {
  it('la primera sangre da favor y los mecenas envían en 20 s por favor', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const p = open3(w);
    put(a, p.x, p.y);
    put(b, p.x + 1, p.y);
    b.hp = 1;
    give(a, 'machete');
    act(w, 'a', { type: 'equipar', item: 'machete' });
    act(w, 'a', { type: 'atacar', target: 'b' });
    for (let i = 0; i < 20 && b.alive; i++) run(w, 2500);
    expect(b.alive).toBe(false);
    expect(a.favor).toBeGreaterThanOrEqual(40);
    expect(w.firstBlood).toBe(true);
    const favor = a.favor;
    a.inv = [];
    act(w, 'a', { type: 'mecenas', item: 'vendas' });
    expect(a.favor).toBeLessThan(favor);
    expect(w.props.some((x) => x.kind === 'dron' && x.owner === 'a')).toBe(true);
    run(w, 21_000);
    expect(a.inv.some((s) => s.k === 'vendas')).toBe(true);
  });

  it('cada uno recibe un objetivo secreto y cumplirlo da +40 de favor y un premio', () => {
    const w0 = createWorld({ seed: 'obj', mapSize: 64, actors: ['a', 'b', 'c'].map((id) => human(id)), rules: RULES });
    expect(w0.actors.every((a) => a.obj && !a.obj.done)).toBe(true);
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    a.obj = { key: 'explorador', done: false };
    a.explored = 0b11111;
    const n = a.inv.length;
    run(w, 1500);
    expect(a.obj.done).toBe(true);
    expect(a.favor).toBeGreaterThanOrEqual(30);
    expect(a.inv.length).toBeGreaterThanOrEqual(n);
  });

  it('victoria de distrito: si los dos últimos son del mismo distrito, ganan juntos', () => {
    const w = start([human('a', 4), human('b', 4), human('c', 7)], { districtVictory: true });
    const ev = eliminate(w, 'c', 'abandono');
    expect(w.phase).toBe('terminada');
    expect([w.winnerId, w.coWinnerId].sort()).toEqual(['a', 'b']);
    expect(ev.some((e) => e.type === 'fin' && e.coWinnerId)).toBe(true);
    expect(A(w, 'a').place).toBe(1);
    expect(A(w, 'b').place).toBe(1);
    // Sin la opción, sigue la partida.
    const w2 = start([human('a', 4), human('b', 4), human('c', 7)]);
    eliminate(w2, 'c', 'abandono');
    expect(w2.phase).toBe('en_curso');
  });
});

describe('el catálogo completo de eventos (GDD §12)', () => {
  it('los 32 eventos se pueden lanzar y terminan sin dejar nada a medias', () => {
    const NEW: EventKey[] = ['bestias', 'inundacion', 'derrumbe', 'temblor', 'minas', 'sellado', 'mercado', 'rumor', 'dilema', 'tregua', 'mision', 'cenizas', 'intercambio', 'espejismo', 'marea', 'noche', 'loteria'];
    expect(EVENT_KEYS).toHaveLength(32);
    for (const k of NEW) expect(EVENT_KEYS).toContain(k);
    const ran: EventKey[] = [];
    for (const key of NEW) {
      const w = start(['a', 'b', 'c', 'd', 'e'].map((id) => human(id)), {}, 'ev-' + key, 96);
      w.alliances.push({ id: 50, members: ['a', 'b'], since: w.t });
      for (const a of w.actors) {
        a.favor = 30;
        a.obj = { key: 'armero', done: false };
        give(a, 'racion');
        give(a, 'vendas');
      }
      if (key === 'noche') w.night = false;
      forceEvent(w, key);
      const started = w.events.some((e) => e.key === key);
      if (!started) continue; // algunos piden condiciones del mapa (agua, rocas…) que esta semilla puede no tener
      ran.push(key);
      for (let i = 0; i < 400 && w.events.some((e) => e.key === key) && w.phase === 'en_curso'; i++) run(w, 1000);
      expect(w.events.some((e) => e.key === key), key).toBe(false);
      if (key === 'inundacion' || key === 'marea') expect(w.flood, key).toHaveLength(0);
      if (key === 'derrumbe') expect(w.rubble, key).toHaveLength(0);
      if (key === 'bestias') expect(w.props.some((p) => p.kind === 'bestia'), key).toBe(false);
      if (key === 'minas') expect(w.props.some((p) => p.kind === 'mina'), key).toBe(false);
    }
    expect(ran.length, `sin lanzar: ${NEW.filter((k) => !ran.includes(k)).join(', ')}`).toBeGreaterThanOrEqual(16);
  });

  it('el derrumbe corta el paso, la inundación cuenta como agua y el cliente lo recibe', () => {
    const w = start(['a', 'b', 'c'].map((id) => human(id)), {}, 'capas', 96);
    forceEvent(w, 'derrumbe');
    run(w, 13_000);
    expect(w.rubble.length).toBeGreaterThan(0);
    const i = w.rubble[0];
    const S = w.map.size;
    const cell = { x: i % S, y: Math.floor(i / S) };
    const a = A(w, 'a');
    const plan = planRoute(arenaMap(w), { x: a.x, y: a.y, route: null }, cell, w.t, 1, a.costs);
    expect(plan.ok).toBe(false);
    const snap = snapshotFor(w, 'm', 'u-a', 0, []);
    expect(snap.rubble).toEqual(w.rubble);
  });

  it('bestias que cazan y temen el fuego; tregua forzada sin ataques; noche eterna', () => {
    const w = start(['a', 'b', 'c'].map((id) => human(id)), {}, 'bestias', 96);
    forceEvent(w, 'bestias');
    run(w, 13_000);
    const beasts = w.props.filter((p) => p.kind === 'bestia');
    expect(beasts.length).toBeGreaterThanOrEqual(2);
    expect(propsFor(w, 'u-a').filter((p) => p.kind === 'bestia').length).toBe(beasts.length);
    forceEvent(w, 'tregua');
    run(w, 11_000);
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    put(b, a.x + 1, a.y);
    expect(() => act(w, 'a', { type: 'atacar', target: 'b' })).toThrow(/Tregua/);
    w.night = false;
    forceEvent(w, 'noche');
    run(w, 11_000);
    expect(w.night).toBe(true);
  });

  it('dilema: siempre atrapa a uno de la alianza (0.9.2: antes, a veces a nadie, y la partida se caía)', () => {
    for (let i = 0; i < 30; i++) {
      const w = start(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => human(id)), {}, `dilema-${i}`, 64);
      w.alliances.push({ id: 9, members: ['a', 'b'], since: w.t });
      expect(() => forceEvent(w, 'dilema')).not.toThrow();
    }
  });

  it('dilema: el aliado atrapado se libera en 4 s a su lado', () => {
    const w = start(['a', 'b', 'c'].map((id) => human(id)), {}, 'dilema', 96);
    w.alliances.push({ id: 9, members: ['a', 'b'], since: w.t });
    const [a, b] = [A(w, 'a'), A(w, 'b')];
    const p = findCell(w, (x, y) => land(w, x, y) && land(w, x + 1, y));
    put(a, p.x, p.y);
    put(b, p.x + 1, p.y);
    forceEvent(w, 'dilema');
    run(w, 11_000);
    const trapped = [a, b].find((x) => (x.fx.atrapado ?? 0) > w.t)!;
    expect(trapped).toBeTruthy();
    const other = trapped === a ? b : a;
    act(w, other.id, { type: 'liberar', target: trapped.id });
    run(w, 5000);
    expect(trapped.fx.atrapado).toBeUndefined();
    expect(w.relations.some((r) => r.kind === 'rescate')).toBe(true);
  });

  it('una partida de bots con todo esto sigue siendo determinista', () => {
    const bots = (seed: string) => {
      const actors: ActorInit[] = Array.from({ length: 10 }, (_, i) => ({ id: `b${i}`, kind: 'bot' as const, userId: null, character: char(`B${i}`), district: (i % 12) + 1, gender: 'M' as const, bot: { difficulty: 'normal' as const, personality: 'estratega' as const, playstyle: 'equilibrado' as const } }));
      const w = createWorld({ seed, mapSize: 64, actors, rules: { ...RULES, events: 'caos' } });
      for (let i = 0; i < 6 * 60 * 10 && w.phase !== 'terminada'; i++) tick(w, 0, []);
      return w;
    };
    expect(hashWorld(bots('det'))).toBe(hashWorld(bots('det')));
  }, 60_000);
});
