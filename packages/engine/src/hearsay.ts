/**
 * Información parcial (GDD §7.4, 0.9.3): lo que se sabe de quien no se ve. Se ve a los aliados y a quien anda cerca
 * (`partialRadius`, sin importar el terreno: se oye, se intuye); de los demás llegan **rumores** de la Audiencia (cada
 * 2 min, de quien hace más que no lo era, con el sector y una marca con su nombre) y **rastros** de ruido sin nombre
 * (una pelea, una explosión, alguien rebuscando en un lugar o cayendo en una trampa). Los dos crean pequeños clímax:
 * dan un sitio al que ir. Nada de esto toca el azar del mundo: la partida es la misma con la misma semilla.
 */
import { PARTIAL, sectorCenter, sectorOf, type VisibilityMode } from '@ceniza/shared';
import { eventFog } from './director.js';
import { alliesOf } from './social.js';
import { noteFor } from './survival.js';
import { isHidden, positionAt, type ActorState, type World, type WorldEvent } from './world.js';

/** El modo que vale ahora: la niebla espesa y el eclipse lo convierten todo en niebla de guerra. */
export function visibilityMode(w: World): VisibilityMode {
  return eventFog(w) ? 'niebla' : (w.rules.visibility ?? 'visible');
}

/** Hasta dónde se nota a alguien con información parcial (de día y de noche). */
export const partialRadius = (w: World): number => (w.night ? PARTIAL.nightRadius : PARTIAL.dayRadius);

/** Un número de 0 a 1 que sale de unos enteros (para mover un ruido sin usar el azar del mundo). */
function hash01(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) h = Math.imul(h ^ (v | 0), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}

/** Un ruido en (x, y): una marca sin nombre unas casillas más allá, que dura 20 s. Solo con información parcial. */
export function noise(w: World, x: number, y: number): void {
  if (w.rules.visibility !== 'parcial' || w.phase !== 'en_curso') return;
  // Varios ruidos seguidos en el mismo sitio son uno.
  if (w.marks.some((m) => m.kind === 'ruido' && m.until - PARTIAL.noiseMs > w.t - 5_000 && Math.hypot(m.x - x, m.y - y) < 4)) return;
  const ang = hash01(w.tick, Math.round(x), Math.round(y)) * Math.PI * 2;
  const d = 1 + hash01(Math.round(y), w.tick, 7) * 1.5;
  const size = w.map.size;
  w.marks.push({ kind: 'ruido', x: Math.max(0, Math.min(size - 1, Math.round(x + Math.cos(ang) * d))), y: Math.max(0, Math.min(size - 1, Math.round(y + Math.sin(ang) * d))), at: w.t, until: w.t + PARTIAL.noiseMs });
}

/** Rumores de la Audiencia (cada segundo; solo con información parcial). */
export function rumorStep(w: World, ev: WorldEvent[]): void {
  if (w.rules.visibility !== 'parcial') return;
  const startAt = w.rules.presentationMs + w.rules.countdownMs;
  const r = (w.rumor ??= { nextAt: startAt + PARTIAL.rumorFirstMs, last: {} });
  if (w.t < r.nextAt) return;
  r.nextAt = w.t + PARTIAL.rumorEveryMs;
  // De quien hace más que no se habla (y no está escondido: esconderse sigue sirviendo).
  let pick: { id: string; at: number; p: { x: number; y: number } } | null = null;
  for (const a of w.actors) {
    if (!a.alive) continue;
    const p = positionAt(a, w.t);
    if (isHidden(w, a, p)) continue;
    const at = r.last[a.id] ?? -1;
    if (!pick || at < pick.at) pick = { id: a.id, at, p };
  }
  if (!pick) return;
  r.last[pick.id] = w.t;
  const c = sectorCenter(w.map.size, pick.p.x, pick.p.y);
  w.marks = w.marks.filter((m) => !(m.kind === 'posicion' && m.actorId === pick.id && m.eventId === undefined));
  w.marks.push({ kind: 'posicion', x: c.x, y: c.y, at: w.t, actorId: pick.id, until: w.t + PARTIAL.rumorMs });
  ev.push({ type: 'rumor', actorId: pick.id, sector: sectorOf(w.map.size, pick.p.x, pick.p.y), x: c.x, y: c.y });
}

const COMPASS = ['este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste', 'norte', 'noreste'] as const;
/** Hacia dónde queda (x, y) desde (fx, fy), en palabras (el norte, arriba en el mapa). */
export function compass(fx: number, fy: number, x: number, y: number): string {
  const k = Math.round(Math.atan2(y - fy, x - fx) / (Math.PI / 4));
  return COMPASS[(k + 8) % 8];
}

/**
 * Explorar da información (0.9.3): al llegar por primera vez a un lugar con nombre, desde allí se ve algo que cambia
 * las decisiones. Por orden: las trampas y minas ajenas de alrededor (quedan descubiertas), alguien a lo lejos (hacia
 * dónde y a cuánto; un bot lo apunta en su memoria) o un lugar con botín sin tocar cerca. Una nota para él solo.
 */
export function scoutIntel(w: World, a: ActorState, region: number, ev: WorldEvent[]): void {
  const startAt = w.rules.presentationMs + w.rules.countdownMs;
  const poi = w.map.pois.find((p) => p.id === region);
  if (!poi || poi.kind === 'obelisco' || w.t - startAt < 30_000) return;
  const team = new Set([a.id, ...alliesOf(w, a)]);
  let n = 0;
  for (const p of w.props) {
    if ((p.kind !== 'trampa' && p.kind !== 'mina') || (p.owner && team.has(p.owner)) || p.known?.includes(a.id)) continue;
    if (Math.hypot(p.x - poi.x, p.y - poi.y) > 12) continue;
    (p.known ??= []).push(a.id);
    n++;
  }
  if (n) {
    noteFor(ev, a, n === 1 ? `Desde ${poi.name} ves una trampa escondida cerca: ya la tienes en el mapa.` : `Desde ${poi.name} ves ${n} trampas escondidas cerca: ya las tienes en el mapa.`);
    return;
  }
  let who: { o: ActorState; d: number; q: { x: number; y: number } } | null = null;
  for (const o of w.actors) {
    if (!o.alive || team.has(o.id)) continue;
    const q = positionAt(o, w.t);
    if (isHidden(w, o, q)) continue;
    const d = Math.hypot(q.x - poi.x, q.y - poi.y);
    if (d > 4 && d <= 25 && (!who || d < who.d)) who = { o, d, q };
  }
  if (who) {
    noteFor(ev, a, `Desde ${poi.name} ves a ${who.o.name} a lo lejos, hacia el ${compass(poi.x, poi.y, who.q.x, who.q.y)} (unas ${Math.round(who.d)} casillas).`);
    if (a.mind) a.mind.seen[who.o.id] = { x: who.q.x, y: who.q.y, t: w.t };
    return;
  }
  let loot: { x: number; y: number; d: number } | null = null;
  for (const p of w.map.pois) {
    if (p.id === poi.id || p.kind === 'obelisco' || (w.poiStock[p.id] ?? 0) <= 0) continue;
    const d = Math.hypot(p.x - poi.x, p.y - poi.y);
    if (d <= 30 && (!loot || d < loot.d)) loot = { x: p.x, y: p.y, d };
  }
  if (loot) noteFor(ev, a, `Desde ${poi.name} se ve otro lugar sin rebuscar hacia el ${compass(poi.x, poi.y, loot.x, loot.y)} (unas ${Math.round(loot.d)} casillas).`);
}
