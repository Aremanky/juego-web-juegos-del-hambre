/**
 * Estadísticas de cada participante y momentos de la partida (GDD §14). Las lleva el motor mientras se juega
 * para que la pantalla final no dependa de reconstruir nada: el daño, los combates, lo encontrado y
 * fabricado, las alianzas y la distancia. Las partidas guardadas antes de la 0.9 empiezan en cero.
 */
import type { Alliance } from './social.js';
import type { ActorState, World } from './world.js';

export interface ActorStats {
  dealt: number;
  taken: number;
  fights: number;
  found: number;
  crafted: number;
  /** Alianzas en las que ha entrado (al formarla o al unirse). */
  allied: number;
  /** Casillas recorridas. */
  dist: number;
  escapes: number;
  /** Ha abandonado o traicionado a una alianza alguna vez. */
  left?: boolean;
  /** Última posición medida, para la distancia. */
  px?: number;
  py?: number;
}

export interface MatchMoments {
  /** La primera baja con autor. */
  firstBlood: { by: string; victim: string; t: number } | null;
  /** La huida de un combate con menos vida (fracción de la máxima). */
  escape: { actorId: string; from: string; hp: number; t: number } | null;
  /** La alianza más larga de las ya deshechas (las vivas se miden al resumir). */
  alliance: { members: string[]; from: number; to: number } | null;
}

/** Un salto de más de 3 casillas en un tick no es andar: es un evento que te mueve. */
const MAX_STEP = 3;

export function statsFor(a: ActorState): ActorStats {
  return (a.st ??= { dealt: 0, taken: 0, fights: 0, found: 0, crafted: 0, allied: 0, dist: 0, escapes: 0 });
}

export function momentsOf(w: World): MatchMoments {
  return (w.moments ??= { firstBlood: null, escape: null, alliance: null });
}

/** Daño recibido por `to` y, si lo hace alguien (no la arena ni uno mismo), daño hecho por `by`. */
export function addDamage(by: ActorState | null | undefined, to: ActorState, amount: number): void {
  if (!(amount > 0)) return;
  statsFor(to).taken += amount;
  if (by && by !== to) statsFor(by).dealt += amount;
}

export function addFound(a: ActorState, n: number): void {
  if (n > 0) statsFor(a).found += n;
}

export function trackMove(a: ActorState, x: number, y: number): void {
  const s = statsFor(a);
  if (s.px !== undefined && s.py !== undefined) {
    const d = Math.hypot(x - s.px, y - s.py);
    if (d <= MAX_STEP) s.dist += d;
  }
  s.px = x;
  s.py = y;
}

export function noteFirstBlood(w: World, by: string, victim: string): void {
  const m = momentsOf(w);
  if (!m.firstBlood) m.firstBlood = { by, victim, t: w.t };
}

export function noteEscape(w: World, runner: ActorState, from: ActorState, hpFrac: number): void {
  statsFor(runner).escapes++;
  const m = momentsOf(w);
  if (!m.escape || hpFrac < m.escape.hp) m.escape = { actorId: runner.id, from: from.id, hp: hpFrac, t: w.t };
}

/** Se deshace una alianza: ¿ha sido la más larga hasta ahora? */
export function noteAllianceEnd(w: World, al: Alliance): void {
  const m = momentsOf(w);
  const members = al.ever ?? al.members;
  if (members.length < 2) return;
  if (!m.alliance || w.t - al.since > m.alliance.to - m.alliance.from) m.alliance = { members: [...members], from: al.since, to: w.t };
}
