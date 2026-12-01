/**
 * Supervivencia, recursos e inventario (GDD §4, §6 y §8). Sin E/S y con el azar del mundo, como el resto del
 * motor. Los medidores avanzan una vez por segundo de juego; las acciones largas (buscar, beber, fabricar,
 * curarse, esconderse) se guardan en `busy` y se completan en el tick en que vencen. Moverse o entrar en
 * combate las interrumpe sin gastar nada: fabricar consume los materiales al terminar, no al empezar.
 */
import {
  ACTION_ENERGY,
  ACTION_TIMES,
  ARMORS,
  FIND_CHANCE,
  HIDE_COVER,
  ITEMS,
  OBELISK_LOOT,
  POI_LOOT,
  RECIPES,
  SEARCH_RADIUS,
  SEARCH_REGROW_MS,
  STATUS_INFO,
  SURVIVAL,
  TERRAIN_KINDS,
  TERRAIN_LOOT,
  TERRAIN_RULES,
  WEAPONS,
  addItem,
  computeDerived,
  countOf,
  isItemKey,
  isRecipeKey,
  recipeProblem,
  removeItem,
  rollLoot,
  roomFor,
  situationalStats,
  weightOf,
  type Activity,
  type DerivedStats,
  type ItemKey,
  type RecipeKey,
  type Stance,
  type Stack,
  type TerrainKind,
  type TimedStatus,
  type WeaponDef,
} from '@ceniza/shared';
import { inBounds, tileAt, type Poi } from './map.js';
import { routeEndTime, truncateAfterCurrent, routeEnd } from './route.js';
import { T } from './terrain.js';
import { ashFall, frozen, isAsh, scarcity, thirstFactor } from './director.js';
import { fireNear, finishBuild, isFlooded, revealAround, shelterAt, throwSmoke, toggleTorch, torchLit, warmed } from './arena.js';
import { smokeEscape } from './encounter.js';
import { onObjective } from './favor.js';
import { areAllies, finishFree, finishSteal, logRelation } from './social.js';
import { IntentError, actorById, eliminate, positionAt, type ActorState, type World, type WorldEvent } from './world.js';
import { addDamage, addFound, statsFor } from './stats.js';
import { noise } from './hearsay.js';

export type BusyKind = 'buscar' | 'investigar' | 'alijo' | 'beber' | 'fabricar' | 'curarse' | 'esconderse' | 'fuego' | 'trampa' | 'montar' | 'robar' | 'liberar';

export interface Busy {
  kind: BusyKind;
  /** Cuándo empieza (si estaba terminando un paso) y cuándo termina, en ms de juego. */
  from: number;
  until: number;
  recipe?: RecipeKey;
  item?: ItemKey;
  poi?: number;
  /** Cueva abierta por un temblor que se investiga. */
  prop?: number;
  /** A quién se roba o se libera. */
  target?: string;
}

export interface Drop {
  id: number;
  x: number;
  y: number;
  k: ItemKey;
  n: number;
  u?: number;
  t: number;
  /** Quien lo dejó a propósito (o porque no le cabía): ni lo cuenta como encontrado ni, si es un bot, lo vuelve a coger. */
  by?: string;
}

const BUSY_LABEL: Record<BusyKind, string> = {
  buscar: 'Buscando',
  investigar: 'Investigando el lugar',
  alijo: 'Rebuscando en el alijo',
  beber: 'Bebiendo',
  fabricar: 'Fabricando',
  curarse: 'Curándose',
  esconderse: 'Escondiéndose',
  fuego: 'Encendiendo un fuego',
  trampa: 'Poniendo una trampa',
  montar: 'Montando el refugio',
  robar: 'Robando',
  liberar: 'Liberando',
};

export function busyLabel(b: Busy): string {
  if (b.kind === 'fabricar' && b.recipe) return `Fabricando: ${RECIPES[b.recipe].name.toLowerCase()}`;
  if (b.kind === 'curarse' && b.item) return `Usando ${ITEMS[b.item].name.toLowerCase()}`;
  return BUSY_LABEL[b.kind];
}

// ------------------------------------------------------------------ estadísticas del personaje
const statsCache = new WeakMap<ActorState, DerivedStats>();
const FALLBACK = computeDerived({ attributes: { potencia: 5, reflejos: 5, aguante: 5, instinto: 5, sigilo: 5, ingenio: 5, carisma: 5 } });

/** Estadísticas derivadas de su build (caché por personaje: la build no cambia en la partida). */
export function statsOf(a: ActorState): DerivedStats {
  let s = statsCache.get(a);
  if (!s) statsCache.set(a, (s = a.build ? computeDerived(a.build) : FALLBACK));
  return s;
}

export const maxHpOf = (a: ActorState) => statsOf(a).maxHp;
export const maxEnergyOf = (a: ActorState) => statsOf(a).maxEnergy;
export const maxKgOf = (a: ActorState) => statsOf(a).carryCapacity;
const ingenioOf = (a: ActorState) => a.build?.attributes.ingenio ?? 5;
const hasAbility = (a: ActorState, k: string) => (a.build?.abilities ?? []).includes(k as never);

/** Estado inicial de los medidores y del inventario (también para partidas guardadas antes de la 0.7). */
export function initSurvival(a: ActorState): void {
  a.hp ??= maxHpOf(a);
  a.energy ??= maxEnergyOf(a);
  a.water ??= 100;
  a.food ??= 100;
  a.fx ??= {};
  a.inv ??= [];
  a.eq ??= { w: null, a: null };
  a.poison ??= 0;
  a.stance ??= 'normal';
  a.busy ??= null;
  a.pursuit ??= null;
  a.enc ??= null;
  a.rep ??= 50;
  a.kills ??= 0;
  a.killerId ??= null;
  a.venganza ??= null;
}

/** Casilla en la que está (o en la que termina el paso en curso). */
export function cellOf(w: World, a: ActorState): { x: number; y: number } {
  const p = positionAt(a, w.t);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

const terrainAt = (w: World, x: number, y: number): TerrainKind => TERRAIN_KINDS[tileAt(w.map, x, y)] ?? 'pradera';

export function isMoving(w: World, a: ActorState): boolean {
  return !!a.route && routeEndTime(a.route) > w.t;
}

/** Velocidad real: la sobrecarga, la armadura y el agotamiento la frenan. */
export function effectiveSpeed(a: ActorState): number {
  let s = a.speed;
  if (a.inv && weightOf(a.inv) > maxKgOf(a)) s *= SURVIVAL.overloadSpeed;
  const armorKey = a.eq?.a ? ITEMS[a.eq.a].armor : undefined;
  const mult = armorKey ? (ARMORS[armorKey] as { speedMult?: number }).speedMult : undefined;
  if (mult) s *= mult;
  if (a.energy !== undefined && a.energy <= 0) s *= SURVIVAL.exhaustedSpeed;
  // Fractura: −20 % hasta un botiquín (los estados caducados se borran cada segundo).
  if (a.fx?.fractura) s *= SURVIVAL.fractureSpeed;
  return Math.round(s * 1000) / 1000;
}

const has = (a: ActorState, s: TimedStatus, t: number) => (a.fx[s] ?? 0) > t;

/** Le aplica un estado con su duración (Aguante la acorta) si no lo resiste. */
function inflict(w: World, a: ActorState, s: TimedStatus, baseMs: number, chance = 1): boolean {
  const resist = statsOf(a).statusResist;
  if (!w.rng.chance(chance * (1 - resist))) return false;
  a.fx[s] = Math.max(a.fx[s] ?? 0, w.t + Math.round(baseMs * (1 - resist * 0.6)));
  return true;
}

export { inflict as inflictStatus };

function note(ev: WorldEvent[], a: ActorState, text: string): void {
  if (a.kind === 'human') ev.push({ type: 'nota', actorId: a.id, text });
}

export { note as noteFor };

// ------------------------------------------------------------------ medidores (una vez por segundo)
/** Avance de un segundo de juego: sed, hambre, regeneración, estados y daño por ellos. */
export function survivalStep(w: World, ev: WorldEvent[]): void {
  for (const a of w.actors) {
    if (!a.alive) continue;
    if (w.phase !== 'en_curso') return;
    const st = statsOf(a);
    const moving = isMoving(w, a);
    const sick = has(a, 'enfermo', w.t);
    const water0 = a.water;
    const food0 = a.food;
    a.water = Math.max(0, a.water - SURVIVAL.waterPerSec * st.thirstRate * (moving ? SURVIVAL.movingWater : 1) * (sick ? SURVIVAL.sickThirst : 1) * thirstFactor(w));
    a.food = Math.max(0, a.food - SURVIVAL.foodPerSec * st.hungerRate * (moving ? SURVIVAL.movingFood : 1));
    if (water0 >= SURVIVAL.warn && a.water < SURVIVAL.warn) note(ev, a, 'Tienes sed: busca agua o bebe algo.');
    if (water0 > 0 && a.water <= 0) note(ev, a, '¡Te estás deshidratando! Pierdes salud hasta que bebas.');
    if (food0 >= SURVIVAL.warn && a.food < SURVIVAL.warn) note(ev, a, 'Tienes hambre: busca algo que comer.');
    if (food0 > 0 && a.food <= 0) note(ev, a, '¡Te mueres de hambre! Pierdes salud hasta que comas.');
    // Los estados que caducan.
    for (const s of Object.keys(a.fx) as TimedStatus[]) {
      if ((a.fx[s] ?? 0) <= w.t) {
        delete a.fx[s];
        note(ev, a, `Ya no estás ${STATUS_INFO[s].name.toLowerCase()}.`);
      }
    }
    // Frío (GDD §4): de noche en altura o con helada, sin fuego, refugio, antorcha ni chaqueta.
    const c = cellOf(w, a);
    const tile = tileAt(w.map, c.x, c.y);
    const exposed = (frozen(w) || (!!w.night && (tile === T.MONTANA || tile === T.CUMBRE))) && !warmed(w, a);
    if (exposed) {
      if (!has(a, 'frio', w.t)) note(ev, a, 'Tienes frío: acércate a un fuego, entra en un refugio o abrígate.');
      a.fx.frio = w.t + 10_000;
    } else if (has(a, 'frio', w.t) && warmed(w, a)) delete a.fx.frio;
    // Meterse en el agua apaga las quemaduras.
    if (has(a, 'quemado', w.t) && (tile === T.AGUA || tile === T.RIO || isFlooded(w, c.x, c.y))) {
      delete a.fx.quemado;
      note(ev, a, 'El agua apaga tus quemaduras.');
    }
    // En combate la salud y la energía las lleva el combate.
    if (a.enc != null) continue;
    let damage = 0;
    let cause: 'sed' | 'hambre' | 'heridas' = 'heridas';
    if (has(a, 'sangrado', w.t)) damage += SURVIVAL.bleedDamage;
    if (has(a, 'envenenado', w.t)) damage += SURVIVAL.poisonDamage;
    if (has(a, 'quemado', w.t)) damage += SURVIVAL.burnDamage;
    const cold = has(a, 'frio', w.t);
    if (cold) {
      a.energy = Math.max(0, a.energy - SURVIVAL.coldDrain);
      if (a.energy <= 0) damage += SURVIVAL.coldDamage;
    }
    if (a.food <= 0) {
      damage += SURVIVAL.hungerDamage;
      cause = 'hambre';
    }
    if (a.water <= 0) {
      damage += SURVIVAL.thirstDamage;
      cause = 'sed';
    }
    const resting = a.stance === 'descansar' && !moving;
    // Mientras la zona o un evento le hacen daño tampoco se regenera (si no, descansar le salvaría del cierre).
    const hurtNow = a.hurtAt !== undefined && w.t - a.hurtAt < 2500;
    const regenOk = damage === 0 && !hurtNow && a.water > 0 && a.food > 0;
    // Dentro de un refugio se descansa un 50 % mejor.
    const roof = resting && !!shelterAt(w, c.x, c.y) ? 1.5 : 1;
    if (regenOk && !moving && a.stance !== 'vigilar') a.hp = Math.min(st.maxHp, a.hp + st.hpRegen * (resting ? 2 : 0.4) * roof);
    let regen = st.energyRegen * (resting ? 2 : a.stance === 'vigilar' ? 0 : moving ? 0.25 : 1) * roof;
    if (cold) regen *= 0.5;
    if (ashFall(w)) regen *= 0.7;
    if (a.water < SURVIVAL.warn) regen *= 0.8;
    if (a.food < SURVIVAL.warn) regen *= 0.8;
    if (sick) regen *= SURVIVAL.sickRegen;
    if (moving && weightOf(a.inv) > maxKgOf(a)) regen -= SURVIVAL.overloadDrain;
    const e0 = a.energy;
    a.energy = Math.max(0, Math.min(st.maxEnergy, a.energy + regen));
    if (e0 > 0 && a.energy <= 0) note(ev, a, 'Estás exhausto: descansa para recuperar energía.');
    if (damage > 0) {
      a.hp -= damage;
      addDamage(null, a, damage);
      if (a.hp <= 0) {
        a.hp = 0;
        ev.push(...eliminate(w, a.id, cause));
        if (w.phase !== 'en_curso') return;
      }
    }
  }
}

// ------------------------------------------------------------------ inventario y suelo
/** Mete objetos; lo que no cabe cae al suelo a sus pies. Devuelve cuántos han entrado. */
export function give(w: World, a: ActorState, k: ItemKey, n: number, ev: WorldEvent[], uses?: number): number {
  const got = addItem(a.inv, k, n, maxKgOf(a), uses);
  if (got < n) {
    const c = cellOf(w, a);
    dropAt(w, c.x, c.y, k, n - got, uses, a.id);
    note(ev, a, `No te cabe ${ITEMS[k].name.toLowerCase()}: lo dejas en el suelo.`);
  }
  return got;
}

export function dropAt(w: World, x: number, y: number, k: ItemKey, n: number, u?: number, by?: string): void {
  const same = !ITEMS[k].uses && w.drops.find((d) => d.x === x && d.y === y && d.k === k && d.by === by);
  if (same) {
    same.n += n;
    same.t = w.t;
    return;
  }
  w.drops.push({ id: w.dropSeq++, x, y, k, n, ...(u !== undefined ? { u } : {}), t: w.t, ...(by ? { by } : {}) });
}

/** Al caer, todo lo que llevaba queda en el suelo (GDD: el botín de los caídos). */
export function dropAll(w: World, a: ActorState): void {
  const c = cellOf(w, a);
  for (const s of a.inv) dropAt(w, c.x, c.y, s.k, s.n, s.u);
  a.inv = [];
  a.eq = { w: null, a: null };
}

function unequipIfGone(a: ActorState): void {
  if (a.eq.w && countOf(a.inv, a.eq.w) === 0) a.eq.w = null;
  if (a.eq.a && countOf(a.inv, a.eq.a) === 0) a.eq.a = null;
}

// ------------------------------------------------------------------ dónde se puede buscar y beber
export type SearchKind = 'alijo' | 'lugar' | 'terreno' | 'agotado' | null;

/** El punto de interés que hay a menos de 2,5 casillas (no el Obelisco). */
export function poiNear(w: World, x: number, y: number): Poi | null {
  for (const p of w.map.pois) if (p.kind !== 'obelisco' && Math.hypot(p.x - x, p.y - y) <= 2.5) return p;
  return null;
}

const nearObelisk = (w: World, x: number, y: number) => Math.hypot(w.map.center.x - x, w.map.center.y - y) <= 4.5;

function depleted(w: World, x: number, y: number): boolean {
  for (const s of w.searched) if (w.t - s.t < SEARCH_REGROW_MS && Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) <= SEARCH_RADIUS) return true;
  return false;
}

/** Qué rinde buscar en esa casilla. */
/** Cueva abierta por un temblor, con botín, a menos de 2,5 casillas. */
export function caveNear(w: World, x: number, y: number) {
  return w.props.find((p) => p.kind === 'cueva' && (p.hp ?? 0) > 0 && Math.hypot(p.x - x, p.y - y) <= 2.5);
}

export function searchKind(w: World, x: number, y: number): SearchKind {
  if (nearObelisk(w, x, y) && w.cache > 0) return 'alijo';
  const poi = poiNear(w, x, y);
  if (poi && (w.poiStock[poi.id] ?? 0) > 0) return 'lugar';
  if (caveNear(w, x, y)) return 'lugar';
  const kind = terrainAt(w, x, y);
  if (!TERRAIN_LOOT[kind]) return null;
  // Lo quemado por un incendio no da nada.
  return depleted(w, x, y) || isAsh(w, x, y) ? 'agotado' : 'terreno';
}

/** Si se puede beber desde esa casilla (agua al lado) y cómo es el agua. */
export function waterKind(w: World, x: number, y: number): 'potable' | 'turbia' | null {
  for (const p of w.map.pois) if (p.kind === 'manantial' && Math.hypot(p.x - x, p.y - y) <= 2.5) return 'potable';
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!inBounds(w.map, x + dx, y + dy)) continue;
      const t = tileAt(w.map, x + dx, y + dy);
      if (t === T.AGUA || t === T.RIO || t === T.ORILLA || isFlooded(w, x + dx, y + dy)) return 'turbia';
    }
  }
  return null;
}

// ------------------------------------------------------------------ acciones
function requireFree(a: ActorState): void {
  if (a.enc != null) throw new IntentError('Estás en pleno combate');
}

/** Para en la casilla siguiente y devuelve cuándo estará quieto allí. */
function settle(w: World, a: ActorState): number {
  if (!a.route) return w.t;
  const r = truncateAfterCurrent(a.route, w.t);
  a.route = r.times.length > 1 ? r : null;
  if (!a.route) return w.t;
  const end = routeEndTime(a.route);
  if (end <= w.t) {
    const c = routeEnd(a.route);
    a.x = c.x;
    a.y = c.y;
    a.route = null;
    return w.t;
  }
  return end;
}

/** Casilla donde se hará la acción: la del final del paso en curso. */
function actionCell(a: ActorState): { x: number; y: number } {
  return a.route ? routeEnd(a.route) : { x: a.x, y: a.y };
}

export function startSearch(w: World, a: ActorState): WorldEvent[] {
  requireFree(a);
  const from = settle(w, a);
  const c = actionCell(a);
  const kind = searchKind(w, c.x, c.y);
  if (!kind) throw new IntentError('Aquí no hay nada que buscar');
  const st = statsOf(a);
  if (a.kind === 'human') statsFor(a).searches = (statsFor(a).searches ?? 0) + 1;
  // Rebuscar en el alijo o en un lugar hace ruido: delata (información parcial).
  if (kind === 'alijo' || kind === 'lugar') noise(w, c.x, c.y);
  if (kind === 'alijo') {
    a.busy = { kind: 'alijo', from, until: from + ACTION_TIMES.alijo };
  } else if (kind === 'lugar') {
    if (a.energy < ACTION_ENERGY.investigar) throw new IntentError('Estás agotado: descansa un poco');
    a.energy -= ACTION_ENERGY.investigar;
    const poi = poiNear(w, c.x, c.y);
    const cave = poi && (w.poiStock[poi.id] ?? 0) > 0 ? undefined : caveNear(w, c.x, c.y);
    a.busy = { kind: 'investigar', from, until: from + Math.round(ACTION_TIMES.investigar * st.searchTimeMult), ...(cave ? { poi: -1, prop: cave.id } : { poi: poi!.id }) };
  } else {
    if (a.energy < ACTION_ENERGY.buscar) throw new IntentError('Estás agotado: descansa un poco');
    a.energy -= ACTION_ENERGY.buscar;
    a.busy = { kind: 'buscar', from, until: from + Math.round(ACTION_TIMES.buscar * st.searchTimeMult) };
  }
  a.stance = 'normal';
  return [];
}

export function startDrink(w: World, a: ActorState): WorldEvent[] {
  requireFree(a);
  const c = actionCell(a);
  if (!waterKind(w, c.x, c.y)) throw new IntentError('No hay agua al lado: acércate a una orilla, un río o un manantial');
  if (a.water >= 99) throw new IntentError('No tienes sed');
  const from = settle(w, a);
  a.busy = { kind: 'beber', from, until: from + ACTION_TIMES.beber };
  a.stance = 'normal';
  return [];
}

/** Aplica comida, bebida o medicina. */
function applyItem(w: World, a: ActorState, k: ItemKey, ev: WorldEvent[]): void {
  const d = ITEMS[k];
  const st = statsOf(a);
  const parts: string[] = [];
  if (d.hp) {
    const before = a.hp;
    a.hp = Math.min(st.maxHp, a.hp + Math.round(d.hp * (d.kind === 'medicina' ? st.healEfficiency : 1)));
    if (a.hp > before) parts.push(`+${Math.round(a.hp - before)} de salud`);
  }
  if (d.energy) {
    a.energy = Math.min(st.maxEnergy, a.energy + d.energy);
    parts.push(`+${d.energy} de energía`);
  }
  if (d.food) a.food = Math.min(100, a.food + d.food);
  if (d.water) a.water = Math.min(100, a.water + d.water);
  for (const s of d.cures ?? []) {
    if (a.fx[s]) {
      delete a.fx[s];
      parts.push(`ya no estás ${STATUS_INFO[s].name.toLowerCase()}`);
    }
  }
  const verb = d.kind === 'comida' ? 'Comes' : d.kind === 'agua' ? 'Bebes' : 'Usas';
  let text = `${verb} ${d.name.toLowerCase()}${parts.length ? ': ' + parts.join(', ') : ''}.`;
  if (d.poison && inflict(w, a, 'envenenado', SURVIVAL.poisonMs, d.poison)) text += ' ¡Estaba envenenado!';
  if (d.sick && inflict(w, a, 'enfermo', SURVIVAL.sickMs, d.sick)) text += ' Te sienta mal: estás enfermo.';
  note(ev, a, text);
}

export function useItem(w: World, a: ActorState, key: string): WorldEvent[] {
  if (!isItemKey(key)) throw new IntentError('Ese objeto no existe');
  if (countOf(a.inv, key) === 0) throw new IntentError('No lo llevas');
  const d = ITEMS[key];
  if (d.kind === 'arma' || d.kind === 'proteccion') return equipItem(w, a, key);
  const ev: WorldEvent[] = [];
  // La bomba de humo vale también en pleno combate: es para escapar.
  if (key === 'humo') {
    if (a.enc != null) smokeEscape(w, a, ev);
    else throwSmoke(w, a, ev);
    return ev;
  }
  requireFree(a);
  if (key === 'antorcha') {
    toggleTorch(w, a, ev);
    return ev;
  }
  if (key === 'mapaSector') {
    removeItem(a.inv, 'mapaSector', 1);
    const before = a.explored;
    for (const p of w.map.pois) a.explored |= 1 << p.id;
    let n = 0;
    for (let x = (a.explored & ~before) >>> 0; x; x &= x - 1) n++;
    note(ev, a, n ? `Estudias el mapa del sector: descubres ${n} ${n === 1 ? 'región' : 'regiones'}.` : 'El mapa no te enseña nada que no supieras.');
    return ev;
  }
  if (d.kind === 'comida' || d.kind === 'agua') {
    if (key === 'cantimplora') {
      const s = a.inv.find((x) => x.k === 'cantimplora')!;
      s.u = (s.u ?? 3) - 1;
      if (s.u <= 0) removeItem(a.inv, 'cantimplora', 1);
    } else removeItem(a.inv, key, 1);
    applyItem(w, a, key, ev);
    return ev;
  }
  if (d.kind === 'medicina') {
    const from = settle(w, a);
    a.busy = { kind: 'curarse', from, until: from + Math.round(ACTION_TIMES.curarse / statsOf(a).healEfficiency), item: key };
    a.stance = 'normal';
    return ev;
  }
  if (key === 'veneno') {
    const wk = a.eq.w ? ITEMS[a.eq.w].weapon : undefined;
    const w0 = wk ? WEAPONS[wk] : null;
    if (!w0) throw new IntentError('Primero empuña un arma');
    removeItem(a.inv, 'veneno', 1);
    a.poison = 3;
    note(ev, a, `Untas ${w0.name.toLowerCase()} con veneno: tus tres golpes siguientes envenenan.`);
    return ev;
  }
  throw new IntentError(d.kind === 'municion' ? 'Se gasta sola al disparar' : 'No se usa así: sirve para fabricar');
}

export function equipItem(_w: World, a: ActorState, key: string): WorldEvent[] {
  if (!isItemKey(key)) throw new IntentError('Ese objeto no existe');
  if (countOf(a.inv, key) === 0) throw new IntentError('No lo llevas');
  if (a.enc != null) throw new IntentError('No puedes cambiar de equipo en pleno combate');
  const d = ITEMS[key];
  const ev: WorldEvent[] = [];
  if (d.kind === 'arma') {
    a.eq.w = a.eq.w === key ? null : key;
    if (a.eq.w !== key) a.poison = 0;
    note(ev, a, a.eq.w ? `Empuñas ${d.name.toLowerCase()}.` : `Guardas ${d.name.toLowerCase()}.`);
  } else if (d.kind === 'proteccion') {
    a.eq.a = a.eq.a === key ? null : key;
    note(ev, a, a.eq.a ? `Te pones ${d.name.toLowerCase()}.` : `Te quitas ${d.name.toLowerCase()}.`);
  } else throw new IntentError('Eso no se equipa');
  return ev;
}

export function dropItem(w: World, a: ActorState, key: string, n = 1): WorldEvent[] {
  if (!isItemKey(key)) throw new IntentError('Ese objeto no existe');
  const have = countOf(a.inv, key);
  if (!have) throw new IntentError('No lo llevas');
  if (key === 'mochila' && a.inv.length - 1 > 8) throw new IntentError('Vacía antes los huecos de la mochila');
  const take = Math.min(n, have);
  const s = a.inv.find((x) => x.k === key);
  const u = s?.u;
  removeItem(a.inv, key, take);
  unequipIfGone(a);
  if (key === a.eq.w && !countOf(a.inv, key)) a.poison = 0;
  const c = cellOf(w, a);
  dropAt(w, c.x, c.y, key, take, u, a.id);
  return [];
}

export function pickUp(w: World, a: ActorState, dropId: number): WorldEvent[] {
  requireFree(a);
  const d = w.drops.find((x) => x.id === dropId);
  if (!d) throw new IntentError('Ya no está ahí');
  const p = positionAt(a, w.t);
  if (Math.hypot(d.x - p.x, d.y - p.y) > 1.6) throw new IntentError('Acércate más para recogerlo');
  const room = roomFor(a.inv, d.k, maxKgOf(a));
  if (room <= 0) throw new IntentError('No te cabe: tira algo o busca una mochila');
  const take = Math.min(room, d.n);
  addItem(a.inv, d.k, take, maxKgOf(a), d.u);
  if (d.by !== a.id) addFound(a, take);
  d.n -= take;
  if (d.n <= 0) w.drops = w.drops.filter((x) => x !== d);
  const ev: WorldEvent[] = [];
  note(ev, a, `Recoges ${ITEMS[d.k].name.toLowerCase()}${take > 1 ? ` ×${take}` : ''}.`);
  return ev;
}

export function startCraft(w: World, a: ActorState, key: string): WorldEvent[] {
  requireFree(a);
  if (!isRecipeKey(key)) throw new IntentError('Esa receta no existe');
  const r = RECIPES[key];
  const c0 = actionCell(a);
  const problem = recipeProblem(r, a.inv, ingenioOf(a), maxKgOf(a), !!fireNear(w, c0.x, c0.y));
  if (problem) throw new IntentError(problem);
  const from = settle(w, a);
  const out = ITEMS[r.out];
  const activity: Activity | undefined = out.kind === 'arma' || out.kind === 'proteccion' ? 'herramienta' : undefined;
  const mult = a.build ? situationalStats(a.build, { activity }, statsOf(a)).stats.craftTimeMult : 1;
  a.busy = { kind: 'fabricar', from, until: from + Math.round(r.secs * 1000 * mult), recipe: key };
  a.stance = 'normal';
  return [];
}

export function setStance(w: World, a: ActorState, stance: Stance): WorldEvent[] {
  requireFree(a);
  const ev: WorldEvent[] = [];
  if (stance === 'esconder') {
    const c = actionCell(a);
    const cover = TERRAIN_RULES[terrainAt(w, c.x, c.y)].cover;
    if (torchLit(a)) throw new IntentError('Con la antorcha encendida no te puedes esconder');
    if (cover < HIDE_COVER && !hasAbility(a, 'camuflaje') && !shelterAt(w, c.x, c.y)) throw new IntentError('Aquí no hay dónde esconderse: busca bosque, maleza, ruinas o un refugio');
    const from = settle(w, a);
    a.busy = { kind: 'esconderse', from, until: from + ACTION_TIMES.esconderse };
    return ev;
  }
  a.busy = null;
  if (stance !== 'normal') settle(w, a);
  a.stance = stance;
  return ev;
}

export function giveItem(w: World, a: ActorState, target: ActorState, key: string, allies: boolean): WorldEvent[] {
  requireFree(a);
  if (!isItemKey(key)) throw new IntentError('Ese objeto no existe');
  if (!allies) throw new IntentError('Solo puedes darle cosas a un aliado');
  if (!target.alive) throw new IntentError('Ya no está');
  const p = positionAt(a, w.t);
  const q = positionAt(target, w.t);
  if (Math.hypot(p.x - q.x, p.y - q.y) > 3) throw new IntentError('Tiene que estar a 3 casillas o menos');
  if (!countOf(a.inv, key)) throw new IntentError('No lo llevas');
  if (roomFor(target.inv, key, maxKgOf(target)) < 1) throw new IntentError('No le cabe');
  const s = a.inv.find((x) => x.k === key);
  removeItem(a.inv, key, 1);
  addItem(target.inv, key, 1, maxKgOf(target), s?.u);
  unequipIfGone(a);
  const ev: WorldEvent[] = [];
  note(ev, a, `Le das ${ITEMS[key].name.toLowerCase()} a ${target.name}.`);
  note(ev, target, `${a.name} te da ${ITEMS[key].name.toLowerCase()}.`);
  logRelation(w, 'regalo', a.id, target.id, { item: ITEMS[key].name.toLowerCase() });
  if (ITEMS[key].kind === 'medicina' && areAllies(w, a.id, target.id)) onObjective(w, a, 'sanador', ev);
  return ev;
}

/** Corta lo que estuviera haciendo (al moverse, al atacarle…). */
const STOP: Partial<Record<BusyKind, string>> = { fabricar: 'fabricar', beber: 'beber', curarse: 'curarte', esconderse: 'esconderte', fuego: 'encender el fuego', trampa: 'poner la trampa', montar: 'montar el refugio', robar: 'robar', liberar: 'liberarle' };

export function interrupt(a: ActorState, ev?: WorldEvent[], why?: string): void {
  if (a.busy && ev && why) note(ev, a, `${why}: dejas de ${STOP[a.busy.kind] ?? 'buscar'}.`);
  a.busy = null;
}

// ------------------------------------------------------------------ fin de las acciones largas
const ACTIVITY_OF: Partial<Record<ItemKey, Activity>> = {
  bayas: 'comida',
  bayasOscuras: 'comida',
  raices: 'comida',
  pescado: 'pescar',
  aguaTurbia: 'agua',
  madera: 'madera',
  palo: 'madera',
  ramaFlexible: 'madera',
};

/** Unidades encontradas: el rendimiento (Instinto, distrito, Forrajeo) redondea al azar hacia arriba. */
function yieldOf(w: World, a: ActorState, k: ItemKey, n: number, terrain: TerrainKind): number {
  const y = a.build ? situationalStats(a.build, { activity: ACTIVITY_OF[k], terrain }, statsOf(a)).stats.searchYield : 1;
  const exact = n * Math.max(0.5, y);
  const whole = Math.floor(exact);
  return Math.max(1, whole + (w.rng.chance(exact - whole) ? 1 : 0));
}

function allyNear(w: World, a: ActorState): boolean {
  const al = w.alliances.find((x) => x.members.includes(a.id));
  if (!al) return false;
  const p = positionAt(a, w.t);
  return al.members.some((id) => {
    if (id === a.id) return false;
    const o = actorById(w, id);
    if (!o?.alive) return false;
    const q = positionAt(o, w.t);
    return Math.hypot(p.x - q.x, p.y - q.y) <= 5;
  });
}

function finishBusy(w: World, a: ActorState, ev: WorldEvent[]): void {
  const b = a.busy!;
  a.busy = null;
  const c = actionCell(a);
  switch (b.kind) {
    case 'alijo': {
      if (w.cache <= 0) return note(ev, a, 'Llegas tarde: el alijo del Obelisco está vacío.');
      w.cache--;
      const got = rollLoot(() => w.rng.next(), OBELISK_LOOT);
      addFound(a, give(w, a, got.k, got.n, ev));
      return note(ev, a, `Del alijo del Obelisco: ${ITEMS[got.k].name.toLowerCase()}${got.n > 1 ? ` ×${got.n}` : ''}.`);
    }
    case 'investigar': {
      revealAround(w, a, ev);
      if (b.prop !== undefined) {
        const cave = w.props.find((p) => p.id === b.prop);
        if (!cave || (cave.hp ?? 0) <= 0) return note(ev, a, 'La cueva ya está vacía.');
        cave.hp = (cave.hp ?? 1) - 1;
        const got = rollLoot(() => w.rng.next(), POI_LOOT.cueva);
        addFound(a, give(w, a, got.k, got.n, ev));
        return note(ev, a, `En la cueva que abrió el temblor encuentras ${ITEMS[got.k].name.toLowerCase()}${got.n > 1 ? ` ×${got.n}` : ''}.`);
      }
      const poi = w.map.pois.find((p) => p.id === b.poi);
      if (!poi || poi.kind === 'obelisco' || (w.poiStock[poi.id] ?? 0) <= 0) return note(ev, a, 'Aquí ya no queda nada de valor.');
      w.poiStock[poi.id]--;
      const got = rollLoot(() => w.rng.next(), POI_LOOT[poi.kind]);
      addFound(a, give(w, a, got.k, got.n, ev));
      return note(ev, a, `En ${poi.name} encuentras ${ITEMS[got.k].name.toLowerCase()}${got.n > 1 ? ` ×${got.n}` : ''}.`);
    }
    case 'buscar': {
      revealAround(w, a, ev);
      const terrain = terrainAt(w, c.x, c.y);
      const table = TERRAIN_LOOT[terrain];
      const tired = depleted(w, c.x, c.y);
      w.searched.push({ x: c.x, y: c.y, t: w.t });
      if (w.searched.length > 600) w.searched = w.searched.filter((s) => w.t - s.t < SEARCH_REGROW_MS);
      const y = statsOf(a).searchYield * (allyNear(w, a) ? 1.15 : 1);
      const burnt = isAsh(w, c.x, c.y);
      if (!table || burnt || !w.rng.chance((FIND_CHANCE[terrain] ?? 0.5) * y * (tired ? 0.15 : 1) * scarcity(w))) return note(ev, a, burnt ? 'Aquí todo es ceniza: no queda nada.' : tired ? 'Esta zona ya está rebuscada: no encuentras nada.' : 'No encuentras nada útil.');
      const got = rollLoot(() => w.rng.next(), table);
      const n = yieldOf(w, a, got.k, got.n, terrain);
      addFound(a, give(w, a, got.k, n, ev));
      return note(ev, a, `Encuentras ${ITEMS[got.k].name.toLowerCase()}${n > 1 ? ` ×${n}` : ''}.`);
    }
    case 'beber': {
      const kind = waterKind(w, c.x, c.y);
      if (!kind) return;
      a.water = Math.min(100, a.water + 40);
      if (kind === 'turbia' && inflict(w, a, 'enfermo', SURVIVAL.sickMs, 0.35)) return note(ev, a, 'Bebes agua turbia… y te sienta mal: estás enfermo.');
      return note(ev, a, kind === 'potable' ? 'Bebes agua limpia del manantial.' : 'Bebes agua turbia. Esta vez, sin problemas.');
    }
    case 'fabricar': {
      const r = b.recipe ? RECIPES[b.recipe] : null;
      if (!r) return;
      const problem = recipeProblem(r, a.inv, ingenioOf(a), maxKgOf(a), !!fireNear(w, c.x, c.y));
      if (problem) return note(ev, a, `No puedes terminar ${r.name.toLowerCase()}: ${problem.toLowerCase()}.`);
      for (const [k, n] of Object.entries(r.inputs)) removeItem(a.inv, k as ItemKey, n ?? 0);
      give(w, a, r.out, r.n, ev);
      statsFor(a).crafted += r.n;
      unequipIfGone(a);
      note(ev, a, `Fabricas ${r.name.toLowerCase()}.`);
      if (ITEMS[r.out].kind === 'arma') onObjective(w, a, 'armero', ev);
      return;
    }
    case 'curarse': {
      if (!b.item || !removeItem(a.inv, b.item, 1)) return;
      return applyItem(w, a, b.item, ev);
    }
    case 'esconderse': {
      a.stance = 'esconder';
      return note(ev, a, 'Te escondes: solo te verá quien se acerque mucho.');
    }
    case 'fuego':
    case 'trampa':
    case 'montar':
      return finishBuild(w, a, b.kind, b.item, ev);
    case 'robar':
      ev.push(...finishSteal(w, a, b.target, ev));
      return;
    case 'liberar':
      return finishFree(w, a, b.target, ev);
  }
}

/** Completa las acciones largas que vencen en este tick. */
export function busyStep(w: World, ev: WorldEvent[]): void {
  for (const a of w.actors) {
    if (!a.alive || !a.busy || w.t < a.busy.until) continue;
    finishBusy(w, a, ev);
  }
}

// ------------------------------------------------------------------ armas en la mano
/** El arma con la que pelea: la empuñada si puede usarla (con munición), o la mejor de cuerpo a cuerpo que lleve. */
export function weaponOf(a: ActorState): WeaponDef {
  const usable = (k: ItemKey | null): WeaponDef | null => {
    if (!k || !countOf(a.inv, k)) return null;
    const d = ITEMS[k];
    if (!d.weapon) return null;
    if (d.ammo && !countOf(a.inv, d.ammo as ItemKey)) return null;
    return WEAPONS[d.weapon];
  };
  const held = usable(a.eq.w);
  if (held) return held;
  let best: WeaponDef = WEAPONS.punos;
  for (const s of a.inv) {
    const wpn = usable(s.k);
    if (wpn && wpn.range === 'cerca' && wpn.base > best.base) best = wpn;
  }
  return best;
}

export function armorOf(a: ActorState) {
  const k = a.eq.a;
  if (!k || !countOf(a.inv, k)) return null;
  const d = ITEMS[k];
  return d.armor ? ARMORS[d.armor] : null;
}

/** Gasta una unidad de la munición del arma empuñada; devuelve false si ya no queda. */
export function spendAmmo(a: ActorState): boolean {
  const k = a.eq.w;
  if (!k) return false;
  const ammo = ITEMS[k].ammo as ItemKey | undefined;
  if (!ammo) return true;
  removeItem(a.inv, ammo, 1);
  if (ammo === k) unequipIfGone(a);
  return countOf(a.inv, ammo) > 0;
}

export function medkitsOf(a: ActorState): number {
  return countOf(a.inv, 'botiquin') + countOf(a.inv, 'vendas');
}

/** Gasta un botiquín (o, si no hay, unas vendas) tras curarse en combate. */
export function spendMedkit(a: ActorState): void {
  if (!removeItem(a.inv, 'botiquin', 1)) removeItem(a.inv, 'vendas', 1);
}

export type { Stack };
