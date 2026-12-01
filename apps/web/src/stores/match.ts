import { create } from 'zustand';
import type { ActorView, DayCycleDTO, DropDTO, EventDTO, MarkDTO, MatchEventDTO, MatchFrame, MatchSnapshot, MatchStage, PoiDTO, PredictionStateDTO, PropDTO, ZoneDTO } from '@ceniza/shared';
import { decodeTiles, heightsFromTiles, routePosition } from '@ceniza/engine';
import { getSocket } from '../lib/socket';
import { trackFalls, trackSight, type LastSeen } from './sight';
import { toast } from './toast';

/**
 * Réplica local de la partida: la instantánea al entrar y los fotogramas incrementales a 5 Hz.
 * El reloj se sincroniza con el del servidor para interpolar las rutas sin saltos.
 */
interface MatchStore {
  matchId: string | null;
  seed: string;
  size: number;
  tiles: Uint8Array | null;
  heights: Uint8Array | null;
  pois: PoiDTO[];
  /** Ríos y caminos como listas de casillas [x0, y0, x1, y1, …] (vacías en partidas anteriores a la 0.7). */
  rivers: number[][];
  roads: number[][];
  day: DayCycleDTO | null;
  center: { x: number; y: number };
  visibility: 'visible' | 'parcial' | 'niebla';
  phase: MatchSnapshot['phase'] | null;
  phaseEndsAt: number | null;
  paused: MatchSnapshot['paused'];
  vote: MatchSnapshot['vote'];
  winnerId: string | null;
  me: string | null;
  actors: Record<string, ActorView>;
  order: string[];
  clock: { t: number; at: number; running: boolean };
  log: MatchEventDTO[];
  /** Lo último que ha dicho cada bot y cuándo llegó (hora local), para su bocadillo en el mapa. */
  speech: Record<string, { text: string; at: number }>;
  /** Dónde y cuándo viste por última vez a quien ya no ves (solo lo que viste; se pierde al recargar). */
  lastSeen: Record<string, LastSeen>;
  /** Hora local a la que cayó cada uno delante de ti, para animar la caída. */
  fellAt: Record<string, number>;
  /** Objetos en el suelo a la vista y lo que queda en el alijo del Obelisco (fase 8). */
  drops: DropDTO[];
  cache: number;
  /** Golpes recientes a la vista (dónde y cuándo, hora local) para el destello del choque en el mapa. */
  clashes: { x: number; y: number; at: number }[];
  /** Fase 9: etapa, zona segura, eventos en curso, marcas públicas, fuego y ceniza. */
  stage: MatchStage | null;
  zone: ZoneDTO | null;
  events: EventDTO[];
  predictions: PredictionStateDTO | null;
  follow: string | null;
  myUserId: string | null;
  marks: MarkDTO[];
  fire: number[];
  ash: number[];
  /** Fases 8 y 9 completas: lo que hay en la arena a la vista, casillas inundadas y derrumbadas, explosiones recientes. */
  props: PropDTO[];
  flood: number[];
  rubble: number[];
  blasts: { x: number; y: number; at: number }[];
  applySnapshot(snap: MatchSnapshot): void;
  reset(): void;
  wire(): void;
}

let wired = false;
/** Diferencia entre el reloj del servidor y el local (ms). */
let skew = 0;

const empty = {
  matchId: null,
  seed: '',
  size: 0,
  tiles: null,
  heights: null,
  pois: [],
  rivers: [],
  roads: [],
  day: null,
  center: { x: 0, y: 0 },
  visibility: 'visible' as const,
  phase: null,
  phaseEndsAt: null,
  paused: null,
  vote: null,
  winnerId: null,
  me: null,
  actors: {},
  order: [],
  clock: { t: 0, at: 0, running: false },
  log: [],
  speech: {},
  lastSeen: {},
  fellAt: {},
  drops: [] as DropDTO[],
  cache: 0,
  clashes: [] as { x: number; y: number; at: number }[],
  stage: null as MatchStage | null,
  zone: null as ZoneDTO | null,
  events: [] as EventDTO[],
  /** Pronósticos de quien mira (0.9.3) y de quién es este navegador (para saber cuáles son suyos). */
  predictions: null as PredictionStateDTO | null,
  /** Cámara de quien mira (0.9.3): a quién sigue, «accion» (lo más movido) o nadie. */
  follow: null as string | null,
  myUserId: null as string | null,
  marks: [] as MarkDTO[],
  fire: [] as number[],
  ash: [] as number[],
  props: [] as PropDTO[],
  flood: [] as number[],
  rubble: [] as number[],
  blasts: [] as { x: number; y: number; at: number }[],
};

/** Posición (con decimales) de un participante en el instante t de la partida. */
const posAt = (a: ActorView, t: number) => (a.route ? routePosition(a.route, t) : { x: a.x, y: a.y });

/** Marcas de «visto por última vez» y caídas tras un cambio de vista; `t` es la hora de partida del cambio. */
function sightAfter(prev: Pick<MatchStore, 'lastSeen' | 'fellAt' | 'actors'>, actors: Record<string, ActorView>, t: number) {
  return {
    lastSeen: trackSight(prev.lastSeen, prev.actors, actors, t, (a) => posAt(a, t)),
    fellAt: trackFalls(prev.fellAt, prev.actors, actors, Date.now()),
  };
}

export const useMatch = create<MatchStore>((set, get) => ({
  ...empty,
  reset: () => set({ ...empty }),
  applySnapshot(snap) {
      skew = snap.clock.now - Date.now();
      const same = get().matchId === snap.matchId;
      const actors = Object.fromEntries(snap.actors.map((a) => [a.id, a]));
      const sight = same ? sightAfter(get(), actors, snap.clock.t) : { lastSeen: {}, fellAt: {} };
      set({
        matchId: snap.matchId,
        seed: snap.seed,
        size: snap.map.size,
        tiles: same && get().tiles ? get().tiles : decodeTiles(snap.map.tiles),
        // Partidas anteriores a la fase 7 no traen relieve: se aproxima por el terreno.
        heights: same && get().heights ? get().heights : snap.map.heights ? decodeTiles(snap.map.heights) : heightsFromTiles(decodeTiles(snap.map.tiles)),
        pois: snap.map.pois ?? [],
        rivers: same ? get().rivers : snap.map.rivers ?? [],
        roads: same ? get().roads : snap.map.roads ?? [],
        day: snap.day ?? null,
        center: snap.map.center,
        visibility: snap.visibility,
        phase: snap.phase,
        phaseEndsAt: snap.phaseEndsAt,
        paused: snap.paused,
        vote: snap.vote,
        winnerId: snap.winnerId,
        me: snap.me,
        actors,
        order: snap.actors.map((a) => a.id),
        clock: { t: snap.clock.t, at: snap.clock.now, running: snap.clock.running },
        log: same ? get().log : [],
        speech: same ? get().speech : {},
        drops: snap.drops ?? [],
        cache: snap.cache ?? 0,
        clashes: [],
        stage: snap.stage ?? null,
        zone: snap.zone ?? null,
        events: snap.events ?? [],
        predictions: snap.predictions ?? null,
        marks: snap.marks ?? [],
        fire: snap.fire ?? [],
        ash: snap.ash ?? [],
        props: snap.props ?? [],
        flood: snap.flood ?? [],
        rubble: snap.rubble ?? [],
        blasts: [],
        ...sight,
      });
  },
  wire() {
    if (wired) return;
    wired = true;
    const s = getSocket();
    s.on('match:snapshot', (snap: MatchSnapshot) => get().applySnapshot(snap));
    s.on('match:frame', (f: MatchFrame) => {
      if (f.matchId !== get().matchId) return;
      // Suavizado: el desfase solo se corrige poco a poco para no dar tirones.
      skew = skew * 0.8 + (f.clock.now - Date.now()) * 0.2;
      const actors = f.actors.length ? { ...get().actors, ...Object.fromEntries(f.actors.map((a) => [a.id, a])) } : get().actors;
      const sight = f.actors.length ? sightAfter(get(), actors, f.clock.t) : {};
      set({
        ...sight,
        phase: f.phase,
        phaseEndsAt: f.phaseEndsAt,
        paused: f.paused,
        vote: f.vote,
        winnerId: f.winnerId,
        actors,
        clock: { t: f.clock.t, at: f.clock.now, running: f.clock.running },
        ...(f.drops ? { drops: f.drops } : {}),
        ...(f.cache !== undefined ? { cache: f.cache } : {}),
        ...(f.stage ? { stage: f.stage } : {}),
        ...(f.zone !== undefined ? { zone: f.zone } : {}),
        ...(f.events ? { events: f.events } : {}),
        ...(f.marks ? { marks: f.marks } : {}),
        ...(f.fire ? { fire: f.fire } : {}),
        ...(f.ash ? { ash: f.ash } : {}),
        ...(f.props ? { props: f.props } : {}),
        ...(f.flood ? { flood: f.flood } : {}),
        ...(f.rubble ? { rubble: f.rubble } : {}),
      });
    });
    s.on('match:event', (e: MatchEventDTO) => {
      // Un pronóstico mío que se resuelve: se suma a mis aciertos (0.9.3).
      if (e.kind === 'pronostico' && e.pred?.result && e.pred.userId === get().myUserId) {
        const p = get().predictions ?? { ganador: null, siguiente: null, hits: 0, tries: 0 };
        set({ predictions: { ...p, hits: p.hits + (e.pred.result === 'acierto' ? 1 : 0), tries: p.tries + 1, ...(e.pred.kind === 'siguiente' ? { siguiente: null } : { ganador: null }) } });
      }
      if (e.kind === 'dice' && e.actorId && e.say) {
        // Solo llega si ves al bot. Sin aviso emergente: va en su bocadillo y en el registro.
        const now = Date.now();
        const recent = Object.entries(get().speech).filter(([, v]) => now - v.at < 10_000);
        set({ log: [...get().log, e].slice(-40), speech: { ...Object.fromEntries(recent), [e.actorId]: { text: e.say, at: now } } });
        return;
      }
      if (e.kind === 'combate') {
        // Las rondas van al panel de combate (y al destello del mapa), no al registro: lo inundarían.
        if (e.x !== undefined && e.y !== undefined) {
          const now = Date.now();
          set({ clashes: [...get().clashes.filter((c) => now - c.at < 1500), { x: e.x, y: e.y, at: now }] });
        }
        return;
      }
      if (e.kind === 'explosion' && e.x !== undefined && e.y !== undefined) {
        const now = Date.now();
        set({ blasts: [...get().blasts.filter((b) => now - b.at < 1500), { x: e.x, y: e.y, at: now }] });
      }
      set({ log: [...get().log, e].slice(-40) });
      const found = e.kind === 'descubre' ? e.poi : undefined;
      if (found) set({ pois: get().pois.map((p) => (p.id === found.id ? { ...p, name: found.name } : p)) });
      if (e.kind === 'fin' && e.pois) set({ pois: e.pois });
      if (e.kind === 'fin') toast.success(e.text);
      else if (e.kind === 'traicion' || e.kind === 'final' || (e.kind === 'pacto' && /rompe/.test(e.text))) toast.error(e.text);
      else if (e.kind === 'pacto' || e.kind === 'explosion') toast.info(e.text);
      else if (e.kind === 'pronostico' && e.pred?.result && e.pred.userId === get().myUserId) toast.info(e.text);
      else if (e.kind === 'zona' || e.kind === 'etapa' || (e.kind === 'evento' && !/termina\.$/.test(e.text))) toast.info(e.text);
      else if (e.kind === 'eliminado' || e.kind === 'pausa' || e.kind === 'votacion' || e.kind === 'descubre' || e.kind === 'nota' || e.kind === 'oferta' || e.kind === 'respuesta' || e.kind === 'alianza') toast.info(e.text);
      else if (e.kind === 'ataque' && (e.text.startsWith('¡') || get().actors[get().me ?? '']?.self?.combat)) toast.info(e.text);
      // Si se burlan de ti, te enteras aunque no mires el registro.
      else if (e.kind === 'burla' && e.text.endsWith('de ti.')) toast.info(e.text);
    });
  },
}));

/** Tiempo de partida ahora mismo (ms), extrapolado desde el último reloj recibido. */
/** Avance de la presentación, de 0 a 1. La partida empieza en t = 0, así que es t / fin de la fase. */
export function presentationProgress(): number {
  const st = useMatch.getState();
  if (st.phase !== 'presentacion' || !st.phaseEndsAt) return 1;
  return Math.min(1, Math.max(0, gameNow() / st.phaseEndsAt));
}

export function gameNow(): number {
  const { clock } = useMatch.getState();
  if (!clock.running) return clock.t;
  return clock.t + Math.max(0, Date.now() + skew - clock.at);
}

/** Hora del servidor ahora mismo (ms), para las cuentas atrás en tiempo real (pausa, votación). */
export function serverNow(): number {
  return Date.now() + skew;
}
