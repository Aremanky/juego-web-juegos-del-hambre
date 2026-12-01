/**
 * «Solo puede quedar uno» (0.9.3, auditoría de diversión): si todos los que quedan son de la misma alianza, los
 * Arquitectos lo anuncian y al minuto la disuelven. Mientras corre el reloj se puede traicionar (golpe por sorpresa);
 * después, todos contra todos. Desde el aviso ya no hay alianzas ni pactos nuevos, y nunca puede aliarse todo el que
 * queda en pie: la victoria no se reparte (salvo la de distrito, si la sala la tiene).
 */
import { noteAllianceEnd } from './stats.js';
import { IntentError, type World, type WorldEvent } from './world.js';

export const FINALE_MS = 60_000;

export interface Finale {
  at: number;
  allianceId: number;
  done?: boolean;
}

/** Tras una caída: ¿quedan solo los de una alianza? */
export function finaleCheck(w: World): WorldEvent[] {
  if (w.finale || w.phase !== 'en_curso') return [];
  const alive = w.actors.filter((a) => a.alive);
  if (alive.length < 2) return [];
  const al = w.alliances.find((x) => alive.every((a) => x.members.includes(a.id)));
  if (!al) return [];
  w.finale = { at: w.t + FINALE_MS, allianceId: al.id };
  return [{ type: 'final', phase: 'aviso', members: [...al.members], at: w.finale.at }];
}

/** Cada segundo: al cumplirse el plazo, la alianza (si sigue) se disuelve y caen los pactos y las propuestas. */
export function finaleStep(w: World): WorldEvent[] {
  const f = w.finale;
  if (!f || f.done || w.t < f.at) return [];
  f.done = true;
  w.pacts = [];
  w.offers = [];
  const al = w.alliances.find((x) => x.id === f.allianceId);
  if (!al) return [];
  noteAllianceEnd(w, al);
  w.alliances = w.alliances.filter((x) => x !== al);
  return [{ type: 'final', phase: 'disuelta', members: [...al.members], at: w.t }];
}

/** Antes de proponer o aceptar una alianza o un pacto. `members`: cómo quedaría la alianza si se acepta. */
export function finaleGuard(w: World, what: 'alianza' | 'pacto', members: string[] = []): void {
  if (w.finale) throw new IntentError(what === 'alianza' ? 'Solo puede quedar uno: ya no hay alianzas' : 'Solo puede quedar uno: ya no hay pactos');
  const alive = w.actors.filter((a) => a.alive);
  if (what === 'alianza' && alive.length >= 2 && alive.every((a) => members.includes(a.id)))
    throw new IntentError('Solo puede quedar uno: no os podéis aliar todos los que quedáis');
}
