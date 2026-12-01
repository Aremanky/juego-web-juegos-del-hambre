import { describe, expect, it } from 'vitest';
import { RECIPES, addItem, defaultCharacter, type Act, type Character } from '@ceniza/shared';
import {
  ROUND_MS,
  T,
  actIntent,
  actorById,
  createWorld,
  eliminate,
  inBounds,
  moveIntent,
  restoreWorld,
  serializeWorld,
  summarizeMatch,
  tick,
  tileAt,
  type ActorInit,
  type ActorState,
  type LoggedEvent,
  type World,
  type WorldEvent,
  type WorldRules,
} from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 };
const char = (name: string): Character => defaultCharacter({ name, seed: name });
const human = (id: string): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id), district: 2, gender: 'F' });
const A = (w: World, id: string) => actorById(w, id)!;
const put = (a: ActorState, x: number, y: number) => Object.assign(a, { x, y, route: null });
const act = (w: World, id: string, a: Act) => actIntent(w, id, a);

/** Mundo en marcha que apunta todo lo que pasa, como el servidor en `match_events`. */
function start(actors: ActorInit[], rules: Partial<WorldRules> = {}, seed = 'fase10', size = 64): { w: World; log: LoggedEvent[]; run: (ms: number) => WorldEvent[]; note: (ev: WorldEvent[]) => WorldEvent[] } {
  const w = createWorld({ seed, mapSize: size, actors, rules: { ...RULES, ...rules } });
  const log: LoggedEvent[] = [];
  const note = (ev: WorldEvent[]) => {
    for (const e of ev) if (e.type !== 'nota') log.push({ t: w.t, e });
    return ev;
  };
  const users = () => w.actors.filter((a) => a.userId && a.alive).map((a) => a.userId!);
  for (let now = 100; w.phase !== 'en_curso'; now += 100) note(tick(w, now, users()));
  const run = (ms: number) => {
    const ev: WorldEvent[] = [];
    for (let i = 0; i < ms / 100 && w.phase === 'en_curso'; i++) ev.push(...note(tick(w, 0, users())));
    return ev;
  };
  return { w, log, run, note };
}

describe('estadísticas de la partida (GDD §14)', () => {
  it('un duelo cuenta el combate a los dos y el daño de cada golpe', () => {
    const { w, run, note } = start([human('aa'), human('bb'), human('cc')]);
    const [a, b] = [A(w, 'aa'), A(w, 'bb')];
    put(a, w.map.center.x, w.map.center.y);
    put(b, w.map.center.x + 1, w.map.center.y);
    addItem(a.inv, 'espadaCorta', 1, 99);
    a.eq.w = 'espadaCorta';
    const ev = [...note(act(w, 'aa', { type: 'atacar', target: 'bb' }))];
    act(w, 'aa', { type: 'combate', choice: 'atacar' });
    act(w, 'bb', { type: 'combate', choice: 'atacar' });
    ev.push(...run(ROUND_MS * 45));
    const hits: Record<string, number> = { aa: 0, bb: 0 };
    for (const e of ev) if (e.type === 'combate') for (const l of e.lines) {
      const m = /^(\S+) golpea a (\S+): −(\d+)/.exec(l);
      if (m) hits[m[1]] += Number(m[3]);
    }
    expect(a.st!.fights).toBe(1);
    expect(b.st!.fights).toBe(1);
    expect(a.st!.dealt).toBe(hits.aa);
    expect(b.st!.dealt).toBe(hits.bb);
    expect(hits.aa + hits.bb).toBeGreaterThan(0);
    expect(b.st!.taken).toBeGreaterThanOrEqual(hits.aa);
  });

  it('encontrar, fabricar y andar suman lo suyo', () => {
    const { w, run } = start([human('aa'), human('bb')]);
    const a = A(w, 'aa');
    a.obj = null;
    a.inv = [];
    put(a, w.map.center.x + 1, w.map.center.y);
    act(w, 'aa', { type: 'buscar' });
    run(3500);
    expect(a.st!.found).toBe(a.inv.reduce((n, s) => n + s.n, 0));
    expect(a.st!.found).toBeGreaterThan(0);
    a.inv = [];
    addItem(a.inv, 'palo', 1, 99);
    addItem(a.inv, 'piedra', 1, 99);
    addItem(a.inv, 'cuerda', 1, 99);
    act(w, 'aa', { type: 'fabricar', recipe: 'lanza' });
    run(20_000);
    expect(a.st!.crafted).toBe(RECIPES.lanza.n);
    // Seis casillas de pradera en línea: andarlas son unas 5 casillas recorridas.
    let row: { x: number; y: number } | null = null;
    for (let y = 4; y < w.map.size - 4 && !row; y++)
      for (let x = 4; x < w.map.size - 10 && !row; x++) if ([0, 1, 2, 3, 4, 5].every((i) => inBounds(w.map, x + i, y) && tileAt(w.map, x + i, y) === T.PRADERA)) row = { x, y };
    put(a, row!.x, row!.y);
    run(200);
    const before = a.st!.dist;
    moveIntent(w, 'aa', { x: row!.x + 5, y: row!.y });
    run(15_000);
    expect(a.x).toBe(row!.x + 5);
    expect(a.st!.dist - before).toBeGreaterThan(4.9);
    expect(a.st!.dist - before).toBeLessThan(5.6);
  });

  it('la traición guarda lo que duraba la alianza, y quien la rompe deja de ser fiel', () => {
    const { w, log, run, note } = start([human('aa'), human('bb'), human('cc')]);
    const [a, b] = [A(w, 'aa'), A(w, 'bb')];
    const o = w.map.center;
    put(a, o.x, o.y);
    put(b, o.x + 2, o.y);
    const offer = note(act(w, 'aa', { type: 'aliarse', target: 'bb' })).find((e) => e.type === 'oferta');
    note(act(w, 'bb', { type: 'responder', offer: offer!.type === 'oferta' ? offer!.offer.id : -1, yes: true }));
    run(90_000);
    put(b, o.x + 1, o.y);
    put(a, o.x, o.y);
    note(act(w, 'aa', { type: 'atacar', target: 'bb' }));
    expect(w.betrayals[0].ms).toBeGreaterThanOrEqual(90_000);
    eliminate(w, 'cc', 'abandono');
    eliminate(w, 'bb', 'abandono');
    const s = summarizeMatch(w, log, { matchId: 'm' });
    const pa = s.participants.find((p) => p.id === 'aa')!;
    const pb = s.participants.find((p) => p.id === 'bb')!;
    expect(pa.stats.alliances).toBe(1);
    expect(pa.stats.betrayals).toBe(1);
    expect(pa.loyal).toBe(false);
    expect(pb.loyal).toBe(true);
    expect(s.highlights.find((h) => h.key === 'traicion')!.actors).toEqual(['aa', 'bb']);
    expect(s.highlights.find((h) => h.key === 'alianza')!.value).toBeGreaterThanOrEqual(90_000);
    expect(s.timeline.map((e) => e.kind)).toContain('traicion');
    // Dónde pasó: la traición, donde estaba quien traiciona; la alianza, donde estaba quien la cerró.
    expect(s.timeline.find((e) => e.kind === 'traicion')).toMatchObject({ x: o.x, y: o.y });
    expect(s.timeline.find((e) => e.kind === 'alianza')).toMatchObject({ x: o.x + 2, y: o.y });
    expect(s.pairs.find((p) => p.a === 'aa' && p.b === 'bb')).toMatchObject({ allied: true, betrayed: 1 });
  });
});

describe('resumen de la partida', () => {
  it('una partida entera de bots: clasificación, momentos y cronología coherentes', () => {
    const actors: ActorInit[] = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, kind: 'bot', userId: null, character: char(`Bot${i}`), district: (i % 12) + 1, gender: 'M', bot: { difficulty: 'normal', personality: 'estratega', playstyle: 'equilibrado' } }));
    const { w, log, run } = start(actors, { pace: 'rapida', zone: 'rapida', events: 'media' }, 'resumen', 64);
    run(60 * 60_000);
    expect(w.phase).toBe('terminada');
    const s = summarizeMatch(w, log, { matchId: 'm1' });
    expect(s.participants).toHaveLength(8);
    expect(s.participants.map((p) => p.place)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(s.winnerId).toBe(s.participants[0].id);
    for (let i = 1; i < 8; i++) expect(s.participants[i - 1].survivedMs).toBeGreaterThanOrEqual(s.participants[i].survivedMs);
    expect(s.durationMs).toBe(s.participants[0].survivedMs);
    expect(s.timeline[0].kind).toBe('inicio');
    expect(s.timeline[0].t).toBe(0);
    expect(s.timeline[s.timeline.length - 1].kind).toBe('fin');
    for (let i = 1; i < s.timeline.length; i++) expect(s.timeline[i].t).toBeGreaterThanOrEqual(s.timeline[i - 1].t);
    expect(s.timeline.filter((e) => e.kind === 'eliminado' || e.kind === 'primeraSangre')).toHaveLength(7);
    const kills = log.filter((x) => x.e.type === 'eliminado' && x.e.killerId);
    expect(s.participants.reduce((n, p) => n + p.stats.kills, 0)).toBe(kills.length);
    expect(s.pairs.reduce((n, p) => n + (p.killed ?? 0), 0)).toBe(kills.length);
    if (kills.length) {
      const first = kills[0].e;
      expect(s.highlights.find((h) => h.key === 'primeraSangre')!.actors).toEqual(first.type === 'eliminado' ? [first.killerId, first.actorId] : []);
      expect(s.timeline.filter((e) => e.kind === 'primeraSangre')).toHaveLength(1);
    }
    for (const p of s.participants) for (const v of Object.values(p.stats)) expect(Number.isInteger(v) && v >= 0).toBe(true);
    expect(s.participants[0].stats.distance).toBeGreaterThan(0);
    expect(s.participants.some((p) => p.stats.dealt > 0)).toBe(true);
    // Cada cosa de la cronología lleva dónde pasó, dentro del mapa (salvo las etapas y los eventos de toda la arena).
    expect(s.mapSize).toBe(64);
    expect(s.timeline[0]).toMatchObject({ x: w.map.center.x, y: w.map.center.y });
    for (const e of s.timeline.filter((x) => x.kind !== 'etapa' && (x.kind !== 'evento' || x.x !== undefined))) {
      expect(e.x !== undefined && e.y !== undefined, `${e.kind}: ${e.text}`).toBe(true);
      expect(inBounds(w.map, Math.round(e.x!), Math.round(e.y!)), e.text).toBe(true);
    }
    const winner = A(w, s.winnerId!);
    expect(s.timeline[s.timeline.length - 1]).toMatchObject({ x: winner.x, y: winner.y });
    for (const z of s.timeline.filter((x) => x.kind === 'zona')) expect(z.r).toBeGreaterThan(0);
    for (const e of s.timeline.filter((x) => x.kind === 'eliminado')) {
      const who = A(w, e.actors[0]);
      expect([e.x, e.y]).toEqual([who.x, who.y]);
    }
  }, 60_000);

  it('una partida guardada antes de la 0.9 se resume con ceros y sin inventar momentos', () => {
    const { w } = start([human('aa'), human('bb')]);
    const j = serializeWorld(w) as unknown as { actors: Record<string, unknown>[]; moments?: unknown };
    for (const a of j.actors) delete a.st;
    delete j.moments;
    const r = restoreWorld(j as unknown as ReturnType<typeof serializeWorld>);
    eliminate(r, 'bb', 'abandono');
    const s = summarizeMatch(r, [], { matchId: 'viejo' });
    expect(s.winnerId).toBe('aa');
    expect(s.highlights).toEqual([]);
    expect(s.participants.map((p) => p.stats.dealt + p.stats.found + p.stats.fights)).toEqual([0, 0]);
    expect(s.timeline).toEqual([]);
  });
});
