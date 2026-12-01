/**
 * Gesto de burla (GDD §5.9, 0.9.1). Es un gesto social: lo ven quienes te ven (en tu figura y en su registro) y
 * no cambia nada del juego. Te para un momento si ibas andando, no se puede hacer escondido (te delataría) y se
 * puede dirigir a alguien a quien ves. Los bots provocadores se burlan a veces de quien huye de ellos o cae.
 */
import { PERSONALITIES, TAUNT_COOLDOWN_MS, hashString } from '@ceniza/shared';
import { cellOf } from './survival.js';
import { IntentError, actorById, isHidden, seenBy, type ActorState, type World, type WorldEvent } from './world.js';

export function taunt(w: World, a: ActorState, targetId: string | null): WorldEvent[] {
  if (a.stance === 'esconder' || isHidden(w, a)) throw new IntentError('Escondido no puedes burlarte: te delatarías');
  if (a.tauntAt !== undefined && w.t - a.tauntAt < TAUNT_COOLDOWN_MS) throw new IntentError('Espera un poco para volver a burlarte');
  let to: ActorState | null = null;
  if (targetId) {
    to = actorById(w, targetId) ?? null;
    if (!to || to.id === a.id || !to.alive) throw new IntentError('No está en la arena');
    if (!seenBy(w, a).has(to.id)) throw new IntentError(`No ves a ${to.name}`);
  }
  // Te paras donde estás para hacer el gesto.
  if (a.route) {
    const c = cellOf(w, a);
    a.x = c.x;
    a.y = c.y;
    a.route = null;
  }
  a.pursuit = null;
  a.tauntAt = w.t;
  return [{ type: 'burla', actorId: a.id, to: to?.id ?? null }];
}

/** Ganas de burlarse según el carácter: los agresivos y los manipuladores, más; los pacíficos, nada. */
const TAUNT_CHANCE: Partial<Record<string, number>> = { agresivo: 0.55, manipulador: 0.45, traicionero: 0.4, impredecible: 0.35, estratega: 0.12, desconfiado: 0.1, explorador: 0.06 };

/**
 * Un bot que gana un combate (su rival huye o cae) puede burlarse de él. Con su propia tirada por hash, como sus
 * frases: no toca el azar del mundo y la partida sigue siendo la misma.
 */
export function afterFightTaunt(w: World, winnerId: string | null, loserId: string | null, result: 'cae' | 'huye' | 'tregua' | 'tablas'): WorldEvent[] {
  if (!winnerId || !loserId || (result !== 'huye' && result !== 'cae')) return [];
  const a = actorById(w, winnerId);
  if (!a || a.kind !== 'bot' || !a.bot || !a.alive || a.control !== 'piloto') return [];
  const chance = TAUNT_CHANCE[a.bot.personality] ?? 0;
  if (!chance || !PERSONALITIES[a.bot.personality]) return [];
  const roll = (hashString(`${w.seed}:${a.id}:${w.tick}:burla`) >>> 0) / 4_294_967_296;
  if (roll >= chance) return [];
  const loser = actorById(w, loserId);
  try {
    return taunt(w, a, loser?.alive && seenBy(w, a).has(loser.id) ? loser.id : null);
  } catch {
    return [];
  }
}
