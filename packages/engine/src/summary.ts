/**
 * Resumen de una partida terminada (GDD §14): clasificación con estadísticas, momentos destacados y
 * cronología. Es una función pura del mundo y del registro de eventos que guarda el servidor, así que da lo
 * mismo calcularlo al terminar que después de un reinicio. Al terminar ya no hay secretos: sale todo menos las
 * builds.
 */
import {
  EVENT_INFO,
  STAGE_LABEL,
  type HighlightDTO,
  type MatchSummaryDTO,
  type PairDTO,
  type ResultParticipantDTO,
  type TimelineEntryDTO,
} from '@ceniza/shared';
import { momentsOf, statsFor } from './stats.js';
import { actorById, type ActorState, type World, type WorldEvent } from './world.js';
import { predictionsSummary } from './predictions.js';

export interface LoggedEvent {
  /** Reloj de juego (`w.t`) cuando ocurrió. */
  t: number;
  e: WorldEvent;
}

export function startOf(w: World): number {
  return w.rules.presentationMs + w.rules.countdownMs;
}

function bits(n: number, max: number): number {
  let c = 0;
  for (let i = 0; i < max; i++) if (n & (1 << i)) c++;
  return c;
}

/** «A», «A y B», «A, B y C». */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

/** 75 000 → «1 min 15 s»; 3 600 000 → «1 h». */
export function spanText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  if (m) return r ? `${m} min ${r} s` : `${m} min`;
  return `${r} s`;
}

function participant(w: World, a: ActorState, end: number, regions: number): ResultParticipantDTO {
  const st = statsFor(a);
  const start = startOf(w);
  return {
    id: a.id,
    kind: a.kind,
    userId: a.userId,
    name: a.name,
    epithet: a.epithet,
    color: a.color,
    frame: a.frame,
    portrait: a.portrait,
    look: a.look ?? null,
    district: a.district,
    gender: a.gender,
    place: a.place,
    cause: a.alive ? null : a.cause,
    killerId: a.killerId ?? null,
    survivedMs: Math.max(0, (a.alive ? end : (a.eliminatedAt ?? end)) - start),
    stats: {
      kills: a.kills,
      dealt: Math.round(st.dealt),
      taken: Math.round(st.taken),
      fights: st.fights,
      found: st.found,
      crafted: st.crafted,
      alliances: st.allied,
      betrayals: w.betrayals.filter((b) => b.by === a.id).length,
      favor: Math.round(a.favor ?? 0),
      distance: Math.round(st.dist),
      regions: bits(a.explored ?? 0, regions),
      escapes: st.escapes,
    },
    objective: a.obj ? { key: a.obj.key, done: a.obj.done } : null,
    loyal: st.allied > 0 && !st.left,
    ...(a.kind === 'human' ? { metrics: { metMs: st.met === undefined ? null : Math.max(0, st.met - start), idleMs: st.idle ?? 0, searches: st.searches ?? 0, watchedMs: st.watched ?? 0 } } : {}),
  };
}

const CAUSE_TEXT: Record<string, (who: string, killer: string | null) => string> = {
  combate: (who, k) => (k ? `${k} elimina a ${who}` : `${who} cae en combate`),
  trampa: (who, k) => (k ? `${who} cae en una trampa de ${k}` : `${who} cae en una trampa`),
  explosivo: (who, k) => (k ? `Un explosivo de ${k} acaba con ${who}` : `${who} cae en una explosión`),
  sed: (who) => `${who} muere de sed`,
  hambre: (who) => `${who} muere de hambre`,
  heridas: (who) => `${who} sucumbe a sus heridas`,
  zona: (who) => `La zona alcanza a ${who}`,
  evento: (who) => `${who} cae ante la arena`,
  abandono: (who) => `${who} abandona los Juegos`,
  desconexion: (who) => `${who} queda fuera por desconexión`,
};

/**
 * Resumen completo. `log` es el registro de la partida en orden (lo que el servidor guarda en
 * `match_events`), y `w`, el mundo ya terminado.
 */
export function summarizeMatch(w: World, log: LoggedEvent[], opts: { matchId: string }): MatchSummaryDTO {
  const start = startOf(w);
  const finEv = log.find((x) => x.e.type === 'fin');
  const end = finEv?.t ?? w.t;
  const regions = w.map.pois.length;
  const name = (id: string | null | undefined) => (id ? (actorById(w, id)?.name ?? '—') : '—');
  const rel = (t: number) => Math.max(0, t - start);

  const participants = w.actors.map((a) => participant(w, a, end, regions)).sort((x, y) => (x.place ?? 99) - (y.place ?? 99) || y.survivedMs - x.survivedMs);

  // ---- momentos destacados
  const m = momentsOf(w);
  const highlights: HighlightDTO[] = [];
  const firstKill = log.find((x) => x.e.type === 'eliminado' && !!x.e.killerId);
  const fb = m.firstBlood ?? (firstKill && firstKill.e.type === 'eliminado' ? { by: firstKill.e.killerId!, victim: firstKill.e.actorId, t: firstKill.t } : null);
  if (fb) highlights.push({ key: 'primeraSangre', title: 'Primera sangre', text: `${name(fb.by)} elimina a ${name(fb.victim)} a los ${spanText(rel(fb.t))}.`, actors: [fb.by, fb.victim], t: rel(fb.t) });
  const betrayal = [...w.betrayals].sort((x, y) => (y.ms ?? 0) - (x.ms ?? 0) || x.t - y.t)[0];
  if (betrayal) {
    const ms = betrayal.ms ?? 0;
    highlights.push({ key: 'traicion', title: 'La mayor traición', text: ms >= 1000 ? `${name(betrayal.by)} traiciona a ${name(betrayal.victim)} tras ${spanText(ms)} de alianza.` : `${name(betrayal.by)} traiciona a ${name(betrayal.victim)}.`, actors: [betrayal.by, betrayal.victim], t: rel(betrayal.t), value: ms });
  }
  let longest = m.alliance;
  for (const al of w.alliances) {
    const members = al.ever ?? al.members;
    if (members.length >= 2 && (!longest || end - al.since > longest.to - longest.from)) longest = { members: [...members], from: al.since, to: end };
  }
  if (longest && longest.to - longest.from >= 1000) {
    const ms = longest.to - longest.from;
    highlights.push({ key: 'alianza', title: 'La alianza más larga', text: `${joinNames(longest.members.map(name))} aguantan juntos ${spanText(ms)}.`, actors: longest.members, t: rel(longest.from), value: ms });
  }
  if (m.escape) {
    const pct = Math.max(1, Math.round(m.escape.hp * 100));
    highlights.push({ key: 'huida', title: 'La huida más ajustada', text: `${name(m.escape.actorId)} escapa de ${name(m.escape.from)} con un ${pct} % de vida.`, actors: [m.escape.actorId, m.escape.from], t: rel(m.escape.t), value: pct });
  }
  const byDealt = [...participants].sort((x, y) => y.stats.dealt - x.stats.dealt)[0];
  if (byDealt && byDealt.stats.dealt > 0) highlights.push({ key: 'dano', title: 'Más daño', text: `${byDealt.name} hace ${byDealt.stats.dealt} de daño.`, actors: [byDealt.id], t: null, value: byDealt.stats.dealt });
  const byKills = [...participants].sort((x, y) => y.stats.kills - x.stats.kills || (x.place ?? 99) - (y.place ?? 99))[0];
  if (byKills && byKills.stats.kills >= 2) highlights.push({ key: 'bajas', title: 'Más bajas', text: `${byKills.name} acaba con ${byKills.stats.kills} participantes.`, actors: [byKills.id], t: null, value: byKills.stats.kills });

  // ---- cronología y parejas
  const timeline: TimelineEntryDTO[] = [];
  const pairs = new Map<string, PairDTO>();
  const pair = (a: string, b: string): PairDTO => {
    const k = `${a}|${b}`;
    let p = pairs.get(k);
    if (!p) pairs.set(k, (p = { a, b }));
    return p;
  };
  const sym = (a: string, b: string) => (a < b ? pair(a, b) : pair(b, a));
  const betrayedAt = new Set(log.filter((x) => x.e.type === 'traicion').map((x) => `${(x.e as { by: string }).by}@${x.t}`));
  let firstBloodSeen = false;
  // Dónde pasó cada cosa (las partidas de antes de la 0.9.1 no lo guardaban: esas entradas van sin sitio).
  const where = (e: { x?: number; y?: number }) => (e.x !== undefined && e.y !== undefined ? { x: e.x, y: e.y } : {});
  for (const { t, e } of log) {
    const at = rel(t);
    switch (e.type) {
      case 'fase':
        if (e.phase === 'en_curso') timeline.push({ t: at, kind: 'inicio', text: 'Empiezan los Juegos de la Ceniza.', actors: [], x: w.map.center.x, y: w.map.center.y });
        break;
      case 'etapa':
        timeline.push({ t: at, kind: 'etapa', text: `Etapa: ${STAGE_LABEL[e.stage]}.`, actors: [], stage: e.stage });
        break;
      case 'zona':
        if (e.phase === 'cierre') timeline.push({ t: at, kind: 'zona', text: e.stage >= e.stages ? 'Último cierre de la zona: ya no queda ningún sitio seguro.' : `La zona se cierra (${e.stage} de ${e.stages}).`, actors: [], ...where(e), ...(e.r !== undefined ? { r: e.r } : {}) });
        break;
      case 'evento': {
        const info = EVENT_INFO[e.key];
        if (e.phase === 'inicio') timeline.push({ t: at, kind: 'evento', text: `Los Arquitectos: ${info.name}.`, actors: e.who ?? [], ...where(e), ...(e.r !== undefined ? { r: e.r } : {}) });
        else if (e.phase === 'fin' && e.winnerId) timeline.push({ t: at, kind: 'evento', text: `${name(e.winnerId)} gana ${info.name.toLowerCase()}.`, actors: [e.winnerId] });
        break;
      }
      case 'eliminado': {
        const killer = e.killerId ?? null;
        const text = `${(CAUSE_TEXT[e.cause] ?? CAUSE_TEXT.evento)(name(e.actorId), killer ? name(killer) : null)} (puesto ${e.place}).`;
        const first = !!killer && !firstBloodSeen;
        if (first) firstBloodSeen = true;
        timeline.push({ t: at, kind: first ? 'primeraSangre' : 'eliminado', text: first ? `Primera sangre: ${text}` : text, actors: killer ? [e.actorId, killer] : [e.actorId], ...where(e) });
        if (killer) pair(killer, e.actorId).killed = (pair(killer, e.actorId).killed ?? 0) + 1;
        break;
      }
      case 'alianza': {
        if (e.result === 'formada') {
          timeline.push({ t: at, kind: 'alianza', text: `Alianza: ${joinNames(e.members.map(name))}.`, actors: [...e.members], ...where(e) });
          for (let i = 0; i < e.members.length; i++) for (let j = i + 1; j < e.members.length; j++) sym(e.members[i], e.members[j]).allied = true;
        } else if (e.result === 'entra') {
          const others = e.members.filter((id) => id !== e.actorId);
          timeline.push({ t: at, kind: 'alianza', text: `${name(e.actorId)} se une a la alianza de ${joinNames(others.map(name))}.`, actors: [e.actorId, ...others], ...where(e) });
          for (const o of others) sym(e.actorId, o).allied = true;
        } else {
          // Las que se rompen al caer alguien o por una traición ya tienen su propia entrada.
          const who = actorById(w, e.actorId);
          if ((who?.eliminatedAt ?? Infinity) <= t || betrayedAt.has(`${e.actorId}@${t}`)) break;
          const rest = e.members.filter((id) => id !== e.actorId);
          timeline.push({ t: at, kind: 'alianza', text: e.result === 'deshecha' ? `${name(e.actorId)} deja a ${joinNames(rest.map(name))}: se deshace la alianza.` : `${name(e.actorId)} deja la alianza de ${joinNames(rest.map(name))}.`, actors: [e.actorId, ...rest], ...where(e) });
        }
        break;
      }
      case 'final': {
        const who = joinNames(e.members.map(name));
        timeline.push({ t: at, kind: 'alianza', text: e.phase === 'aviso' ? `Solo puede quedar uno: ${who} tienen un minuto antes de que se disuelva su alianza.` : `Se disuelve la alianza de ${who}: todos contra todos.`, actors: [...e.members] });
        break;
      }
      case 'traicion':
        timeline.push({ t: at, kind: 'traicion', text: `${name(e.by)} traiciona a ${name(e.victim)}.`, actors: [e.by, e.victim], ...where(e) });
        pair(e.by, e.victim).betrayed = (pair(e.by, e.victim).betrayed ?? 0) + 1;
        break;
      case 'pacto':
        if (e.result === 'firmado') {
          timeline.push({ t: at, kind: 'pacto', text: `Pacto de no agresión entre ${name(e.a)} y ${name(e.b)} (${e.min ?? 5} min).`, actors: [e.a, e.b], ...where(e) });
          const p = sym(e.a, e.b);
          p.pacts = (p.pacts ?? 0) + 1;
        } else if (e.result === 'roto') timeline.push({ t: at, kind: 'pacto', text: `${name(e.a)} rompe su pacto con ${name(e.b)}.`, actors: [e.a, e.b], ...where(e) });
        break;
      case 'respuesta':
        if (e.yes && e.kind === 'trueque') {
          const p = sym(e.from, e.to);
          p.trades = (p.trades ?? 0) + 1;
        }
        break;
      case 'fin': {
        const text = e.winnerId ? (e.coWinnerId ? `${name(e.winnerId)} y ${name(e.coWinnerId)} ganan juntos los Juegos.` : `${name(e.winnerId)} gana los Juegos de la Ceniza.`) : 'La partida termina sin ganador.';
        timeline.push({ t: at, kind: 'fin', text, actors: [e.winnerId, e.coWinnerId].filter((x): x is string => !!x), ...where(e) });
        break;
      }
      default:
        break;
    }
  }
  timeline.sort((x, y) => x.t - y.t);

  return {
    v: 1,
    matchId: opts.matchId,
    seed: w.seed,
    mapSize: w.map.size,
    durationMs: Math.max(0, end - start),
    winnerId: w.winnerId,
    coWinnerId: w.coWinnerId ?? null,
    regions,
    participants,
    highlights,
    timeline,
    pairs: [...pairs.values()],
    ...(w.predictions?.length ? { predictions: predictionsSummary(w) } : {}),
  };
}
