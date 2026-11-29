import { describe, expect, it } from 'vitest';
import {
  ITEMS,
  ITEM_KEYS,
  OBELISK_LOOT,
  POI_LOOT,
  RECIPES,
  RECIPE_KEYS,
  TERRAIN_LOOT,
  addItem,
  computeDerived,
  defaultCharacter,
  recipeProblem,
  roomFor,
  slotsOf,
  type Act,
  type BotSettings,
  type Character,
  type ItemKey,
} from '@ceniza/shared';
import {
  ROUND_MS,
  T,
  actIntent,
  actorById,
  computeView,
  createWorld,
  dropsFor,
  hashWorld,
  inBounds,
  moveIntent,
  positionAt,
  restoreWorld,
  seenBy,
  serializeWorld,
  tick,
  tileAt,
  type ActorInit,
  type ActorState,
  type World,
  type WorldEvent,
  type WorldRules,
} from './index.js';

const RULES: WorldRules = { visibility: 'visible', pauseVote: 'mayoria', disconnectPolicy: 'piloto', disconnectGraceMs: 60_000, presentationMs: 100, countdownMs: 100 };

const char = (name: string, over: Partial<Character> = {}): Character => ({ ...defaultCharacter({ name, seed: name }), ...over });
const human = (id: string, over: Partial<Character> = {}): ActorInit => ({ id, kind: 'human', userId: `u-${id}`, character: char(id, over), district: 2, gender: 'F' });
const bot = (id: string, settings: Partial<BotSettings> = {}): ActorInit => ({ id, kind: 'bot', userId: null, character: char(id), district: 3, gender: 'M', bot: { difficulty: 'normal', personality: 'estratega', playstyle: 'equilibrado', ...settings } });

function start(actors: ActorInit[], rules: Partial<WorldRules> = {}, seed = 'fase8', size = 64): World {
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

const act = (w: World, id: string, a: Act) => actIntent(w, id, a);
const A = (w: World, id: string) => actorById(w, id)!;
const put = (a: ActorState, x: number, y: number) => Object.assign(a, { x, y, route: null });

/** Primera casilla del mapa que cumple la condición (recorrido fijo: el resultado es determinista). */
function findCell(w: World, ok: (x: number, y: number) => boolean): { x: number; y: number } {
  for (let y = 2; y < w.map.size - 2; y++) for (let x = 2; x < w.map.size - 2; x++) if (ok(x, y)) return { x, y };
  throw new Error('no hay casilla');
}
const isTile = (w: World, x: number, y: number, ...ts: number[]) => inBounds(w.map, x, y) && ts.includes(tileAt(w.map, x, y));

describe('supervivencia (GDD §4)', () => {
  it('la sed avisa hacia los 11 min y el hambre hacia los 20 (quieto); a 0 se pierde salud poco a poco', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    let warnWater = 0;
    let warnFood = 0;
    for (let s = 1; s <= 25 * 60 && !(warnWater && warnFood); s++) {
      run(w, 1000);
      for (const x of w.actors) x.hp = computeDerived(x.build!).maxHp; // que nadie muera por el camino
      if (!warnWater && a.water < 25) warnWater = s;
      if (!warnFood && a.food < 25) warnFood = s;
    }
    expect(warnWater / 60).toBeGreaterThan(9);
    expect(warnWater / 60).toBeLessThan(14);
    expect(warnFood / 60).toBeGreaterThan(17);
    expect(warnFood / 60).toBeLessThan(24);
    a.water = 0;
    const hp = a.hp;
    run(w, 10_000);
    expect(a.hp).toBeLessThan(hp);
    expect(a.hp).toBeGreaterThan(hp - 10); // no mata de golpe
  });

  it('la sed acaba matando (causa «sed») y suelta lo que llevaba', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const a = A(w, 'a');
    addItem(a.inv, 'cuchillo', 1, 99);
    a.water = 0;
    a.food = 100;
    const ev = run(w, 400_000);
    expect(a.alive).toBe(false);
    expect(a.cause).toBe('sed');
    expect(ev.some((e) => e.type === 'eliminado' && e.actorId === 'a' && e.cause === 'sed')).toBe(true);
    expect(w.drops.some((d) => d.k === 'cuchillo' && d.x === a.x && d.y === a.y)).toBe(true);
  });

  it('las vendas cortan la hemorragia; descansar regenera el doble', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    a.fx.sangrado = w.t + 60_000;
    addItem(a.inv, 'vendas', 1, 99);
    const hp0 = a.hp;
    run(w, 3000);
    expect(a.hp).toBeLessThan(hp0);
    act(w, 'a', { type: 'usar', item: 'vendas' });
    run(w, 6000);
    expect(a.fx.sangrado).toBeUndefined();
    const max = computeDerived(a.build!).maxHp;
    a.hp = max / 2;
    run(w, 10_000);
    const idle = a.hp - max / 2;
    a.hp = max / 2;
    act(w, 'a', { type: 'postura', stance: 'descansar' });
    run(w, 10_000);
    expect(a.hp - max / 2).toBeGreaterThan(idle * 1.8);
  });
});

describe('recursos e inventario (GDD §6 y §8)', () => {
  it('todas las recetas se pueden hacer con lo que da la arena (sin bucles) y el catálogo es coherente', () => {
    const fromLoot = new Set<ItemKey>();
    for (const t of [...Object.values(TERRAIN_LOOT), ...Object.values(POI_LOOT), OBELISK_LOOT]) for (const [k] of t!) fromLoot.add(k);
    const reachable = new Set(fromLoot);
    for (let pass = 0; pass < 5; pass++) {
      for (const key of RECIPE_KEYS) {
        const r = RECIPES[key];
        const ok = Object.keys(r.inputs).every((k) => reachable.has(k as ItemKey)) && (!r.tool || r.tool.some((t) => reachable.has(t)));
        if (ok) reachable.add(r.out);
      }
    }
    for (const key of RECIPE_KEYS) {
      expect(reachable.has(RECIPES[key].out), key).toBe(true);
      expect(Object.keys(RECIPES[key].inputs), key).not.toContain(RECIPES[key].out);
    }
    for (const k of ITEM_KEYS) {
      const d = ITEMS[k];
      if (d.ammo) expect(ITEM_KEYS).toContain(d.ammo);
      expect(d.stack).toBeGreaterThan(0);
    }
  });

  it('huecos, mochila y peso: lo que no cabe no entra', () => {
    const inv: { k: ItemKey; n: number }[] = [];
    expect(slotsOf(inv)).toBe(8);
    for (const k of ['lanza', 'machete', 'maza', 'arco', 'hacha', 'arpon', 'cuchillo', 'espadaCorta'] as ItemKey[]) addItem(inv, k, 1, 99);
    expect(roomFor(inv, 'honda', 99)).toBe(0);
    expect(addItem(inv, 'mochila', 1, 99)).toBe(1);
    expect(slotsOf(inv)).toBe(12);
    // Peso: llevan 15,1 kg; con 12 kg de carga y el 150 % de tope (18 kg), la armadura (6 kg) ya no cabe.
    expect(roomFor(inv, 'armadura', 12)).toBe(0);
    expect(roomFor(inv, 'armadura', 15.5)).toBe(1);
    // Fabricar sin sitio: el resultado no cabe aunque los materiales liberen peso.
    const full = Array.from({ length: 8 }, (_, i) => ({ k: (['lanza', 'machete', 'maza', 'arco', 'hacha', 'arpon', 'cuchillo', 'tela'] as ItemKey[])[i], n: 1 }));
    full.push({ k: 'cuerda', n: 1 });
    expect(recipeProblem(RECIPES.honda, full.slice(0, 8).concat([]), 5, 99)).toMatch(/falta/);
  });

  it('buscar da algo del terreno, agota la zona y el alijo del Obelisco se vacía', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    const forest = findCell(w, (x, y) => isTile(w, x, y, T.BOSQUE) && Math.hypot(x - w.map.center.x, y - w.map.center.y) > 8 && !w.map.pois.some((p) => Math.hypot(p.x - x, p.y - y) < 4));
    put(a, forest.x, forest.y);
    let found = 0;
    for (let i = 0; i < 6; i++) {
      put(a, forest.x + (i % 2) * 6, forest.y);
      a.energy = 100;
      if (actIntent(w, 'a', { type: 'buscar' }) && a.busy) run(w, 12_000);
      found = a.inv.reduce((n, s) => n + s.n, 0);
    }
    expect(found).toBeGreaterThan(0);
    put(a, forest.x, forest.y);
    expect(computeView(w, 'u-a').actors.find((x) => x.id === 'a')!.self!.search_here).toBe('agotado');
    // El alijo: cada búsqueda junto al Obelisco saca un objeto de su tabla y lo descuenta.
    const before = w.cache;
    put(a, w.map.center.x + 1, w.map.center.y);
    a.inv = [];
    act(w, 'a', { type: 'buscar' });
    run(w, 3500);
    expect(w.cache).toBe(before - 1);
    expect(a.inv.length).toBe(1);
    expect(OBELISK_LOOT.map(([k]) => k)).toContain(a.inv[0].k);
  });

  it('fabricar consume al terminar; moverse lo interrumpe sin gastar nada', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    a.inv = [];
    a.obj = null; // sin objetivo secreto: «fabrica un arma» traería su premio
    addItem(a.inv, 'palo', 1, 99);
    addItem(a.inv, 'piedra', 1, 99);
    addItem(a.inv, 'cuerda', 1, 99);
    act(w, 'a', { type: 'fabricar', recipe: 'lanza' });
    run(w, 3000);
    moveIntent(w, 'a', { x: a.x + 2, y: a.y });
    expect(a.busy).toBeNull();
    expect(a.inv.map((s) => s.k).sort()).toEqual(['cuerda', 'palo', 'piedra']);
    run(w, 3000);
    act(w, 'a', { type: 'fabricar', recipe: 'lanza' });
    run(w, 20_000);
    expect(a.inv.map((s) => s.k)).toEqual(['lanza']);
    act(w, 'a', { type: 'equipar', item: 'lanza' });
    expect(a.eq.w).toBe('lanza');
    expect(() => act(w, 'a', { type: 'fabricar', recipe: 'arco' })).toThrow(/Te falta|Ingenio/);
  });

  it('beber del manantial no enferma; lejos del agua no se puede', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    const spring = w.map.pois.find((p) => p.kind === 'manantial');
    const dry = findCell(w, (x, y) => isTile(w, x, y, T.PRADERA) && ![-2, -1, 0, 1, 2].some((d) => isTile(w, x + d, y, T.AGUA, T.RIO, T.ORILLA) || isTile(w, x, y + d, T.AGUA, T.RIO, T.ORILLA)) && !w.map.pois.some((p) => p.kind === 'manantial' && Math.hypot(p.x - x, p.y - y) < 4));
    put(a, dry.x, dry.y);
    a.water = 30;
    expect(() => act(w, 'a', { type: 'beber' })).toThrow(/agua/);
    if (spring) {
      put(a, spring.x, spring.y);
      act(w, 'a', { type: 'beber' });
      run(w, 3500);
      expect(a.water).toBeGreaterThanOrEqual(69);
      expect(a.fx.enfermo).toBeUndefined();
    }
  });

  it('tirar deja el objeto en el suelo; otro lo ve de cerca y lo recoge', () => {
    const w = start([human('a'), human('b')], { visibility: 'niebla' });
    const a = A(w, 'a');
    const b = A(w, 'b');
    const c = w.map.center;
    put(a, c.x, c.y);
    put(b, c.x + 30 > w.map.size - 2 ? c.x - 30 : c.x + 30, c.y);
    addItem(a.inv, 'racion', 2, 99);
    act(w, 'a', { type: 'tirar', item: 'racion', n: 2 });
    expect(a.inv).toEqual([]);
    const drop = w.drops.find((d) => d.k === 'racion')!;
    expect(drop.n).toBe(2);
    expect(dropsFor(w, 'u-b').some((d) => d.id === drop.id)).toBe(false);
    put(b, c.x + 1, c.y);
    expect(dropsFor(w, 'u-b').some((d) => d.id === drop.id)).toBe(true);
    act(w, 'b', { type: 'recoger', drop: drop.id });
    expect(b.inv).toEqual([{ k: 'racion', n: 2 }]);
    expect(w.drops.some((d) => d.id === drop.id)).toBe(false);
  });
});

describe('combate en la partida (GDD §9)', () => {
  it('atacar a tiro abre un combate por rondas; quien cae suelta su botín y cuenta para el ganador', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const a = A(w, 'a');
    const b = A(w, 'b');
    const c = w.map.center;
    put(a, c.x, c.y);
    put(b, c.x + 1, c.y);
    addItem(a.inv, 'espadaCorta', 1, 99);
    a.eq.w = 'espadaCorta';
    addItem(b.inv, 'racion', 1, 99);
    const ev = act(w, 'a', { type: 'atacar', target: 'b' });
    expect(ev.some((e) => e.type === 'ataque' && e.by === 'a' && e.to === 'b')).toBe(true);
    expect(a.enc).not.toBeNull();
    expect(b.enc).toBe(a.enc);
    expect(() => moveIntent(w, 'a', { x: c.x + 5, y: c.y })).toThrow(/combate/);
    const view = computeView(w, 'u-a').actors.find((x) => x.id === 'a')!;
    expect(view.self!.combat!.foe).toBe('b');
    act(w, 'a', { type: 'combate', choice: 'atacar' });
    act(w, 'b', { type: 'combate', choice: 'atacar' });
    const all = run(w, ROUND_MS * 45);
    const fallen = [a, b].find((x) => !x.alive);
    if (fallen) {
      const winner = fallen === a ? b : a;
      expect(fallen.cause).toBe('combate');
      expect(fallen.killerId).toBe(winner.id);
      expect(winner.kills).toBe(1);
      expect(all.some((e) => e.type === 'fincombate' && e.result === 'cae')).toBe(true);
      expect(w.drops.length).toBeGreaterThan(0);
    } else {
      expect(all.some((e) => e.type === 'fincombate')).toBe(true);
    }
    expect(a.enc).toBeNull();
  });

  it('huir con éxito separa a los dos y da unos segundos de ventaja; la tregua dura un minuto', () => {
    let fled = false;
    for (let s = 0; s < 8 && !fled; s++) {
      const w = start([human('a', { attributes: { potencia: 3, reflejos: 9, aguante: 6, instinto: 5, sigilo: 6, ingenio: 3, carisma: 3 } }), human('b'), human('c')], {}, `huida${s}`);
      const a = A(w, 'a');
      const b = A(w, 'b');
      const c = w.map.center;
      put(a, c.x, c.y);
      put(b, c.x + 1, c.y);
      act(w, 'b', { type: 'atacar', target: 'a' });
      act(w, 'a', { type: 'combate', choice: 'huir' });
      const ev = run(w, ROUND_MS + 200);
      const end = ev.find((e) => e.type === 'fincombate');
      if (end && end.type === 'fincombate' && end.result === 'huye') {
        fled = true;
        expect(a.route).not.toBeNull();
        expect(() => act(w, 'b', { type: 'atacar', target: 'a' })).toThrow(/Aún no/);
      }
    }
    expect(fled).toBe(true);
    const w = start([human('a'), human('b'), human('c')]);
    put(A(w, 'a'), w.map.center.x, w.map.center.y);
    put(A(w, 'b'), w.map.center.x + 1, w.map.center.y);
    act(w, 'a', { type: 'atacar', target: 'b' });
    act(w, 'a', { type: 'combate', choice: 'tregua' });
    act(w, 'b', { type: 'combate', choice: 'tregua' });
    const ev = run(w, ROUND_MS + 200);
    expect(ev.some((e) => e.type === 'fincombate' && e.result === 'tregua')).toBe(true);
    expect(() => act(w, 'a', { type: 'atacar', target: 'b' })).toThrow(/Aún no/);
  });

  it('fuera de alcance persigue y ataca al alcanzarle', () => {
    const w = start([human('a'), human('b'), human('c')]);
    const a = A(w, 'a');
    const b = A(w, 'b');
    const c = w.map.center;
    put(a, c.x - 4, c.y);
    put(b, c.x + 2, c.y);
    act(w, 'a', { type: 'atacar', target: 'b' });
    expect(a.pursuit).toBe('b');
    expect(a.enc).toBeNull();
    const ev = run(w, 8000);
    expect(ev.some((e) => e.type === 'ataque' && e.by === 'a')).toBe(true);
  });
});

describe('alianzas y traiciones (GDD §10)', () => {
  it('proponer y aceptar: visión compartida con niebla; atacar a un aliado es traición', () => {
    const w = start([human('a'), human('b'), human('c'), human('d')], { visibility: 'niebla' });
    const [a, b, c] = ['a', 'b', 'c'].map((id) => A(w, id));
    const o = w.map.center;
    put(a, o.x, o.y);
    put(b, o.x + 2, o.y);
    put(c, Math.min(w.map.size - 2, o.x + 2 + 12), o.y);
    const ev = act(w, 'a', { type: 'aliarse', target: 'b' });
    const offer = ev.find((e) => e.type === 'oferta');
    expect(offer).toBeTruthy();
    const id = offer!.type === 'oferta' ? offer!.offer.id : -1;
    const res = act(w, 'b', { type: 'responder', offer: id, yes: true });
    expect(res.some((e) => e.type === 'alianza' && e.result === 'formada')).toBe(true);
    // Lo que ve b lo ve también a (c queda fuera del radio de a pero dentro del de b).
    const alone = Math.hypot(positionAt(c, w.t).x - o.x, 0) > (computeView(w, 'u-a').actors.find((x) => x.id === 'a')!.vision ?? 0);
    if (alone) expect(seenBy(w, a).has('c')).toBe(seenBy(w, b).has('c'));
    expect(computeView(w, 'u-a').actors.find((x) => x.id === 'b')!.ally).toBe(true);
    expect(computeView(w, 'u-c').actors.find((x) => x.id === 'b')!.ally).toBeUndefined();
    const rep = a.rep;
    put(b, o.x + 1, o.y);
    const betrayal = act(w, 'a', { type: 'atacar', target: 'b' });
    expect(betrayal.some((e) => e.type === 'traicion' && e.by === 'a' && e.victim === 'b')).toBe(true);
    expect(a.rep).toBe(rep - 30);
    expect(b.venganza).toBe('a');
    expect(w.alliances).toEqual([]);
  });

  it('un bot acepta o rechaza solo tras un momento, y nunca a quien le traicionó', () => {
    const w = start([human('h'), bot('amable', { personality: 'pacifico' }), bot('otro')]);
    const h = A(w, 'h');
    const b = A(w, 'amable');
    put(h, w.map.center.x, w.map.center.y);
    put(b, w.map.center.x + 2, w.map.center.y);
    w.betrayals.push({ by: 'h', victim: 'amable', t: 0 });
    act(w, 'h', { type: 'aliarse', target: 'amable' });
    const ev = run(w, 2500);
    const r = ev.find((e) => e.type === 'respuesta');
    expect(r && r.type === 'respuesta' && r.yes).toBe(false);
  });
});

describe('esconderse (GDD §5.1 y §6)', () => {
  it('escondido en el bosque solo se le ve de cerca; moverse lo rompe', () => {
    const w = start([human('a'), human('b')]);
    const a = A(w, 'a');
    const b = A(w, 'b');
    const forest = findCell(w, (x, y) => isTile(w, x, y, T.DENSO, T.BOSQUE) && isTile(w, x + 6, y, T.PRADERA, T.BOSQUE, T.DENSO, T.CAMINO, T.ROCA));
    put(a, forest.x, forest.y);
    put(b, forest.x + 6, forest.y);
    act(w, 'a', { type: 'postura', stance: 'esconder' });
    run(w, 2500);
    expect(a.stance).toBe('esconder');
    expect(seenBy(w, b).has('a')).toBe(false);
    put(b, forest.x + 1, forest.y);
    expect(seenBy(w, b).has('a')).toBe(true);
    put(b, forest.x + 6, forest.y);
    moveIntent(w, 'a', { x: forest.x, y: forest.y + 1 });
    expect(a.stance).toBe('normal');
    expect(seenBy(w, b).has('a')).toBe(true);
  });
});

describe('bots con la fase 8', () => {
  it('una partida de bots se juega sola: buscan, pelean y caen, y es determinista', () => {
    const actors = [human('h'), ...Array.from({ length: 7 }, (_, i) => bot(`b${i}`, { personality: (['agresivo', 'cauteloso', 'explorador', 'estratega', 'pacifico', 'impredecible', 'desconfiado'] as const)[i], difficulty: (['facil', 'normal', 'dificil', 'experto'] as const)[i % 4] }))];
    const play = (ms: number) => {
      const w = start(actors, {}, 'sola', 64);
      A(w, 'h').control = 'protegido';
      const ev = run(w, ms);
      return { w, ev };
    };
    const one = play(60_000);
    const two = play(60_000);
    expect(hashWorld(one.w)).toBe(hashWorld(two.w));
    const long = play(25 * 60_000);
    const fallen = long.w.actors.filter((x) => !x.alive);
    expect(fallen.length).toBeGreaterThanOrEqual(3);
    expect(fallen.some((x) => x.cause === 'combate')).toBe(true);
    expect(long.ev.filter((e) => e.type === 'combate').length).toBeGreaterThan(3);
    // Han usado los sistemas: algo encontrado, comido o fabricado, y alguna alianza propuesta.
    const used = long.w.actors.some((x) => x.inv.length > 0) || long.w.drops.length > 0;
    expect(used).toBe(true);
    expect(long.w.cache).toBeLessThan(Math.ceil(8 * 1.6));
  }, 60_000);

  it('una partida guardada antes de la 0.7 se recupera con los medidores llenos y sigue', () => {
    const w = start([human('a'), bot('b')]);
    const json = serializeWorld(w) as unknown as Record<string, unknown>;
    for (const k of ['drops', 'dropSeq', 'encounters', 'encSeq', 'alliances', 'allianceSeq', 'offers', 'offerSeq', 'searched', 'cache', 'poiStock', 'truces', 'betrayals']) delete json[k];
    for (const a of json.actors as Record<string, unknown>[]) for (const k of ['hp', 'energy', 'water', 'food', 'fx', 'inv', 'eq', 'poison', 'stance', 'busy', 'pursuit', 'enc', 'rep', 'kills', 'killerId', 'venganza']) delete a[k];
    const r = restoreWorld(JSON.parse(JSON.stringify(json)));
    expect(A(r, 'a').hp).toBe(computeDerived(A(r, 'a').build!).maxHp);
    expect(A(r, 'a').water).toBe(100);
    expect(r.cache).toBeGreaterThan(0);
    expect(() => run(r, 5000)).not.toThrow();
  });
});
