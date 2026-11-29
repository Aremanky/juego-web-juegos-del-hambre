/**
 * Combate dentro de la partida (GDD §9) con el motor por rondas de la fase 5. Un encuentro enfrenta a dos
 * luchadores; aliados y espontáneos a ≤3 casillas se unen como apoyo (flanqueo, §9.9) y toman el relevo si
 * cae el suyo. Cada 2,5 s se resuelve una ronda: los humanos al mando eligen su acción (la última elección
 * se mantiene, salvo las de un solo uso); si no eligen, decide su estrategia, igual que a los bots.
 */
import {
  COMBAT_CHOICES,
  FLED_MS,
  PERSONALITIES,
  REPUTATION,
  TERRAIN_KINDS,
  TERRAIN_RULES,
  TRUCE_MS,
  type CombatChoice,
  type DerivedInput,
  type WeaponDef,
} from '@ceniza/shared';
import { personalityOf } from './ai.js';
import { advantage, chooseAction, createFighter, resolveRound, startCombat, type Combat, type CombatAction, type CombatEvent, type Fighter, type PolicyOptions, type Support } from './combat.js';
import { inBounds, tileAt, type Cell } from './map.js';
import { want } from './speech.js';
import { allianceOf, areAllies, changeRep, leaveAlliance } from './social.js';
import { armorOf, cellOf, effectiveSpeed, interrupt, medkitsOf, noteFor, spendAmmo, spendMedkit, statsOf, inflictStatus, weaponOf } from './survival.js';
import { T } from './terrain.js';
import { routeEnd, routeEndTime, truncateAfterCurrent } from './route.js';
import { IntentError, actorById, eliminate, planRoute, positionAt, seenBy, type ActorState, type World, type WorldEvent } from './world.js';

export interface Encounter {
  id: number;
  /** Bandos: el primero de cada uno pelea; los demás apoyan. */
  sides: [string[], string[]];
  combat: Combat;
  nextAt: number;
  /** Elección de cada humano para la próxima ronda. */
  chosen: Record<string, CombatChoice>;
  x: number;
  y: number;
  log: string[];
  /** Traicionado que no puede defenderse en la primera ronda (GDD §10). */
  betrayed: string | null;
  startedAt: number;
}

export const ROUND_MS = 2_500;
export const SUPPORT_RANGE = 3;
const RANGED_REACH = 7;
const ONE_SHOT: ReadonlySet<CombatChoice> = new Set(['brutal', 'contraataque', 'huir', 'intimidar', 'curarse', 'tregua']);
const DEFAULT_BUILD: DerivedInput = { attributes: { potencia: 5, reflejos: 5, aguante: 5, instinto: 5, sigilo: 5, ingenio: 5, carisma: 5 } };

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const dist = (w: World, a: ActorState, b: ActorState) => {
  const p = positionAt(a, w.t);
  const q = positionAt(b, w.t);
  return Math.hypot(p.x - q.x, p.y - q.y);
};

/** Distancia a la que puede atacar: cuerpo a cuerpo, con alcance (lanza, arpón) o a distancia con munición. */
export function reachOf(a: ActorState): number {
  const wpn = weaponOf(a);
  if (wpn.range === 'lejos') return RANGED_REACH;
  return wpn.tags.includes('alcance') ? 2.3 : 1.6;
}

export function encounterOf(w: World, a: ActorState): Encounter | undefined {
  return a.enc == null ? undefined : w.encounters.find((e) => e.id === a.enc);
}

const sideOf = (e: Encounter, id: string): 0 | 1 => (e.sides[0].includes(id) ? 0 : 1);
const mainOf = (w: World, e: Encounter, i: 0 | 1) => actorById(w, e.sides[i][0])!;

/** Con quién pelea (el luchador del otro bando). */
export function foeOf(w: World, a: ActorState): string | null {
  const e = encounterOf(w, a);
  return e ? (e.sides[1 - sideOf(e, a.id)][0] ?? null) : null;
}

export function truceLeft(w: World, a: string, b: string): number {
  return Math.max(0, (w.truces[pairKey(a, b)] ?? 0) - w.t);
}

function fighterFor(w: World, a: ActorState, foe: ActorState): Fighter {
  let weapon: WeaponDef = weaponOf(a);
  if (a.venganza === foe.id) weapon = { ...weapon, base: Math.round(weapon.base * 1.1) };
  const c = cellOf(w, a);
  return createFighter({
    id: a.id,
    name: a.name,
    build: a.build ?? DEFAULT_BUILD,
    weapon,
    armor: armorOf(a),
    hp: a.hp,
    energy: a.energy,
    terrain: TERRAIN_KINDS[tileAt(w.map, c.x, c.y)] ?? 'pradera',
    medkits: medkitsOf(a),
    sprintReady: true,
  });
}

/** Apoyo de un bando (GDD §9.9): suma el daño de quienes ayudan, con +10 % de acierto por cada uno (flanqueo). */
function supportOf(w: World, e: Encounter, i: 0 | 1): Support | null {
  const helpers = e.sides[i].slice(1).map((id) => actorById(w, id)!).filter((a) => a?.alive);
  if (!helpers.length) return null;
  let hit = 0;
  let damage = 0;
  for (const h of helpers) {
    const s = statsOf(h);
    const wpn = weaponOf(h);
    const ranged = wpn.range === 'lejos';
    hit += ranged ? s.rangedAccuracy : 0.7;
    damage += wpn.base * (ranged ? s.rangedMult : s.meleeMult) * 0.75;
  }
  return { name: helpers.map((h) => h.name).join(', '), hitChance: Math.min(0.9, hit / helpers.length), damage: Math.round(damage), flank: Math.min(0.3, 0.1 * helpers.length) };
}

/** Para en la casilla siguiente (los combatientes no se mueven mientras pelean). */
function halt(w: World, a: ActorState): void {
  if (!a.route) return;
  const r = truncateAfterCurrent(a.route, w.t);
  a.route = r.times.length > 1 ? r : null;
  if (a.route && routeEndTime(a.route) <= w.t) {
    const c = routeEnd(a.route);
    a.x = c.x;
    a.y = c.y;
    a.route = null;
  }
}

/** Si un defensor distraído (buscando, descansando…) se da cuenta a tiempo del atacante. */
function awareness(w: World, def: ActorState, att: ActorState): number {
  const c = cellOf(w, att);
  const cover = TERRAIN_RULES[TERRAIN_KINDS[tileAt(w.map, c.x, c.y)] ?? 'pradera'].cover;
  const det = statsOf(def).detectionPower + (def.stance === 'vigilar' ? 5 : 0) - (def.stance === 'descansar' ? 8 : 0);
  return Math.max(0.1, Math.min(0.9, 0.5 + (det - statsOf(att).stealthPower - cover) / 20));
}

function betray(w: World, att: ActorState, victim: ActorState, ev: WorldEvent[]): void {
  ev.push(...leaveAlliance(w, att, 'traiciona'));
  changeRep(att, REPUTATION.betray);
  w.betrayals.push({ by: att.id, victim: victim.id, t: w.t });
  victim.venganza = att.id;
  ev.push({ type: 'traicion', by: att.id, victim: victim.id });
  if (att.kind === 'bot') want(w, att, 'traicion', victim.id, 1);
}

/** ¿Se une a defender (o a flanquear) por su cuenta? Según su estrategia (GDD §10: defensa automática). */
function joinsByItself(a: ActorState): boolean {
  if (a.kind === 'bot') return personalityOf(a) !== 'pacifico';
  return (a.strategy?.combat ?? 'equilibrada') !== 'huidiza';
}

/** Ataca (o empieza a perseguir para atacar al alcanzarle). */
export function attackIntent(w: World, a: ActorState, targetId: string): WorldEvent[] {
  const b = actorById(w, targetId);
  if (!b || !b.alive || b.id === a.id) throw new IntentError('No puedes atacar a esa persona');
  if (a.enc != null) throw new IntentError('Ya estás en un combate');
  const left = truceLeft(w, a.id, b.id);
  if (left > 0) throw new IntentError(`Aún no: os separa una tregua o una huida (${Math.ceil(left / 1000)} s)`);
  if (!seenBy(w, a).has(b.id)) throw new IntentError('No le ves');
  if (canEngage(w, a, b)) return engage(w, a, b);
  a.pursuit = b.id;
  a.busy = null;
  a.stance = 'normal';
  chase(w, a, b);
  const ev: WorldEvent[] = [];
  noteFor(ev, a, `Vas a por ${b.name}.`);
  return ev;
}

function canEngage(w: World, a: ActorState, b: ActorState): boolean {
  const e = encounterOf(w, b);
  if (e) return Math.hypot(positionAt(a, w.t).x - e.x, positionAt(a, w.t).y - e.y) <= SUPPORT_RANGE + 0.5;
  return dist(w, a, b) <= reachOf(a);
}

function engage(w: World, a: ActorState, b: ActorState): WorldEvent[] {
  a.pursuit = null;
  return b.enc != null ? joinEncounter(w, a, b) : startEncounter(w, a, b);
}

function chase(w: World, a: ActorState, b: ActorState): void {
  const p = positionAt(b, w.t);
  const goal = { x: Math.round(p.x), y: Math.round(p.y) };
  const plan = planRoute(w.map, a, goal, w.t, effectiveSpeed(a), a.costs);
  if (!plan.ok) return;
  if (!a.route && plan.route) {
    a.x = plan.route.cells[0];
    a.y = plan.route.cells[1];
  }
  a.route = plan.route;
}

/** Persecuciones: ataca al alcanzar; vuelve a trazar la ruta cada segundo si el otro se mueve. */
export function pursuitStep(w: World, ev: WorldEvent[]): void {
  for (const a of w.actors) {
    if (!a.alive || !a.pursuit || a.enc != null) continue;
    const b = actorById(w, a.pursuit);
    if (!b?.alive || truceLeft(w, a.id, b.id) > 0 || !seenBy(w, a).has(b.id)) {
      a.pursuit = null;
      if (b?.alive) noteFor(ev, a, `Le pierdes la pista a ${b.name}.`);
      continue;
    }
    if (canEngage(w, a, b)) {
      ev.push(...engage(w, a, b));
      if (w.phase !== 'en_curso') return;
      continue;
    }
    if (w.tick % 10 === 0 || !a.route) chase(w, a, b);
  }
}

function startEncounter(w: World, att: ActorState, def: ActorState): WorldEvent[] {
  const ev: WorldEvent[] = [];
  const betrayal = areAllies(w, att.id, def.id);
  const sees = seenBy(w, def).has(att.id);
  const distracted = def.busy != null || def.stance === 'descansar';
  halt(w, att);
  halt(w, def);
  interrupt(att);
  interrupt(def, ev, `¡${att.name} te ataca!`);
  def.pursuit = null;
  att.stance = 'normal';
  def.stance = 'normal';
  let surprise = betrayal || !sees;
  if (!surprise && distracted) surprise = !w.rng.chance(awareness(w, def, att));
  if (betrayal) betray(w, att, def, ev);

  const fa = fighterFor(w, att, def);
  const fd = fighterFor(w, def, att);
  const p = positionAt(def, w.t);
  const e: Encounter = {
    id: w.encSeq++,
    sides: [[att.id], [def.id]],
    combat: null as unknown as Combat,
    nextAt: w.t + ROUND_MS,
    chosen: {},
    x: Math.round(p.x),
    y: Math.round(p.y),
    log: [],
    betrayed: betrayal ? def.id : null,
    startedAt: w.t,
  };
  // Defensa automática: los aliados de cada uno a ≤3 casillas se unen como apoyo.
  for (const [i, who] of [[0, att], [1, def]] as const) {
    const al = allianceOf(w, who);
    if (!al) continue;
    for (const id of al.members) {
      const h = actorById(w, id);
      if (!h || h === who || !h.alive || h.enc != null || h === att || h === def || dist(w, h, who) > SUPPORT_RANGE || !joinsByItself(h)) continue;
      halt(w, h);
      interrupt(h, ev, 'Tu aliado está en peligro');
      h.pursuit = null;
      h.stance = 'normal';
      e.sides[i].push(h.id);
    }
  }
  const distance = weaponOf(att).range === 'lejos' && dist(w, att, def) > 1.6 ? 'lejos' : 'cerca';
  // La traición golpea ×1,5 por sorpresa (GDD §10).
  const realWeapon = fa.weapon;
  if (betrayal) fa.weapon = { ...realWeapon, base: Math.round(realWeapon.base * 1.5) };
  e.combat = startCombat(fa, fd, { distance, surprise: surprise ? 0 : null, support: [supportOf(w, e, 0), supportOf(w, e, 1)] }, w.rng);
  fa.weapon = realWeapon;
  w.encounters.push(e);
  for (const side of e.sides) for (const id of side) actorById(w, id)!.enc = e.id;
  ev.push({ type: 'ataque', by: att.id, to: def.id, surprise, x: e.x, y: e.y });
  digest(w, e, e.combat.log.slice(), [0, 0], ev);
  settle(w, e, ev);
  return ev;
}

function joinEncounter(w: World, a: ActorState, target: ActorState): WorldEvent[] {
  const e = encounterOf(w, target)!;
  const ev: WorldEvent[] = [];
  const si = sideOf(e, target.id);
  if (areAllies(w, a.id, target.id)) betray(w, a, target, ev);
  halt(w, a);
  interrupt(a);
  a.stance = 'normal';
  a.pursuit = null;
  e.sides[1 - si].push(a.id);
  a.enc = e.id;
  ev.push({ type: 'ataque', by: a.id, to: target.id, surprise: false, x: e.x, y: e.y });
  pushLines(e, [`${a.name} se une al combate.`], ev, w);
  return ev;
}

// ------------------------------------------------------------------ rondas
export function encountersStep(w: World, ev: WorldEvent[]): void {
  for (const e of [...w.encounters]) {
    if (w.phase !== 'en_curso') return;
    if (!w.encounters.includes(e) || w.t < e.nextAt) continue;
    const c = e.combat;
    // La zona o un evento pueden haberle quitado salud entre rondas: el combate parte de la real.
    for (const i of [0, 1] as const) c.fighters[i].hp = Math.min(c.fighters[i].hp, mainOf(w, e, i).hp);
    c.support = [supportOf(w, e, 0), supportOf(w, e, 1)];
    const meds: [number, number] = [c.fighters[0].medkits, c.fighters[1].medkits];
    const acts: [CombatAction, CombatAction] = [actionFor(w, e, 0), actionFor(w, e, 1)];
    e.betrayed = null;
    const evs = resolveRound(c, acts, w.rng);
    e.nextAt = w.t + ROUND_MS;
    digest(w, e, evs, meds, ev);
    settle(w, e, ev);
  }
}

/** Política por defecto: la de su estrategia (humanos) o su personalidad (bots). */
function policyFor(a: ActorState): PolicyOptions {
  if (a.kind === 'bot') {
    const p = PERSONALITIES[personalityOf(a)].weights;
    return { fleeAt: 0.12 + p.caution * 0.3, retreatBelow: p.caution > 0.6 ? 0.75 : p.caution > 0.4 ? 0.55 : undefined };
  }
  const fleeAt = a.strategy?.fleeThreshold ?? 0.35;
  switch (a.strategy?.combat) {
    case 'agresiva':
      return { fleeAt: fleeAt * 0.6 };
    case 'defensiva':
      return { fleeAt, retreatBelow: 0.7 };
    case 'huidiza':
      return { fleeAt: Math.max(fleeAt, 0.5), retreatBelow: 0.95 };
    default:
      return { fleeAt, retreatBelow: 0.5 };
  }
}

/** Acciones disponibles ahora para el luchador i (para el panel de combate). */
export function availableChoices(c: Combat, i: 0 | 1): CombatChoice[] {
  return COMBAT_CHOICES.filter((ch) => toAction(c, i, ch) !== null);
}

function toAction(c: Combat, i: 0 | 1, ch: CombatChoice): CombatAction | null {
  const f = c.fighters[i];
  const abil = (k: string) => (f.build.abilities ?? []).includes(k as never);
  switch (ch) {
    case 'atacar':
    case 'defender':
    case 'esquivar':
    case 'huir':
    case 'tregua':
      return { type: ch };
    case 'acercarse':
      return c.distance === 'lejos' ? { type: 'acercarse' } : null;
    case 'alejarse':
      return c.distance === 'cerca' ? { type: 'alejarse' } : null;
    case 'brutal':
      return abil('golpeBrutal') && !f.usedBrutal && f.weapon.range === 'cerca' ? { type: 'atacar', brutal: true } : null;
    case 'contraataque':
      return abil('contraataque') && !f.usedCounter ? { type: 'esquivar', counter: true } : null;
    case 'intimidar':
      return abil('intimidar') && !f.usedIntimidate ? { type: 'intimidar' } : null;
    case 'curarse':
      return f.medkits > 0 || (abil('primerosAuxilios') && !f.usedFirstAid) ? { type: 'curarse' } : null;
  }
}

function actionFor(w: World, e: Encounter, i: 0 | 1): CombatAction {
  const c = e.combat;
  const a = mainOf(w, e, i);
  const foe = mainOf(w, e, (1 - i) as 0 | 1);
  let act: CombatAction | null = null;
  const choice = e.chosen[a.id];
  if (choice && a.kind === 'human' && a.control === 'jugador') {
    act = toAction(c, i, choice);
    if (ONE_SHOT.has(choice)) delete e.chosen[a.id];
  }
  if (!act) {
    act = chooseAction(c, i, w.rng, policyFor(a));
    if (a.kind === 'bot' || a.control !== 'jugador') {
      const f = c.fighters[i];
      const hp = f.hp / f.maxHp;
      const p = PERSONALITIES[personalityOf(a)].weights;
      const pleaded = e.chosen[foe.id] === 'tregua';
      const losing = advantage(c, i) < 0.9;
      if (act.type !== 'huir' && act.type !== 'curarse') {
        // Acepta la tregua que le piden si no va claramente ganando; la pide él si va perdiendo.
        if (pleaded && (advantage(c, i) < 1.4 || p.aggression < 0.4)) act = { type: 'tregua' };
        else if (hp < 0.45 && losing && w.rng.chance(Math.max(0.05, 0.2 + p.caution * 0.35 - p.aggression * 0.2))) {
          act = { type: 'tregua' };
          if (a.kind === 'bot') want(w, a, 'suplica', foe.id, 0.9);
        }
      }
    }
  }
  if (e.betrayed === a.id && (act.type === 'defender' || act.type === 'esquivar')) act = { type: 'atacar' };
  return act;
}

/** Elección de un humano para la próxima ronda (o retirarse, si solo apoya). */
export function combatChoice(w: World, a: ActorState, choice: CombatChoice): WorldEvent[] {
  const e = encounterOf(w, a);
  if (!e) throw new IntentError('No estás en ningún combate');
  const si = sideOf(e, a.id);
  const ev: WorldEvent[] = [];
  if (e.sides[si][0] !== a.id) {
    if (choice !== 'huir') throw new IntentError('Solo estás apoyando: puedes retirarte');
    leaveEncounter(w, a, ev);
    noteFor(ev, a, 'Te retiras del combate.');
    return ev;
  }
  if (!toAction(e.combat, si, choice)) throw new IntentError('Ahora no puedes hacer eso');
  e.chosen[a.id] = choice;
  return ev;
}

function lineOf(c: Combat, x: CombatEvent): string | null {
  const n = (i: number) => c.fighters[i].name;
  switch (x.type) {
    case 'sorpresa':
      return `¡${n(x.by)} ataca por sorpresa!`;
    case 'golpe':
      return `${n(x.by)} golpea a ${n(x.to)}: −${x.damage}${x.crit ? ' (crítico)' : ''}${x.brutal ? ' (golpe brutal)' : ''}${x.counter ? ' (contraataque)' : ''}.`;
    case 'fallo':
      return `${n(x.by)} falla.`;
    case 'aturdido':
      return `${n(x.who)} queda aturdido.`;
    case 'sangrado':
      return `${n(x.who)} sangra: −${x.damage}.`;
    case 'intimidar':
      return x.ok ? `${n(x.by)} intimida a su rival.` : `${n(x.by)} intenta intimidar, sin éxito.`;
    case 'curado':
      return `${n(x.who)} se cura: +${x.amount}.`;
    case 'distancia':
      return x.distance === 'cerca' ? `${n(x.by)} se acerca.` : `${n(x.by)} se aleja.`;
    case 'huida':
      return x.ok ? `${n(x.who)} huye.` : `${n(x.who)} intenta huir y no lo consigue.`;
    case 'ultimoAliento':
      return `${n(x.who)} aguanta en pie con su último aliento.`;
    case 'apoyo':
      return `Su apoyo golpea a ${n(x.to)}: −${x.damage}.`;
    case 'caido':
      return `${n(x.who)} cae.`;
    case 'tregua':
      return 'Tregua: los dos bajan las armas.';
  }
}

function pushLines(e: Encounter, lines: string[], ev: WorldEvent[], w: World): void {
  if (!lines.length) return;
  e.log.push(...lines);
  if (e.log.length > 12) e.log.splice(0, e.log.length - 12);
  ev.push({ type: 'combate', enc: e.id, a: e.sides[0][0] ?? '', b: e.sides[1][0] ?? '', lines, x: e.x, y: e.y });
  void w;
}

/** Munición, veneno y botiquines gastados; la salud y la energía vuelven a los personajes. */
function digest(w: World, e: Encounter, evs: CombatEvent[], meds: [number, number], ev: WorldEvent[]): void {
  const c = e.combat;
  const lines: string[] = [];
  for (const x of evs) {
    const l = lineOf(c, x);
    if (l) lines.push(l);
    if (x.type === 'golpe' || x.type === 'fallo') {
      if (x.type === 'golpe' && x.counter) continue;
      const i = x.by as 0 | 1;
      const a = mainOf(w, e, i);
      if (c.fighters[i].weapon.range === 'lejos' && !spendAmmo(a)) {
        c.fighters[i].weapon = weaponOf(a);
        lines.push(`${a.name} se queda sin munición.`);
      }
      if (x.type === 'golpe' && a.poison > 0) {
        a.poison--;
        const victim = mainOf(w, e, x.to as 0 | 1);
        if (inflictStatus(w, victim, 'envenenado', 45_000)) lines.push(`${victim.name} queda envenenado.`);
      }
    }
  }
  for (const i of [0, 1] as const) {
    const a = mainOf(w, e, i);
    const f = c.fighters[i];
    for (let k = f.medkits; k < meds[i]; k++) spendMedkit(a);
    a.hp = Math.max(0, f.hp);
    a.energy = Math.max(0, f.energy);
    if (f.bleed > 0) a.fx.sangrado = Math.max(a.fx.sangrado ?? 0, w.t + 15_000 + f.bleed * 5_000);
  }
  pushLines(e, lines, ev, w);
}

/** Desenlace de la ronda: alguien cae (y le releva su apoyo), huye, hay tregua o se agotan las rondas. */
function settle(w: World, e: Encounter, ev: WorldEvent[]): void {
  const c = e.combat;
  if (!c.over || !w.encounters.includes(e)) return;
  if (c.winner !== null) {
    const loser = mainOf(w, e, (1 - c.winner) as 0 | 1);
    const winner = mainOf(w, e, c.winner);
    winner.kills++;
    loser.killerId = winner.id;
    loser.hp = 0;
    ev.push(...eliminate(w, loser.id, 'combate', winner.id));
    return;
  }
  const a = mainOf(w, e, 0);
  const b = mainOf(w, e, 1);
  if (c.fled !== null) {
    const runner = c.fled === 0 ? a : b;
    const other = c.fled === 0 ? b : a;
    endEncounter(w, e, ev, 'huye', other.id, runner.id);
    escape(w, runner, other);
    w.truces[pairKey(a.id, b.id)] = w.t + FLED_MS;
    return;
  }
  const truce = c.log[c.log.length - 1]?.type === 'tregua';
  endEncounter(w, e, ev, truce ? 'tregua' : 'tablas', null, null);
  w.truces[pairKey(a.id, b.id)] = w.t + (truce ? TRUCE_MS : FLED_MS);
}

function endEncounter(w: World, e: Encounter, ev: WorldEvent[], result: 'cae' | 'huye' | 'tregua' | 'tablas', winnerId: string | null, loserId: string | null): void {
  w.encounters = w.encounters.filter((x) => x !== e);
  for (const side of e.sides) for (const id of side) {
    const a = actorById(w, id);
    if (a && a.enc === e.id) a.enc = null;
  }
  ev.push({ type: 'fincombate', enc: e.id, a: e.combat.fighters[0].id, b: e.combat.fighters[1].id, result, winnerId, loserId, x: e.x, y: e.y });
}

/**
 * Sale de su combate (cae, se desconecta y queda fuera, abandona o se retira si solo apoyaba). Si era quien
 * peleaba, le releva el siguiente de su bando; si no queda nadie, el combate termina.
 */
export function leaveEncounter(w: World, a: ActorState, ev: WorldEvent[]): void {
  const e = encounterOf(w, a);
  a.enc = null;
  if (!e) return;
  const si = sideOf(e, a.id);
  const wasMain = e.sides[si][0] === a.id;
  e.sides[si] = e.sides[si].filter((id) => id !== a.id);
  delete e.chosen[a.id];
  if (!wasMain) return;
  const next = e.sides[si].map((id) => actorById(w, id)!).find((x) => x?.alive);
  const other = e.sides[1 - si][0] ? mainOf(w, e, (1 - si) as 0 | 1) : null;
  if (next && other) {
    e.sides[si] = [next.id, ...e.sides[si].filter((id) => id !== next.id)];
    e.combat.fighters[si] = fighterFor(w, next, other);
    e.combat.over = false;
    e.combat.winner = null;
    e.combat.fled = null;
    e.combat.distance = 'cerca';
    e.nextAt = w.t + ROUND_MS;
    pushLines(e, [`${next.name} toma el relevo.`], ev, w);
    return;
  }
  endEncounter(w, e, ev, a.alive ? 'huye' : 'cae', other?.id ?? null, a.id);
}

/** Tras huir con éxito: se aleja unas casillas del rival (GDD §9.7). */
function escape(w: World, a: ActorState, threat: ActorState): void {
  const me = cellOf(w, a);
  const t = positionAt(threat, w.t);
  const away = Math.atan2(me.y - t.y, me.x - t.x);
  for (const d of [6, 4, 3]) {
    for (const k of [0, 1, -1, 2, -2]) {
      const ang = away + (k * Math.PI) / 6;
      const goal: Cell = { x: Math.round(me.x + Math.cos(ang) * d), y: Math.round(me.y + Math.sin(ang) * d) };
      if (!inBounds(w.map, goal.x, goal.y)) continue;
      const tile = tileAt(w.map, goal.x, goal.y);
      if (tile === T.AGUA || tile === T.CUMBRE) continue;
      const plan = planRoute(w.map, a, goal, w.t, effectiveSpeed(a), a.costs);
      if (!plan.ok || !plan.route) continue;
      a.x = plan.route.cells[0];
      a.y = plan.route.cells[1];
      a.route = plan.route;
      return;
    }
  }
}

/** Resumen del combate para quien participa (panel de combate). */
export function combatView(w: World, a: ActorState) {
  const e = encounterOf(w, a);
  if (!e) return null;
  const si = sideOf(e, a.id);
  const support = e.sides[si][0] !== a.id;
  const fi = (1 - si) as 0 | 1;
  const foe = e.combat.fighters[fi];
  return {
    id: e.id,
    foe: foe.id,
    allies: e.sides[si].filter((id) => id !== a.id),
    enemies: e.sides[fi].slice(1),
    support,
    distance: e.combat.distance,
    round: e.combat.round,
    nextAt: e.nextAt,
    foeHp: Math.round((foe.hp / foe.maxHp) * 100) / 100,
    chosen: e.chosen[a.id] ?? null,
    can: support ? (['huir'] as CombatChoice[]) : availableChoices(e.combat, si),
    log: e.log.slice(-6),
  };
}
