/**
 * Combate dentro de la partida (GDD §9) con el motor por rondas de la fase 5. Un encuentro tiene dos bandos y,
 * dentro, uno o varios duelos simultáneos: cada luchador se bate con uno del otro bando y los que sobran
 * flanquean (+10 % de acierto y su daño, §9.9) un duelo de su bando. Si cae o huye alguien, los que quedan se
 * vuelven a emparejar (el relevo). Cada 2,5 s se resuelven todos los duelos: los humanos al mando eligen su
 * acción (la última se mantiene, salvo las de un solo uso); si no eligen, decide su estrategia, como a los bots.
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
import { afterFightTaunt } from './gesture.js';
import { allianceOf, areAllies, breakPact, changeRep, leaveAlliance, logRelation, pactBetween } from './social.js';
import { armorOf, cellOf, effectiveSpeed, interrupt, maxHpOf, medkitsOf, noteFor, spendAmmo, spendMedkit, statsOf, inflictStatus, weaponOf } from './survival.js';
import { arenaMap, hazardsFor, throwSmoke } from './arena.js';
import { noise } from './hearsay.js';
import { creditKill, gainFavor, onObjective } from './favor.js';
import { T } from './terrain.js';
import { routeEnd, routeEndTime, truncateAfterCurrent } from './route.js';
import { IntentError, actorById, eliminate, planRoute, positionAt, seenBy, type ActorState, type World, type WorldEvent } from './world.js';
import { addDamage, noteEscape, noteMet, statsFor } from './stats.js';

/** Un duelo dentro del encuentro: `a` es del bando 0 y `b` del bando 1. */
export interface Duel {
  a: string;
  b: string;
  combat: Combat;
}

export interface Encounter {
  id: number;
  /** Bandos: todos los que pelean de cada lado (en duelo o flanqueando). */
  sides: [string[], string[]];
  duels: Duel[];
  nextAt: number;
  /** Elección de cada humano para la próxima ronda. */
  chosen: Record<string, CombatChoice>;
  x: number;
  y: number;
  log: string[];
  /** Traicionado que no puede defenderse en la primera ronda (GDD §10). */
  betrayed: string | null;
  startedAt: number;
  /** Encuentros guardados antes de la 0.8.1 (un solo combate). */
  combat?: Combat;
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
const duelOf = (e: Encounter, id: string) => e.duels.find((d) => d.a === id || d.b === id);
const slot = (d: Duel, id: string): 0 | 1 => (d.a === id ? 0 : 1);
const idAt = (d: Duel, i: 0 | 1) => (i === 0 ? d.a : d.b);

/** Con quién pelea: su rival de duelo o, si flanquea, el primero del otro bando. */
export function foeOf(w: World, a: ActorState): string | null {
  const e = encounterOf(w, a);
  if (!e) return null;
  const d = duelOf(e, a.id);
  if (d) return idAt(d, (1 - slot(d, a.id)) as 0 | 1);
  return e.sides[1 - sideOf(e, a.id)][0] ?? null;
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

/** Los que flanquean cada duelo: los que no tienen pareja se reparten entre los duelos de su bando. */
function flankers(e: Encounter, k: number, side: 0 | 1): string[] {
  const free = e.sides[side].filter((id) => !e.duels.some((d) => d.a === id || d.b === id));
  if (!e.duels.length) return [];
  return free.filter((_, i) => i % e.duels.length === k);
}

/** Apoyo de un bando en un duelo (GDD §9.9): suma el daño de quienes flanquean, con +10 % de acierto por cada uno. */
function supportOf(w: World, ids: string[]): Support | null {
  const helpers = ids.map((id) => actorById(w, id)!).filter((a) => a?.alive);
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
  const since = allianceOf(w, att)?.since;
  ev.push(...leaveAlliance(w, att, 'traiciona'));
  changeRep(att, REPUTATION.betray);
  w.betrayals.push({ by: att.id, victim: victim.id, t: w.t, ms: since === undefined ? 0 : w.t - since });
  victim.venganza = att.id;
  logRelation(w, 'traicion', att.id, victim.id, { pub: true });
  ev.push({ type: 'traicion', by: att.id, victim: victim.id, ...cellOf(w, att) });
  gainFavor(w, att, 'traicion', ev);
  onObjective(w, att, 'traidor', ev);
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
  if ((a.fx.panico ?? 0) > w.t) throw new IntentError('El pánico no te deja: espera a calmarte');
  if (w.truceUntil > w.t) throw new IntentError('Tregua forzada de los Arquitectos: nadie puede atacar ahora');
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
  const ev: WorldEvent[] = [];
  // Atacar a quien tienes un pacto lo rompe (y se sabe).
  if (pactBetween(w, a.id, b.id)) breakPact(w, a, b, ev);
  ev.push(...(b.enc != null ? joinEncounter(w, a, b) : startEncounter(w, a, b)));
  return ev;
}

function chase(w: World, a: ActorState, b: ActorState): void {
  const p = positionAt(b, w.t);
  const goal = { x: Math.round(p.x), y: Math.round(p.y) };
  const plan = planRoute(arenaMap(w), a, goal, w.t, effectiveSpeed(a), a.costs, hazardsFor(w, a));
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
    if (!b?.alive || truceLeft(w, a.id, b.id) > 0 || w.truceUntil > w.t || !seenBy(w, a).has(b.id)) {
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

/** Empieza un combate sin las comprobaciones de un ataque (un robo pillado, por ejemplo). */
export function forceEncounter(w: World, att: ActorState, def: ActorState): WorldEvent[] {
  if (!att.alive || !def.alive || att.enc != null || def.enc != null) return [];
  return startEncounter(w, att, def);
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
    duels: [],
    nextAt: w.t + ROUND_MS,
    chosen: {},
    x: Math.round(p.x),
    y: Math.round(p.y),
    log: [],
    betrayed: betrayal ? def.id : null,
    startedAt: w.t,
  };
  // Defensa automática: los aliados de cada uno a ≤3 casillas se unen.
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
  const main: Duel = { a: att.id, b: def.id, combat: null as unknown as Combat };
  e.duels.push(main);
  statsFor(att).fights++;
  statsFor(def).fights++;
  noteMet(w, att);
  noteMet(w, def);
  main.combat = startCombat(fa, fd, { distance, surprise: surprise ? 0 : null, support: [supportOf(w, flankers(e, 0, 0)), supportOf(w, flankers(e, 0, 1))] }, w.rng);
  fa.weapon = realWeapon;
  w.encounters.push(e);
  for (const side of e.sides) for (const id of side) {
    const x = actorById(w, id)!;
    x.enc = e.id;
    x.lastCombatAt = w.t;
  }
  pairUp(w, e, ev);
  ev.push({ type: 'ataque', by: att.id, to: def.id, surprise, x: e.x, y: e.y });
  // Memoria social (0.9.3): el atacado se acuerda.
  if (def.mind) (def.mind.attackedBy ??= {})[att.id] = w.t;
  // Una pelea se oye (información parcial): un rastro sin nombre que atrae a otros.
  noise(w, e.x, e.y);
  digest(w, e, main, main.combat.log.slice(), [0, 0], ev);
  settle(w, e, ev);
  return ev;
}

/**
 * Empareja a quien no tiene duelo con alguien libre del otro bando (los que sobran flanquean). Así entra en
 * juego el que se une a un combate o el que toma el relevo de quien ha caído.
 */
function pairUp(w: World, e: Encounter, ev: WorldEvent[]): void {
  e.duels = e.duels.filter((d) => e.sides[0].includes(d.a) && e.sides[1].includes(d.b));
  const free0 = e.sides[0].filter((id) => !e.duels.some((d) => d.a === id));
  const free1 = e.sides[1].filter((id) => !e.duels.some((d) => d.b === id));
  const lines: string[] = [];
  while (free0.length && free1.length) {
    const a = actorById(w, free0.shift()!)!;
    const b = actorById(w, free1.shift()!)!;
    const combat = startCombat(fighterFor(w, a, b), fighterFor(w, b, a), { distance: 'cerca', surprise: null, support: [null, null] }, w.rng);
    e.duels.push({ a: a.id, b: b.id, combat });
    statsFor(a).fights++;
    statsFor(b).fights++;
    noteMet(w, a);
    noteMet(w, b);
    lines.push(`${a.name} y ${b.name} se enfrentan.`);
  }
  pushLines(e, lines, ev);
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
  a.lastCombatAt = w.t;
  ev.push({ type: 'ataque', by: a.id, to: target.id, surprise: false, x: e.x, y: e.y });
  pushLines(e, [`${a.name} se une al combate.`], ev);
  pairUp(w, e, ev);
  return ev;
}

// ------------------------------------------------------------------ rondas
/** Encuentros guardados antes de la 0.8.1: su combate pasa a ser el primer duelo. */
function migrate(e: Encounter): void {
  if (e.duels) return;
  e.duels = e.combat ? [{ a: e.sides[0][0], b: e.sides[1][0], combat: e.combat }] : [];
  delete e.combat;
}

export function encountersStep(w: World, ev: WorldEvent[]): void {
  for (const e of [...w.encounters]) {
    if (w.phase !== 'en_curso') return;
    migrate(e);
    if (!w.encounters.includes(e) || w.t < e.nextAt) continue;
    for (const id of [...e.sides[0], ...e.sides[1]]) {
      const x = actorById(w, id);
      if (x && x.kind === 'bot' && x.inv.some((st) => st.k === 'humo') && x.hp / maxHpOf(x) < 0.25 && w.rng.chance(0.5)) smokeEscape(w, x, ev);
    }
    if (!w.encounters.includes(e)) continue;
    pairUp(w, e, ev);
    for (const [k, d] of [...e.duels.entries()]) {
      const c = d.combat;
      const A = actorById(w, d.a)!;
      const B = actorById(w, d.b)!;
      // La zona, un evento o una bestia pueden haberle quitado salud entre rondas: el combate parte de la real.
      c.fighters[0].hp = Math.min(c.fighters[0].hp, A.hp);
      c.fighters[1].hp = Math.min(c.fighters[1].hp, B.hp);
      c.support = [supportOf(w, flankers(e, k, 0)), supportOf(w, flankers(e, k, 1))];
      const meds: [number, number] = [c.fighters[0].medkits, c.fighters[1].medkits];
      const acts: [CombatAction, CombatAction] = [actionFor(w, e, d, 0), actionFor(w, e, d, 1)];
      const evs = resolveRound(c, acts, w.rng);
      digest(w, e, d, evs, meds, ev);
    }
    e.betrayed = null;
    e.nextAt = w.t + ROUND_MS;
    for (const side of e.sides) for (const id of side) {
      const x = actorById(w, id);
      if (x) x.lastCombatAt = w.t;
    }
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

function actionFor(w: World, e: Encounter, d: Duel, i: 0 | 1): CombatAction {
  const c = d.combat;
  const a = actorById(w, idAt(d, i))!;
  const foe = actorById(w, idAt(d, (1 - i) as 0 | 1))!;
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

/** Elección de un humano para la próxima ronda (o retirarse, si solo flanquea). */
export function combatChoice(w: World, a: ActorState, choice: CombatChoice): WorldEvent[] {
  const e = encounterOf(w, a);
  if (!e) throw new IntentError('No estás en ningún combate');
  migrate(e);
  const ev: WorldEvent[] = [];
  const d = duelOf(e, a.id);
  if (!d) {
    if (choice !== 'huir') throw new IntentError('Ahora flanqueas: puedes retirarte');
    leaveEncounter(w, a, ev);
    noteFor(ev, a, 'Te retiras del combate.');
    return ev;
  }
  if (!toAction(d.combat, slot(d, a.id), choice)) throw new IntentError('Ahora no puedes hacer eso');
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
      return `El flanqueo golpea a ${n(x.to)}: −${x.damage}.`;
    case 'caido':
      return `${n(x.who)} cae.`;
    case 'tregua':
      return `Tregua entre ${n(0)} y ${n(1)}.`;
  }
}

function pushLines(e: Encounter, lines: string[], ev: WorldEvent[]): void {
  if (!lines.length) return;
  e.log.push(...lines);
  if (e.log.length > 14) e.log.splice(0, e.log.length - 14);
  ev.push({ type: 'combate', enc: e.id, a: e.sides[0][0] ?? '', b: e.sides[1][0] ?? '', lines, x: e.x, y: e.y });
}

/** Munición, veneno y botiquines gastados; la salud y la energía vuelven a los personajes. */
function digest(w: World, e: Encounter, d: Duel, evs: CombatEvent[], meds: [number, number], ev: WorldEvent[]): void {
  const c = d.combat;
  const lines: string[] = [];
  for (const x of evs) {
    const l = lineOf(c, x);
    if (l) lines.push(l);
    if (x.type === 'golpe') addDamage(actorById(w, idAt(d, x.by as 0 | 1)), actorById(w, idAt(d, x.to as 0 | 1))!, x.damage);
    else if (x.type === 'sangrado') addDamage(null, actorById(w, idAt(d, x.who as 0 | 1))!, x.damage);
    else if (x.type === 'apoyo') addDamage(null, actorById(w, idAt(d, x.to as 0 | 1))!, x.damage);
    if (x.type === 'golpe' || x.type === 'fallo') {
      if (x.type === 'golpe' && x.counter) continue;
      const i = x.by as 0 | 1;
      const a = actorById(w, idAt(d, i))!;
      if (c.fighters[i].weapon.range === 'lejos' && !spendAmmo(a)) {
        c.fighters[i].weapon = weaponOf(a);
        lines.push(`${a.name} se queda sin munición.`);
      }
      if (x.type === 'golpe' && a.poison > 0) {
        a.poison--;
        const victim = actorById(w, idAt(d, x.to as 0 | 1))!;
        if (inflictStatus(w, victim, 'envenenado', 45_000)) lines.push(`${victim.name} queda envenenado.`);
      }
      // Contundente: a veces fractura (GDD §9.6).
      if (x.type === 'golpe' && x.crit && c.fighters[i].weapon.tags.includes('contundente')) {
        const victim = actorById(w, idAt(d, x.to as 0 | 1))!;
        if (inflictStatus(w, victim, 'fractura', 5 * 60_000, 0.5)) lines.push(`${victim.name} se rompe algo.`);
      }
    }
  }
  for (const i of [0, 1] as const) {
    const a = actorById(w, idAt(d, i))!;
    const f = c.fighters[i];
    for (let k = f.medkits; k < meds[i]; k++) spendMedkit(a);
    a.hp = Math.max(0, f.hp);
    a.energy = Math.max(0, f.energy);
    if (f.bleed > 0) a.fx.sangrado = Math.max(a.fx.sangrado ?? 0, w.t + 15_000 + f.bleed * 5_000);
  }
  pushLines(e, lines, ev);
}

/**
 * Desenlace de cada duelo terminado: alguien cae, huye, hay tregua o se agotan las rondas. Los que quedan se
 * vuelven a emparejar; si un bando se queda sin nadie, el encuentro termina.
 */
function settle(w: World, e: Encounter, ev: WorldEvent[]): void {
  let last: { result: 'cae' | 'huye' | 'tregua' | 'tablas'; winnerId: string | null; loserId: string | null } | null = null;
  for (const d of [...e.duels]) {
    const c = d.combat;
    if (!c.over || !w.encounters.includes(e) || !e.duels.includes(d)) continue;
    e.duels = e.duels.filter((x) => x !== d);
    const A = actorById(w, d.a)!;
    const B = actorById(w, d.b)!;
    if (c.winner !== null) {
      const winner = c.winner === 0 ? A : B;
      const loser = c.winner === 0 ? B : A;
      const before = winner.kills;
      winner.kills++;
      loser.killerId = winner.id;
      loser.hp = 0;
      creditKill(w, winner, loser, before, ev);
      last = { result: 'cae', winnerId: winner.id, loserId: loser.id };
      ev.push(...eliminate(w, loser.id, 'combate', winner.id));
      if (w.phase !== 'en_curso') return;
      continue;
    }
    if (c.fled !== null) {
      const runner = c.fled === 0 ? A : B;
      const other = c.fled === 0 ? B : A;
      if (runner.hp / maxHpOf(runner) < 0.3) gainFavor(w, runner, 'huida', ev);
      noteEscape(w, runner, other, runner.hp / maxHpOf(runner));
      removeFrom(w, e, runner);
      escape(w, runner, other);
      for (const id of [other.id, ...e.sides[sideOf(e, other.id)]]) w.truces[pairKey(runner.id, id)] = w.t + FLED_MS;
      last = { result: 'huye', winnerId: other.id, loserId: runner.id };
      continue;
    }
    const truce = c.log[c.log.length - 1]?.type === 'tregua';
    removeFrom(w, e, A);
    removeFrom(w, e, B);
    w.truces[pairKey(A.id, B.id)] = w.t + (truce ? TRUCE_MS : FLED_MS);
    last = { result: truce ? 'tregua' : 'tablas', winnerId: null, loserId: null };
  }
  if (!w.encounters.includes(e)) return;
  if (!e.sides[0].length || !e.sides[1].length) {
    endEncounter(w, e, ev, last?.result ?? 'tablas', last?.winnerId ?? null, last?.loserId ?? null);
    return;
  }
  pairUp(w, e, ev);
}

/** Saca a alguien del encuentro (sin terminarlo). */
function removeFrom(w: World, e: Encounter, a: ActorState): void {
  e.sides = [e.sides[0].filter((id) => id !== a.id), e.sides[1].filter((id) => id !== a.id)];
  e.duels = e.duels.filter((d) => d.a !== a.id && d.b !== a.id);
  delete e.chosen[a.id];
  if (a.enc === e.id) a.enc = null;
  void w;
}

function endEncounter(w: World, e: Encounter, ev: WorldEvent[], result: 'cae' | 'huye' | 'tregua' | 'tablas', winnerId: string | null, loserId: string | null): void {
  w.encounters = w.encounters.filter((x) => x !== e);
  for (const side of e.sides) for (const id of side) {
    const a = actorById(w, id);
    if (a && a.enc === e.id) a.enc = null;
  }
  const a = winnerId ?? e.sides[0][0] ?? loserId ?? '';
  const b = loserId ?? e.sides[1][0] ?? winnerId ?? '';
  ev.push({ type: 'fincombate', enc: e.id, a, b, result, winnerId, loserId, x: e.x, y: e.y });
  ev.push(...afterFightTaunt(w, winnerId, loserId, result));
}

/**
 * Sale de su combate (cae, se desconecta y queda fuera, abandona o se retira si solo flanquea). Su rival de
 * duelo queda libre y se empareja con otro en la ronda siguiente; si su bando se queda vacío, termina.
 */
export function leaveEncounter(w: World, a: ActorState, ev: WorldEvent[]): void {
  const e = encounterOf(w, a);
  a.enc = null;
  if (!e) return;
  migrate(e);
  const si = sideOf(e, a.id);
  const d = duelOf(e, a.id);
  const rival = d ? actorById(w, idAt(d, (1 - slot(d, a.id)) as 0 | 1)) : undefined;
  removeFrom(w, e, a);
  if (!e.sides[si].length || !e.sides[1 - si].length) {
    endEncounter(w, e, ev, a.alive ? 'huye' : 'cae', rival?.id ?? e.sides[1 - si][0] ?? null, a.id);
    return;
  }
  const before = e.duels.length;
  pairUp(w, e, ev);
  if (rival?.alive && e.duels.length > before) {
    const nd = duelOf(e, rival.id);
    const relief = nd ? actorById(w, idAt(nd, (1 - slot(nd, rival.id)) as 0 | 1)) : undefined;
    if (relief) pushLines(e, [`${relief.name} toma el relevo.`], ev);
  }
}

/** Bomba de humo en pleno combate: la nube le tapa y sale corriendo sin que nadie pueda seguirle de cerca. */
export function smokeEscape(w: World, a: ActorState, ev: WorldEvent[]): void {
  const e = encounterOf(w, a);
  throwSmoke(w, a, ev);
  if (!e) return;
  const d = duelOf(e, a.id);
  const rival = d ? actorById(w, idAt(d, (1 - slot(d, a.id)) as 0 | 1)) : actorById(w, e.sides[1 - sideOf(e, a.id)][0] ?? '');
  const enemies = [...e.sides[1 - sideOf(e, a.id)]];
  leaveEncounter(w, a, ev);
  for (const id of enemies) w.truces[pairKey(a.id, id)] = w.t + FLED_MS;
  if (rival) escape(w, a, rival);
  pushLines(e, [`${a.name} desaparece en una nube de humo.`], ev);
}

/** Tras huir con éxito: se aleja unas casillas del rival (GDD §9.7). */
function escape(w: World, a: ActorState, threat: ActorState): void {
  const me = cellOf(w, a);
  const t = positionAt(threat, w.t);
  const away = Math.atan2(me.y - t.y, me.x - t.x);
  const map = arenaMap(w);
  const hazards = hazardsFor(w, a);
  for (const d of [6, 4, 3]) {
    for (const k of [0, 1, -1, 2, -2]) {
      const ang = away + (k * Math.PI) / 6;
      const goal: Cell = { x: Math.round(me.x + Math.cos(ang) * d), y: Math.round(me.y + Math.sin(ang) * d) };
      if (!inBounds(w.map, goal.x, goal.y)) continue;
      const tile = tileAt(map, goal.x, goal.y);
      if (tile === T.AGUA || tile === T.CUMBRE) continue;
      const plan = planRoute(map, a, goal, w.t, effectiveSpeed(a), a.costs, hazards);
      if (!plan.ok || !plan.route) continue;
      a.x = plan.route.cells[0];
      a.y = plan.route.cells[1];
      a.route = plan.route;
      return;
    }
  }
}

/** Fin de todos los combates (tregua forzada de los Arquitectos). */
export function endAllEncounters(w: World, ev: WorldEvent[]): void {
  for (const e of [...w.encounters]) {
    for (const s0 of e.sides[0]) for (const s1 of e.sides[1]) w.truces[pairKey(s0, s1)] = Math.max(w.truces[pairKey(s0, s1)] ?? 0, w.truceUntil);
    endEncounter(w, e, ev, 'tregua', null, null);
  }
}

/** Resumen del combate para quien participa (panel de combate). */
export function combatView(w: World, a: ActorState) {
  const e = encounterOf(w, a);
  if (!e) return null;
  migrate(e);
  const si = sideOf(e, a.id);
  const d = duelOf(e, a.id);
  const support = !d;
  const foeId = foeOf(w, a) ?? '';
  const c = d?.combat ?? e.duels[0]?.combat;
  const fi = d ? ((1 - slot(d, a.id)) as 0 | 1) : 0;
  const foeF = d ? d.combat.fighters[fi] : null;
  const foeA = actorById(w, foeId);
  const hpOf = (x: ActorState | undefined) => (x ? Math.round((x.hp / maxHpOf(x)) * 100) / 100 : 0);
  return {
    id: e.id,
    foe: foeId,
    allies: e.sides[si].filter((id) => id !== a.id),
    enemies: e.sides[1 - si].filter((id) => id !== foeId),
    support,
    distance: c?.distance ?? 'cerca',
    round: Math.max(0, ...e.duels.map((x) => x.combat.round)),
    nextAt: e.nextAt,
    foeHp: foeF ? Math.round((foeF.hp / foeF.maxHp) * 100) / 100 : hpOf(foeA),
    chosen: e.chosen[a.id] ?? null,
    can: support || !d ? (['huir'] as CombatChoice[]) : availableChoices(d.combat, slot(d, a.id)),
    log: e.log.slice(-6),
    roster: [...e.sides[si], ...e.sides[1 - si]].map((id) => {
      const x = actorById(w, id);
      const dd = duelOf(e, id);
      return { id, mine: e.sides[si].includes(id), hp: hpOf(x), vs: dd ? idAt(dd, (1 - slot(dd, id)) as 0 | 1) : null };
    }),
  };
}
