/**
 * IA de los bots y del piloto automático (GDD §13). Utility AI: cada bot puntúa las opciones que tiene ahora
 * mismo (0–1 por consideración, combinadas con compensación), suma un poco de inercia a lo que ya hace y el
 * ruido de su dificultad, y elige la mejor. Actúa con las mismas intenciones que un humano (`moveIntent` y
 * `actIntent`), que el motor valida igual.
 *
 * Reglas de juego limpio: percibe exactamente lo que vería un humano en su asiento (la misma `seenBy`, con
 * niebla, escondidos y visión compartida de su alianza), recuerda solo lo que ha visto y olvida según su
 * dificultad. Las estimaciones de combate usan el motor de combate real con un azar propio, con el arma, la
 * protección y la fracción de salud que se ven, y la build pública de los bots (la de un humano se supone).
 *
 * Fase 8: además de ir al Obelisco, explorar, acechar, huir, esconderse y esperar, ataca, bebe, busca,
 * fabrica, descansa, recoge del suelo, propone alianzas y traiciona. Comer, beber de la mochila, curarse y
 * equiparse lo hace sin pensarlo como acción (`manage`).
 */
import {
  ARCHETYPES,
  DIFFICULTIES,
  ITEMS,
  MAX_ALLIANCE,
  PERSONALITIES,
  PLAYSTYLES,
  RECIPE_KEYS,
  RECIPES,
  Rng,
  TERRAIN_KINDS,
  TERRAIN_RULES,
  WEAPONS,
  computeDerived,
  countOf,
  hashString,
  recipeProblem,
  slotsOf,
  type Act,
  type BotActionKey,
  type DerivedInput,
  type DifficultyDef,
  type DifficultyKey,
  type ItemKey,
  type PersonalityKey,
  type PersonalityWeights,
  type PlaystyleKey,
  type RecipeKey,
  type WeaponDef,
} from '@ceniza/shared';
import { createFighter, fight, startCombat } from './combat.js';
import { reachOf } from './encounter.js';
import { inBounds, regionAt, tileAt, type Cell } from './map.js';
import { allianceOf, alliesOf, bondOf, pactBetween } from './social.js';
import { frozen, raining, sheltered, zoneCircle, zoneGoal } from './director.js';
import { fireNear, torchLit, trapMax } from './arena.js';
import { costFor, marketNear } from './favor.js';
import { FIRE_TOOLS } from '@ceniza/shared';
import { armorOf, maxHpOf, maxKgOf, searchKind, statsOf, waterKind, weaponOf } from './survival.js';
import { T } from './terrain.js';
import { trySpeak, want } from './speech.js';
import { IntentError, actIntent, actorById, moveIntent, positionAt, seenBy, visionAt, type ActorState, type World, type WorldEvent } from './world.js';

export type BotAction = BotActionKey;

export const BOT_ACTION_LABEL: Record<BotAction, string> = {
  obelisco: 'va al Obelisco',
  explorar: 'explora',
  acechar: 'acecha',
  huir: 'huye',
  esconderse: 'busca dónde esconderse',
  esperar: 'espera',
  atacar: 'ataca',
  beber: 'va a beber',
  buscar: 'busca recursos',
  fabricar: 'fabrica',
  descansar: 'descansa',
  recoger: 'recoge algo del suelo',
  aliarse: 'propone una alianza',
  traicionar: 'traiciona',
  zona: 'vuelve a la zona segura',
  evento: 'va a por lo que anuncian los Arquitectos',
  fuego: 'enciende un fuego',
  trampa: 'pone una trampa',
  robar: 'intenta robar',
  mecenas: 'va al mercado negro',
  mision: 'cumple una misión',
  pactar: 'propone un pacto',
  rescatar: 'va a liberar a un aliado',
  negociar: 'propone un trueque',
};

export interface BotMind {
  action: BotAction;
  goal: Cell | null;
  targetId: string | null;
  since: number;
  /** Última posición vista de cada participante (memoria). */
  seen: Record<string, { x: number; y: number; t: number }>;
  /** Probabilidad estimada de ganar a cada uno, con su hora y lo que se veía al estimar. */
  odds: Record<string, { p: number; t: number; k?: string }>;
  /** Agua conocida más cercana (no se mueve: se recuerda). */
  water?: Cell | null;
  /** A quién propuso alianza y cuándo (no insiste). */
  proposed?: Record<string, number>;
  /** Trueques propuestos (0.9.2): cambia lo que pide para no insistir siempre con lo mismo. */
  tradeTries?: number;
  /** Quién le ha atacado y cuándo (0.9.3, memoria social). */
  attackedBy?: Record<string, number>;
}

interface Option {
  action: BotAction;
  score: number;
  goal: Cell | null;
  targetId: string | null;
  act?: Act;
}

export interface Seen {
  o: ActorState;
  pos: { x: number; y: number };
  dist: number;
}

const EARLY_MS = 60_000;
const ODDS_TTL_MS = 30_000;
const MAX_LEG = 40;
const ODDS_RUNS: Record<DifficultyKey, number> = { facil: 4, normal: 10, dificil: 20, experto: 30 };
const ATTACK_RANGE = 6;
const PROPOSE_AGAIN_MS = 180_000;
/** Entre dos trueques al mismo (pidiendo otra cosa cada vez, como quien regatea). */
const TRADE_AGAIN_MS = 20_000;

/**
 * Simulaciones de combate como mucho por tick entre todos los bots. Al empezar, todos se ven en el anillo
 * y querrían estimar a la vez: con el presupuesto, lo que no cabe en un tick se afina en los siguientes.
 */
export const SIM_BUDGET_PER_TICK = 120;
/** Vida de una estimación provisional (sin presupuesto): se vuelve a intentar enseguida. */
const PROVISIONAL_TTL_MS = 2_000;

/** Contadores de la IA, para las pruebas y el diagnóstico. */
export const aiStats = { ticks: 0, maxSimsInTick: 0, provisional: 0 };

/**
 * Abre el presupuesto de simulaciones de un tick de esta partida (vive en el mundo, no en el módulo: cada
 * partida del proceso tiene el suyo). Fuera de un tick no hay límite.
 */
export function beginTickBudget(w: World): void {
  w.sims = { left: SIM_BUDGET_PER_TICK, used: 0 };
}

export function endTickBudget(w: World): void {
  aiStats.ticks++;
  const used = w.sims?.used ?? 0;
  if (used > aiStats.maxSimsInTick) aiStats.maxSimsInTick = used;
  w.sims = undefined;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Producto de consideraciones 0–1 con compensación (Dave Mark, GDC 2015): así añadir factores no hunde
 * todas las puntuaciones hacia 0, y un 0 sigue vetando.
 */
export function combine(factors: number[]): number {
  const mod = 1 - 1 / factors.length;
  let s = 1;
  for (const f of factors) {
    const v = clamp01(f);
    s *= v + (1 - v) * mod * v;
  }
  return s;
}

function gaussian(rng: Rng): number {
  const u = Math.max(1e-9, rng.next());
  const v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const PILOT_PERSONALITY: Record<string, PersonalityKey> = { agresiva: 'agresivo', equilibrada: 'estratega', defensiva: 'cauteloso', huidiza: 'pacifico' };

export function personalityOf(a: ActorState): PersonalityKey {
  if (a.bot) return a.bot.personality;
  return PILOT_PERSONALITY[a.strategy?.combat ?? 'equilibrada'] ?? 'estratega';
}

export function difficultyOf(a: ActorState): DifficultyKey {
  return a.bot?.difficulty ?? 'normal';
}

/** Estilo de juego: el de un bot; el piloto automático de un humano juega equilibrado. */
export function playstyleOf(a: ActorState): PlaystyleKey {
  return a.bot?.playstyle ?? 'equilibrado';
}

const tileKind = (w: World, x: number, y: number) => TERRAIN_KINDS[tileAt(w.map, x, y)] ?? 'pradera';
const coverOf = (w: World, x: number, y: number) => TERRAIN_RULES[tileKind(w, x, y)].cover;
const walkable = (w: World, x: number, y: number) => inBounds(w.map, x, y) && tileAt(w.map, x, y) !== T.AGUA && tileAt(w.map, x, y) !== T.CUMBRE;

/** Lo que vería un humano en su asiento (GDD §7.4): la misma regla que su vista, aliados incluidos. */
export function perceive(w: World, a: ActorState): Seen[] {
  const me = positionAt(a, w.t);
  const ids = seenBy(w, a);
  const out: Seen[] = [];
  for (const o of w.actors) {
    if (o === a || !o.alive || !ids.has(o.id)) continue;
    const pos = positionAt(o, w.t);
    out.push({ o, pos, dist: Math.hypot(pos.x - me.x, pos.y - me.y) });
  }
  return out;
}

const PRESUMED = ARCHETYPES.find((x) => x.key === 'equilibrado')!;

/**
 * Lo que se sabe de la build de otro participante (GDD §7.4: nada que no percibiría un humano). La de un
 * bot es pública, porque cualquiera la ve y la edita en el lobby. La de un humano es secreta, así que se
 * supone la media (Equilibrado) con su distrito, que sí se ve. Puede faltar en bots de partidas de la 0.5.
 */
export function knownBuild(o: ActorState): DerivedInput | undefined {
  if (o.kind === 'bot') return o.build;
  return { attributes: PRESUMED.attributes, abilities: PRESUMED.abilities, trait: PRESUMED.trait, defect: null, district: o.district };
}

/** Lo visible que cambia una estimación: su arma y protección, la del otro y las fracciones de salud. */
function oddsKey(a: ActorState, o: ActorState): string {
  const hp = (x: ActorState) => Math.round((x.hp / maxHpOf(x)) * 5);
  return `${weaponOf(a).key}:${armorOf(a)?.key ?? '-'}:${hp(a)}|${weaponOf(o).key}:${armorOf(o)?.key ?? '-'}:${hp(o)}`;
}

/**
 * Probabilidad de ganar a `o`: combates simulados con el motor real, con el equipo y la salud que se ven
 * (la del otro, como fracción sobre su build conocida), más el error de su dificultad.
 */
export function estimateOdds(w: World, a: ActorState, o: ActorState, diff: DifficultyDef): number {
  const mind = a.mind!;
  const cached = mind.odds[o.id];
  const key = oddsKey(a, o);
  // Caducidad escalonada por pareja: si todas caducasen a la vez, el servidor tendría picos.
  const ttl = ODDS_TTL_MS + (hashString(a.id + ':' + o.id) % 15_000);
  if (cached && w.t - cached.t < ttl && (cached.k === undefined || cached.k === key)) return cached.p;
  let p = 0.5;
  const theirs = knownBuild(o);
  if (a.build && theirs) {
    const level = difficultyOf(a);
    const runs = ODDS_RUNS[level];
    if (w.sims && runs > w.sims.left) {
      // Sin presupuesto en este tick: vale la estimación anterior (o la neutra) durante un momento.
      aiStats.provisional++;
      const prev = cached ? cached.p : 0.5;
      mind.odds[o.id] = { p: prev, t: w.t - ttl + PROVISIONAL_TTL_MS, k: key };
      return prev;
    }
    if (w.sims) {
      w.sims.left -= runs;
      w.sims.used += runs;
    }
    const terrainAware = level === 'experto' || level === 'dificil';
    const there = positionAt(o, w.t);
    const ox = Math.round(there.x);
    const oy = Math.round(there.y);
    const theirMax = computeDerived(theirs).maxHp;
    const theirHp = Math.max(1, (o.hp / maxHpOf(o)) * theirMax);
    const mine = { id: a.id, name: a.name, build: a.build, weapon: weaponOf(a), armor: armorOf(a), hp: a.hp, energy: a.energy, terrain: tileKind(w, ox, oy) };
    const them = { id: o.id, name: o.name, build: theirs, weapon: weaponOf(o), armor: armorOf(o), hp: theirHp, terrain: tileKind(w, ox, oy) };
    // Los listos cuentan con emboscar si el otro no le ve (o con que le embosquen en la espesura).
    const ambush = terrainAware && !seenBy(w, o).has(a.id) ? 0 : null;
    const distance = mine.weapon.range === 'lejos' ? 'lejos' : coverOf(w, ox, oy) >= 6 ? 'cerca' : 'lejos';
    const rng = new Rng(`probabilidades:${w.seed}:${a.id}:${o.id}:${Math.floor(w.t / ODDS_TTL_MS)}`);
    let points = 0;
    for (let i = 0; i < runs; i++) {
      const c = fight(startCombat(createFighter(mine), createFighter(them), { distance, surprise: ambush }, rng), rng, [{ fleeAt: 0.2 }, { fleeAt: 0.2 }]);
      if (c.winner === 0) points += 1;
      else if (c.winner === null) points += 0.5;
    }
    p = clamp01(points / runs + gaussian(rng) * diff.combatEstimateNoise);
  }
  mind.odds[o.id] = { p, t: w.t, k: key };
  return p;
}

/** Casilla transitable más cercana a (x, y), buscando en espiral hasta `radius`. */
function nearestWalkable(w: World, x: number, y: number, radius = 6): Cell | null {
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (walkable(w, cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
      }
    }
  }
  return null;
}

/** La casilla con más cobertura a menos de `radius`, la más cercana si empatan. */
function nearestCover(w: World, me: Cell, radius = 10): Cell | null {
  let best: Cell | null = null;
  let bestScore = -Infinity;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = me.x + dx;
      const y = me.y + dy;
      if (!walkable(w, x, y)) continue;
      const cover = coverOf(w, x, y);
      if (cover < 5) continue;
      const s = cover - Math.hypot(dx, dy) * 0.6;
      if (s > bestScore) {
        bestScore = s;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Agua más cercana desde la que beber (se recuerda: el agua no se mueve). */
function nearestWater(w: World, me: Cell, mind: BotMind, radius = 32): Cell | null {
  if (mind.water && Math.hypot(mind.water.x - me.x, mind.water.y - me.y) <= 45) return mind.water;
  for (let r = 1; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = me.x + dx;
        const y = me.y + dy;
        if (walkable(w, x, y) && waterKind(w, x, y)) return (mind.water = { x, y });
      }
    }
  }
  return null;
}

/** A dónde huir: lejos de la amenaza, prefiriendo casillas con cobertura. */
function fleeGoal(w: World, me: Cell, threat: { x: number; y: number }): Cell | null {
  const away = Math.atan2(me.y - threat.y, me.x - threat.x);
  let best: Cell | null = null;
  let bestScore = -Infinity;
  for (let k = -3; k <= 3; k++) {
    const ang = away + (k * Math.PI) / 9;
    for (const d of [7, 11]) {
      const c = nearestWalkable(w, me.x + Math.cos(ang) * d, me.y + Math.sin(ang) * d, 2);
      if (!c) continue;
      const s = Math.hypot(c.x - threat.x, c.y - threat.y) + coverOf(w, c.x, c.y) * 0.4 - Math.abs(k) * 0.5;
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------ valor de las cosas
const weaponScore = (a: ActorState, k: ItemKey | null): number => {
  if (!k) return 0;
  const d = ITEMS[k];
  if (!d.weapon) return 0;
  const wpn: WeaponDef = WEAPONS[d.weapon];
  const st = statsOf(a);
  if (d.ammo && !countOf(a.inv, d.ammo as ItemKey)) return 0;
  const penalty = wpn.minPotencia && (a.build?.attributes.potencia ?? 5) < wpn.minPotencia ? 0.8 : 1;
  return wpn.base * (wpn.range === 'lejos' ? st.rangedMult * st.rangedAccuracy * 1.4 : st.meleeMult) * penalty;
};

const armorScore = (k: ItemKey | null): number => {
  if (!k) return 0;
  const d = ITEMS[k];
  if (!d.armor) return 0;
  return d.armor === 'escudo' ? 0.12 : ({ chaqueta: 0.1, chaleco: 0.18, armadura: 0.22 } as Record<string, number>)[d.armor] ?? 0;
};

const isFood = (k: ItemKey) => ITEMS[k].kind === 'comida' && k !== 'bayasOscuras';
/** Terrenos donde buscar da comida (bayas, raíces, pescado, raciones). */
const FOOD_TERRAIN = new Set(['pradera', 'bosque', 'denso', 'orilla', 'rio', 'pantano', 'ruinas', 'poblado']);
const isDrink = (k: ItemKey) => ITEMS[k].kind === 'agua';

/** Lo que vale para él un objeto ahora mismo (0–1), según lo que lleva y sus necesidades. */
function itemValue(a: ActorState, k: ItemKey, need: { hunger: number; thirst: number; hurt: number }): number {
  const d = ITEMS[k];
  if (d.weapon) return weaponScore(a, k) > weaponScore(a, a.eq.w) * 1.1 + 1 ? 0.7 : 0.05;
  if (d.armor) return armorScore(k) > armorScore(a.eq.a) ? 0.5 : 0.05;
  if (k === 'mochila') return countOf(a.inv, 'mochila') ? 0 : 0.5;
  if (k === 'flechas') return countOf(a.inv, 'arco') ? 0.5 : 0.08;
  if (isFood(k)) return 0.2 + need.hunger * 0.6;
  if (isDrink(k)) return 0.25 + need.thirst * 0.6;
  if (d.kind === 'medicina') return 0.3 + need.hurt * 0.5;
  if (d.kind === 'herramienta') return countOf(a.inv, k) ? 0 : 0.3;
  return 0.12;
}

/** La receta que más le conviene fabricar ahora (o nada). */
function bestRecipe(a: ActorState, need: { hunger: number; thirst: number; hurt: number }, nearFire = false): { key: RecipeKey; value: number } | null {
  let best: { key: RecipeKey; value: number } | null = null;
  const ing = a.build?.attributes.ingenio ?? 5;
  const kg = maxKgOf(a);
  const cur = weaponScore(a, a.eq.w);
  for (const key of RECIPE_KEYS) {
    const r = RECIPES[key];
    if (recipeProblem(r, a.inv, ing, kg, nearFire)) continue;
    const out = ITEMS[r.out];
    let v = 0;
    if (out.weapon) {
      if (out.ammo === 'flechas' && !countOf(a.inv, 'flechas')) continue;
      const sim = { ...a, inv: [...a.inv, { k: r.out, n: 1 }], eq: { ...a.eq } } as ActorState;
      const gain = weaponScore(sim, r.out) - cur;
      v = gain > 2 ? 0.35 + gain / 30 : 0;
    } else if (key === 'flechas') v = countOf(a.inv, 'arco') && countOf(a.inv, 'flechas') < 6 ? 0.6 : 0;
    else if (key === 'vendas') v = countOf(a.inv, 'vendas') + countOf(a.inv, 'botiquin') === 0 ? 0.3 + (a.fx.sangrado ? 0.4 : 0) : 0;
    else if (key === 'unguento') v = need.hurt > 0.3 ? 0.45 : 0;
    else if (key === 'asar' || key === 'asarCarne') v = need.hunger > 0.15 ? 0.5 : 0.15;
    else if (key === 'trampaLazo' || key === 'trampaPinchos') v = countOf(a.inv, 'trampaLazo') + countOf(a.inv, 'trampaPinchos') === 0 ? 0.22 : 0;
    else if (key === 'antorcha') v = countOf(a.inv, 'antorcha') ? 0 : 0.2;
    else if (key === 'refugio') v = countOf(a.inv, 'refugio') ? 0 : 0.25;
    else if (key === 'explosivo') v = countOf(a.inv, 'explosivo') ? 0 : 0.3;
    else if (key === 'hervir' || key === 'potabilizar') v = need.thirst > 0.15 ? 0.55 : 0.2;
    else if (key === 'cuerda') v = countOf(a.inv, 'cuerda') ? 0 : 0.28;
    else if (key === 'escudo') v = a.eq.a ? 0 : 0.35;
    else if (key === 'veneno') v = a.eq.w && !countOf(a.inv, 'veneno') ? 0.25 : 0;
    if (v > 0 && (!best || v > best.value)) best = { key, value: Math.min(1, v) };
  }
  return best;
}

/**
 * Lo que hace sin pensarlo como una acción: empuñar lo mejor que lleva, ponerse la mejor protección, comer y
 * beber de la mochila cuando lo necesita y curarse si sangra, está envenenado o muy herido y nadie le amenaza.
 * Devuelve true si se ha puesto a curarse (eso lleva unos segundos).
 */
function manage(w: World, a: ActorState, danger: number, ev: WorldEvent[]): boolean {
  const act = (x: Act) => {
    try {
      ev.push(...actIntent(w, a.id, x));
      return true;
    } catch (e) {
      if (!(e instanceof IntentError)) throw e;
      return false;
    }
  };
  let bestW: ItemKey | null = a.eq.w;
  for (const s of a.inv) if (weaponScore(a, s.k) > weaponScore(a, bestW) + 0.5) bestW = s.k;
  if (bestW && bestW !== a.eq.w) act({ type: 'equipar', item: bestW });
  if (a.eq.w && !weaponScore(a, a.eq.w)) act({ type: 'equipar', item: a.eq.w }); // sin munición: lo guarda
  let bestA: ItemKey | null = a.eq.a;
  for (const s of a.inv) if (armorScore(s.k) > armorScore(bestA)) bestA = s.k;
  if (bestA && bestA !== a.eq.a) act({ type: 'equipar', item: bestA });
  if (a.food < 40) {
    const f = [...a.inv].filter((s) => isFood(s.k)).sort((x, y) => (ITEMS[y.k].food ?? 0) - (ITEMS[x.k].food ?? 0))[0];
    const k = f?.k ?? (a.food < 8 && countOf(a.inv, 'bayasOscuras') ? 'bayasOscuras' : null);
    if (k && !(k === 'pescado' && countOf(a.inv, 'encendedor') + countOf(a.inv, 'pedernal') > 0 && a.food > 20)) act({ type: 'usar', item: k });
  }
  if (a.water < 40) {
    const order: ItemKey[] = ['aguaPotable', 'cantimplora', ...(a.water < 20 && !countOf(a.inv, 'pastillas') ? (['aguaTurbia'] as ItemKey[]) : [])];
    const k = order.find((x) => countOf(a.inv, x) > 0);
    if (k) act({ type: 'usar', item: k });
  }
  // Con el inventario lleno, tira lo que menos le sirve (repetido, sin uso) para poder seguir buscando.
  if (a.inv.length >= slotsOf(a.inv)) {
    const need = { hunger: clamp01((60 - a.food) / 50), thirst: clamp01((65 - a.water) / 55), hurt: 1 - a.hp / maxHpOf(a) };
    let worst: { k: ItemKey; v: number } | null = null;
    for (const s of a.inv) {
      if (s.k === a.eq.w || s.k === a.eq.a) continue;
      const v = itemValue(a, s.k, need) - (a.inv.filter((x) => x.k === s.k).length > 1 ? 0.3 : 0);
      if (!worst || v < worst.v) worst = { k: s.k, v };
    }
    if (worst) act({ type: 'tirar', item: worst.k, n: 99 });
  }
  if (a.poison === 0 && a.eq.w && countOf(a.inv, 'veneno') && PERSONALITIES[personalityOf(a)].weights.aggression > 0.5) act({ type: 'usar', item: 'veneno' });
  // Antorcha: encendida de noche si no se esconde; apagada de día o para esconderse.
  if (countOf(a.inv, 'antorcha')) {
    const want = !!w.night && a.stance !== 'esconder' && (danger < 0.3 || (a.fx.frio ?? 0) > w.t);
    if (want !== torchLit(a)) act({ type: 'usar', item: 'antorcha' });
  }
  // Mecenas (solo los bots: el favor de un humano es suyo): lo que más le falta, si le llega el favor.
  if (a.kind === 'bot' && !w.props.some((p) => p.kind === 'dron' && p.owner === a.id)) {
    const k = sponsorWish(a);
    const cost = k ? costFor(a, k) : null;
    if (k && cost !== null && (a.favor ?? 0) >= cost) act({ type: 'mecenas', item: k });
  }
  if (danger > 0.25 || a.busy) return !!a.busy;
  const hp = a.hp / maxHpOf(a);
  const pick = (...ks: ItemKey[]) => ks.find((k) => countOf(a.inv, k) > 0) ?? null;
  const med =
    (a.fx.sangrado ? pick('vendas', 'botiquin') : null) ??
    (a.fx.envenenado ? pick('antidoto', 'botiquin') : null) ??
    (hp < 0.45 ? pick('botiquin', 'unguento', 'analgesico', 'vendas') : null) ??
    (a.energy < 10 ? pick('estimulante') : null);
  return med ? act({ type: 'usar', item: med }) && !!a.busy : false;
}

/** Lo que más le conviene pedir (o comprar): medicina si está mal, agua o comida si no tiene, un arma si va a puños. */
function sponsorWish(a: ActorState): ItemKey | null {
  const hp = a.hp / maxHpOf(a);
  const has = (...ks: ItemKey[]) => ks.some((k) => countOf(a.inv, k) > 0);
  if (hp < 0.45 && !has('botiquin', 'vendas', 'unguento')) return (a.favor ?? 0) >= (costFor(a, 'botiquin') ?? 99) ? 'botiquin' : 'vendas';
  if (a.water < 35 && !a.inv.some((s) => isDrink(s.k))) return 'aguaPotable';
  if (a.food < 30 && !a.inv.some((s) => isFood(s.k))) return 'racion';
  if (weaponOf(a) === WEAPONS.punos) return 'cuchillo';
  if ((a.favor ?? 0) >= 60 && !has('arco')) return 'arco';
  return null;
}

interface Assessment {
  threat: { s: Seen; v: number } | null;
  prey: { s: Seen; v: number; p: number } | null;
  danger: number;
}

/** Amenazas y presas a la vista (los aliados no cuentan). */
function assess(w: World, a: ActorState, seen: Seen[], diff: DifficultyDef, vision: number): Assessment {
  const allies = new Set(alliesOf(w, a));
  let threat: Assessment['threat'] = null;
  let prey: Assessment['prey'] = null;
  // Solo cuentan los cuatro más cercanos que estén a tiro: en modo visible se ve a todos, pero quien
  // está al otro lado del mapa no cambia nada ahora (y así no se simulan combates de más).
  const near4 = seen.filter((s) => !allies.has(s.o.id) && s.dist <= vision * 1.5).sort((x, y) => x.dist - y.dist).slice(0, 4);
  // Al final hay que pelear: cuantos menos quedan, menos ventaja hace falta para atacar.
  const alive = w.actors.filter((x) => x.alive).length;
  const p0 = alive <= 3 ? 0.4 : alive <= 6 ? 0.48 : 0.55;
  for (const s of near4) {
    const p = estimateOdds(w, a, s.o, diff);
    const near = clamp01(1 - s.dist / (vision * 1.5));
    // Solo amenaza quien probablemente le gana; a quien cree vencer no le teme. Curvas: un 25 % de
    // ventaja ya es una presa clara (un 55 % aún no basta), y un 30 % de desventaja, una amenaza clara.
    const t = clamp01((0.55 - p) / 0.3) * near;
    if (!threat || t > threat.v) threat = { s, v: t };
    // 0.9.3: a quien le hizo daño (le robó, le traicionó, le atacó) lo busca con más ganas.
    const grudge = Math.max(0, -bondOf(w, a, s.o.id)) * 0.25;
    const pr = clamp01((p - p0) / 0.25 + grudge) * near;
    if (!prey || pr > prey.v) prey = { s, v: pr, p };
  }
  return { threat, prey, danger: threat ? threat.v : 0 };
}

function scoreOptions(w: World, a: ActorState, mind: BotMind, pers: PersonalityWeights, diff: DifficultyDef, me: Cell, seen: Seen[], z: Assessment, protectedMode: boolean): Option[] {
  const opts: Option[] = [];
  const night = !!w.night;
  const here = coverOf(w, me.x, me.y);
  const startAt = w.rules.presentationMs + w.rules.countdownMs;
  const { threat, prey, danger } = z;
  const st = statsOf(a);
  const need = { hunger: clamp01((60 - a.food) / 50), thirst: clamp01((65 - a.water) / 55), hurt: 1 - a.hp / st.maxHp };
  const tired = 1 - a.energy / st.maxEnergy;
  const human = a.kind === 'human';
  const alive = w.actors.filter((x) => x.alive).length;

  if (threat && threat.v > 0.05) {
    const goal = fleeGoal(w, me, threat.s.pos);
    if (goal) opts.push({ action: 'huir', score: combine([threat.v * 1.6, 0.35 + pers.caution * 0.65]), goal, targetId: threat.s.o.id });
  }
  // Beber: aquí mismo si hay agua al lado; si no, ir al agua conocida más cercana.
  if (need.thirst > 0 && a.water < 95) {
    if (waterKind(w, me.x, me.y)) opts.push({ action: 'beber', score: combine([need.thirst * 1.5 + 0.1, 1 - danger]), goal: null, targetId: null, act: { type: 'beber' } });
    else if (need.thirst > 0.35 && !a.inv.some((s) => isDrink(s.k))) {
      const goal = nearestWater(w, me, mind);
      if (goal) opts.push({ action: 'beber', score: combine([need.thirst * 1.35, 1 - danger]) * 0.95, goal, targetId: null });
    }
  }
  // Descansar si está cansado o herido y nadie le amenaza.
  const restNeed = Math.max(tired * 1.1, need.hurt * 1.2);
  if (restNeed > 0.3 && danger < 0.15) {
    opts.push({ action: 'descansar', score: combine([restNeed, 1 - danger, here >= 5 ? 1 : 0.6, a.water > 15 && a.food > 15 ? 1 : 0.25]) * (protectedMode ? 1.2 : 0.9), goal: null, targetId: null, act: { type: 'postura', stance: 'descansar' } });
  }
  if (!protectedMode) {
    const inventoryFull = a.inv.length >= slotsOf(a.inv);
    const early = clamp01(1 - (w.t - startAt) / EARLY_MS);
    if (w.cache > 0 && (early > 0 || pers.greed > 0.6)) {
      const goal = nearestWalkable(w, w.map.center.x + w.rng.int(-2, 2), w.map.center.y + w.rng.int(-2, 2));
      // 0.9.3: quien no es de pelear (potencia + reflejos + aguante bajos: diplomáticos, ingenieros…) sabe que en la
      // explanada del principio hay un baño de sangre, y se lo piensa más (las partidas simuladas lo mostraban cayendo
      // allí en los primeros minutos casi siempre).
      const at = a.build?.attributes;
      const martial = at ? at.potencia + at.reflejos + at.aguante : 15;
      const fighter = clamp01((martial - 11) / 7);
      const greed = combine([pers.aggression * 0.55 + pers.greed * 0.55, 1 - pers.caution * 0.75, Math.max(early, 0.35), 0.35 + fighter * 0.65]) * 0.95;
      if (goal && Math.hypot(goal.x - me.x, goal.y - me.y) > 3) opts.push({ action: 'obelisco', score: greed, goal, targetId: null });
    }
    // Buscar aquí (alijo, lugar o terreno) o ir a una zona sin rebuscar.
    if (!inventoryFull) {
      const sk = searchKind(w, me.x, me.y);
      const armed = weaponOf(a) !== WEAPONS.punos;
      // Sin nada que comer y con hambre, buscar comida pasa a ser urgente.
      const starving = !a.inv.some((s) => isFood(s.k)) ? need.hunger * 1.1 : 0;
      const want8 = clamp01(Math.max(starving, (armed ? 0.05 : 0.45) + need.hunger * 0.4 + need.thirst * 0.25 + (a.inv.length < 4 ? 0.2 : 0) + pers.greed * 0.2));
      if (sk === 'alijo') opts.push({ action: 'buscar', score: combine([0.6 + pers.greed * 0.4, 1 - danger * 0.6]), goal: null, targetId: null, act: { type: 'buscar' } });
      // Al empezar no se rebusca en el anillo: o se corre al Obelisco o se aleja uno de él.
      else if ((sk === 'lugar' || sk === 'terreno') && a.energy >= 8) opts.push({ action: 'buscar', score: combine([want8, 1 - danger]) * (sk === 'lugar' ? 1.1 : 0.78) * (1 - early * 0.8), goal: null, targetId: null, act: { type: 'buscar' } });
      else if (want8 > 0.3) {
        // Una zona sin rebuscar en alguna dirección; con hambre, una donde haya comida.
        const ang0 = w.rng.next() * Math.PI * 2;
        for (let k = 0; k < 8; k++) {
          const ang = ang0 + (k * Math.PI) / 4;
          const goal = nearestWalkable(w, me.x + Math.cos(ang) * 8, me.y + Math.sin(ang) * 8, 3);
          if (!goal || searchKind(w, goal.x, goal.y) !== 'terreno' || (starving > 0.3 && !FOOD_TERRAIN.has(tileKind(w, goal.x, goal.y)))) continue;
          opts.push({ action: 'buscar', score: combine([want8, 1 - danger]) * (starving > 0.3 ? 0.7 : 0.55) * (1 - early * 0.8), goal, targetId: null });
          break;
        }
      }
    }
    // Fabricar lo que más le conviene si está tranquilo (cocinar y hervir, con un fuego al lado).
    const fireHere = !!fireNear(w, me.x, me.y);
    const craft = danger < 0.2 ? bestRecipe(a, need, fireHere) : null;
    if (craft) opts.push({ action: 'fabricar', score: combine([craft.value, 1 - danger, 0.4 + (a.build?.attributes.ingenio ?? 5) / 10]), goal: null, targetId: null, act: { type: 'fabricar', recipe: craft.key } });
    // Recoger lo que vale la pena del suelo (a la vista).
    if (!inventoryFull) {
      const r = visionAt(w, a, me);
      let best: { id: number; x: number; y: number; v: number } | null = null;
      for (const d of w.drops) {
        // Lo que acaba de tirar (por inútil o porque no le cabía) no lo vuelve a coger: sería un bucle.
        if (d.by === a.id) continue;
        const dd = Math.hypot(d.x - me.x, d.y - me.y);
        if (dd > Math.min(r, 14)) continue;
        const v = itemValue(a, d.k, need) - dd / 40;
        if (!best || v > best.v) best = { id: d.id, x: d.x, y: d.y, v };
      }
      if (best && best.v > 0.1) {
        const adjacent = Math.hypot(best.x - me.x, best.y - me.y) <= 1.5;
        opts.push({ action: 'recoger', score: combine([best.v + 0.15, 1 - danger]) * 0.95, goal: adjacent ? null : { x: best.x, y: best.y }, targetId: null, act: adjacent ? { type: 'recoger', drop: best.id } : undefined });
      }
    }
    // Atacar a una presa cercana (persigue y ataca al alcanzarla); acecharla si está lejos.
    if (prey && prey.v > 0.05) {
      const t = prey.s.pos;
      const ready = combine([prey.v * 1.3, 0.1 + pers.aggression * 0.9, 1 - danger, a.energy > 15 ? 1 : 0.3, 1 - need.hurt * 0.8]);
      if (prey.v > 0.15 && prey.s.dist <= Math.max(ATTACK_RANGE, reachOf(a))) opts.push({ action: 'atacar', score: ready * 1.05, goal: null, targetId: prey.s.o.id, act: { type: 'atacar', target: prey.s.o.id } });
      else {
        const ang = Math.atan2(me.y - t.y, me.x - t.x);
        const goal = nearestWalkable(w, t.x + Math.cos(ang) * 2, t.y + Math.sin(ang) * 2, 2);
        if (goal) opts.push({ action: 'acechar', score: ready, goal, targetId: prey.s.o.id });
      }
    }
    // Al final (quedan 6 o menos, o pasados 20 min) los que no son pacíficos rastrean: van a donde vieron a alguien por última
    // vez o, si no recuerdan a nadie, hacia el Obelisco, que es donde acaba todo el mundo.
    if (!prey && (alive <= 6 || w.t - startAt > 20 * 60_000) && pers.aggression >= 0.3 && danger < 0.2) {
      const allies = new Set(alliesOf(w, a));
      let last: { x: number; y: number; t: number } | null = null;
      for (const [id, m] of Object.entries(mind.seen)) if (!allies.has(id) && (!last || m.t > last.t)) last = m;
      const goal = last ? nearestWalkable(w, last.x, last.y, 3) : nearestWalkable(w, w.map.center.x, w.map.center.y, 4);
      if (goal && Math.hypot(goal.x - me.x, goal.y - me.y) > 3) opts.push({ action: 'acechar', score: combine([0.35 + pers.aggression * 0.5, 1 - need.hurt, 1 - danger]) * 0.75, goal, targetId: null });
    }
    // Información parcial (0.9.3): un ruido reciente (una pelea, una explosión, alguien rebuscando) atrae a los que buscan
    // pelea; los demás siguen a lo suyo. Es la misma marca que ve un humano.
    if (!prey && pers.aggression >= 0.5 && danger < 0.25 && need.hurt < 0.5) {
      let heard: { x: number; y: number; d: number } | null = null;
      for (const m of w.marks) {
        if (m.kind !== 'ruido' || w.t - (m.at ?? w.t) > 15_000) continue;
        const d = Math.hypot(m.x - me.x, m.y - me.y);
        if (d > 3 && d <= 30 && (!heard || d < heard.d)) heard = { x: m.x, y: m.y, d };
      }
      const goal = heard ? nearestWalkable(w, heard.x, heard.y, 3) : null;
      if (goal) opts.push({ action: 'acechar', score: combine([0.25 + pers.aggression * 0.5, 0.4 + pers.curiosity * 0.4, 1 - danger]) * 0.6, goal, targetId: null });
    }
    // Ayudar a un aliado que pelea cerca: atacar a su rival.
    for (const id of alliesOf(w, a)) {
      const ally = actorById(w, id)!;
      if (ally.enc == null) continue;
      const foe = w.encounters.find((e) => e.id === ally.enc)?.sides.find((s) => !s.includes(ally.id))?.[0];
      const fo = foe ? actorById(w, foe) : null;
      const p = positionAt(ally, w.t);
      if (fo && Math.hypot(p.x - me.x, p.y - me.y) <= 8) opts.push({ action: 'atacar', score: combine([0.5 + pers.loyalty * 0.5, 0.3 + pers.aggression * 0.5, 1 - need.hurt]), goal: null, targetId: fo.id, act: { type: 'atacar', target: fo.id } });
    }
    const unexplored = w.map.pois.filter((p) => !(a.explored & (1 << p.id)));
    if (unexplored.length) {
      let best = unexplored[0];
      for (const p of unexplored) if (Math.hypot(p.x - me.x, p.y - me.y) < Math.hypot(best.x - me.x, best.y - me.y)) best = p;
      const goal = nearestWalkable(w, best.x, best.y);
      if (goal) opts.push({ action: 'explorar', score: combine([0.35 + pers.curiosity * 0.65, 1 - danger, night ? 0.6 : 1]) * 0.8, goal, targetId: null });
    } else {
      const goal = nearestWalkable(w, me.x + w.rng.int(-12, 12), me.y + w.rng.int(-12, 12));
      if (goal) opts.push({ action: 'explorar', score: combine([0.2 + pers.curiosity * 0.4, 1 - danger]) * 0.5, goal, targetId: null });
    }
    // Alianzas y traiciones: solo los bots (el piloto de un humano no toma decisiones sociales por él).
    if (!human) {
      const mine = allianceOf(w, a);
      const pending = w.offers.some((o) => o.from === a.id);
      if (!pending && alive > 3 && (mine?.members.length ?? 1) < (w.rules.allianceMax ?? MAX_ALLIANCE)) {
        mind.proposed ??= {};
        let cand: { s: Seen; v: number } | null = null;
        for (const s of seen) {
          if (s.dist > 12 || allianceOf(w, s.o) || w.t - (mind.proposed[s.o.id] ?? -Infinity) < PROPOSE_AGAIN_MS) continue;
          if (w.betrayals.some((b) => b.by === s.o.id && b.victim === a.id)) continue;
          const odds = mind.odds[s.o.id]?.p ?? 0.5;
          if (odds < 0.3 || odds > 0.8) continue;
          const bond = bondOf(w, a, s.o.id);
          if (bond < -0.3) continue;
          const v = s.o.rep / 100 - s.dist / 40 - (w.betrayals.some((b) => b.by === s.o.id) ? 0.3 : 0) + bond * 0.5;
          if (!cand || v > cand.v) cand = { s, v };
        }
        if (cand) opts.push({ action: 'aliarse', score: combine([0.1 + pers.sociability * 0.75, cand.v + 0.35, 1 - danger]) * 0.6, goal: null, targetId: cand.s.o.id, act: { type: 'aliarse', target: cand.s.o.id } });
      }
      const lateness = alive <= 3 ? 1 : alive <= 5 ? 0.45 : 0.08;
      for (const id of alliesOf(w, a)) {
        const ally = actorById(w, id)!;
        const p = positionAt(ally, w.t);
        const d = Math.hypot(p.x - me.x, p.y - me.y);
        if (d > ATTACK_RANGE || ally.enc != null) continue;
        const odds = estimateOdds(w, a, ally, diff);
        // 0.9.3: cuesta más traicionar a quien le salvó o le dio cosas.
        const s = combine([clamp01((odds - 0.55) / 0.3), 1 - pers.loyalty, lateness, 0.3 + pers.aggression * 0.7, clamp01(1 - bondOf(w, a, id) * 0.8)]) * 0.85;
        if (s > 0.05) opts.push({ action: 'traicionar', score: s, goal: null, targetId: id, act: { type: 'atacar', target: id } });
      }
      // Pacto de no agresión con quien le da miedo (los sociables; desde la 0.9.2, con menos miedo basta).
      if (threat && threat.v > 0.15 && threat.s.dist <= 10 && pers.sociability > 0.25 && !pactBetween(w, a.id, threat.s.o.id) && !pending) {
        mind.proposed ??= {};
        if (w.t - (mind.proposed['pacto:' + threat.s.o.id] ?? -Infinity) >= PROPOSE_AGAIN_MS) opts.push({ action: 'pactar', score: combine([threat.v, 0.3 + pers.sociability * 0.6, 1 - pers.aggression * 0.5]) * 0.75, goal: null, targetId: threat.s.o.id, act: { type: 'pacto', target: threat.s.o.id, min: 10 } });
      }
      const allies = new Set(alliesOf(w, a));
      // Pacto entre iguales (0.9.2): sin miedo, pero sin ventaja clara, a los sociables y a los prudentes les conviene
      // no pelearse. Solo con quien ha estimado (lo ha visto pelear o le ha medido) y sin traiciones de por medio.
      if (!pending && alive > 4 && pers.aggression < 0.6 && pers.sociability + pers.caution * 0.5 > 0.45) {
        mind.proposed ??= {};
        let peer: Seen | null = null;
        for (const s of seen) {
          if (s.dist > 10 || allies.has(s.o.id) || pactBetween(w, a.id, s.o.id) || s.o.enc != null) continue;
          if (w.t - (mind.proposed['pacto:' + s.o.id] ?? -Infinity) < PROPOSE_AGAIN_MS) continue;
          if (w.betrayals.some((b) => b.by === s.o.id && b.victim === a.id)) continue;
          const odds = mind.odds[s.o.id]?.p;
          if (odds === undefined || odds < 0.35 || odds > 0.65) continue;
          if (!peer || s.dist < peer.dist) peer = s;
        }
        if (peer) opts.push({ action: 'pactar', score: combine([0.25 + pers.sociability * 0.5, 1 - pers.aggression * 0.6, 1 - danger * 0.5]) * 0.55, goal: null, targetId: peer.o.id, act: { type: 'pacto', target: peer.o.id, min: 10 } });
      }
      // Trueques (0.9.2): ofrece lo que menos le sirve por lo que más le falta. No ve la mochila de nadie: pide lo más
      // corriente de lo que necesita (cambiando cada vez) y el otro decide con lo que lleva. A un aliado o a quien tiene
      // un pacto con él se acerca; a los demás, solo si ya están al lado y no le dan miedo.
      const wantKey = !pending && danger < 0.35 ? tradeWant(a, need, mind.tradeTries ?? 0) : null;
      if (wantKey) {
        mind.proposed ??= {};
        let partner: Seen | null = null;
        for (const s of seen) {
          if (s.o.enc != null || s.dist > 10) continue;
          const friend = allies.has(s.o.id) || !!pactBetween(w, a.id, s.o.id);
          if (!friend && (s.dist > 2.8 || (mind.odds[s.o.id]?.p ?? 0.5) < 0.3 || s.o.rep < 40)) continue;
          if (w.t - (mind.proposed['trueque:' + s.o.id] ?? -Infinity) < TRADE_AGAIN_MS) continue;
          if (!partner || s.dist < partner.dist) partner = s;
        }
        const giveKey = partner ? tradeGive(a, need, wantKey, partner.o) : null;
        if (partner && giveKey) {
          const urgency = Math.max(need.thirst, need.hunger, need.hurt);
          const score = combine([0.25 + urgency * 0.6, 0.3 + pers.sociability * 0.6, 1 - danger]) * 0.6;
          if (partner.dist <= 2.8) opts.push({ action: 'negociar', score, goal: null, targetId: partner.o.id, act: { type: 'trueque', target: partner.o.id, give: giveKey, get: wantKey } });
          else opts.push({ action: 'negociar', score: score * 0.8, goal: { x: Math.round(partner.pos.x), y: Math.round(partner.pos.y) }, targetId: partner.o.id });
        }
      }
    }
    // Fase 8 completa: fuego, trampas, robo, explosivos y bengalas.
    const cold = (a.fx.frio ?? 0) > w.t;
    const rawFood = countOf(a.inv, 'pescado') + countOf(a.inv, 'carneCruda') > 0 && countOf(a.inv, 'madera') > 1;
    if ((night || cold || (rawFood && need.hunger > 0.2)) && !fireHere && !raining(w) && danger < 0.2 && countOf(a.inv, 'madera') && countOf(a.inv, 'yesca') && FIRE_TOOLS.some((k) => countOf(a.inv, k) > 0)) {
      opts.push({ action: 'fuego', score: combine([cold ? 0.9 : rawFood ? 0.55 : 0.4, 1 - danger, 1 - pers.caution * 0.4]), goal: null, targetId: null, act: { type: 'fuego' } });
    }
    const trap = countOf(a.inv, 'trampaPinchos') ? 'trampaPinchos' : countOf(a.inv, 'trampaLazo') ? 'trampaLazo' : null;
    if (trap && danger < 0.15 && w.props.filter((p) => p.kind === 'trampa' && p.owner === a.id).length < trapMax(a) && (here >= 5 || tileKind(w, me.x, me.y) === 'camino') && Math.hypot(me.x - w.map.center.x, me.y - w.map.center.y) > 6) {
      opts.push({ action: 'trampa', score: combine([0.35 + pers.caution * 0.2 + pers.aggression * 0.2, 1 - danger]) * 0.7, goal: null, targetId: null, act: { type: 'trampa', item: trap } });
    }
    if (!human && !inventoryFullNow(a) && a.energy >= 12 && danger < 0.3 && (a.build?.attributes.sigilo ?? 5) >= 6) {
      const allies = new Set(alliesOf(w, a));
      const mark = seen.find((s) => s.dist <= 1.5 && !allies.has(s.o.id) && s.o.enc == null && (s.o.busy || s.o.stance === 'descansar') && s.o.inv.length > 0);
      if (mark) opts.push({ action: 'robar', score: combine([0.3 + pers.greed * 0.45, 1 - pers.loyalty * 0.3, 1 - danger]) * 0.65, goal: null, targetId: mark.o.id, act: { type: 'robar', target: mark.o.id } });
    }
    const foe = prey?.s ?? threat?.s;
    if (countOf(a.inv, 'explosivo') && foe && foe.dist <= 6 && foe.dist >= 2.8 && pers.aggression >= 0.45) {
      opts.push({ action: 'atacar', score: combine([0.5 + pers.aggression * 0.4, Math.max(prey?.v ?? 0, threat?.v ?? 0) + 0.3]) * 0.85, goal: null, targetId: foe.o.id, act: { type: 'lanzar', item: 'explosivo', x: Math.round(foe.pos.x), y: Math.round(foe.pos.y) } });
    }
    if (countOf(a.inv, 'bengala') && night && !seen.length && pers.aggression >= 0.5) {
      let last: { x: number; y: number; t: number } | null = null;
      for (const m of Object.values(mind.seen)) if (Math.hypot(m.x - me.x, m.y - me.y) <= 14 && (!last || m.t > last.t)) last = m;
      if (last) opts.push({ action: 'acechar', score: 0.4, goal: null, targetId: null, act: { type: 'lanzar', item: 'bengala', x: Math.round(last.x), y: Math.round(last.y) } });
    }
    // Fase 9 completa: misiones, mercado negro y aliados atrapados.
    if (a.mission && !a.mission.done) {
      const d = Math.hypot(a.mission.x - me.x, a.mission.y - me.y);
      if (d > 1) opts.push({ action: 'mision', score: combine([0.55 + pers.greed * 0.3, 1 - danger]) * 0.85, goal: { x: a.mission.x, y: a.mission.y }, targetId: null });
    }
    const market = w.events.find((e) => e.key === 'mercado' && e.phase === 'activo' && e.x !== undefined);
    if (market && a.kind === 'bot') {
      const k = sponsorWish(a);
      const cost = k ? costFor(a, k, true) : null;
      if (k && cost !== null && (a.favor ?? 0) >= cost) {
        if (marketNear(w, a)) opts.push({ action: 'mecenas', score: 0.8, goal: null, targetId: null, act: { type: 'comprar', item: k } });
        else if (Math.hypot(market.x! - me.x, market.y! - me.y) <= 35) opts.push({ action: 'mecenas', score: combine([0.45 + pers.greed * 0.3, 1 - danger]) * 0.8, goal: { x: market.x!, y: market.y! }, targetId: null });
      }
    }
    for (const id of alliesOf(w, a)) {
      const ally = actorById(w, id)!;
      if (!((ally.fx.atrapado ?? 0) > w.t)) continue;
      const p = positionAt(ally, w.t);
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d > 25) continue;
      opts.push({ action: 'rescatar', score: combine([0.55 + pers.loyalty * 0.4, 1 - danger]), goal: d > 1.4 ? { x: Math.round(p.x), y: Math.round(p.y) } : null, targetId: id, act: d <= 1.4 ? { type: 'liberar', target: id } : undefined });
    }
  }
  // Fase 9: la zona segura manda; los rayos y el fuego se esquivan; lo que anuncian los Arquitectos atrae.
  const zGoal = zoneGoal(w);
  const zNow = zoneCircle(w);
  if (zGoal) {
    const d = Math.hypot(me.x - zGoal.x, me.y - zGoal.y);
    const outNow = !!zNow && Math.hypot(me.x - zNow.x, me.y - zNow.y) > zNow.r - 0.5;
    if (d > zGoal.r - 1.5) {
      const k = (zGoal.r * (zGoal.r > 4 ? 0.55 : 0.3)) / Math.max(1, d);
      const g = nearestWalkable(w, zGoal.x + (me.x - zGoal.x) * k, zGoal.y + (me.y - zGoal.y) * k, 4);
      if (g) opts.push({ action: 'zona', score: combine([outNow ? 1 : 0.8, 1 - danger * 0.3]) * (outNow ? 1.3 : 1), goal: g, targetId: null });
    }
  }
  let hazard: { x: number; y: number } | null = null;
  for (const m of w.marks) if (m.kind === 'rayo' && (m.at ?? 0) > w.t && Math.hypot(m.x - me.x, m.y - me.y) <= 2.5) hazard = m;
  if (!hazard) {
    const S = w.map.size;
    for (const k of Object.keys(w.fire.burning)) {
      const i = Number(k);
      const fx = i % S;
      const fy = Math.floor(i / S);
      if (Math.hypot(fx - me.x, fy - me.y) <= 2.5) {
        hazard = { x: fx, y: fy };
        break;
      }
    }
  }
  // Bestias: huye si no va armado y sano (si lo está, se defiende solo al tenerlas al lado).
  if (!hazard) {
    const strong = weaponOf(a) !== WEAPONS.punos && a.hp / st.maxHp > 0.6 && pers.aggression > 0.45;
    for (const b of w.props) if (b.kind === 'bestia' && !strong && Math.hypot(b.x - me.x, b.y - me.y) <= 5) hazard = { x: b.x, y: b.y };
  }
  // Campo de minas y sector sellado: salir de ahí.
  const minefield = w.events.find((e) => e.key === 'minas' && e.phase === 'activo' && e.x !== undefined && Math.hypot(me.x - e.x, me.y - e.y!) <= (e.r ?? 0) + 0.5);
  const sealed = w.events.find((e) => e.key === 'sellado' && e.phase === 'activo' && e.rect && me.x >= e.rect[0] && me.x <= e.rect[2] && me.y >= e.rect[1] && me.y <= e.rect[3]);
  if (!hazard && minefield) hazard = { x: minefield.x!, y: minefield.y! };
  if (!hazard && sealed) hazard = { x: sealed.x!, y: sealed.y! };
  if (hazard) {
    const goal = fleeGoal(w, me, hazard);
    if (goal) opts.push({ action: 'huir', score: 0.97, goal, targetId: null });
  }
  if (!protectedMode) {
    for (const m of w.marks) {
      if (m.kind !== 'caja' && m.kind !== 'desafio') continue;
      const d = Math.hypot(m.x - me.x, m.y - me.y);
      if (d > 35 || d <= 0.8) continue;
      const inside = !zGoal || Math.hypot(m.x - zGoal.x, m.y - zGoal.y) <= zGoal.r;
      opts.push({ action: 'evento', score: combine([0.35 + pers.greed * 0.4 + pers.aggression * 0.2, 1 - danger, 1 - d / 40]) * (inside ? 0.9 : 0.3), goal: { x: m.x, y: m.y }, targetId: null });
    }
  }
  const cold = frozen(w) && !sheltered(w, a);
  if (here < 5) {
    const goal = nearestCover(w, me);
    const need2 = (protectedMode ? 0.8 : 0.15) + (night ? 0.25 : 0) + (seen.length ? 0.2 : 0) + (cold ? 0.5 : 0);
    if (goal) opts.push({ action: 'esconderse', score: combine([need2, 0.3 + pers.caution * 0.7]), goal, targetId: null });
  } else if (!a.route && a.stance !== 'esconder' && (protectedMode || danger > 0.1 || night)) {
    opts.push({ action: 'esconderse', score: combine([(protectedMode ? 0.8 : 0.3) + danger * 0.5, 0.3 + pers.caution * 0.7]), goal: null, targetId: null, act: { type: 'postura', stance: 'esconder' } });
  }
  opts.push({ action: 'esperar', score: 0.1 + (here >= 5 ? pers.caution * 0.3 + (protectedMode ? 0.5 : 0) : 0), goal: null, targetId: null });
  // Con la zona cerrándose, ir a cualquier sitio fuera del círculo seguro apenas compensa.
  if (zGoal) {
    for (const o of opts) {
      if (!o.goal || o.action === 'zona') continue;
      if (Math.hypot(o.goal.x - zGoal.x, o.goal.y - zGoal.y) > zGoal.r) o.score *= o.action === 'huir' ? 0.6 : 0.3;
    }
  }
  // Nada de meterse en un campo de minas o en un sector sellado.
  for (const e of w.events) {
    if (e.phase !== 'activo' || (e.key !== 'minas' && e.key !== 'sellado')) continue;
    for (const o of opts) {
      if (!o.goal || o.action === 'huir') continue;
      const inside = e.key === 'minas' ? Math.hypot(o.goal.x - e.x!, o.goal.y - e.y!) <= (e.r ?? 0) + 0.5 : !!e.rect && o.goal.x >= e.rect[0] && o.goal.x <= e.rect[2] && o.goal.y >= e.rect[1] && o.goal.y <= e.rect[3];
      if (inside) o.score *= 0.2;
    }
  }
  // El estilo de juego modula los pesos: el cazador acecha más, el superviviente se esconde más…
  const bias = PLAYSTYLES[playstyleOf(a)].actionBias;
  for (const o of opts) o.score *= bias[o.action] ?? 1;
  return opts;
}

/** Acerca el destino si queda lejos: tramos de 40 casillas como mucho, para rutas cortas y baratas. */
function leg(w: World, me: Cell, goal: Cell): Cell | null {
  const d = Math.max(Math.abs(goal.x - me.x), Math.abs(goal.y - me.y));
  if (d <= MAX_LEG) return goal;
  const k = MAX_LEG / d;
  return nearestWalkable(w, me.x + (goal.x - me.x) * k, me.y + (goal.y - me.y) * k);
}

/**
 * Un ciclo de decisión. Lo llama el motor cuando le toca pensar (según su dificultad). Devuelve lo que
 * dice el bot en este ciclo, si dice algo: acechar, atacar o huir de alguien nuevo puede arrancarle una frase.
 */
export function think(w: World, a: ActorState): WorldEvent[] {
  const before = a.mind ? { action: a.mind.action, targetId: a.mind.targetId } : null;
  const ev: WorldEvent[] = [];
  decide(w, a, ev);
  const m = a.mind!;
  if (m.targetId && (before?.action !== m.action || before?.targetId !== m.targetId)) {
    if (m.action === 'acechar' || m.action === 'atacar') want(w, a, 'acecho', m.targetId);
    else if (m.action === 'huir') want(w, a, 'huida', m.targetId);
  }
  const said = a.alive ? trySpeak(w, a) : null;
  if (said) ev.push(said);
  return ev;
}

const inventoryFullNow = (a: ActorState) => a.inv.length >= slotsOf(a.inv);

/** Si un bot (o un piloto) acepta un pacto: los sociables y los que temen a quien propone, salvo traidores. */
export function acceptsPact(w: World, a: ActorState, from: ActorState): boolean {
  if (a.kind === 'human' && (a.strategy?.alliance ?? 'evaluar') !== 'evaluar') return a.strategy?.alliance === 'aceptar';
  const pers = PERSONALITIES[personalityOf(a)].weights;
  const odds = a.mind?.odds[from.id]?.p ?? 0.5;
  // Desde la 0.9.2, entre iguales también le conviene (antes solo aceptaba quien tenía las de perder).
  let score = 0.35 + pers.sociability * 0.35 + (from.rep - 50) / 120 + (odds < 0.45 ? 0.25 : odds < 0.6 ? 0.1 : -0.1) - pers.aggression * 0.25;
  if (w.betrayals.some((b) => b.by === from.id)) score -= 0.35;
  score += bondOf(w, a, from.id) * 0.4; // 0.9.3: memoria social
  if (w.actors.filter((x) => x.alive).length <= 3) score -= 0.4;
  score += (w.rng.next() - 0.5) * 0.25;
  return score >= 0.5;
}

/** Lo que ha propuesto, para no insistir (y, en los trueques, para pedir otra cosa la próxima vez). */
function noteProposal(w: World, mind: BotMind, act: Act): void {
  if (act.type === 'aliarse') (mind.proposed ??= {})[act.target] = w.t;
  if (act.type === 'pacto') (mind.proposed ??= {})['pacto:' + act.target] = w.t;
  if (act.type === 'trueque') {
    (mind.proposed ??= {})['trueque:' + act.target] = w.t;
    mind.tradeTries = (mind.tradeTries ?? 0) + 1;
  }
}

/** Lo que pide en un trueque según lo que más le falta: lo más corriente de cada cosa, cambiando en cada intento. */
const TRADE_ASK: Record<'thirst' | 'hunger' | 'hurt', readonly ItemKey[]> = {
  thirst: ['aguaPotable', 'cantimplora', 'aguaTurbia'],
  hunger: ['racion', 'bayas', 'galleta', 'pescadoAsado', 'raices'],
  hurt: ['vendas', 'unguento', 'botiquin'],
};
export function tradeWant(a: ActorState, need: { hunger: number; thirst: number; hurt: number }, tries: number): ItemKey | null {
  const lacks = (pred: (k: ItemKey) => boolean) => !a.inv.some((s) => pred(s.k));
  const which: ('thirst' | 'hunger' | 'hurt')[] = [];
  if (need.thirst > 0.3 && lacks(isDrink)) which.push('thirst');
  if (need.hunger > 0.3 && lacks(isFood)) which.push('hunger');
  if (need.hurt > 0.3 && lacks((k) => ITEMS[k].kind === 'medicina')) which.push('hurt');
  if (!which.length) return null;
  which.sort((x, y) => need[y] - need[x]);
  const list = TRADE_ASK[which[0]];
  return list[tries % list.length];
}

/** Lo que vale un objeto para el otro sin ver su mochila: solo el arma que empuña, que se ve. */
function guessValue(k: ItemKey, other: ActorState): number {
  const d = ITEMS[k];
  if (d.weapon) {
    const theirs = other.eq.w ? ITEMS[other.eq.w].weapon : undefined;
    return WEAPONS[d.weapon].base > WEAPONS[theirs ?? 'punos'].base + 2 ? 0.6 : 0.05;
  }
  if (d.armor) return 0.4;
  if (k === 'mochila') return 0.45;
  if (d.kind === 'agua' || d.kind === 'medicina') return 0.4;
  if (d.kind === 'comida') return k === 'bayasOscuras' ? 0.05 : 0.35;
  if (d.kind === 'herramienta') return 0.25;
  return 0.12;
}

/** Lo que ofrece: lo que más gana al darlo (le sirve poco a él y a los demás les suele servir). Nada si no le compensa. */
export function tradeGive(a: ActorState, need: { hunger: number; thirst: number; hurt: number }, wantKey: ItemKey, other: ActorState): ItemKey | null {
  const wantV = itemValue(a, wantKey, need);
  let best: { k: ItemKey; v: number } | null = null;
  for (const s of a.inv) {
    const k = s.k;
    if (k === wantKey || k === a.eq.w || k === a.eq.a || k === 'bayasOscuras') continue;
    const mine = itemValue(a, k, need);
    if (mine >= wantV - 0.1) continue;
    const gain = guessValue(k, other) - mine;
    if (gain > 0.05 && (!best || gain > best.v)) best = { k, v: gain };
  }
  return best?.k ?? null;
}

/**
 * Un trueque le conviene si lo que recibe le vale más que lo que da. Con un aliado o con quien tiene un pacto
 * (0.9.2), también si pierde un poco: le ayuda.
 */
export function acceptsTrade(a: ActorState, give: ItemKey, get: ItemKey, friend = false): boolean {
  const need = { hunger: clamp01((60 - a.food) / 50), thirst: clamp01((65 - a.water) / 55), hurt: 1 - a.hp / maxHpOf(a) };
  if (get === a.eq.w || get === a.eq.a) return false;
  return itemValue(a, give, need) > itemValue(a, get, need) + (friend ? -0.1 : 0.05);
}

/** Ya está haciendo lo que pide la opción (no hace falta repetir la orden). */
function already(a: ActorState, o: Option): boolean {
  const x = o.act;
  if (!x) return false;
  switch (x.type) {
    case 'atacar':
      return a.pursuit === x.target || a.enc != null;
    case 'buscar':
    case 'beber':
    case 'fabricar':
    case 'fuego':
    case 'trampa':
    case 'robar':
    case 'liberar':
      return !!a.busy;
    case 'postura':
      return a.stance === x.stance || a.busy?.kind === 'esconderse';
    default:
      return false;
  }
}

/** Elige qué hacer y da la orden (la misma intención que daría un humano). */
function decide(w: World, a: ActorState, ev: WorldEvent[]): void {
  const diff = DIFFICULTIES[difficultyOf(a)];
  const pers = PERSONALITIES[personalityOf(a)].weights;
  const mind = (a.mind ??= { action: 'esperar', goal: null, targetId: null, since: w.t, seen: {}, odds: {} });
  a.nextThinkAt = w.t + diff.thinkIntervalMs + w.rng.int(0, 250);
  // En combate decide su política de combate, ronda a ronda (encounter.ts).
  if (a.enc != null) return;
  const pos = positionAt(a, w.t);
  const me = { x: Math.round(pos.x), y: Math.round(pos.y) };

  const seen = perceive(w, a);
  for (const s of seen) mind.seen[s.o.id] = { x: s.pos.x, y: s.pos.y, t: w.t };
  // Las posiciones que revelan los Arquitectos son públicas: también las apunta.
  for (const m of w.marks) {
    if (m.kind === 'posicion' && m.actorId && m.actorId !== a.id && (mind.seen[m.actorId]?.t ?? -1) < (m.at ?? 0)) mind.seen[m.actorId] = { x: m.x, y: m.y, t: m.at ?? w.t };
  }
  for (const id of Object.keys(mind.seen)) {
    if (w.t - mind.seen[id].t > diff.memoryMs || !actorById(w, id)?.alive) delete mind.seen[id];
  }
  const vision = Math.max(1, visionAt(w, a, me));
  const z = assess(w, a, seen, diff, vision);
  // Si está ocupado (buscando, fabricando, bebiendo…) sigue, salvo que le amenacen de verdad.
  if (a.busy) {
    if (z.danger < 0.15) return;
    a.busy = null;
  }
  if (manage(w, a, z.danger, ev)) return;

  const options = scoreOptions(w, a, mind, pers, diff, me, seen, z, a.control === 'protegido');
  let best: (Option & { s: number }) | null = null;
  for (const o of options) {
    if (o.score <= 0) continue;
    // Ruido de la dificultad (y del azar de la personalidad) y un poco de inercia para no dudar.
    let s = o.score + gaussian(w.rng) * diff.decisionNoise * (0.6 + pers.randomness * 0.8) * 0.5;
    if (o.action === mind.action && o.targetId === mind.targetId) s += 0.05;
    if (!best || s > best.s) best = { ...o, s };
  }
  if (!best) return;

  const changed = best.action !== mind.action || best.targetId !== mind.targetId;
  if (changed) mind.since = w.t;
  mind.action = best.action;
  mind.targetId = best.targetId;
  mind.goal = best.goal;

  if (best.act) {
    if (already(a, best)) return;
    try {
      ev.push(...actIntent(w, a.id, best.act));
      noteProposal(w, mind, best.act);
    } catch (e) {
      if (!(e instanceof IntentError)) throw e;
      noteProposal(w, mind, best.act);
      mind.goal = null;
    }
    return;
  }
  if (!best.goal) return;

  // Solo se da una orden nueva si cambia el plan, el destino se ha movido o ya llegó.
  const routeGoal = a.route ? { x: a.route.cells[a.route.cells.length - 2], y: a.route.cells[a.route.cells.length - 1] } : null;
  const target = leg(w, me, best.goal);
  if (!target || (target.x === me.x && target.y === me.y)) return;
  if (!changed && routeGoal && Math.hypot(routeGoal.x - target.x, routeGoal.y - target.y) < 2.5) return;
  try {
    moveIntent(w, a.id, target);
  } catch (e) {
    if (!(e instanceof IntentError)) throw e;
    mind.goal = null; // sin camino: se replantea en el siguiente ciclo
  }
}

/** Región en la que está (para explorar). */
export function regionOf(w: World, a: ActorState): number {
  const p = positionAt(a, w.t);
  return regionAt(w.map, p.x, p.y);
}
