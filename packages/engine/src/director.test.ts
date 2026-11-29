import { describe, expect, it } from 'vitest';
import { ARCHETYPES, PERSONALITY_KEYS, PLAYSTYLE_KEYS, ZONE, computeDerived, defaultCharacter, zoneCircleAt, type Character } from '@ceniza/shared';
import {
  T,
  actIntent,
  actorById,
  createWorld,
  forceEvent,
  hurt,
  inBounds,
  planZone,
  positionAt,
  searchKind,
  seenBy,
  think,
  tick,
  tileAt,
  zoneGoal,
  zoneView,
  type ActorInit,
  type World,
  type WorldEvent,
  type WorldRules,
} from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100, pace: 'estandar', zone: 'normal', events: 'media' };
const char = (name: string, over: Partial<Character> = {}): Character => ({ ...defaultCharacter({ name, seed: name }), ...over });
const human = (id: string, district = 2): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district, gender: 'F' });
const bot = (id: string): ActorInit => ({ id, kind: 'bot', userId: null, character: char(id), district: 3, gender: 'M', bot: { difficulty: 'normal', personality: 'estratega', playstyle: 'equilibrado' } });

function start(actors: ActorInit[], rules: Partial<WorldRules> = {}, seed = 'fase9', size = 64): World {
  const w = createWorld({ seed, mapSize: size, actors, rules: { ...RULES, ...rules } });
  const users = actors.filter((a) => a.userId).map((a) => a.userId!);
  for (let now = 100; w.phase !== 'en_curso'; now += 100) tick(w, now, users);
  return w;
}
function run(w: World, ms: number): WorldEvent[] {
  const users = w.actors.filter((a) => a.userId && a.alive).map((a) => a.userId!);
  const ev: WorldEvent[] = [];
  for (let i = 0; i < ms / 100 && w.phase === 'en_curso'; i++) ev.push(...tick(w, 0, users));
  return ev;
}
const A = (w: World, id: string) => actorById(w, id)!;
const put = (w: World, id: string, x: number, y: number) => Object.assign(A(w, id), { x, y, route: null });
const full = (w: World) => {
  for (const a of w.actors) Object.assign(a, { hp: computeDerived(a.build!).maxHp, water: 100, food: 100 });
};

describe('zona segura (GDD §7.3)', () => {
  it('cinco cierres anidados dentro del mapa, más el derrumbe final; determinista y según la sala', () => {
    const w = start([human('a'), human('b')]);
    const z = w.zone!;
    expect(z.stages).toHaveLength(ZONE.radii.length + 1);
    let prev = z.start;
    for (const s of z.stages) {
      expect(Math.hypot(s.to.x - prev.x, s.to.y - prev.y) + s.to.r).toBeLessThanOrEqual(prev.r + 0.6);
      expect(inBounds(w.map, s.to.x, s.to.y)).toBe(true);
      expect(s.closeAt - s.warnAt).toBe(30_000);
      expect(s.warnAt).toBeGreaterThanOrEqual(prev === z.start ? 0 : 0);
      prev = s.to;
    }
    const again = planZone(w.seed, w.map, w.rules);
    expect(again).toEqual(z);
    expect(planZone(w.seed, w.map, { ...w.rules, zone: 'desactivada' })).toBeNull();
    expect(planZone(w.seed, w.map, { ...w.rules, pace: 'ilimitada' })).toBeNull();
    const slow = planZone(w.seed, w.map, { ...w.rules, zone: 'lenta' })!;
    const fast = planZone(w.seed, w.map, { ...w.rules, zone: 'rapida' })!;
    expect(slow.stages[0].warnAt).toBeGreaterThan(fast.stages[0].warnAt);
    // Estándar: el último cierre de verdad termina antes de los 40 min de la duración objetivo.
    expect(z.stages[ZONE.radii.length - 1].doneAt).toBeLessThan(40 * 60_000);
  });

  it('el centro del siguiente círculo no se conoce hasta el aviso', () => {
    const w = start([human('a'), human('b')]);
    const s = w.zone!.stages[0];
    w.t = s.warnAt - 1000;
    expect(zoneView(w)!.to).toEqual(w.zone!.start);
    w.t = s.warnAt + 1000;
    expect(zoneView(w)!.to).toEqual(s.to);
  });

  it('fuera se pierde salud sin pasar nunca del 35 % por minuto, aunque además haya rayos y fuego', () => {
    const w = start([human('a'), human('b', 5), human('c')]);
    const a = A(w, 'a');
    const max = computeDerived(a.build!).maxHp;
    const zone = w.zone!;
    w.t = zone.stages[4].doneAt + 1000;
    const c = zone.stages[4].to;
    const far = { x: c.x > w.map.size / 2 ? 2 : w.map.size - 3, y: c.y > w.map.size / 2 ? 2 : w.map.size - 3 };
    put(w, 'a', far.x, far.y);
    put(w, 'c', c.x, c.y);
    full(w);
    w.director.nextAt = Infinity; // sin eventos que curen (Ronda de clemencia) en medio de la medida
    const hp0 = a.hp;
    for (let i = 0; i < 60; i++) {
      hurt(w, a, max * 0.2, 'evento', []); // un rayo por segundo, para probar el tope
      run(w, 1000);
      if (!a.alive) break;
    }
    expect(hp0 - a.hp).toBeLessThanOrEqual(max * 0.35 + 0.01);
    expect(hp0 - a.hp).toBeGreaterThan(max * 0.3);
  });
});

describe('etapas y Director (GDD §2 y §12)', () => {
  it('pasa del estallido al desarrollo, a la intensificación y al final, y lo anuncia', () => {
    const w = start([human('a'), human('b'), human('c'), human('d'), human('e')], { events: 'baja' });
    const seen: string[] = [];
    const t0 = w.t;
    for (const at of [t0 + 3 * 60_000 + 1000, w.zone!.stages[0].warnAt + 1000, w.zone!.stages[4].warnAt + 1000]) {
      w.t = at - 1000;
      full(w);
      for (const e of run(w, 1100)) if (e.type === 'etapa') seen.push(e.stage);
    }
    expect(seen).toEqual(['desarrollo', 'intensificacion', 'final']);
  });

  it('envío de suministros: aviso de 20 s con la caja marcada y luego el botín en ese sitio', () => {
    const w = start([human('a'), human('b')]);
    const ev = forceEvent(w, 'suministros');
    const warn = ev.find((e) => e.type === 'evento');
    expect(warn && warn.type === 'evento' && warn.phase).toBe('aviso');
    const box = w.marks.find((m) => m.kind === 'caja')!;
    expect(box).toBeTruthy();
    expect(w.drops.some((d) => d.x === box.x && d.y === box.y)).toBe(false);
    run(w, 21_000);
    expect(w.drops.filter((d) => d.x === box.x && d.y === box.y).length).toBeGreaterThanOrEqual(1);
  });

  it('todo lo dañino avisa con 10 s o más', () => {
    const w = start([human('a'), human('b')]);
    w.night = true;
    for (const key of ['tormenta', 'incendio', 'helada'] as const) {
      const ev = forceEvent(w, key);
      const e = ev.find((x) => x.type === 'evento');
      if (e && e.type === 'evento') expect((e.at ?? 0) - w.t).toBeGreaterThanOrEqual(10_000);
    }
  });

  it('el Ojo de los Arquitectos destapa a los escondidos y la niebla espesa tapa aunque la sala sea visible', () => {
    const w = start([human('a'), human('b')]);
    const forest = (() => {
      for (let y = 3; y < w.map.size - 3; y++) for (let x = 3; x < w.map.size - 10; x++) if (tileAt(w.map, x, y) === T.BOSQUE || tileAt(w.map, x, y) === T.DENSO) return { x, y };
      throw new Error('sin bosque');
    })();
    put(w, 'a', forest.x, forest.y);
    put(w, 'b', forest.x + 7, forest.y);
    actIntent(w, 'a', { type: 'postura', stance: 'esconder' });
    run(w, 2500);
    expect(seenBy(w, A(w, 'b')).has('a')).toBe(false);
    forceEvent(w, 'ojo');
    run(w, 11_000); // el Director va por segundos: empieza como mucho 1 s después del aviso
    expect(seenBy(w, A(w, 'b')).has('a')).toBe(true);
    run(w, 10_000);
    expect(seenBy(w, A(w, 'b')).has('a')).toBe(false);
    // Niebla espesa: a 20 casillas no se ve a nadie.
    actIntent(w, 'a', { type: 'postura', stance: 'normal' });
    put(w, 'b', Math.min(w.map.size - 2, forest.x + 20), forest.y);
    expect(seenBy(w, A(w, 'b')).has('a')).toBe(true);
    forceEvent(w, 'niebla');
    run(w, 11_500);
    expect(seenBy(w, A(w, 'b')).has('a')).toBe(false);
  });

  it('el incendio solo arde en vegetación, deja ceniza sin botín y la lluvia lo apaga', () => {
    const w = start([human('a'), human('b')]);
    full(w);
    forceEvent(w, 'incendio');
    run(w, 40_000);
    const S = w.map.size;
    const cells = [...Object.keys(w.fire.burning).map(Number), ...w.fire.ash];
    expect(cells.length).toBeGreaterThan(0);
    for (const i of cells) expect([T.BOSQUE, T.DENSO, T.PRADERA] as number[]).toContain(tileAt(w.map, i % S, Math.floor(i / S)));
    run(w, 15_000);
    if (w.fire.ash.length) {
      const i = w.fire.ash[0];
      expect(searchKind(w, i % S, Math.floor(i / S))).toBe('agotado');
    }
    forceEvent(w, 'lluvia');
    run(w, 13_000);
    expect(Object.keys(w.fire.burning)).toHaveLength(0);
  });

  it('el rayo hiere a quien está debajo, salvo al Distrito V', () => {
    const w = start([human('a', 2), human('v', 5), human('c')]);
    full(w);
    forceEvent(w, 'tormenta');
    const e = w.events.find((x) => x.key === 'tormenta')!;
    run(w, e.startsAt - w.t + 100);
    w.marks.push({ kind: 'rayo', x: 10, y: 10, at: w.t + 500, until: w.t + 2000, eventId: e.id });
    w.marks.push({ kind: 'rayo', x: 30, y: 30, at: w.t + 500, until: w.t + 2000, eventId: e.id });
    put(w, 'a', 10, 10);
    put(w, 'v', 30, 30);
    const hpA = A(w, 'a').hp;
    const hpV = A(w, 'v').hp;
    run(w, 1100);
    expect(A(w, 'a').hp).toBeLessThan(hpA);
    expect(A(w, 'v').hp).toBe(hpV);
  });

  it('el Silencio calla a los bots y la sala decide el kit inicial y el tamaño de las alianzas', () => {
    const w = start([human('a'), human('b'), human('c')], { startingKit: 'basico', allianceMax: 2 });
    expect(A(w, 'a').inv.map((s) => s.k).sort()).toEqual(['aguaPotable', 'racion', 'vendas']);
    forceEvent(w, 'silencio');
    run(w, 11_500);
    expect(w.silentUntil).toBeGreaterThan(w.t);
    const c = w.map.center;
    put(w, 'a', c.x, c.y);
    put(w, 'b', c.x + 1, c.y);
    put(w, 'c', c.x + 2, c.y);
    const offer = actIntent(w, 'a', { type: 'aliarse', target: 'b' }).find((e) => e.type === 'oferta');
    actIntent(w, 'b', { type: 'responder', offer: offer && offer.type === 'oferta' ? offer.offer.id : -1, yes: true });
    expect(() => actIntent(w, 'a', { type: 'aliarse', target: 'c' })).toThrow(/como mucho 2/);
  });
});

describe('bots y zona', () => {
  it('un bot fuera del próximo círculo vuelve a la zona', () => {
    const w = start([human('h'), bot('b')]);
    const s = w.zone!.stages[1];
    w.t = s.warnAt + 2000;
    const goal = zoneGoal(w)!;
    const far = { x: goal.x > w.map.size / 2 ? 3 : w.map.size - 4, y: goal.y > w.map.size / 2 ? 3 : w.map.size - 4 };
    put(w, 'b', far.x, far.y);
    full(w);
    think(w, A(w, 'b'));
    const b = A(w, 'b');
    expect(b.mind!.action).toBe('zona');
    expect(Math.hypot(b.mind!.goal!.x - goal.x, b.mind!.goal!.y - goal.y)).toBeLessThanOrEqual(goal.r);
  });

  it('16 bots con zona y eventos terminan la partida antes de los 50 min (Estándar)', () => {
    const actors = Array.from({ length: 16 }, (_, i) => {
      const a = ARCHETYPES[i % ARCHETYPES.length];
      const c = { ...char(`B${i}`), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
      return { id: `b${i}`, kind: 'bot' as const, userId: null, character: c, district: (i % 12) + 1, gender: 'M' as const, bot: { difficulty: (['facil', 'normal', 'dificil', 'experto'] as const)[i % 4], personality: PERSONALITY_KEYS[i % PERSONALITY_KEYS.length], playstyle: PLAYSTYLE_KEYS[i % PLAYSTYLE_KEYS.length] } };
    });
    const w = createWorld({ seed: 's5', mapSize: 96, actors, rules: { ...RULES, visibility: 'niebla' } });
    const ev: WorldEvent[] = [];
    for (let i = 0; i < 50 * 60 * 10 && w.phase !== 'terminada'; i++) ev.push(...tick(w, 0, []));
    expect(w.phase).toBe('terminada');
    expect(ev.some((e) => e.type === 'evento')).toBe(true);
    expect(w.actors.filter((a) => a.alive)).toHaveLength(1);
    // Nadie ha muerto de golpe por un evento: todo lo dañino cabe en el tope del 35 % por minuto.
    for (const [id, log] of Object.entries(w.evDmg)) {
      const max = computeDerived(actorById(w, id)!.build!).maxHp;
      for (const [t] of log) expect(log.filter(([u]) => u > t - 60_000 && u <= t).reduce((s, [, d]) => s + d, 0)).toBeLessThanOrEqual(max * 0.35 + 0.01);
    }
  }, 60_000); // una partida entera: en la integración continua tarda más de los 5 s por defecto
});

void zoneCircleAt;
void positionAt;
