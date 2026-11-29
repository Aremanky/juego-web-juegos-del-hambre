/**
 * Audiencia, mecenas, objetivos secretos y misiones (GDD §5.7 y §11). El favor lo da el espectáculo y lo
 * multiplican el Carisma y los rasgos (`favorMult`); se gasta en envíos de mecenas, que llegan en dron a los
 * 20 s (`arena.ts`), o a mitad de precio en el mercado negro de los Arquitectos.
 */
import {
  FAVOR,
  ITEMS,
  OBJECTIVE_INFO,
  OBJECTIVE_KEYS,
  OBJECTIVE_PRIZES,
  Rng,
  SPONSOR_MS,
  rollLoot,
  sponsorCost,
  sponsorEntry,
  type ItemKey,
  type MissionDTO,
  type ObjectiveDTO,
  type ObjectiveKey,
} from '@ceniza/shared';
import { addProp, launchDrone, removeProp } from './arena.js';
import { allianceOf } from './social.js';
import { give, noteFor, statsOf } from './survival.js';
import { IntentError, actorById, positionAt, type ActorState, type World, type WorldEvent } from './world.js';

export interface Objective {
  key: ObjectiveKey;
  done: boolean;
  /** Desde cuándo se cumple lo que hay que mantener (alianza lejana). */
  since?: number;
}

const REASON: Record<keyof typeof FAVOR, string> = {
  primeraSangre: 'primera sangre',
  eliminacion: 'eliminación',
  eliminacionLider: 'eliminación',
  huida: 'huida por los pelos',
  traicion: 'traición',
  alianza: 'nueva alianza',
  objetivo: 'objetivo secreto',
  region: 'nueva región',
  evento: 'sobrevives a un evento',
  mision: 'misión cumplida',
  desafio: 'gran desafío',
  rescate: 'rescate',
  bestia: 'bestia abatida',
};

/** Favor ganado (con Carisma y rasgos). `quiet` no avisa (las regiones ya tienen su aviso). */
export function gainFavor(_w: World, a: ActorState, reason: keyof typeof FAVOR, ev: WorldEvent[], extra = 0, quiet = false): number {
  if (!a.alive) return 0;
  let k = statsOf(a).favorMult;
  const trait = a.build?.trait;
  if (trait === 'dramatico' && (reason === 'eliminacion' || reason === 'huida' || reason === 'evento' || reason === 'primeraSangre')) k *= 1.3;
  if (trait === 'oportunista' && reason === 'traicion') k *= 1.5;
  const amount = Math.max(1, Math.round((FAVOR[reason] + extra) * k));
  a.favor = (a.favor ?? 0) + amount;
  if (!quiet) noteFor(ev, a, `+${amount} de favor: ${REASON[reason]}.`);
  return amount;
}

/** Una baja en combate, por una trampa o un explosivo: primera sangre, eliminación y el objetivo de cazar al líder. */
export function creditKill(w: World, killer: ActorState, victim: ActorState, killsBefore: number, ev: WorldEvent[]): void {
  if (!w.firstBlood) {
    w.firstBlood = true;
    gainFavor(w, killer, 'primeraSangre', ev);
  }
  const leader = victim.kills > killsBefore;
  gainFavor(w, killer, 'eliminacion', ev, leader ? FAVOR.eliminacionLider : 0);
  if (leader) onObjective(w, killer, 'matagigantes', ev);
}

// ------------------------------------------------------------------ objetivos secretos
/** Se reparten en la cuenta atrás, en privado (su propio azar: no cambia el del mundo). */
export function assignObjectives(w: World): void {
  const rng = new Rng('objetivos:' + w.seed);
  for (const a of w.actors) a.obj = { key: OBJECTIVE_KEYS[rng.int(0, OBJECTIVE_KEYS.length - 1)], done: false };
}

export function onObjective(w: World, a: ActorState, key: ObjectiveKey, ev: WorldEvent[]): void {
  if (!a.alive || !a.obj || a.obj.done || a.obj.key !== key) return;
  a.obj.done = true;
  gainFavor(w, a, 'objetivo', ev);
  const got = rollLoot(() => w.rng.next(), OBJECTIVE_PRIZES);
  give(w, a, got.k, got.n, ev);
  noteFor(ev, a, `¡Objetivo secreto cumplido! Premio: ${ITEMS[got.k].name.toLowerCase()}${got.n > 1 ? ` ×${got.n}` : ''}.`);
}

const popcount = (n: number) => {
  let c = 0;
  for (let x = n >>> 0; x; x &= x - 1) c++;
  return c;
};

/** Los objetivos que se cumplen con el tiempo (una vez por segundo). */
export function objectivesStep(w: World, ev: WorldEvent[]): void {
  const start = w.rules.presentationMs + w.rules.countdownMs;
  const alive = w.actors.filter((a) => a.alive).length;
  for (const a of w.actors) {
    if (!a.alive || !a.obj || a.obj.done) continue;
    switch (a.obj.key) {
      case 'pacifista':
        if (a.enc == null && w.t - Math.max(start, a.lastCombatAt ?? 0) >= 10 * 60_000) onObjective(w, a, 'pacifista', ev);
        break;
      case 'alianzaLejana': {
        const al = allianceOf(w, a);
        const far = al?.members.some((id) => id !== a.id && actorById(w, id)?.alive && actorById(w, id)!.district !== a.district);
        if (!far) a.obj.since = undefined;
        else if ((a.obj.since ??= w.t) && w.t - a.obj.since >= 8 * 60_000) onObjective(w, a, 'alianzaLejana', ev);
        break;
      }
      case 'explorador':
        if (popcount(a.explored) - 1 >= 4) onObjective(w, a, 'explorador', ev);
        break;
      case 'finalista':
        if (alive <= 5) onObjective(w, a, 'finalista', ev);
        break;
    }
  }
}

export function objectiveView(w: World, a: ActorState): ObjectiveDTO | null {
  if (!a.obj) return null;
  const info = OBJECTIVE_INFO[a.obj.key];
  const start = w.rules.presentationMs + w.rules.countdownMs;
  let progress: string | undefined;
  if (!a.obj.done) {
    if (a.obj.key === 'pacifista') progress = `${Math.min(10, Math.floor((w.t - Math.max(start, a.lastCombatAt ?? 0)) / 60_000))} min de 10`;
    else if (a.obj.key === 'alianzaLejana') progress = a.obj.since !== undefined ? `${Math.floor((w.t - a.obj.since) / 60_000)} min de 8` : 'aún sin esa alianza';
    else if (a.obj.key === 'explorador') progress = `${Math.min(4, popcount(a.explored) - 1)}/4`;
    else if (a.obj.key === 'finalista') progress = `quedan ${w.actors.filter((x) => x.alive).length}`;
  }
  return { key: a.obj.key, text: info.text, ...(progress ? { progress } : {}), done: a.obj.done };
}

// ------------------------------------------------------------------ mecenas y mercado negro
const carismaOf = (a: ActorState) => a.build?.attributes.carisma ?? 5;
const showman = (a: ActorState) => (a.build?.abilities ?? []).includes('showman' as never);

export function costFor(a: ActorState, key: string, market = false): number | null {
  const e = sponsorEntry(key);
  return e ? sponsorCost(e[1], carismaOf(a), showman(a), market) : null;
}

export function requestSponsor(w: World, a: ActorState, key: string): WorldEvent[] {
  const e = sponsorEntry(key);
  if (!e) throw new IntentError('Los mecenas no envían eso');
  if (w.props.some((p) => p.kind === 'dron' && p.owner === a.id)) throw new IntentError('Ya tienes un envío en camino');
  const cost = costFor(a, key)!;
  if ((a.favor ?? 0) < cost) throw new IntentError(`Te falta favor: cuesta ${cost} y tienes ${a.favor ?? 0}`);
  a.favor -= cost;
  launchDrone(w, a, e[0], e[2] ?? 1, w.t + SPONSOR_MS);
  const ev: WorldEvent[] = [];
  noteFor(ev, a, `Pides ${ITEMS[e[0]].name.toLowerCase()} a tus mecenas (−${cost} de favor): el dron llega en 20 s y quien esté cerca lo verá.`);
  return ev;
}

/** El puesto del mercado negro abierto al que está pegado (si lo hay). */
export function marketNear(w: World, a: ActorState): boolean {
  const p = positionAt(a, w.t);
  return w.events.some((e) => e.key === 'mercado' && e.phase === 'activo' && e.x !== undefined && Math.hypot(p.x - e.x, p.y - e.y!) <= 2);
}

export function buyMarket(w: World, a: ActorState, key: string): WorldEvent[] {
  if (!marketNear(w, a)) throw new IntentError('Acércate al puesto del mercado negro');
  const e = sponsorEntry(key);
  if (!e) throw new IntentError('Eso no está a la venta');
  const cost = costFor(a, key, true)!;
  if ((a.favor ?? 0) < cost) throw new IntentError(`Te falta favor: cuesta ${cost} y tienes ${a.favor ?? 0}`);
  a.favor -= cost;
  const ev: WorldEvent[] = [];
  give(w, a, e[0], e[2] ?? 1, ev);
  noteFor(ev, a, `Compras ${ITEMS[e[0] as ItemKey].name.toLowerCase()} en el mercado negro por ${cost} de favor.`);
  return ev;
}

// ------------------------------------------------------------------ misiones de un evento
export function giveMission(w: World, a: ActorState, x: number, y: number, until: number): void {
  a.mission = { x, y, until, done: false };
  addProp(w, { kind: 'mision', x, y, owner: a.id, until });
}

export function missionsStep(w: World, ev: WorldEvent[]): void {
  for (const a of w.actors) {
    const m = a.mission;
    if (!m) continue;
    if (!a.alive || w.t >= m.until) {
      a.mission = null;
      continue;
    }
    if (m.done) continue;
    const p = positionAt(a, w.t);
    if (Math.hypot(p.x - m.x, p.y - m.y) > 1.5) continue;
    m.done = true;
    const prop = w.props.find((x) => x.kind === 'mision' && x.owner === a.id);
    if (prop) removeProp(w, prop);
    gainFavor(w, a, 'mision', ev);
    const got = rollLoot(() => w.rng.next(), OBJECTIVE_PRIZES);
    give(w, a, got.k, got.n, ev);
    noteFor(ev, a, `Misión cumplida: ${ITEMS[got.k].name.toLowerCase()}${got.n > 1 ? ` ×${got.n}` : ''} de premio.`);
  }
}

export function missionView(a: ActorState): MissionDTO | null {
  return a.mission ? { ...a.mission } : null;
}
