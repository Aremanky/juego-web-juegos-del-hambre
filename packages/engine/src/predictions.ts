/**
 * Pronósticos de los que miran (0.9.3, auditoría de diversión): quien ya ha caído (o solo mira) sigue jugando a otra
 * cosa: adivinar quién ganará y quién cae el siguiente. No toca la partida (los vivos no los ven); los aciertos salen
 * en los resultados. El ganador se puede cambiar mientras queden más de tres; «el siguiente» se resuelve en la
 * próxima caída y luego se puede volver a pronosticar.
 */
import { IntentError, actorById, actorOfUser, type World, type WorldEvent } from './world.js';

export type PredictionKind = 'ganador' | 'siguiente';

export interface Prediction {
  userId: string;
  name: string;
  kind: PredictionKind;
  target: string;
  at: number;
  /** Resuelto: acertó o no. */
  hit?: boolean;
}

export interface PredictionState {
  ganador: string | null;
  siguiente: string | null;
  hits: number;
  tries: number;
}

const alive = (w: World) => w.actors.filter((a) => a.alive).length;

export function predict(w: World, userId: string, name: string, kind: PredictionKind, target: string): WorldEvent[] {
  if (w.phase !== 'en_curso') throw new IntentError('Solo se pronostica durante la partida');
  if (actorOfUser(w, userId)?.alive) throw new IntentError('Los pronósticos son para los que miran: tú sigues en la arena');
  const t = actorById(w, target);
  if (!t || !t.alive) throw new IntentError('Pronostica sobre alguien que siga vivo');
  const list = (w.predictions ??= []);
  if (kind === 'ganador' && alive(w) <= 3 && list.some((p) => p.userId === userId && p.kind === 'ganador')) throw new IntentError('Ya no se puede cambiar: quedan tres o menos');
  w.predictions = list.filter((p) => !(p.userId === userId && p.kind === kind && p.hit === undefined));
  w.predictions.push({ userId, name, kind, target, at: w.t });
  return [{ type: 'pronostico', userId, name, kind, target }];
}

/** En cada caída: se resuelven los «quién cae el siguiente» pendientes. */
export function resolveNext(w: World, eliminatedId: string): WorldEvent[] {
  const ev: WorldEvent[] = [];
  for (const p of w.predictions ?? []) {
    if (p.kind !== 'siguiente' || p.hit !== undefined) continue;
    p.hit = p.target === eliminatedId;
    ev.push({ type: 'pronostico', userId: p.userId, name: p.name, kind: p.kind, target: p.target, result: p.hit ? 'acierto' : 'fallo' });
  }
  return ev;
}

/** Al terminar: el ganador. */
export function resolveWinner(w: World): WorldEvent[] {
  const ev: WorldEvent[] = [];
  for (const p of w.predictions ?? []) {
    if (p.kind !== 'ganador' || p.hit !== undefined) continue;
    p.hit = p.target === w.winnerId || p.target === w.coWinnerId;
    ev.push({ type: 'pronostico', userId: p.userId, name: p.name, kind: p.kind, target: p.target, result: p.hit ? 'acierto' : 'fallo' });
  }
  return ev;
}

/** Lo que lleva un usuario (para su panel y al reconectar). */
export function predictionState(w: World, userId: string): PredictionState {
  const mine = (w.predictions ?? []).filter((p) => p.userId === userId);
  const pending = (k: PredictionKind) => mine.find((p) => p.kind === k && p.hit === undefined)?.target ?? null;
  const done = mine.filter((p) => p.hit !== undefined);
  return { ganador: pending('ganador'), siguiente: pending('siguiente'), hits: done.filter((p) => p.hit).length, tries: done.length };
}

/** Para los resultados: aciertos de cada uno y si acertó el ganador. */
export function predictionsSummary(w: World): { userId: string; name: string; hits: number; tries: number; winner: string | null; winnerHit: boolean }[] {
  const users = [...new Set((w.predictions ?? []).map((p) => p.userId))];
  return users.map((u) => {
    const mine = (w.predictions ?? []).filter((p) => p.userId === u);
    const done = mine.filter((p) => p.hit !== undefined);
    const win = mine.filter((p) => p.kind === 'ganador').at(-1);
    return { userId: u, name: mine.at(-1)!.name, hits: done.filter((p) => p.hit).length, tries: done.length, winner: win?.target ?? null, winnerHit: !!win?.hit };
  });
}
