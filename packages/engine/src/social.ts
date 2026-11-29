/**
 * Alianzas, ofertas y reputación (GDD §10). Las alianzas son secretas para los demás (solo un evento de la
 * fase 9 las revelará); la reputación es pública y las traiciones se anuncian a todos, así que los bots las
 * recuerdan. Un humano responde a las ofertas desde su aviso; si no está al mando, responde su estrategia.
 */
import { MAX_ALLIANCE, OFFER_MS, PERSONALITIES, REPUTATION } from '@ceniza/shared';
import { want } from './speech.js';
import { noteFor } from './survival.js';
import { IntentError, actorById, positionAt, seenBy, type ActorState, type World, type WorldEvent } from './world.js';
import { personalityOf } from './ai.js';

export interface Alliance {
  id: number;
  members: string[];
  since: number;
}

export interface Offer {
  id: number;
  from: string;
  to: string;
  kind: 'alianza';
  at: number;
  expiresAt: number;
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
  if (w.offers.some((o) => o.from === a.id)) throw new IntentError('Ya tienes una propuesta pendiente');
  if (w.offers.some((o) => o.from === b.id && o.to === a.id)) throw new IntentError(`${b.name} ya te ha propuesto una alianza: respóndele`);
  const offer: Offer = { id: w.offerSeq++, from: a.id, to: b.id, kind: 'alianza', at: w.t, expiresAt: w.t + OFFER_MS };
  w.offers.push(offer);
  if (a.kind === 'bot') want(w, a, 'propuesta', b.id, 1);
  return [{ type: 'oferta', offer: { ...offer } }];
}

export function respondOffer(w: World, a: ActorState, offerId: number, yes: boolean): WorldEvent[] {
  const offer = w.offers.find((o) => o.id === offerId && o.to === a.id);
  if (!offer) throw new IntentError('Esa propuesta ya no está en pie');
  w.offers = w.offers.filter((o) => o !== offer);
  const from = actorById(w, offer.from);
  if (!from?.alive) throw new IntentError('Ya no está en la arena');
  const ev: WorldEvent[] = [{ type: 'respuesta', from: offer.from, to: a.id, yes }];
  if (a.kind === 'bot') want(w, a, yes ? 'acepta' : 'rechaza', from.id, 1);
  if (!yes) return ev;
  if (allianceOf(w, a)) throw new IntentError('Ya estás en una alianza');
  let al = allianceOf(w, from);
  if (al && al.members.length >= (w.rules.allianceMax ?? MAX_ALLIANCE)) throw new IntentError('Su alianza ya está completa');
  if (al) {
    al.members.push(a.id);
    ev.push({ type: 'alianza', members: [...al.members], actorId: a.id, result: 'entra' });
  } else {
    al = { id: w.allianceSeq++, members: [from.id, a.id], since: w.t };
    w.alliances.push(al);
    ev.push({ type: 'alianza', members: [...al.members], actorId: a.id, result: 'formada' });
  }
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
  const ev: WorldEvent[] = [];
  if (al.members.length < 2) {
    w.alliances = w.alliances.filter((x) => x !== al);
    ev.push({ type: 'alianza', members: before, actorId: a.id, result: 'deshecha' });
  } else ev.push({ type: 'alianza', members: before, actorId: a.id, result: 'abandona' });
  return ev;
}

/** Limpia todo lo social de alguien que cae: su alianza y las propuestas con él. */
export function forgetActor(w: World, a: ActorState): WorldEvent[] {
  w.offers = w.offers.filter((o) => o.from !== a.id && o.to !== a.id);
  return leaveAlliance(w, a, 'cae');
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
    if (auto && w.t - o.at >= 1500) {
      try {
        ev.push(...respondOffer(w, to, o.id, acceptsOffer(w, to, from)));
      } catch (e) {
        if (!(e instanceof IntentError)) throw e;
      }
    }
  }
}

/** Distancia entre dos participantes ahora mismo. */
export function distance(w: World, a: ActorState, b: ActorState): number {
  const p = positionAt(a, w.t);
  const q = positionAt(b, w.t);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

