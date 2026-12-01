/**
 * Simulador de partidas completas (GDD §16, 0.9.3). El de `balance.ts` mide encuentros sueltos; este juega partidas
 * enteras de bots con todo (zona, eventos, alianzas, mecenas) y mide lo que dice si una partida es divertida: cuánto
 * tarda en pasar algo, cuántos combates y tratos hay, cuánto dura la calma, quién gana según su arquetipo, si quien va
 * primero en favor a los 10 min gana casi siempre (bola de nieve) y cómo acaban los combates largos y los de uno
 * contra varios. Solo bots: es una cota (los humanos dudan más y pelean menos), no la experiencia de un humano.
 */
import { ARCHETYPES, PERSONALITY_KEYS, PLAYSTYLE_KEYS, defaultCharacter, type Character } from '@ceniza/shared';
import { createWorld, tick, type ActorInit, type World, type WorldEvent, type WorldRules } from './world.js';

export interface SimOptions {
  seeds: string[];
  bots: number;
  mapSize: number;
  visibility: WorldRules['visibility'];
  /** Tope de cada partida (min de juego). */
  maxMin: number;
}

export interface SimMatch {
  seed: string;
  visibility: WorldRules['visibility'];
  minutes: number;
  finished: boolean;
  firstCombatMin: number | null;
  firstDeathMin: number | null;
  combats: number;
  alliances: number;
  pacts: number;
  trades: number;
  betrayals: number;
  /** El rato más largo sin combates, caídas ni eventos (min). */
  longestCalmMin: number;
  /** Eventos de los Arquitectos que llegan a empezar. */
  events: number;
  /** Acabó con «Solo puede quedar uno» (los últimos eran una alianza). */
  finale: boolean;
  /** Combates que acaban en tablas (sin caída ni huida) y uno contra varios: cómo le va al que está solo. */
  draws: number;
  outnumbered: { fights: number; loneFell: number; loneFled: number; loneWon: number };
  winnerArchetype: string | null;
  /** Quien iba primero en favor a los 10 min ¿gana? (null si no hay nadie con favor). */
  favorLeaderWon: boolean | null;
  /** Puesto final de cada arquetipo (1 = gana) y minutos que vivió. */
  places: { archetype: string; place: number; minutes: number }[];
}

const RULES = (visibility: WorldRules['visibility']): WorldRules => ({
  visibility,
  pauseVote: 'mayoria',
  disconnectPolicy: 'piloto',
  disconnectGraceMs: 60_000,
  presentationMs: 100,
  countdownMs: 100,
  pace: 'estandar',
  zone: 'normal',
  events: 'media',
});

/**
 * Bots de una partida: los arquetipos en orden y, para no mezclar efectos, todos en dificultad normal; el carácter y
 * el estilo rotan con la partida (`k`), así que a lo largo de las partidas cada arquetipo juega con todos.
 */
function botsFor(n: number, k: number): { init: ActorInit[]; archetype: Record<string, string> } {
  const archetype: Record<string, string> = {};
  const init = Array.from({ length: n }, (_, i): ActorInit => {
    const a = ARCHETYPES[i % ARCHETYPES.length];
    const c: Character = { ...defaultCharacter({ name: `B${i}`, seed: `B${i}` }), attributes: { ...a.attributes }, abilities: [...a.abilities], trait: a.trait };
    archetype[`b${i}`] = a.name;
    return {
      id: `b${i}`,
      kind: 'bot',
      userId: null,
      character: c,
      district: (i % 12) + 1,
      gender: 'M',
      bot: { difficulty: 'normal', personality: PERSONALITY_KEYS[(i * 3 + k) % PERSONALITY_KEYS.length], playstyle: PLAYSTYLE_KEYS[(i * 5 + k) % PLAYSTYLE_KEYS.length] },
    };
  });
  return { init, archetype };
}

export function simulateMatch(seed: string, o: Omit<SimOptions, 'seeds'>, k = 0): SimMatch {
  const { init, archetype } = botsFor(o.bots, k);
  const w: World = createWorld({ seed, mapSize: o.mapSize, actors: init, rules: RULES(o.visibility) });
  const startAt = w.rules.presentationMs + w.rules.countdownMs;
  const min = (t: number) => Math.round(((t - startAt) / 60_000) * 10) / 10;
  let firstCombat: number | null = null;
  let firstDeath: number | null = null;
  let combats = 0;
  let events = 0;
  let finale = false;
  let draws = 0;
  let lastAction = startAt;
  let longestCalm = 0;
  let favorLeader: string | null = null;
  const sizes = new Map<number, [number, number]>();
  const out = { fights: 0, loneFell: 0, loneFled: 0, loneWon: 0 };
  const seenFin = new Set<number>();
  const deathAt: Record<string, number> = {};
  const limit = o.maxMin * 60 * 10;
  for (let i = 0; i < limit && w.phase !== 'terminada'; i++) {
    const ev: WorldEvent[] = tick(w, 0, []);
    for (const e of w.encounters) {
      const prev = sizes.get(e.id) ?? [0, 0];
      sizes.set(e.id, [Math.max(prev[0], e.sides[0].length), Math.max(prev[1], e.sides[1].length)]);
    }
    for (const e of ev) {
      if (e.type === 'ataque') {
        combats++;
        firstCombat ??= w.t;
      }
      if (e.type === 'eliminado') {
        firstDeath ??= w.t;
        deathAt[e.actorId] = w.t;
      }
      if (e.type === 'evento' && e.phase === 'inicio') events++;
      if (e.type === 'final') finale = true;
      if (e.type === 'ataque' || e.type === 'eliminado' || (e.type === 'evento' && e.phase === 'inicio')) {
        longestCalm = Math.max(longestCalm, w.t - lastAction);
        lastAction = w.t;
      }
      if (e.type === 'fincombate' && !seenFin.has(e.enc)) {
        seenFin.add(e.enc);
        if (e.result === 'tablas') draws++;
        const [s0, s1] = sizes.get(e.enc) ?? [1, 1];
        if ((s0 === 1 && s1 >= 2) || (s1 === 1 && s0 >= 2)) {
          out.fights++;
          // El que está solo es `a` (bando 0) o `b` (bando 1) del duelo que acaba: se mira si cae, huye o gana.
          const loneId = s0 === 1 ? e.a : e.b;
          if (e.result === 'huye') out.loneFled++;
          else if (e.result === 'cae') {
            if (e.loserId === loneId) out.loneFell++;
            else out.loneWon++;
          }
        }
      }
    }
    if (favorLeader === null && w.t - startAt >= 10 * 60_000) {
      let best: { id: string; f: number } | null = null;
      for (const a of w.actors) if (a.alive && a.favor > 0 && (!best || a.favor > best.f)) best = { id: a.id, f: a.favor };
      favorLeader = best?.id ?? '';
    }
  }
  longestCalm = Math.max(longestCalm, w.t - lastAction);
  const rel = (k: string) => w.relations.filter((r) => r.kind === k).length;
  const winner = w.actors.find((a) => a.alive && w.phase === 'terminada') ?? null;
  const order = [...w.actors].sort((x, y) => (deathAt[y.id] ?? Infinity) - (deathAt[x.id] ?? Infinity));
  return {
    seed,
    visibility: o.visibility,
    minutes: min(w.t),
    finished: w.phase === 'terminada',
    firstCombatMin: firstCombat === null ? null : min(firstCombat),
    firstDeathMin: firstDeath === null ? null : min(firstDeath),
    combats,
    alliances: rel('alianza'),
    pacts: rel('pacto'),
    trades: rel('trueque'),
    betrayals: rel('traicion'),
    longestCalmMin: Math.round((longestCalm / 60_000) * 10) / 10,
    events,
    finale,
    draws,
    outnumbered: out,
    winnerArchetype: winner ? archetype[winner.id] : null,
    favorLeaderWon: favorLeader ? favorLeader === winner?.id : null,
    places: order.map((a, i) => ({ archetype: archetype[a.id], place: i + 1, minutes: min(deathAt[a.id] ?? w.t) })),
  };
}

export interface SimReport {
  options: SimOptions;
  matches: SimMatch[];
}

export function runSimulation(o: SimOptions): SimReport {
  return { options: o, matches: o.seeds.map((s, k) => simulateMatch(s, o, k)) };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1).replace('.', ',') : '—');
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : '—');

/** Informe en Markdown de varios modos (una tabla por bloque). */
export function formatSimulationMarkdown(reports: SimReport[]): string {
  const L: string[] = [];
  const o = reports[0]?.options;
  L.push('# Partidas completas simuladas (bots)', '');
  L.push(`Generado con \`npm run simular\`: ${reports.length ? reports[0].matches.length : 0} partidas por modo, ${o?.bots ?? 0} bots, mapa de ${o?.mapSize ?? 0} casillas, ritmo estándar, zona normal y eventos de intensidad media.`);
  L.push('Los bots van con los ocho arquetipos (dos de cada), en dificultad normal, con el carácter y el estilo rotando de una');
  L.push('partida a otra para que no se confundan con el arquetipo. Mide');
  L.push('partidas enteras (zona, eventos, alianzas, mecenas), no encuentros sueltos (eso es `docs/BALANCE.md`). Solo hay');
  L.push('bots: los humanos dudan más y pelean menos, así que con gente las partidas tienden a durar más.', '');
  L.push('## Ritmo y tratos por modo de visibilidad', '');
  L.push('| Modo | Duración (min) | Primer combate | Primera caída | Combates por bot | Calma más larga | Eventos (uno cada) | Alianzas | Pactos | Trueques | Traiciones | Solo puede quedar uno | Terminadas |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of reports) {
    const m = r.matches;
    L.push(
      `| ${r.options.visibility} | ${f1(avg(m.map((x) => x.minutes)))} (${f1(Math.min(...m.map((x) => x.minutes)))}–${f1(Math.max(...m.map((x) => x.minutes)))}) | ${f1(avg(m.flatMap((x) => (x.firstCombatMin === null ? [] : [x.firstCombatMin]))))} | ${f1(avg(m.flatMap((x) => (x.firstDeathMin === null ? [] : [x.firstDeathMin]))))} | ${f1(avg(m.map((x) => x.combats / r.options.bots)))} | ${f1(avg(m.map((x) => x.longestCalmMin)))} | ${f1(avg(m.map((x) => x.events)))} (${f1(avg(m.map((x) => x.minutes / Math.max(1, x.events))))} min) | ${f1(avg(m.map((x) => x.alliances)))} | ${f1(avg(m.map((x) => x.pacts)))} | ${f1(avg(m.map((x) => x.trades)))} | ${f1(avg(m.map((x) => x.betrayals)))} | ${m.filter((x) => x.finale).length}/${m.length} | ${m.filter((x) => x.finished).length}/${m.length} |`,
    );
  }
  const all = reports.flatMap((r) => r.matches);
  L.push('', '## Quién gana (todas las partidas)', '');
  L.push('| Arquetipo | Victorias | Plazas | Tasa por plaza (esperada ' + pct(1, (o?.bots ?? 16)) + ') | Puesto medio | Minutos vivo |');
  L.push('|---|---|---|---|---|---|');
  const names = [...new Set(all.flatMap((m) => m.places.map((p) => p.archetype)))];
  for (const n of names) {
    const ps = all.flatMap((m) => m.places.filter((p) => p.archetype === n));
    const wins = all.filter((m) => m.winnerArchetype === n).length;
    L.push(`| ${n} | ${wins} | ${ps.length} | ${pct(wins, ps.length)} | ${f1(avg(ps.map((p) => p.place)))} | ${f1(avg(ps.map((p) => p.minutes)))} |`);
  }
  const fl = all.filter((m) => m.favorLeaderWon !== null);
  L.push('', '## Bola de nieve del favor', '');
  L.push(`Quien va primero en favor a los 10 minutos gana ${pct(fl.filter((m) => m.favorLeaderWon).length, fl.length)} de las partidas (${fl.length} con alguien con favor). Si no hubiera ventaja, sería un ${pct(1, Math.max(1, (o?.bots ?? 16) - 2))} aproximado (los que siguen vivos a los 10 min).`);
  const fights = all.reduce((s, m) => s + m.outnumbered.fights, 0);
  const sum = (k: 'loneFell' | 'loneFled' | 'loneWon') => all.reduce((s, m) => s + m.outnumbered[k], 0);
  L.push('', '## Combates', '');
  L.push(`- Combates que acaban en tablas (40 rondas sin caída ni huida): ${all.reduce((s, m) => s + m.draws, 0)} de ${all.reduce((s, m) => s + m.combats, 0)}.`);
  L.push(`- Uno contra varios: ${fights} combates; el que está solo cae en ${pct(sum('loneFell'), fights)}, huye en ${pct(sum('loneFled'), fights)} y gana su duelo en ${pct(sum('loneWon'), fights)}.`);
  L.push('', '## Límites', '');
  L.push('- Solo bots, con su IA del servidor: no mide si un humano se aburre ni si entiende lo que pasa (eso lo dicen');
  L.push('  las métricas de cada partida y la encuesta del final, en la administración).');
  L.push('- «Calma más larga» cuenta combates, caídas y eventos; no cuenta tratos ni hallazgos.');
  L.push('- Los combates de uno contra varios se cuentan por duelo que termina: es una aproximación.');
  return L.join('\n') + '\n';
}
