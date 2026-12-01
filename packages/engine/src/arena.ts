/**
 * Lo que se monta, se lanza o aparece sobre la arena (GDD §4, §6, §8 y §12): fuegos, trampas, refugios, humo,
 * bengalas, explosivos, la antorcha, los drones de los mecenas, las bestias, las minas, las cuevas que abre un
 * temblor y las cajas del espejismo. También las capas que cambian el terreno: inundaciones (cuentan como agua)
 * y derrumbes (no se pasa). Sin E/S y con el azar del mundo, como el resto del motor.
 *
 * Visibilidad (`propsFor`): una trampa la ven su dueño, su alianza y quien la descubre al buscar; el humo de un
 * fuego se ve a 25 casillas; el dron, de cerca; las bestias, como a las personas (con niebla, solo a la vista).
 */
import {
  ACTION_TIMES,
  ARENA,
  FIRE_TOOLS,
  ITEMS,
  SURVIVAL,
  countOf,
  isItemKey,
  removeItem,
  type ItemKey,
  type PropDTO,
  type PropKind,
} from '@ceniza/shared';
import { inBounds, tileAt, type GameMap } from './map.js';
import { T, TERRAIN } from './terrain.js';
import { findPath } from './path.js';
import { truncateAfterCurrent, routeEndTime, routeEnd } from './route.js';
import { cellOf, dropAt, give, inflictStatus, interrupt, maxHpOf, noteFor, statsOf, weaponOf } from './survival.js';
import { hurt, raining } from './director.js';
import { noise, partialRadius, visibilityMode } from './hearsay.js';
import { alliesOf, areAllies } from './social.js';
import { onObjective, gainFavor } from './favor.js';
import { IntentError, actorById, actorOfUser, eliminate, isHidden, positionAt, visionAt, type ActorState, type World, type WorldEvent } from './world.js';
import { addDamage } from './stats.js';

export interface Prop {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  r?: number;
  owner?: string;
  sub?: string;
  at?: number;
  until?: number;
  hp?: number;
  /** Quién la ha descubierto (trampas y minas). */
  known?: string[];
  eventId?: number;
  fake?: boolean;
  /** Dron: de dónde sale, cuándo y cuántas unidades trae. Bestia: a quién persigue y cuándo vuelve a morder. */
  t0?: number;
  sx?: number;
  sy?: number;
  n?: number;
  target?: string;
  nextAt?: number;
  /** Bestia (0.9.2): casillas por las que va hacia su presa (x, y, x, y…), recalculadas cada segundo. */
  path?: number[];
}

export function emptyArena() {
  return {
    props: [] as Prop[],
    propSeq: 1,
    /** Casillas inundadas y cortadas por un derrumbe (índices y·lado + x). */
    flood: [] as number[],
    rubble: [] as number[],
    overlayVer: 0,
    /** Tregua forzada y noche eterna de los Arquitectos. */
    truceUntil: 0,
    nightUntil: 0,
  };
}

const idx = (w: World, x: number, y: number) => y * w.map.size + x;
const near = (p: { x: number; y: number }, q: { x: number; y: number }, r: number) => Math.hypot(p.x - q.x, p.y - q.y) <= r;
const round1 = (v: number) => Math.round(v * 10) / 10;

export function addProp(w: World, p: Omit<Prop, 'id'>): Prop {
  const prop = { id: w.propSeq++, ...p } as Prop;
  w.props.push(prop);
  return prop;
}

export function removeProp(w: World, p: Prop): void {
  w.props = w.props.filter((x) => x !== p);
}

// ------------------------------------------------------------------ consultas
export const isFlooded = (w: World, x: number, y: number) => w.flood.length > 0 && w.flood.includes(idx(w, x, y));
export const isRubble = (w: World, x: number, y: number) => w.rubble.length > 0 && w.rubble.includes(idx(w, x, y));

/** Un fuego encendido a esa distancia o menos. */
export function fireNear(w: World, x: number, y: number, r: number = ARENA.fireWarmth): Prop | undefined {
  return w.props.find((p) => p.kind === 'fuego' && near(p, { x, y }, r));
}

export function shelterAt(w: World, x: number, y: number): Prop | undefined {
  return w.props.find((p) => p.kind === 'refugio' && near(p, { x, y }, 1.2));
}

export function smokeAt(w: World, p: { x: number; y: number }): Prop | undefined {
  return w.props.find((s) => s.kind === 'humo' && near(s, p, s.r ?? ARENA.smokeRadius));
}

export function torchLit(a: ActorState): boolean {
  return !!a.torch && countOf(a.inv, 'antorcha') > 0;
}

/** A resguardo del frío: fuego al lado, dentro de un refugio, con la antorcha encendida o con la chaqueta puesta. */
export function warmed(w: World, a: ActorState): boolean {
  const c = cellOf(w, a);
  return !!fireNear(w, c.x, c.y) || !!shelterAt(w, c.x, c.y) || torchLit(a) || a.eq.a === 'chaqueta';
}

// ------------------------------------------------------------------ terreno con inundaciones y derrumbes
const mapCache = new WeakMap<World, { ver: number; map: GameMap }>();

/** El mapa con las capas del momento: lo inundado cuenta como agua y lo derrumbado no se pasa. */
export function withOverlays(map: GameMap, flood: readonly number[], rubble: readonly number[]): GameMap {
  if (!flood.length && !rubble.length) return map;
  const tiles = map.tiles.slice();
  for (const i of flood) tiles[i] = T.AGUA;
  const blocked = new Uint8Array(map.size * map.size);
  for (const i of rubble) blocked[i] = 1;
  return { ...map, tiles, blocked };
}

/** Mapa para planificar rutas en la partida (el servidor y la vista previa del cliente usan las mismas capas). */
export function arenaMap(w: World): GameMap {
  if (!w.flood?.length && !w.rubble?.length) return w.map;
  const c = mapCache.get(w);
  if (c && c.ver === w.overlayVer) return c.map;
  const map = withOverlays(w.map, w.flood, w.rubble);
  mapCache.set(w, { ver: w.overlayVer, map });
  return map;
}

export function setFlood(w: World, cells: readonly number[], on: boolean): void {
  const set = new Set(w.flood);
  for (const i of cells) on ? set.add(i) : set.delete(i);
  w.flood = [...set].sort((a, b) => a - b);
  w.overlayVer++;
  if (!on) return;
  // El agua apaga los fuegos que pilla.
  w.props = w.props.filter((p) => !(p.kind === 'fuego' && set.has(idx(w, Math.round(p.x), Math.round(p.y)))));
}

export function setRubble(w: World, cells: readonly number[], on: boolean): void {
  const set = new Set(w.rubble);
  for (const i of cells) on ? set.add(i) : set.delete(i);
  w.rubble = [...set].sort((a, b) => a - b);
  w.overlayVer++;
  if (!on) return;
  // Las rocas aplastan trampas, fuegos y refugios, y cortan las rutas que pasaban por ahí.
  w.props = w.props.filter((p) => p.kind === 'bestia' || p.kind === 'dron' || !set.has(idx(w, Math.round(p.x), Math.round(p.y))));
  for (const a of w.actors) {
    if (!a.alive || !a.route) continue;
    const r = a.route;
    let blocked = false;
    for (let i = 1; i < r.times.length; i++) if (r.times[i] > w.t && set.has(idx(w, r.cells[i * 2], r.cells[i * 2 + 1]))) blocked = true;
    if (!blocked) continue;
    const head = truncateAfterCurrent(r, w.t);
    a.route = head.times.length > 1 ? head : null;
    if (a.route && routeEndTime(a.route) <= w.t) {
      const c = routeEnd(a.route);
      a.x = c.x;
      a.y = c.y;
      a.route = null;
    }
  }
}

/** Casilla libre más cercana (sin agua, cumbre ni rocas): para sacar a alguien de un derrumbe. */
export function freeCellNear(w: World, x: number, y: number, radius = 6): { x: number; y: number } | null {
  for (let r = 1; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(w.map, nx, ny) || isRubble(w, nx, ny)) continue;
        const t = tileAt(w.map, nx, ny);
        if (t !== T.AGUA && t !== T.CUMBRE && !isFlooded(w, nx, ny)) return { x: nx, y: ny };
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ daño de lo que pone la gente
/** Daño de una trampa o un explosivo (no cuenta para el tope de los eventos). Si mata, la baja es del dueño. */
export function damageActor(w: World, a: ActorState, amount: number, cause: 'trampa' | 'explosivo', killerId: string | null, ev: WorldEvent[]): number {
  if (!a.alive || amount <= 0) return 0;
  const d = Math.min(a.hp, Math.round(amount));
  a.hp -= d;
  a.hurtAt = w.t;
  addDamage(killerId ? actorById(w, killerId) : null, a, d);
  if (a.hp <= 0) {
    a.hp = 0;
    const killer = killerId && killerId !== a.id ? actorById(w, killerId) : undefined;
    if (killer?.alive) {
      killer.kills++;
      a.killerId = killer.id;
    }
    ev.push(...eliminate(w, a.id, cause, killer?.alive ? killer.id : null));
  }
  return d;
}

function requireFree(a: ActorState): void {
  if (a.enc != null) throw new IntentError('Estás en pleno combate');
}

/** Para en la casilla siguiente y devuelve cuándo estará quieto allí (como al buscar). */
function settleAt(w: World, a: ActorState): number {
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

const actionCell = (a: ActorState) => (a.route ? routeEnd(a.route) : { x: a.x, y: a.y });
const wet = (w: World, x: number, y: number) => {
  const t = tileAt(w.map, x, y);
  return t === T.AGUA || t === T.RIO || isFlooded(w, x, y);
};
const hasAbility = (a: ActorState, k: string) => (a.build?.abilities ?? []).includes(k as never);

// ------------------------------------------------------------------ fuego
export function startFire(w: World, a: ActorState): WorldEvent[] {
  requireFree(a);
  const c = actionCell(a);
  if (wet(w, c.x, c.y)) throw new IntentError('Aquí no prende nada: sal del agua');
  if (raining(w) && !shelterAt(w, c.x, c.y)) throw new IntentError('Con esta lluvia no prende: hazlo dentro de un refugio');
  if (fireNear(w, c.x, c.y, 1.5)) throw new IntentError('Ya hay un fuego aquí');
  if (!countOf(a.inv, 'madera') || !countOf(a.inv, 'yesca')) throw new IntentError('Necesitas madera y yesca');
  if (!FIRE_TOOLS.some((k) => countOf(a.inv, k) > 0)) throw new IntentError('Necesitas un encendedor o un pedernal');
  const from = settleAt(w, a);
  a.busy = { kind: 'fuego', from, until: from + ACTION_TIMES.fuego };
  a.stance = 'normal';
  return [];
}

// ------------------------------------------------------------------ trampas y refugio
export function trapMax(a: ActorState): number {
  return ARENA.trapMax + (hasAbility(a, 'trampero') ? 1 : 0);
}

export function startTrap(w: World, a: ActorState, item: string): WorldEvent[] {
  requireFree(a);
  if (item !== 'trampaLazo' && item !== 'trampaPinchos') throw new IntentError('Eso no es una trampa');
  if (!countOf(a.inv, item)) throw new IntentError('No la llevas');
  const c = actionCell(a);
  if (wet(w, c.x, c.y)) throw new IntentError('En el agua no se puede poner');
  if (w.props.some((p) => (p.kind === 'trampa' || p.kind === 'refugio' || p.kind === 'fuego') && near(p, c, 0.6))) throw new IntentError('Aquí ya hay algo: busca otra casilla');
  const from = settleAt(w, a);
  a.busy = { kind: 'trampa', from, until: from + Math.round(ACTION_TIMES.trampa * (hasAbility(a, 'trampero') ? 0.5 : 1)), item };
  a.stance = 'normal';
  return [];
}

export function startShelter(w: World, a: ActorState): WorldEvent[] {
  requireFree(a);
  if (!countOf(a.inv, 'refugio')) throw new IntentError('Necesitas un refugio plegado (se fabrica con lona, palos y cuerda)');
  const c = actionCell(a);
  if (wet(w, c.x, c.y) || tileAt(w.map, c.x, c.y) === T.CUMBRE) throw new IntentError('Aquí no se puede montar');
  const from = settleAt(w, a);
  a.busy = { kind: 'montar', from, until: from + ACTION_TIMES.montar };
  a.stance = 'normal';
  return [];
}

/** Termina lo que se monta en la arena: el fuego, la trampa o el refugio. */
export function finishBuild(w: World, a: ActorState, kind: 'fuego' | 'trampa' | 'montar', item: ItemKey | undefined, ev: WorldEvent[]): void {
  const c = actionCell(a);
  if (kind === 'fuego') {
    if (!countOf(a.inv, 'madera') || !countOf(a.inv, 'yesca') || !FIRE_TOOLS.some((k) => countOf(a.inv, k) > 0)) return noteFor(ev, a, 'No puedes encender el fuego: te falta algo.');
    if (raining(w) && !shelterAt(w, c.x, c.y)) return noteFor(ev, a, 'La lluvia apaga la llama antes de que prenda.');
    removeItem(a.inv, 'madera', 1);
    removeItem(a.inv, 'yesca', 1);
    addProp(w, { kind: 'fuego', x: c.x, y: c.y, owner: a.id, until: w.t + ARENA.fireMs });
    return noteFor(ev, a, 'Enciendes un fuego: da calor, luz y deja cocinar… y su humo se ve a 25 casillas.');
  }
  if (kind === 'trampa') {
    if (!item || !removeItem(a.inv, item, 1)) return;
    const mine = w.props.filter((p) => p.kind === 'trampa' && p.owner === a.id);
    if (mine.length >= trapMax(a)) removeProp(w, mine[0]);
    addProp(w, { kind: 'trampa', x: c.x, y: c.y, owner: a.id, sub: item === 'trampaLazo' ? 'lazo' : 'pinchos', known: [] });
    return noteFor(ev, a, `Pones ${ITEMS[item].name.toLowerCase()}: solo la veis tú y tu alianza.${mine.length >= trapMax(a) ? ' La más antigua se desmonta.' : ''}`);
  }
  if (!removeItem(a.inv, 'refugio', 1)) return;
  w.props = w.props.filter((p) => !(p.kind === 'refugio' && p.owner === a.id));
  addProp(w, { kind: 'refugio', x: c.x, y: c.y, owner: a.id });
  noteFor(ev, a, 'Montas el refugio: dentro no pasas frío, descansas mejor y te puedes esconder.');
}

/** Al buscar se descubren las trampas y las minas cercanas. */
export function revealAround(w: World, a: ActorState, ev: WorldEvent[]): void {
  const c = cellOf(w, a);
  let n = 0;
  for (const p of w.props) {
    if ((p.kind !== 'trampa' && p.kind !== 'mina') || p.owner === a.id || !near(p, c, ARENA.revealRadius)) continue;
    p.known ??= [];
    if (p.known.includes(a.id)) continue;
    p.known.push(a.id);
    n++;
  }
  if (n) noteFor(ev, a, n === 1 ? 'Al rebuscar descubres una trampa escondida.' : `Al rebuscar descubres ${n} trampas escondidas.`);
}

// ------------------------------------------------------------------ objetos que se usan o se lanzan
/** Bomba de humo: una nube a sus pies. En pleno combate, la usa para escapar (lo resuelve `encounter.ts`). */
export function throwSmoke(w: World, a: ActorState, ev: WorldEvent[]): void {
  if (!removeItem(a.inv, 'humo', 1)) throw new IntentError('No la llevas');
  const c = cellOf(w, a);
  addProp(w, { kind: 'humo', x: c.x, y: c.y, r: ARENA.smokeRadius, owner: a.id, until: w.t + ARENA.smokeMs });
  noteFor(ev, a, 'Una nube de humo te envuelve: desde fuera no se ve nada.');
}

export function toggleTorch(w: World, a: ActorState, ev: WorldEvent[]): void {
  if (!countOf(a.inv, 'antorcha')) throw new IntentError('No la llevas');
  a.torch = !a.torch;
  if (a.torch && a.stance === 'esconder') a.stance = 'normal';
  noteFor(ev, a, a.torch ? 'Enciendes la antorcha: ves de noche y das calor, pero se te ve de lejos.' : 'Apagas la antorcha.');
  void w;
}

export function throwItem(w: World, a: ActorState, item: string, x: number, y: number): WorldEvent[] {
  if (!isItemKey(item) || (item !== 'bengala' && item !== 'explosivo')) throw new IntentError('Eso no se lanza');
  if (!countOf(a.inv, item)) throw new IntentError('No lo llevas');
  requireFree(a);
  if (!inBounds(w.map, x, y)) throw new IntentError('Fuera de la arena');
  const p = positionAt(a, w.t);
  const range = item === 'bengala' ? ARENA.flareRange : ARENA.blastRange;
  if (Math.hypot(p.x - x, p.y - y) > range + 0.5) throw new IntentError(`Demasiado lejos: como mucho a ${range} casillas`);
  removeItem(a.inv, item, 1);
  const ev: WorldEvent[] = [];
  if (item === 'bengala') {
    addProp(w, { kind: 'bengala', x, y, r: ARENA.flareRadius, owner: a.id, until: w.t + ARENA.flareMs });
    noteFor(ev, a, 'La bengala ilumina la zona: quien esté dentro queda a la vista de todos 30 s.');
  } else {
    addProp(w, { kind: 'explosivo', x, y, owner: a.id, at: w.t + ARENA.blastFuseMs });
    noteFor(ev, a, '¡Lanzas el explosivo! Estalla en 2 s.');
  }
  a.stance = 'normal';
  return ev;
}

function explode(w: World, p: Prop, ev: WorldEvent[]): void {
  const owner = p.owner ? actorById(w, p.owner) : undefined;
  ev.push({ type: 'explosion', x: p.x, y: p.y, by: p.owner ?? null });
  noise(w, p.x, p.y);
  for (const a of w.actors) {
    if (!a.alive) continue;
    const q = positionAt(a, w.t);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d > ARENA.blastRadius) continue;
    const dmg = ARENA.blastDamage - (ARENA.blastDamage - ARENA.blastEdge) * (d / ARENA.blastRadius);
    if (a.enc == null) interrupt(a, ev, '¡Una explosión');
    const got = damageActor(w, a, dmg, 'explosivo', p.owner ?? null, ev);
    if (!a.alive) continue;
    const burnt = inflictStatus(w, a, 'quemado', SURVIVAL.burnMs, 0.6);
    inflictStatus(w, a, 'aturdido', SURVIVAL.stunMs, 0.8);
    if (a.build?.trait !== 'sangreFria') inflictStatus(w, a, 'panico', SURVIVAL.panicMs, 0.5);
    noteFor(ev, a, `¡Te alcanza una explosión! −${got} de salud${burnt ? ' y quemaduras' : ''}.`);
    if (w.phase !== 'en_curso') return;
  }
  for (const b of [...w.props]) {
    if (b === p || !near(b, p, ARENA.blastRadius)) continue;
    if (b.kind === 'bestia') {
      b.hp = (b.hp ?? ARENA.beastHp) - ARENA.blastDamage;
      if (b.hp <= 0) killBeast(w, b, owner ?? null, ev);
    } else if (b.kind === 'trampa' || b.kind === 'mina' || b.kind === 'refugio' || b.kind === 'fuego') removeProp(w, b);
  }
}

// ------------------------------------------------------------------ trampas y minas que se pisan
function trigger(w: World, p: Prop, a: ActorState, ev: WorldEvent[]): void {
  removeProp(w, p);
  // Quien cae en una trampa grita (o la mina estalla): se oye (información parcial).
  noise(w, p.x, p.y);
  if (a.enc == null) interrupt(a, ev, '¡Una trampa');
  // Se queda donde estaba: la ruta se corta en seco.
  if (a.route) {
    const q = positionAt(a, w.t);
    a.x = Math.round(q.x);
    a.y = Math.round(q.y);
    a.route = null;
  }
  if (p.kind === 'mina') {
    ev.push({ type: 'explosion', x: p.x, y: p.y, by: null });
    const d = hurt(w, a, maxHpOf(a) * 0.25, 'evento', ev);
    if (!a.alive) return;
    inflictStatus(w, a, 'aturdido', SURVIVAL.stunMs, 1);
    const broke = inflictStatus(w, a, 'fractura', SURVIVAL.fractureMs, 0.4);
    noteFor(ev, a, `¡Pisas una mina! −${Math.round(d)} de salud${broke ? ' y una fractura' : ''}.`);
    return;
  }
  const owner = p.owner ? actorById(w, p.owner) : undefined;
  const power = owner ? statsOf(owner).trapPower * (hasAbility(owner, 'trampero') ? 1.2 : 1) : 1;
  if (p.sub === 'lazo') {
    a.fx.atrapado = Math.max(a.fx.atrapado ?? 0, w.t + Math.round(ARENA.snareMs * (1 - statsOf(a).statusResist * 0.6)));
    const d = damageActor(w, a, ARENA.snareDamage * power, 'trampa', p.owner ?? null, ev);
    noteFor(ev, a, `¡Un lazo te atrapa! −${d} de salud y no puedes moverte unos segundos.`);
  } else {
    const d = damageActor(w, a, ARENA.spikeDamage * power, 'trampa', p.owner ?? null, ev);
    if (a.alive) {
      inflictStatus(w, a, 'sangrado', SURVIVAL.bleedMs, 1);
      const broke = inflictStatus(w, a, 'fractura', SURVIVAL.fractureMs, 0.5);
      noteFor(ev, a, `¡Pisas una trampa de pinchos! −${d} de salud, sangras${broke ? ' y algo se rompe' : ''}.`);
    }
  }
  if (owner?.alive) {
    noteFor(ev, owner, `Tu trampa ${p.sub === 'lazo' ? 'atrapa' : 'hiere'} a ${a.name}.`);
    onObjective(w, owner, 'trampero', ev);
  }
}

function trapsStep(w: World, ev: WorldEvent[]): void {
  const traps = w.props.filter((p) => p.kind === 'trampa' || p.kind === 'mina');
  if (!traps.length) return;
  for (const a of w.actors) {
    if (!a.alive || w.phase !== 'en_curso') continue;
    const q = positionAt(a, w.t);
    for (const p of traps) {
      if (!w.props.includes(p) || Math.abs(p.x - q.x) > 0.6 || Math.abs(p.y - q.y) > 0.6 || Math.hypot(p.x - q.x, p.y - q.y) > 0.55) continue;
      if (p.known?.includes(a.id)) continue;
      if (p.kind === 'trampa' && (p.owner === a.id || (p.owner && areAllies(w, p.owner, a.id)))) continue;
      trigger(w, p, a, ev);
      break;
    }
  }
}

// ------------------------------------------------------------------ dron de los mecenas
export function launchDrone(w: World, a: ActorState, item: ItemKey, n: number, at: number): Prop {
  const p = positionAt(a, w.t);
  const sx = p.x < w.map.size / 2 ? -3 : w.map.size + 2;
  const sy = Math.max(0, Math.min(w.map.size - 1, p.y - 10));
  return addProp(w, { kind: 'dron', x: sx, y: sy, sx, sy, t0: w.t, at, owner: a.id, sub: item, n });
}

function dronesStep(w: World, ev: WorldEvent[]): void {
  for (const p of w.props.filter((x) => x.kind === 'dron')) {
    const a = p.owner ? actorById(w, p.owner) : undefined;
    if (a?.alive) {
      const q = positionAt(a, w.t);
      const k = Math.max(0, Math.min(1, (w.t - (p.t0 ?? w.t)) / Math.max(1, (p.at ?? w.t) - (p.t0 ?? w.t))));
      p.x = (p.sx ?? 0) + (q.x - (p.sx ?? 0)) * k;
      p.y = (p.sy ?? 0) + (q.y - (p.sy ?? 0)) * k;
    }
    if (w.t < (p.at ?? 0)) continue;
    removeProp(w, p);
    const k = p.sub as ItemKey;
    if (!isItemKey(k)) continue;
    if (a?.alive) {
      give(w, a, k, p.n ?? 1, ev);
      noteFor(ev, a, `Tu mecenas te envía ${ITEMS[k].name.toLowerCase()}${(p.n ?? 1) > 1 ? ` ×${p.n}` : ''}.`);
      onObjective(w, a, 'mecenas', ev);
    } else dropAt(w, Math.round(p.x), Math.round(p.y), k, p.n ?? 1);
  }
}

// ------------------------------------------------------------------ bestias
export function spawnBeasts(w: World, x: number, y: number, n: number, eventId: number, until: number): void {
  for (let i = 0; i < n; i++) {
    const c = freeCellNear(w, x + w.rng.int(-2, 2), y + w.rng.int(-2, 2), 4) ?? { x, y };
    addProp(w, { kind: 'bestia', x: c.x, y: c.y, hp: ARENA.beastHp, eventId, until, nextAt: 0 });
  }
}

function killBeast(w: World, b: Prop, by: ActorState | null, ev: WorldEvent[]): void {
  removeProp(w, b);
  dropAt(w, Math.round(b.x), Math.round(b.y), 'carneCruda', 1);
  if (by?.alive) {
    noteFor(ev, by, 'Abates una bestia: deja carne en el suelo.');
    gainFavor(w, by, 'bestia', ev);
  }
}

const walkableAt = (w: World, x: number, y: number) => {
  const cx = Math.round(x);
  const cy = Math.round(y);
  if (!inBounds(w.map, cx, cy) || isRubble(w, cx, cy)) return false;
  const t = tileAt(w.map, cx, cy);
  return t !== T.AGUA && t !== T.CUMBRE && t !== T.RIO && !isFlooded(w, cx, cy);
};

/** Temen el fuego: no se acercan a un fuego ni a quien lleva una antorcha encendida. */
const feared = (w: World, p: { x: number; y: number }) =>
  w.props.some((f) => f.kind === 'fuego' && near(f, p, ARENA.beastFear)) ||
  w.actors.some((a) => a.alive && torchLit(a) && near(positionAt(a, w.t), p, ARENA.beastFear));

/** Terreno de las bestias: no nadan ni suben a las cumbres; lo demás les da igual. */
const BEAST_COSTS: readonly number[] = TERRAIN.map((t) => (t.id === T.AGUA || t.id === T.CUMBRE || t.id === T.RIO ? Infinity : 1));
/** Hasta dónde buscan camino (casillas abiertas): huelen a 12, así que basta para rodear un lago. */
const BEAST_SEARCH = 1_500;

/** Camino de la bestia hasta su presa (0.9.2), o nada si no hay (la presa nada, o está tras algo muy grande). */
function beastPath(w: World, b: Prop, to: { x: number; y: number }): number[] | undefined {
  const path = findPath(arenaMap(w), { x: Math.round(b.x), y: Math.round(b.y) }, { x: Math.round(to.x), y: Math.round(to.y) }, BEAST_SEARCH, BEAST_COSTS);
  return path?.length ? path.slice(0, 40).flatMap((c) => [c.x, c.y]) : undefined;
}

/** Un paso por su camino: hacia el centro de la casilla siguiente. Falso si no puede (fuego o el camino ya no vale). */
function followPath(w: World, b: Prop, step: number): boolean {
  let left = step;
  while (b.path?.length && left > 0) {
    const tx = b.path[0];
    const ty = b.path[1];
    const d = Math.hypot(tx - b.x, ty - b.y);
    if (!walkableAt(w, tx, ty) || feared(w, { x: tx, y: ty })) {
      b.path = undefined;
      return false;
    }
    if (d <= left) {
      b.x = tx;
      b.y = ty;
      left -= d;
      b.path = b.path.slice(2);
    } else {
      b.x += ((tx - b.x) / d) * left;
      b.y += ((ty - b.y) / d) * left;
      left = 0;
    }
  }
  return left < step;
}

function beastsStep(w: World, ev: WorldEvent[]): void {
  const beasts = w.props.filter((p) => p.kind === 'bestia');
  if (!beasts.length) return;
  const step = ARENA.beastSpeed * 0.1;
  for (const b of beasts) {
    if (!w.props.includes(b)) continue;
    // Elige presa una vez por segundo: la más cercana que huele (no escondida, o muy cerca) y que no esté junto al fuego.
    // Desde la 0.9.2, también busca camino hasta ella (antes iba en línea recta y un lago la dejaba en la orilla).
    const rethink = w.tick % 10 === b.id % 10 || !b.target;
    if (rethink) {
      let best: { a: ActorState; d: number } | null = null;
      for (const a of w.actors) {
        if (!a.alive) continue;
        const q = positionAt(a, w.t);
        const d = Math.hypot(q.x - b.x, q.y - b.y);
        if (d > ARENA.beastSense || (isHidden(w, a, q) && d > 2) || feared(w, q)) continue;
        if (!best || d < best.d) best = { a, d };
      }
      b.target = best?.a.id;
      b.path = best ? beastPath(w, b, positionAt(best.a, w.t)) : undefined;
    }
    const prey = b.target ? actorById(w, b.target) : undefined;
    if (prey?.alive) {
      const q = positionAt(prey, w.t);
      const d = Math.hypot(q.x - b.x, q.y - b.y);
      // Lejos, por su camino; cerca (o sin camino), derecha a ella como antes.
      const walked = d > 2 && followPath(w, b, step);
      if (d > 0.9 && !walked) {
        const ang = Math.atan2(q.y - b.y, q.x - b.x);
        for (const k of [0, 1, -1, 2, -2]) {
          const a2 = ang + (k * Math.PI) / 4;
          const nx = b.x + Math.cos(a2) * step;
          const ny = b.y + Math.sin(a2) * step;
          if (walkableAt(w, nx, ny) && !feared(w, { x: nx, y: ny })) {
            b.x = nx;
            b.y = ny;
            break;
          }
        }
      } else if (d <= 0.9 && w.t >= (b.nextAt ?? 0)) {
        b.nextAt = w.t + ARENA.beastEveryMs;
        if (prey.enc == null) interrupt(prey, ev, '¡Una bestia te muerde');
        const got = hurt(w, prey, ARENA.beastDamage, 'evento', ev);
        if (got > 0 && prey.alive && prey.build?.trait !== 'sangreFria') inflictStatus(w, prey, 'panico', SURVIVAL.panicMs * 0.8, 0.25);
        if (w.phase !== 'en_curso') return;
      }
    }
    // Quien tiene una bestia al lado se defiende solo (con su arma; a distancia, si tiene con qué).
    for (const a of w.actors) {
      if (!a.alive || a.enc != null || (a.beastHitAt ?? 0) > w.t) continue;
      const q = positionAt(a, w.t);
      const wpn = weaponOf(a);
      const reach = wpn.range === 'lejos' ? 6 : 1.4;
      if (Math.hypot(q.x - b.x, q.y - b.y) > reach || isHidden(w, a, q)) continue;
      const st = statsOf(a);
      a.beastHitAt = w.t + 1_500;
      b.hp = (b.hp ?? ARENA.beastHp) - wpn.base * (wpn.range === 'lejos' ? st.rangedMult : st.meleeMult);
      if (b.hp <= 0) {
        killBeast(w, b, a, ev);
        break;
      }
    }
  }
}

// ------------------------------------------------------------------ avance
/** Cada tick: trampas y minas, explosivos, drones y bestias. */
export function arenaStep(w: World, ev: WorldEvent[]): void {
  if (!w.props.length) return;
  trapsStep(w, ev);
  if (w.phase !== 'en_curso') return;
  for (const p of w.props.filter((x) => x.kind === 'explosivo' && (x.at ?? 0) <= w.t)) {
    removeProp(w, p);
    explode(w, p, ev);
    if (w.phase !== 'en_curso') return;
  }
  dronesStep(w, ev);
  beastsStep(w, ev);
}

/** Una vez por segundo: lo que caduca (fuegos, humo, bengalas), la lluvia que apaga y la llama de las antorchas. */
export function arenaSecond(w: World, ev: WorldEvent[]): void {
  const rain = raining(w);
  w.props = w.props.filter((p) => {
    if (p.until !== undefined && p.until <= w.t && p.kind !== 'bestia') return false;
    if (p.kind === 'fuego' && rain && !shelterAt(w, p.x, p.y)) return false;
    return true;
  });
  for (const a of w.actors) {
    if (!a.alive || !a.torch) continue;
    const s = a.inv.find((x) => x.k === 'antorcha');
    if (!s) {
      a.torch = false;
      continue;
    }
    s.u = (s.u ?? ARENA.torchSecs) - 1;
    if (s.u <= 0) {
      removeItem(a.inv, 'antorcha', 1);
      a.torch = false;
      noteFor(ev, a, 'Tu antorcha se consume y se apaga.');
    }
  }
}

// ------------------------------------------------------------------ lo que ve cada uno
/** Bengalas en el aire: quien esté dentro queda a la vista de todos. */
export function inFlare(w: World, p: { x: number; y: number }): boolean {
  return w.props.some((f) => f.kind === 'bengala' && near(f, p, f.r ?? ARENA.flareRadius));
}

/**
 * Casillas que la ruta rodea (0.9.2): las trampas y minas que no son de su alianza y que ella conoce (las ve en el
 * mapa). Es la misma regla que `propsFor`, así que la vista previa del cliente (`hazardCells` con lo que le llega)
 * da la misma ruta que el servidor.
 */
export function hazardsFor(w: World, a: ActorState): Set<number> {
  const out = new Set<number>();
  if (!w.props.length) return out;
  const team = new Set([a.id, ...alliesOf(w, a)]);
  for (const p of w.props) {
    if (p.kind !== 'trampa' && p.kind !== 'mina') continue;
    if (p.owner && team.has(p.owner)) continue;
    if (!p.known?.some((id) => team.has(id))) continue;
    out.add(Math.round(p.y) * w.map.size + Math.round(p.x));
  }
  return out;
}

/** Lo mismo desde el cliente: las trampas y minas que ve y que no llevan dueño (las de su alianza sí lo llevan). */
export function hazardCells(size: number, props: readonly { kind: string; x: number; y: number; owner?: string }[]): Set<number> {
  const out = new Set<number>();
  for (const p of props) if ((p.kind === 'trampa' || p.kind === 'mina') && !p.owner) out.add(Math.round(p.y) * size + Math.round(p.x));
  return out;
}

export function propsFor(w: World, viewerUserId: string | null): PropDTO[] {
  if (!w.props.length) return [];
  const me = viewerUserId ? actorOfUser(w, viewerUserId) : undefined;
  const all = !me || !me.alive || w.phase !== 'en_curso';
  const team = new Set(me ? [me.id, ...alliesOf(w, me)] : []);
  const eyes = all ? [] : [...team].map((id) => actorById(w, id)!).filter((o) => o?.alive).map((o) => ({ p: positionAt(o, w.t), r: visionAt(w, o, positionAt(o, w.t)) }));
  const mode = visibilityMode(w);
  const fog = mode !== 'visible';
  // Con información parcial, las bestias se notan como las personas: a `partialRadius` (0.9.3).
  const sees = (p: { x: number; y: number }) => (mode === 'parcial' ? eyes.some((e) => near(e.p, p, Math.max(e.r, partialRadius(w)))) : eyes.some((e) => near(e.p, p, e.r)));
  const within = (p: { x: number; y: number }, r: number) => eyes.some((e) => near(e.p, p, r));
  const instinct = me?.build?.attributes.instinto ?? 5;
  const out: PropDTO[] = [];
  for (const p of w.props) {
    const mine = !!p.owner && team.has(p.owner);
    let ok = all;
    if (!ok) {
      switch (p.kind) {
        case 'fuego':
        case 'humo':
          ok = within(p, ARENA.smokeSight);
          break;
        case 'trampa':
          ok = mine || !!p.known?.some((id) => team.has(id));
          break;
        case 'mina':
          ok = !!p.known?.some((id) => team.has(id));
          break;
        case 'refugio':
        case 'explosivo':
          ok = mine || sees(p);
          break;
        case 'dron':
          ok = p.owner === me?.id || within(p, ARENA.droneSight);
          break;
        case 'bestia':
          ok = !fog || sees(p);
          break;
        case 'mision':
          ok = p.owner === me?.id;
          break;
        default:
          ok = true; // bengalas, cuevas nuevas y cajas del espejismo: los ve toda la Ciudadela
      }
    }
    if (!ok) continue;
    out.push({
      id: p.id,
      kind: p.kind,
      x: round1(p.x),
      y: round1(p.y),
      ...(p.r ? { r: p.r } : {}),
      ...(p.owner && (all || mine) ? { owner: p.owner } : {}),
      ...(p.sub && (p.kind === 'trampa' || (p.kind === 'dron' && (all || p.owner === me?.id))) ? { sub: p.sub } : {}),
      ...(p.at !== undefined ? { at: p.at } : {}),
      ...(p.until !== undefined ? { until: p.until } : {}),
      ...(p.kind === 'bestia' ? { hp: Math.max(0, Math.round(((p.hp ?? ARENA.beastHp) / ARENA.beastHp) * 20) / 20) } : {}),
      ...(p.kind === 'espejismo' && p.fake && (all || instinct >= 7) ? { fake: true } : {}),
    });
  }
  return out;
}


