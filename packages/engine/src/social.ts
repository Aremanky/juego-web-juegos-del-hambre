/**
 * Alianzas, ofertas y reputación (GDD §10). Las alianzas son secretas para los demás (solo un evento de la
 * fase 9 las revelará); la reputación es pública y las traiciones se anuncian a todos, así que los bots las
 * recuerdan. Un humano responde a las ofertas desde su aviso; si no está al mando, responde su estrategia.
 */
import {
  ACTION_ENERGY,
  ACTION_TIMES,
  ARENA,
  ITEMS,
  MAX_ALLIANCE,
  OFFER_MS,
  PERSONALITIES,
  REPUTATION,
  addItem,
  countOf,
  isItemKey,
  removeItem,
  roomFor,
  type ItemKey,
  type RelationDTO,
  type RelationKind,
} from '@ceniza/shared';
import { want } from './speech.js';
import { cellOf, interrupt, maxKgOf, noteFor, statsOf } from './survival.js';
import { gainFavor, onObjective } from './favor.js';
import { forceEncounter } from './encounter.js';
import { IntentError, actorById, positionAt, seenBy, type ActorState, type World, type WorldEvent } from './world.js';
import { acceptsPact, acceptsTrade, personalityOf } from './ai.js';
import { noteAllianceEnd, noteMet, statsFor } from './stats.js';
import { finaleGuard } from './finale.js';

export interface Alliance {
  id: number;
  members: string[];
  since: number;
  /** Todos los que han estado en ella (para la alianza más larga). Falta antes de la 0.9. */
  ever?: string[];
}

export interface Offer {
  id: number;
  from: string;
  to: string;
  kind: 'alianza' | 'pacto' | 'trueque';
  at: number;
  expiresAt: number;
  /** Pacto: minutos. Trueque: lo que da quien propone y lo que pide a cambio. */
  min?: number;
  give?: ItemKey;
  get?: ItemKey;
}

/** Pacto de no agresión (GDD §10): atacar antes de que venza lo rompe, y eso se sabe. */
export interface Pact {
  id: number;
  a: string;
  b: string;
  since: number;
  until: number;
}

export interface Relation {
  t: number;
  kind: RelationKind;
  a: string;
  b: string;
  pub?: boolean;
  item?: string;
  min?: number;
}

export function emptySocial() {
  return { pacts: [] as Pact[], pactSeq: 1, relations: [] as Relation[] };
}

/** Apunta algo en el historial de relaciones de la partida. */
export function logRelation(w: World, kind: RelationKind, a: string, b: string, extra: Partial<Pick<Relation, 'pub' | 'item' | 'min'>> = {}): void {
  w.relations.push({ t: w.t, kind, a, b, ...extra });
  if (w.relations.length > 300) w.relations.splice(0, w.relations.length - 300);
}

export function allianceOf(w: World, a: ActorState | string): Alliance | undefined {
  const id = typeof a === 'string' ? a : a.id;
  return w.alliances.find((x) => x.members.includes(id));
}

/** Aliados vivos (sin contarse a sí mismo). */
export function alliesOf(w: World, a: ActorState): string[] {
  const al = allianceOf(w, a);
  if (!al) return [];
  return al.members.filter((id) => id !== a.id && actorById(w, id)?.alive);
}

export function areAllies(w: World, a: string, b: string): boolean {
  if (a === b) return false;
  const al = allianceOf(w, a);
  return !!al && al.members.includes(b);
}

export function changeRep(a: ActorState, delta: number): void {
  a.rep = Math.max(0, Math.min(100, Math.round(a.rep + delta)));
}

/** Ver al otro (GDD §6, Negociar): la misma regla que `computeView`, con la visión compartida de la alianza. */
const seesOther = (w: World, a: ActorState, b: ActorState) => seenBy(w, a).has(b.id);

export function proposeAlliance(w: World, a: ActorState, targetId: string): WorldEvent[] {
  const b = actorById(w, targetId);
  if (!b || !b.alive || b.id === a.id) throw new IntentError('No puedes aliarte con esa persona');
  if (!seesOther(w, a, b)) throw new IntentError('Tienes que verle para proponérselo');
  if (areAllies(w, a.id, b.id)) throw new IntentError('Ya sois aliados');
  const mine = allianceOf(w, a);
  if (allianceOf(w, b)) throw new IntentError(`${b.name} ya está en una alianza`);
  const max = w.rules.allianceMax ?? MAX_ALLIANCE;
  if (mine && mine.members.length >= max) throw new IntentError(`Una alianza tiene como mucho ${max} miembros`);
  finaleGuard(w, 'alianza', [...(mine?.members ?? [a.id]), b.id]);
  if (w.offers.some((o) => o.from === a.id)) throw new IntentError('Ya tienes una propuesta pendiente');
  if (w.offers.some((o) => o.from === b.id && o.to === a.id)) throw new IntentError(`${b.name} ya te ha propuesto una alianza: respóndele`);
  const offer: Offer = { id: w.offerSeq++, from: a.id, to: b.id, kind: 'alianza', at: w.t, expiresAt: w.t + OFFER_MS };
  w.offers.push(offer);
  noteMet(w, a);
  noteMet(w, b);
  if (a.kind === 'bot') want(w, a, 'propuesta', b.id, 1);
  return [{ type: 'oferta', offer: { ...offer } }];
}

export function respondOffer(w: World, a: ActorState, offerId: number, yes: boolean): WorldEvent[] {
  const offer = w.offers.find((o) => o.id === offerId && o.to === a.id);
  if (!offer) throw new IntentError('Esa propuesta ya no está en pie');
  w.offers = w.offers.filter((o) => o !== offer);
  const from = actorById(w, offer.from);
  if (!from?.alive) throw new IntentError('Ya no está en la arena');
  const ev: WorldEvent[] = [{ type: 'respuesta', from: offer.from, to: a.id, yes, kind: offer.kind }];
  if (a.kind === 'bot') want(w, a, yes ? 'acepta' : 'rechaza', from.id, 1);
  if (!yes) return ev;
  if (offer.kind === 'pacto') {
    finaleGuard(w, 'pacto');
    return [...ev, ...signPact(w, from, a, offer.min ?? 5)];
  }
  if (offer.kind === 'trueque') return [...ev, ...doTrade(w, from, a, offer.give!, offer.get!)];
  if (allianceOf(w, a)) throw new IntentError('Ya estás en una alianza');
  let al = allianceOf(w, from);
  if (al && al.members.length >= (w.rules.allianceMax ?? MAX_ALLIANCE)) throw new IntentError('Su alianza ya está completa');
  finaleGuard(w, 'alianza', [...(al?.members ?? [from.id]), a.id]);
  if (al) {
    al.ever = [...new Set([...(al.ever ?? al.members), a.id])];
    al.members.push(a.id);
    statsFor(a).allied++;
    ev.push({ type: 'alianza', members: [...al.members], actorId: a.id, result: 'entra', ...cellOf(w, a) });
  } else {
    al = { id: w.allianceSeq++, members: [from.id, a.id], since: w.t, ever: [from.id, a.id] };
    statsFor(a).allied++;
    statsFor(from).allied++;
    w.alliances.push(al);
    ev.push({ type: 'alianza', members: [...al.members], actorId: a.id, result: 'formada', ...cellOf(w, a) });
  }
  logRelation(w, 'alianza', from.id, a.id);
  gainFavor(w, a, 'alianza', ev);
  gainFavor(w, from, 'alianza', ev);
  // Cancelar otras propuestas que ya no tienen sentido.
  w.offers = w.offers.filter((o) => o.from !== a.id && o.to !== a.id);
  return ev;
}

/** Sale de su alianza. Abandonar cuesta 5 de reputación; traicionar se cobra aparte. */
export function leaveAlliance(w: World, a: ActorState, why: 'abandona' | 'traiciona' | 'cae' = 'abandona'): WorldEvent[] {
  const al = allianceOf(w, a);
  if (!al) {
    if (why === 'abandona') throw new IntentError('No estás en ninguna alianza');
    return [];
  }
  const before = [...al.members];
  al.members = al.members.filter((id) => id !== a.id);
  if (why === 'abandona') changeRep(a, REPUTATION.abandon);
  if (why !== 'cae') statsFor(a).left = true;
  const ev: WorldEvent[] = [];
  if (why === 'abandona') for (const id of al.members) logRelation(w, 'abandono', a.id, id);
  if (al.members.length < 2) {
    noteAllianceEnd(w, al);
    w.alliances = w.alliances.filter((x) => x !== al);
    ev.push({ type: 'alianza', members: before, actorId: a.id, result: 'deshecha' });
  } else ev.push({ type: 'alianza', members: before, actorId: a.id, result: 'abandona' });
  return ev;
}

/** Limpia todo lo social de alguien que cae: su alianza y las propuestas con él. */
export function forgetActor(w: World, a: ActorState): WorldEvent[] {
  w.offers = w.offers.filter((o) => o.from !== a.id && o.to !== a.id);
  w.pacts = w.pacts.filter((p) => p.a !== a.id && p.b !== a.id);
  return leaveAlliance(w, a, 'cae');
}

/**
 * Memoria social (0.9.3): lo que `other` le ha hecho a `me` en esta partida, de −1,5 (le traicionó) a 1 (le salvó y
 * le dio cosas). Solo lo que le hicieron a él (lo que vivió), más quién le atacó. Pesa en los bots al aceptar o proponer
 * alianzas, pactos y trueques, al elegir a quién atacar y al pensar en traicionar.
 */
const BOND: Partial<Record<RelationKind, { toMe: number; mutual?: boolean }>> = {
  rescate: { toMe: 0.4 },
  regalo: { toMe: 0.25 },
  informacion: { toMe: 0.15 },
  trueque: { toMe: 0.1, mutual: true },
  pactoCumplido: { toMe: 0.15, mutual: true },
  alianza: { toMe: 0.1, mutual: true },
  robo: { toMe: -0.5 },
  pactoRoto: { toMe: -0.45 },
  traicion: { toMe: -1 },
  abandono: { toMe: -0.2 },
};

export function bondOf(w: World, me: ActorState, other: string): number {
  let b = 0;
  for (const r of w.relations) {
    const k = BOND[r.kind];
    if (!k) continue;
    if ((r.a === other && r.b === me.id) || (k.mutual && r.a === me.id && r.b === other)) b += k.toMe;
  }
  if (me.mind?.attackedBy?.[other] !== undefined) b -= 0.3;
  return Math.max(-1.5, Math.min(1, b));
}

/**
 * Si un bot (o el piloto de un humano) acepta una alianza. Pesa su sociabilidad y lealtad, la reputación de
 * quien propone, si ha traicionado antes (las traiciones son públicas), si le teme y cuántos quedan: al final
 * ya no conviene.
 */
export function acceptsOffer(w: World, a: ActorState, from: ActorState): boolean {
  if (a.kind === 'human') {
    const policy = a.strategy?.alliance ?? 'evaluar';
    if (policy !== 'evaluar') return policy === 'aceptar';
  }
  const pers = PERSONALITIES[personalityOf(a)].weights;
  const alive = w.actors.filter((x) => x.alive).length;
  const traitor = w.betrayals.some((b) => b.by === from.id);
  const victim = w.betrayals.some((b) => b.by === from.id && b.victim === a.id);
  let score = 0.2 + pers.sociability * 0.45 + pers.loyalty * 0.15 + (from.rep - 50) / 100 - pers.paranoia * 0.25;
  if (traitor) score -= 0.35;
  if (victim) score -= 1;
  if (alive <= 3) score -= 0.6;
  else if (alive <= 5) score -= 0.2;
  if (a.mind?.odds[from.id] && a.mind.odds[from.id].p < 0.4) score += 0.15; // mejor de mi lado
  score += bondOf(w, a, from.id) * 0.5; // 0.9.3: lo que le ha hecho
  score += (w.rng.next() - 0.5) * 0.3 * (0.5 + pers.randomness);
  return score >= 0.5;
}

/** Caducidad de las ofertas y respuesta de quien no está al mando (con un pequeño retraso, para que se lea). */
export function offersStep(w: World, ev: WorldEvent[]): void {
  if (!w.offers.length) return;
  for (const o of [...w.offers]) {
    const to = actorById(w, o.to);
    const from = actorById(w, o.from);
    if (!to?.alive || !from?.alive) {
      w.offers = w.offers.filter((x) => x !== o);
      continue;
    }
    if (w.t >= o.expiresAt) {
      w.offers = w.offers.filter((x) => x !== o);
      noteFor(ev, from, `${to.name} no ha respondido a tu propuesta.`);
      noteFor(ev, to, `La propuesta de ${from.name} ha caducado.`);
      continue;
    }
    const auto = to.kind === 'bot' || to.control !== 'jugador';
    // Regateo (0.9.2): a un bot le piden algo que no lleva, pero lleva otra cosa de lo mismo que daría por lo que le
    // ofrecen. Dice que no y propone eso a cambio.
    const friend = areAllies(w, to.id, from.id) || !!pactBetween(w, to.id, from.id) || bondOf(w, to, from.id) > 0.3;
    const counter = auto && w.t - o.at >= 1500 && o.kind === 'trueque' ? counterOffer(to, o, friend) : null;
    if (counter) {
      try {
        ev.push(...respondOffer(w, to, o.id, false));
        ev.push(...proposeTrade(w, to, from.id, counter, o.give!));
      } catch (e) {
        if (!(e instanceof IntentError)) throw e;
      }
      continue;
    }
    if (auto && w.t - o.at >= 1500) {
      const yes = o.kind === 'pacto' ? acceptsPact(w, to, from) : o.kind === 'trueque' ? !!o.give && !!o.get && countOf(to.inv, o.get) > 0 && acceptsTrade(to, o.give, o.get, friend) : acceptsOffer(w, to, from);
      try {
        ev.push(...respondOffer(w, to, o.id, yes));
      } catch (e) {
        if (!(e instanceof IntentError)) throw e;
      }
    }
  }
}

/** Lo que un bot ofrecería en lugar de lo que le piden y no lleva: lo mismo en otra forma (agua, comida, medicina). */
function counterOffer(to: ActorState, o: Offer, friend: boolean): ItemKey | null {
  if (!o.give || !o.get || !isItemKey(o.give) || !isItemKey(o.get) || countOf(to.inv, o.get) > 0) return null;
  const kind = ITEMS[o.get].kind;
  if (kind !== 'agua' && kind !== 'comida' && kind !== 'medicina') return null;
  for (const s of to.inv) {
    if (s.k === o.give || s.k === to.eq.w || s.k === to.eq.a || ITEMS[s.k].kind !== kind || s.k === 'bayasOscuras') continue;
    if (acceptsTrade(to, o.give, s.k, friend)) return s.k;
  }
  return null;
}

/** Distancia entre dos participantes ahora mismo. */
export function distance(w: World, a: ActorState, b: ActorState): number {
  const p = positionAt(a, w.t);
  const q = positionAt(b, w.t);
  return Math.hypot(p.x - q.x, p.y - q.y);
}


// ------------------------------------------------------------------ pactos, trueques e información (GDD §10)
export function pactBetween(w: World, a: string, b: string): Pact | undefined {
  return w.pacts.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
}

function guardOffer(w: World, a: ActorState, b: ActorState | undefined, what: string): asserts b is ActorState {
  if (!b || !b.alive || b.id === a.id) throw new IntentError(`No puedes proponerle ${what} a esa persona`);
  if (!seesOther(w, a, b)) throw new IntentError('Tienes que verle para proponérselo');
  if (w.offers.some((o) => o.from === a.id)) throw new IntentError('Ya tienes una propuesta pendiente');
  if (w.offers.some((o) => o.from === b.id && o.to === a.id)) throw new IntentError(`${b.name} ya te ha propuesto algo: respóndele`);
}

export function proposePact(w: World, a: ActorState, targetId: string, min: number): WorldEvent[] {
  const b = actorById(w, targetId);
  finaleGuard(w, 'pacto');
  guardOffer(w, a, b, 'un pacto');
  if (areAllies(w, a.id, b.id)) throw new IntentError('Sois aliados: ya no os atacáis');
  if (pactBetween(w, a.id, b.id)) throw new IntentError('Ya tenéis un pacto');
  if (![5, 10, 15].includes(min)) throw new IntentError('Un pacto dura 5, 10 o 15 min');
  const offer: Offer = { id: w.offerSeq++, from: a.id, to: b.id, kind: 'pacto', at: w.t, expiresAt: w.t + OFFER_MS, min };
  w.offers.push(offer);
  noteMet(w, a);
  noteMet(w, b);
  if (a.kind === 'bot') want(w, a, 'propuesta', b.id, 1);
  return [{ type: 'oferta', offer: { ...offer } }];
}

function signPact(w: World, a: ActorState, b: ActorState, min: number): WorldEvent[] {
  if (pactBetween(w, a.id, b.id)) throw new IntentError('Ya tenéis un pacto');
  // Labia: los pactos duran un 50 % más (GDD §5.3).
  const labia = (a.build?.abilities ?? []).includes('labia' as never) || (b.build?.abilities ?? []).includes('labia' as never);
  const ms = Math.round(min * 60_000 * (labia ? 1.5 : 1));
  w.pacts.push({ id: w.pactSeq++, a: a.id, b: b.id, since: w.t, until: w.t + ms });
  logRelation(w, 'pacto', a.id, b.id, { min: Math.round(ms / 60_000) });
  return [{ type: 'pacto', a: a.id, b: b.id, result: 'firmado', min: Math.round(ms / 60_000), ...cellOf(w, b) }];
}

/** Atacar a alguien con quien hay un pacto lo rompe: −15 de reputación y se entera toda la arena. */
export function breakPact(w: World, a: ActorState, b: ActorState, ev: WorldEvent[]): void {
  const p = pactBetween(w, a.id, b.id);
  if (!p) return;
  w.pacts = w.pacts.filter((x) => x !== p);
  changeRep(a, REPUTATION.breakPact);
  logRelation(w, 'pactoRoto', a.id, b.id, { pub: true });
  ev.push({ type: 'pacto', a: a.id, b: b.id, result: 'roto', ...cellOf(w, a) });
}

/** Pactos que vencen sin romperse: los dos ganan reputación. */
export function pactsStep(w: World, ev: WorldEvent[]): void {
  if (!w.pacts.length) return;
  for (const p of [...w.pacts]) {
    if (w.t < p.until) continue;
    w.pacts = w.pacts.filter((x) => x !== p);
    const a = actorById(w, p.a);
    const b = actorById(w, p.b);
    if (!a?.alive || !b?.alive) continue;
    changeRep(a, REPUTATION.keepPact);
    changeRep(b, REPUTATION.keepPact);
    logRelation(w, 'pactoCumplido', a.id, b.id);
    ev.push({ type: 'pacto', a: a.id, b: b.id, result: 'cumplido' });
  }
}

export function proposeTrade(w: World, a: ActorState, targetId: string, giveKey: string, getKey: string): WorldEvent[] {
  const b = actorById(w, targetId);
  guardOffer(w, a, b, 'un trueque');
  if (!isItemKey(giveKey) || !isItemKey(getKey)) throw new IntentError('Ese objeto no existe');
  if (giveKey === getKey) throw new IntentError('Pide algo distinto de lo que das');
  if (!countOf(a.inv, giveKey)) throw new IntentError('No llevas lo que ofreces');
  if (distance(w, a, b) > 3) throw new IntentError('Para un trueque tenéis que estar a 3 casillas o menos');
  if (a.enc != null || b.enc != null) throw new IntentError('En pleno combate no se negocia');
  const offer: Offer = { id: w.offerSeq++, from: a.id, to: b.id, kind: 'trueque', at: w.t, expiresAt: w.t + OFFER_MS, give: giveKey, get: getKey };
  w.offers.push(offer);
  noteMet(w, a);
  noteMet(w, b);
  if (a.kind === 'bot') want(w, a, 'propuesta', b.id, 1);
  return [{ type: 'oferta', offer: { ...offer } }];
}

/** Intercambio atómico (GDD §10): o cambian los dos objetos de mano, o no cambia nada. */
function doTrade(w: World, from: ActorState, to: ActorState, giveKey: ItemKey, getKey: ItemKey): WorldEvent[] {
  if (!countOf(from.inv, giveKey)) throw new IntentError(`${from.name} ya no lleva ${ITEMS[giveKey].name.toLowerCase()}`);
  if (!countOf(to.inv, getKey)) throw new IntentError(`No llevas ${ITEMS[getKey].name.toLowerCase()}`);
  if (distance(w, from, to) > 3.5) throw new IntentError('Os habéis alejado demasiado');
  const fs = from.inv.find((x) => x.k === giveKey)!;
  const ts = to.inv.find((x) => x.k === getKey)!;
  const fu = fs.u;
  const tu = ts.u;
  const fromAfter = from.inv.map((x) => ({ ...x }));
  const toAfter = to.inv.map((x) => ({ ...x }));
  removeItem(fromAfter, giveKey, 1);
  removeItem(toAfter, getKey, 1);
  if (roomFor(fromAfter, getKey, maxKgOf(from)) < 1 || roomFor(toAfter, giveKey, maxKgOf(to)) < 1) throw new IntentError('A alguno no le cabe lo que recibe');
  addItem(fromAfter, getKey, 1, maxKgOf(from), tu);
  addItem(toAfter, giveKey, 1, maxKgOf(to), fu);
  from.inv = fromAfter;
  to.inv = toAfter;
  for (const x of [from, to]) {
    if (x.eq.w && !countOf(x.inv, x.eq.w)) x.eq.w = null;
    if (x.eq.a && !countOf(x.inv, x.eq.a)) x.eq.a = null;
    changeRep(x, REPUTATION.trade);
  }
  logRelation(w, 'trueque', from.id, to.id, { item: `${ITEMS[giveKey].name.toLowerCase()} por ${ITEMS[getKey].name.toLowerCase()}` });
  const ev: WorldEvent[] = [];
  noteFor(ev, from, `Trueque hecho: das ${ITEMS[giveKey].name.toLowerCase()} y recibes ${ITEMS[getKey].name.toLowerCase()}.`);
  noteFor(ev, to, `Trueque hecho: das ${ITEMS[getKey].name.toLowerCase()} y recibes ${ITEMS[giveKey].name.toLowerCase()}.`);
  return ev;
}

/** Compartir información: regiones descubiertas y trampas conocidas. Sube la reputación (cada 2 min como mucho). */
export function shareInfo(w: World, a: ActorState, targetId: string): WorldEvent[] {
  const b = actorById(w, targetId);
  if (!b || !b.alive || b.id === a.id) throw new IntentError('No puedes contárselo a esa persona');
  if (!areAllies(w, a.id, b.id) && (!seesOther(w, a, b) || distance(w, a, b) > 3)) throw new IntentError('Tiene que ser tu aliado o estar a 3 casillas o menos');
  const before = b.explored;
  b.explored |= a.explored;
  let traps = 0;
  for (const p of w.props) {
    if ((p.kind !== 'trampa' && p.kind !== 'mina') || !(p.owner === a.id || p.known?.includes(a.id)) || p.known?.includes(b.id) || p.owner === b.id) continue;
    (p.known ??= []).push(b.id);
    traps++;
  }
  let regions = 0;
  for (let x = (b.explored & ~before) >>> 0; x; x &= x - 1) regions++;
  if (w.t - (a.sharedAt ?? -Infinity) >= 120_000) {
    a.sharedAt = w.t;
    changeRep(a, REPUTATION.share);
  }
  logRelation(w, 'informacion', a.id, b.id);
  const ev: WorldEvent[] = [];
  const what = [regions ? `${regions} ${regions === 1 ? 'región' : 'regiones'}` : '', traps ? `${traps} ${traps === 1 ? 'trampa' : 'trampas'}` : ''].filter(Boolean).join(' y ');
  noteFor(ev, a, `Le cuentas a ${b.name} lo que sabes${what ? ` (${what})` : ''}.`);
  noteFor(ev, b, `${a.name} te cuenta lo que sabe${what ? `: descubres ${what}` : ', aunque no te dice nada nuevo'}.`);
  return ev;
}

// ------------------------------------------------------------------ robar y liberar (GDD §6)
export function startSteal(w: World, a: ActorState, targetId: string): WorldEvent[] {
  const b = actorById(w, targetId);
  if (!b || !b.alive || b.id === a.id) throw new IntentError('No puedes robarle a esa persona');
  if (a.enc != null || b.enc != null) throw new IntentError('En pleno combate no se roba');
  if (distance(w, a, b) > ARENA.stealReach) throw new IntentError('Tienes que estar pegado a su lado');
  if (a.energy < ACTION_ENERGY.robar) throw new IntentError('Estás agotado: descansa un poco');
  a.energy -= ACTION_ENERGY.robar;
  a.busy = { kind: 'robar', from: w.t, until: w.t + ACTION_TIMES.robar, target: b.id };
  a.stance = 'normal';
  return [];
}

/** Sigilo contra Instinto: si sale bien, se lleva algo que no tenga equipado; si no, el otro se le echa encima. */
export function finishSteal(w: World, a: ActorState, targetId: string | undefined, ev: WorldEvent[]): WorldEvent[] {
  const b = targetId ? actorById(w, targetId) : undefined;
  if (!b?.alive || distance(w, a, b) > ARENA.stealReach + 0.4 || b.enc != null) {
    noteFor(ev, a, 'Se ha alejado: no hay robo.');
    return [];
  }
  const sees = seenBy(w, b).has(a.id);
  const chance = Math.max(0.1, Math.min(0.9, 0.5 + 0.06 * (statsOf(a).stealthPower - statsOf(b).detectionPower) + (b.stance === 'descansar' ? 0.25 : 0) + (b.busy ? 0.15 : 0) - (b.stance === 'vigilar' ? 0.3 : 0) + (sees ? 0 : 0.15)));
  const ally = areAllies(w, a.id, b.id);
  if (w.rng.chance(chance)) {
    const pool = b.inv.filter((s) => s.k !== b.eq.w && s.k !== b.eq.a);
    if (!pool.length) {
      noteFor(ev, a, `${b.name} no lleva nada que puedas quitarle.`);
      return [];
    }
    const s = pool[w.rng.int(0, pool.length - 1)];
    const k = s.k;
    const u = s.u;
    removeItem(b.inv, k, 1);
    const got = addItem(a.inv, k, 1, maxKgOf(a), u);
    if (!got) {
      addItem(b.inv, k, 1, maxKgOf(b), u);
      noteFor(ev, a, 'No te cabe lo que ibas a robar.');
      return [];
    }
    logRelation(w, 'robo', a.id, b.id, { item: ITEMS[k].name.toLowerCase() });
    noteFor(ev, a, `Le robas ${ITEMS[k].name.toLowerCase()} a ${b.name}${sees ? '… y te ha visto' : ' sin que se dé cuenta'}.`);
    noteFor(ev, b, sees ? `¡${a.name} te ha robado ${ITEMS[k].name.toLowerCase()}!` : `Te falta ${ITEMS[k].name.toLowerCase()}: alguien te ha robado.`);
    if (ally) betrayBySteal(w, a, b, ev);
    return [];
  }
  noteFor(ev, a, `${b.name} te pilla con la mano en su mochila.`);
  noteFor(ev, b, `¡${a.name} intenta robarte! Te lanzas sobre él.`);
  if (ally) betrayBySteal(w, a, b, ev);
  interrupt(b);
  return forceEncounter(w, b, a);
}

function betrayBySteal(w: World, a: ActorState, b: ActorState, ev: WorldEvent[]): void {
  const since = allianceOf(w, a)?.since;
  ev.push(...leaveAlliance(w, a, 'traiciona'));
  changeRep(a, REPUTATION.betray);
  w.betrayals.push({ by: a.id, victim: b.id, t: w.t, ms: since === undefined ? 0 : w.t - since });
  b.venganza = a.id;
  logRelation(w, 'traicion', a.id, b.id, { pub: true });
  ev.push({ type: 'traicion', by: a.id, victim: b.id, ...cellOf(w, a) });
  gainFavor(w, a, 'traicion', ev);
  onObjective(w, a, 'traidor', ev);
}

export function startFree(w: World, a: ActorState, targetId: string): WorldEvent[] {
  const b = actorById(w, targetId);
  if (!b || !b.alive || b.id === a.id) throw new IntentError('No puedes liberar a esa persona');
  if (!((b.fx.atrapado ?? 0) > w.t)) throw new IntentError('No está atrapado');
  if (a.enc != null) throw new IntentError('Estás en pleno combate');
  if (distance(w, a, b) > 1.6) throw new IntentError('Ponte a su lado');
  a.busy = { kind: 'liberar', from: w.t, until: w.t + ACTION_TIMES.liberar, target: b.id };
  a.stance = 'normal';
  return [];
}

export function finishFree(w: World, a: ActorState, targetId: string | undefined, ev: WorldEvent[]): void {
  const b = targetId ? actorById(w, targetId) : undefined;
  if (!b?.alive || !((b.fx.atrapado ?? 0) > w.t) || distance(w, a, b) > 2) return;
  delete b.fx.atrapado;
  logRelation(w, 'rescate', a.id, b.id);
  noteFor(ev, a, `Liberas a ${b.name}.`);
  noteFor(ev, b, `${a.name} te libera.`);
  gainFavor(w, a, 'rescate', ev);
  if (areAllies(w, a.id, b.id)) changeRep(a, 2);
}

/** Historial que conoce quien mira: lo público, lo suyo y lo de su alianza (los caídos y quien mira, todo). */
export function relationsFor(w: World, a: ActorState | undefined, all: boolean): RelationDTO[] {
  const team = new Set(a ? [a.id, ...alliesOf(w, a)] : []);
  const out: RelationDTO[] = [];
  for (let i = w.relations.length - 1; i >= 0 && out.length < 24; i--) {
    const r = w.relations[i];
    if (all || r.pub || team.has(r.a) || team.has(r.b)) out.push({ ...r });
  }
  return out.reverse();
}
