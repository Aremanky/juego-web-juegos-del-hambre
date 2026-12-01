import { describe, expect, it } from 'vitest';
import { ARCHETYPES, defaultCharacter, type Character } from '@ceniza/shared';
import { T, actIntent, actorById, addProp, createWorld, findPath, hazardCells, hazardsFor, moveIntent, propsFor, tick, type ActorInit, type GameMap, type World, type WorldEvent, type WorldRules } from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => {
  const a = ARCHETYPES.find((x) => x.key === 'equilibrado')!;
  return { ...defaultCharacter({ name, seed: name }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
};
const human = (id: string, district: number): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district, gender: 'F' });
const flat = (size: number): GameMap => ({ size, tiles: new Uint8Array(size * size).fill(T.PRADERA), heights: new Uint8Array(size * size), center: { x: 0, y: 0 }, pois: [], rivers: [], roads: [] });
const idx = (m: GameMap, x: number, y: number) => y * m.size + x;

function start(): World {
  const w = createWorld({ seed: 'trampas', mapSize: 64, actors: [human('yo', 2), human('aliada', 3), human('otro', 4)], rules: RULES });
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, ['u-yo', 'u-aliada', 'u-otro']);
  w.director.nextAt = Infinity;
  return w;
}

describe('rutas que esquivan trampas conocidas', () => {
  it('A* rodea una casilla a evitar, pero pasa si es el único camino', () => {
    const m = flat(12);
    const avoid = new Set([idx(m, 5, 5)]);
    const p = findPath(m, { x: 2, y: 5 }, { x: 8, y: 5 }, undefined, undefined, avoid)!;
    expect(p.some((c) => c.x === 5 && c.y === 5)).toBe(false);
    expect(p.length).toBeLessThanOrEqual(7);
    // Un derrumbe con una sola casilla de paso: la trampa no lo cierra.
    const wall: GameMap = { ...flat(12), blocked: new Uint8Array(144) };
    for (let y = 0; y < 12; y++) if (y !== 5) wall.blocked![idx(wall, 5, y)] = 1;
    const q = findPath(wall, { x: 2, y: 5 }, { x: 8, y: 5 }, undefined, undefined, new Set([idx(wall, 5, 5)]))!;
    expect(q.some((c) => c.x === 5 && c.y === 5)).toBe(true);
  });

  it('se evitan las trampas ajenas que conoce su alianza y las minas descubiertas, no las propias ni las ocultas', () => {
    const w = start();
    const yo = actorById(w, 'yo')!;
    const aliada = actorById(w, 'aliada')!;
    w.alliances.push({ id: 1, members: ['yo', 'aliada'], since: w.t });
    const t1 = addProp(w, { kind: 'trampa', x: 10, y: 10, owner: 'otro', sub: 'lazo', known: ['yo'] });
    const t2 = addProp(w, { kind: 'trampa', x: 11, y: 10, owner: 'otro', sub: 'lazo', known: ['aliada'] });
    addProp(w, { kind: 'trampa', x: 12, y: 10, owner: 'otro', sub: 'pinchos', known: [] });
    addProp(w, { kind: 'trampa', x: 13, y: 10, owner: 'aliada', sub: 'lazo', known: [] });
    const mina = addProp(w, { kind: 'mina', x: 14, y: 10, known: ['yo'] });
    const n = w.map.size;
    expect([...hazardsFor(w, yo)].sort((a, b) => a - b)).toEqual([t1, t2, mina].map((p) => p.y * n + p.x).sort((a, b) => a - b));
    // La web lo saca de lo que ve (los objetos que le llegan): da lo mismo.
    expect([...hazardCells(n, propsFor(w, 'u-yo'))].sort((a, b) => a - b)).toEqual([...hazardsFor(w, yo)].sort((a, b) => a - b));
    expect(hazardsFor(w, aliada).has(13 + 10 * n)).toBe(false);
  });

  it('una orden de ir no pisa una trampa ajena conocida que estaba en línea recta', () => {
    const w = start();
    const yo = actorById(w, 'yo')!;
    const c = { x: Math.round(yo.x), y: Math.round(yo.y) };
    // Suelo llano alrededor para que la línea recta sea el camino natural.
    for (let x = c.x - 2; x <= c.x + 8; x++) for (let y = c.y - 3; y <= c.y + 3; y++) w.map.tiles[y * w.map.size + x] = T.PRADERA;
    addProp(w, { kind: 'trampa', x: c.x + 3, y: c.y, owner: 'otro', sub: 'pinchos', known: ['yo'] });
    moveIntent(w, 'yo', { x: c.x + 6, y: c.y });
    const cells = yo.route!.cells;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < cells.length; i += 2) pts.push({ x: cells[i], y: cells[i + 1] });
    expect(pts.some((p) => p.x === c.x + 3 && p.y === c.y)).toBe(false);
    expect(pts[pts.length - 1]).toEqual({ x: c.x + 6, y: c.y });
  });
});

describe('bestias que buscan camino (0.9.2)', () => {
  it('rodean un lago en lugar de quedarse en la orilla', () => {
    const w = start();
    const S = w.map.size;
    const cx = 32;
    const cy = 26;
    // Pradera con un muro de agua en medio y un paso 9 casillas más abajo.
    for (let y = cy - 12; y <= cy + 14; y++) for (let x = cx - 10; x <= cx + 10; x++) w.map.tiles[y * S + x] = x === cx && y !== cy + 9 ? T.AGUA : T.PRADERA;
    for (const a of w.actors) Object.assign(a, { x: 2, y: 2, route: null });
    const presa = actorById(w, 'otro')!;
    Object.assign(presa, { x: cx + 3, y: cy, route: null });
    const b = addProp(w, { kind: 'bestia', x: cx - 3, y: cy, hp: 45, eventId: 0, until: w.t + 600_000, nextAt: 0 });
    const hp0 = presa.hp;
    let best = Infinity;
    for (let i = 0; i < 400 && presa.hp === hp0; i++) {
      tick(w, 0, ['u-yo', 'u-aliada', 'u-otro']);
      best = Math.min(best, Math.hypot(b.x - presa.x, b.y - presa.y));
    }
    expect(best).toBeLessThan(1);
    expect(presa.hp).toBeLessThan(hp0);
  });
});

describe('bots que negocian (0.9.2)', () => {
  const bot = (id: string, district: number, personality: 'cooperativo' | 'pacifico' = 'cooperativo'): ActorInit => ({ id, kind: 'bot', userId: null, character: char(id), district, gender: 'M', bot: { difficulty: 'normal', personality, playstyle: 'diplomatico' } });

  it('si le piden algo que no tiene pero tiene otra cosa de lo mismo, contraoferta (y el otro la acepta)', () => {
    const w = createWorld({ seed: 'regateo', mapSize: 64, actors: [bot('a', 2), bot('b', 3)], rules: RULES });
    for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, []);
    w.director.nextAt = Infinity;
    const a = actorById(w, 'a')!;
    const b = actorById(w, 'b')!;
    Object.assign(b, { x: a.x + 1, y: a.y, route: null });
    a.inv = [{ k: 'raices', n: 2 }];
    b.inv = [{ k: 'cantimplora', n: 1, u: 3 }];
    a.water = 15;
    b.water = 95;
    b.food = 30;
    // a pide agua potable (que b no lleva) a cambio de raíces.
    actIntent(w, 'a', { type: 'trueque', target: 'b', give: 'raices', get: 'aguaPotable' });
    const ev: WorldEvent[] = [];
    for (let i = 0; i < 60; i++) ev.push(...tick(w, 0, []));
    expect(ev.some((e) => e.type === 'oferta' && e.offer.from === 'b' && e.offer.give === 'cantimplora' && e.offer.get === 'raices')).toBe(true);
    expect(w.relations.some((r) => r.kind === 'trueque')).toBe(true);
    expect(a.inv.some((s) => s.k === 'cantimplora')).toBe(true);
  });

  it('en partidas de bots hay pactos y trueques (antes casi ninguno), y siguen terminando', () => {
    const actors: ActorInit[] = Array.from({ length: 12 }, (_, i) => ({
      ...bot(`b${i}`, (i % 12) + 1),
      bot: { difficulty: 'normal' as const, personality: (['cooperativo', 'pacifico', 'estratega', 'cauteloso'] as const)[i % 4], playstyle: (['diplomatico', 'equilibrado', 'superviviente'] as const)[i % 3] },
    }));
    const w = createWorld({ seed: 'negocian', mapSize: 64, actors, rules: { ...RULES, pace: 'estandar', zone: 'normal', events: 'media' } });
    // Con todos de carácter pacífico, la partida se alarga (hasta 41 min en esta semilla), dentro de los 30–50 de Estándar.
    for (let i = 0; i < 50 * 60 * 10 && w.phase !== 'terminada'; i++) tick(w, 0, []);
    expect(w.phase).toBe('terminada');
    expect(w.relations.filter((r) => r.kind === 'pacto').length).toBeGreaterThanOrEqual(2);
  }, 60_000);
});
