/**
 * Historial de relaciones entre partidas (GDD §10 y §14): con quién has jugado, con quién te has aliado y
 * quién te ha traicionado o eliminado, sumado partida a partida a partir de sus resúmenes. Los bots se
 * agrupan en una sola línea: se generan en cada sala y no son siempre los mismos.
 */
import type { CareerRelationDTO, MatchSummaryDTO } from '../schemas/results.js';

export type SummaryForHistory = Pick<MatchSummaryDTO, 'participants' | 'pairs'> & { endedAt: string };

export function relationsFrom(userId: string, items: SummaryForHistory[], limit = 30): CareerRelationDTO[] {
  const out = new Map<string, CareerRelationDTO>();
  for (const s of items) {
    const me = s.participants.find((p) => p.userId === userId);
    if (!me) continue;
    const seen = new Set<string>();
    for (const o of s.participants) {
      if (o.id === me.id || (o.userId && o.userId === userId)) continue;
      const key = o.kind === 'human' && o.userId ? o.userId : 'bots';
      let r = out.get(key);
      if (!r) out.set(key, (r = { userId: key === 'bots' ? null : key, name: key === 'bots' ? 'Bots' : o.name, matches: 0, allied: 0, youBetrayed: 0, betrayedYou: 0, youKilled: 0, killedYou: 0, pacts: 0, lastAt: s.endedAt }));
      if (!seen.has(key)) {
        seen.add(key);
        r.matches++;
      }
      if (s.endedAt >= r.lastAt) {
        r.lastAt = s.endedAt;
        if (key !== 'bots') r.name = o.name;
      }
      let allied = false;
      for (const p of s.pairs) {
        const mine = p.a === me.id && p.b === o.id;
        const theirs = p.a === o.id && p.b === me.id;
        if (!mine && !theirs) continue;
        if (p.allied) allied = true;
        r.pacts += p.pacts ?? 0;
        if (mine) {
          r.youBetrayed += p.betrayed ?? 0;
          r.youKilled += p.killed ?? 0;
        } else {
          r.betrayedYou += p.betrayed ?? 0;
          r.killedYou += p.killed ?? 0;
        }
      }
      if (allied) r.allied++;
    }
  }
  const all = [...out.values()];
  const people = all.filter((r) => r.userId).sort((x, y) => y.matches - x.matches || (y.lastAt > x.lastAt ? 1 : y.lastAt < x.lastAt ? -1 : 0));
  return [...people.slice(0, limit), ...all.filter((r) => !r.userId)];
}
