import {
  computeDerived,
  dayPhase,
  hashString,
  Rng,
  terrainCosts,
  visionByTerrain,
  type BotSettings,
  type DayCycle,
  type DerivedInput,
  type ActorControl,
  type ActorView,
  type Character,
  type EliminationCause,
  type Gender,
  type MatchPhase,
  type MatchSnapshot,
  type PauseDTO,
  type Look,
  type Portrait,
  type RngState,
  type SpeechSituation,
  type VoteDTO,
  HIDE_COVER,
  OBELISK_PER_ACTOR,
  POI_STOCK,
  SURVIVAL,
  TERRAIN_KINDS,
  TERRAIN_RULES,
  type Act,
  type ActorActivity,
  type DropDTO,
  type ItemKey,
  type SelfDTO,
  type Stack,
  type Stance,
  type StatusKey,
  type TimedStatus,
} from '@ceniza/shared';
import { beginTickBudget, endTickBudget, think, type BotMind } from './ai.js';
import { attackIntent, combatChoice, combatView, encountersStep, foeOf, leaveEncounter, pursuitStep, type Encounter } from './encounter.js';
import { alliesOf, allianceOf, areAllies, changeRep, forgetActor, leaveAlliance, offersStep, proposeAlliance, respondOffer, type Alliance, type Offer } from './social.js';
import {
  busyLabel,
  busyStep,
  dropAll,
  dropItem,
  effectiveSpeed,
  equipItem,
  giveItem,
  initSurvival,
  isMoving,
  maxKgOf,
  pickUp,
  searchKind,
  setStance,
  startCraft,
  startDrink,
  startSearch,
  statsOf,
  survivalStep,
  useItem,
  waterKind,
  type Busy,
  type Drop,
} from './survival.js';
import { slotsOf, weightOf, type EventKey, type MatchStage } from '@ceniza/shared';
import {
  directorStep,
  emptyPhase9,
  eventVision,
  eventsView,
  fireView,
  giveStartingKit,
  isAsh,
  marksView,
  onDeath,
  raining,
  revealing,
  zoneView,
  type ActiveEvent,
  type DirectorState,
  type Mark,
  type ZonePlan,
} from './director.js';
import { onElimination, speechTriggers, victoryLine, type TalkState } from './speech.js';
import {
  arenaMap,
  arenaSecond,
  arenaStep,
  emptyArena,
  fireNear,
  inFlare,
  hazardsFor,
  isFlooded,
  propsFor,
  shelterAt,
  smokeAt,
  startFire,
  startShelter,
  startTrap,
  throwItem,
  torchLit,
  trapMax,
  type Prop,
} from './arena.js';
import { assignObjectives, buyMarket, costFor, gainFavor, marketNear, missionView, missionsStep, objectiveView, objectivesStep, requestSponsor, type Objective } from './favor.js';
import { emptySocial, pactsStep, proposePact, proposeTrade, relationsFor, shareInfo, startFree, startSteal, type Pact, type Relation } from './social.js';
import { SPONSOR_CATALOG, TAUNT_MS, type MissionDTO } from '@ceniza/shared';
import { taunt } from './gesture.js';
import { partialRadius, rumorStep, scoutIntel, visibilityMode } from './hearsay.js';
import { predictionState, resolveNext, resolveWinner, type Prediction, type PredictionKind } from './predictions.js';
import { finaleCheck, finaleStep, type Finale } from './finale.js';
import { generateMap, heightsFromTiles, inBounds, regionAt, spawnRing, tileAt, type Cell, type GameMap, type Poi } from './map.js';
import { findPath } from './path.js';
import { metricsStep, noteFirstBlood, trackMove, type ActorStats, type MatchMoments } from './stats.js';
import { buildRoute, nextStop, routeEnd, routeEndTime, routeGlimpse, routePosition, truncateAfterCurrent, type Route } from './route.js';
import { decodeTiles, encodeTiles, TERRAIN } from './terrain.js';

/**
 * Simulación autoritativa de una partida (GDD §3). Sin E/S: el servidor la hace avanzar a 10 Hz,
 * le pasa intenciones y difunde lo que devuelve. Todo el azar sale de un PRNG con estado que se
 * guarda en las instantáneas, así una partida restaurada sigue exactamente igual.
 */
export const TICK_MS = 100;
export const MAX_ROUTE_CELLS = 220;
export const VOTE_MS = 30_000;
export const RESUME_COUNTDOWN_MS = 3_000;

export interface ActorInit {
  id: string;
  kind: 'human' | 'bot';
  userId: string | null;
  character: Character;
  district: number;
  gender: Gender;
  /** Personalidad, estilo y dificultad (solo bots). */
  bot?: BotSettings | null;
}

export interface ActorState {
  id: string;
  kind: 'human' | 'bot';
  userId: string | null;
  name: string;
  epithet: string | null;
  color: string;
  frame: string;
  portrait: Portrait;
  look?: Look | null;
  district: number;
  gender: Gender;
  /** Casillas por segundo en terreno de coste 1. */
  speed: number;
  /** Radio de visión en pradera, de día. */
  vision: number;
  /** Coste de cada terreno para este personaje (ventajas de distrito), por id de terreno. */
  costs: number[];
  /** Radio de visión en cada terreno (bosque lo recorta, la altura lo amplía), por id de terreno. */
  visionBy: number[];
  /** Lo mismo de noche (×0,6 y ventajas nocturnas). Falta en partidas de la 0.5. */
  visionNight?: number[];
  /** Build del personaje: la IA la usa para estimar combates. Falta en partidas de la 0.5. */
  build?: DerivedInput;
  /** Regiones descubiertas (bit i = región i). */
  explored: number;
  /** Personalidad y dificultad de un bot; null en humanos. */
  bot?: BotSettings | null;
  /** Estrategia del personaje: guía al piloto automático de un humano desconectado. */
  strategy?: Character['strategy'];
  /** Estado de la IA (bots y piloto automático). */
  mind?: BotMind | null;
  /** Lo que un bot quiere decir y cuándo habló por última vez. Falta en partidas de la 0.6.1. */
  talk?: TalkState | null;
  /** Casilla donde empieza la ruta en curso, o donde está si no se mueve. */
  x: number;
  y: number;
  route: Route | null;
  alive: boolean;
  place: number | null;
  cause: EliminationCause | null;
  eliminatedAt: number | null;
  connected: boolean;
  control: ActorControl;
  /** Momento (ms de juego) en que se desconectó. */
  offlineSince: number | null;
  /** Cuándo vuelve a decidir el piloto automático (ms de juego). */
  nextThinkAt: number;
  /** Hora del último gesto de burla (0.9.1): la figura lo hace mientras dura y hay una espera para repetirlo. */
  tauntAt?: number;
  // ---- Fase 8 (GDD §4, §8–§10). Las partidas guardadas antes de la 0.7 los reciben al restaurarse.
  hp: number;
  energy: number;
  /** Hidratación y nutrición, 0–100. */
  water: number;
  food: number;
  /** Estados con su hora de fin (ms de juego). */
  fx: Partial<Record<TimedStatus, number>>;
  inv: Stack[];
  /** Arma y protección equipadas (claves de objetos del inventario). */
  eq: { w: ItemKey | null; a: ItemKey | null };
  /** Golpes envenenados que le quedan al arma. */
  poison: number;
  stance: Stance;
  busy: Busy | null;
  /** A quién persigue para atacar al alcanzarle. */
  pursuit: string | null;
  /** Combate en el que está. */
  enc: number | null;
  /** Reputación pública 0–100. */
  rep: number;
  kills: number;
  killerId: string | null;
  /** Quien le traicionó: Sed de venganza (+10 % de daño contra él). */
  venganza: string | null;
  /** Última vez que compartió algo con un aliado (la reputación sube como mucho cada 2 min). */
  sharedAt?: number;
  // ---- Fase 9
  /** Fuera de la zona en el último segundo (para avisar al salir y al volver). */
  outZone?: boolean;
  /** Pasando frío en una helada. */
  cold?: boolean;
  /** Última vez que la zona o un evento intentaron hacerle daño (sin regenerar mientras tanto). */
  hurtAt?: number;
  /** Anti-acampada: dónde se paró y desde cuándo no se aleja 4 casillas. */
  campAt?: { x: number; y: number };
  campSince?: number;
  /** Fase 8 completa: antorcha encendida y cuándo puede volver a golpear a una bestia. */
  torch?: boolean;
  beastHitAt?: number;
  /** Fase 9 completa: favor del público, objetivo secreto, misión de un evento y último combate. */
  favor: number;
  obj?: Objective | null;
  mission?: MissionDTO | null;
  lastCombatAt?: number;
  /** Fase 10: estadísticas para la pantalla final (faltan en partidas anteriores a la 0.9). */
  st?: ActorStats;
}

export interface WorldRules {
  visibility: 'visible' | 'parcial' | 'niebla';
  pauseVote: 'mayoria' | 'unanimidad';
  disconnectPolicy: 'proteger' | 'piloto' | 'eliminar';
  disconnectGraceMs: number;
  presentationMs: number;
  countdownMs: number;
  /** Ciclo de día y noche (por ritmo de sala). Sin él: 8 + 4 min. */
  dayMs?: number;
  nightMs?: number;
  /** Los bots hablan (false con el chat de partida desactivado). Sin él: sí. */
  speech?: boolean;
  /** Fase 9 (opciones de sala): ritmo, zona segura, intensidad de eventos, kit de inicio y tamaño de alianza. */
  pace?: 'rapida' | 'estandar' | 'larga' | 'ilimitada';
  zone?: 'desactivada' | 'lenta' | 'normal' | 'rapida';
  events?: 'baja' | 'media' | 'alta' | 'caos';
  startingKit?: 'ninguno' | 'basico';
  allianceMax?: number;
  /** Si los dos últimos son del mismo distrito, ganan juntos (GDD §2). */
  districtVictory?: boolean;
}

export interface PauseState {
  reason: 'votacion' | 'reinicio';
  since: number;
  ready: string[];
  resumeAt: number | null;
}

export interface VoteState {
  byUserId: string;
  byName: string;
  yes: string[];
  no: string[];
  endsAt: number;
}

export interface World {
  v: 1;
  /** Presupuesto de simulaciones de la IA durante un tick (no se guarda: fuera del tick no existe). */
  sims?: { left: number; used: number };
  seed: string;
  map: GameMap;
  tick: number;
  /** Reloj de partida en ms: solo avanza fuera de pausa. */
  t: number;
  phase: MatchPhase;
  phaseEndsAt: number | null;
  paused: PauseState | null;
  vote: VoteState | null;
  actors: ActorState[];
  rng: Rng;
  rules: WorldRules;
  winnerId: string | null;
  /** Es de noche ahora mismo (para avisar al cambiar). */
  night?: boolean;
  /** Cuándo habló un bot por última vez en la partida (separación entre frases). */
  speechAt?: number;
  // ---- Fase 8
  drops: Drop[];
  dropSeq: number;
  encounters: Encounter[];
  encSeq: number;
  alliances: Alliance[];
  allianceSeq: number;
  offers: Offer[];
  offerSeq: number;
  /** Casillas buscadas hace poco (se agotan en un radio de 2 durante 5 min). */
  searched: { x: number; y: number; t: number }[];
  /** Objetos que quedan en el alijo del Obelisco. */
  cache: number;
  /** Existencias de cada punto de interés, por id. */
  poiStock: number[];
  /** Treguas y ventajas de huida entre parejas («a|b» → hasta cuándo). */
  truces: Record<string, number>;
  /** Traiciones (públicas: se anuncian a todos y los bots las recuerdan). */
  betrayals: { by: string; victim: string; t: number; /** Lo que duraba la alianza que rompe. */ ms?: number }[];
  // ---- Fase 9
  zone: ZonePlan | null;
  /** Avisos de la zona ya dados (2 por cierre: aviso y cierre). */
  zoneNotice: number;
  stage: MatchStage;
  director: DirectorState;
  events: ActiveEvent[];
  eventSeq: number;
  marks: Mark[];
  /** Incendios: casillas ardiendo (desde cuándo) y convertidas en ceniza. */
  fire: { burning: Record<number, number>; ash: number[] };
  /** Daño de zona y eventos de cada uno en el último minuto (tope del 35 %). */
  evDmg: Record<string, [number, number][]>;
  /** El Ojo de los Arquitectos (todos ven a todos) y el Silencio, hasta cuándo. */
  revealUntil: number;
  silentUntil: number;
  /** Información parcial (0.9.3): cuándo toca el siguiente rumor y de quién se habló por última vez. */
  rumor?: { nextAt: number; last: Record<string, number> };
  /** Pronósticos de los que miran (0.9.3). */
  predictions?: Prediction[];
  /** «Solo puede quedar uno» (0.9.3): la alianza de los últimos se disuelve al cumplirse el plazo. */
  finale?: Finale;
  /** Fase 8 y 9 completas: lo que hay sobre la arena, capas de terreno, pactos, historial y favor. */
  props: Prop[];
  propSeq: number;
  flood: number[];
  rubble: number[];
  overlayVer: number;
  truceUntil: number;
  nightUntil: number;
  pacts: Pact[];
  pactSeq: number;
  relations: Relation[];
  firstBlood: boolean;
  /** Victoria de distrito: el compañero que gana con el ganador. */
  coWinnerId: string | null;
  /** Fase 10: momentos destacados que no se pueden sacar del registro (falta antes de la 0.9). */
  moments?: MatchMoments;
}

/**
 * Lo que pasa en el mundo. Los `x`/`y` de las caídas, alianzas, pactos, traiciones, cierres y el final solo
 * sirven para el registro (la cronología en el mapa de resultados): el servidor no los manda a los clientes.
 */
export type WorldEvent =
  | { type: 'fase'; phase: MatchPhase }
  | { type: 'eliminado'; actorId: string; cause: EliminationCause; place: number; killerId?: string | null; x?: number; y?: number }
  | { type: 'etapa'; stage: MatchStage; zone: boolean }
  | { type: 'zona'; phase: 'aviso' | 'cierre'; stage: number; stages: number; at: number; x?: number; y?: number; r?: number }
  | { type: 'evento'; key: EventKey; phase: 'aviso' | 'inicio' | 'fin'; id: number; at?: number; x?: number; y?: number; r?: number; winnerId?: string; prize?: string; who?: string[]; info?: string }
  | { type: 'fin'; winnerId: string | null; coWinnerId?: string | null; x?: number; y?: number }
  | { type: 'explosion'; x: number; y: number; by: string | null }
  | { type: 'pacto'; a: string; b: string; result: 'firmado' | 'roto' | 'cumplido'; min?: number; x?: number; y?: number }
  | { type: 'pausa'; reason: 'votacion' | 'reinicio' }
  | { type: 'reanudada' }
  | { type: 'votacion'; result: 'abierta' | 'aprobada' | 'rechazada' | 'caducada'; byName: string }
  | { type: 'conexion'; actorId: string; connected: boolean }
  | { type: 'descubre'; actorId: string; region: number }
  | { type: 'anochece' }
  | { type: 'amanece' }
  | { type: 'dice'; actorId: string; situation: SpeechSituation; line: string; text: string; to: string | null }
  /** Aviso privado para un jugador (botín, estados, lo que no ha podido hacer…). */
  | { type: 'nota'; actorId: string; text: string }
  | { type: 'ataque'; by: string; to: string; surprise: boolean; x: number; y: number }
  | { type: 'combate'; enc: number; a: string; b: string; lines: string[]; x: number; y: number }
  | { type: 'fincombate'; enc: number; a: string; b: string; result: 'cae' | 'huye' | 'tregua' | 'tablas'; winnerId: string | null; loserId: string | null; x: number; y: number }
  | { type: 'traicion'; by: string; victim: string; x?: number; y?: number }
  | { type: 'alianza'; members: string[]; actorId: string; result: 'formada' | 'entra' | 'abandona' | 'deshecha'; x?: number; y?: number }
  | { type: 'oferta'; offer: Offer }
  | { type: 'respuesta'; from: string; to: string; yes: boolean; kind?: Offer['kind'] }
  | { type: 'burla'; actorId: string; to: string | null }
  | { type: 'rumor'; actorId: string; sector: string; x: number; y: number }
  | { type: 'pronostico'; userId: string; name: string; kind: PredictionKind; target: string; result?: 'acierto' | 'fallo' }
  | { type: 'final'; phase: 'aviso' | 'disuelta'; members: string[]; at: number };

export class IntentError extends Error {}

// ------------------------------------------------------------------ creación
export function createWorld(opts: { seed: string; mapSize: number; actors: ActorInit[]; rules: WorldRules }): World {
  const map = generateMap(opts.seed, opts.mapSize);
  const rng = new Rng('mundo:' + opts.seed);
  const spawns = spawnRing(map, opts.actors.length);
  // Orden de salida al azar: nadie elige su sitio en el anillo.
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [spawns[i], spawns[j]] = [spawns[j], spawns[i]];
  }
  const startAt = opts.rules.presentationMs + opts.rules.countdownMs;
  const actors = opts.actors.map((a, i): ActorState => {
    const c = a.character;
    const build = { attributes: c.attributes, abilities: c.abilities, trait: c.trait, defect: c.defect, district: a.district };
    const d = computeDerived(build);
    return {
      id: a.id,
      kind: a.kind,
      userId: a.userId,
      name: c.name,
      epithet: c.epithet || null,
      color: c.color,
      frame: c.frame,
      portrait: c.portrait,
      look: c.look ?? null,
      district: a.district,
      gender: a.gender,
      speed: d.moveSpeed,
      vision: d.visionRadius,
      costs: terrainCosts(build),
      visionBy: visionByTerrain(build, d),
      visionNight: visionByTerrain(build, d, true),
      build,
      explored: 1 << regionAt(map, spawns[i].x, spawns[i].y),
      bot: a.kind === 'bot' ? (a.bot ?? null) : null,
      strategy: c.strategy,
      mind: null,
      x: spawns[i].x,
      y: spawns[i].y,
      route: null,
      alive: true,
      place: null,
      cause: null,
      eliminatedAt: null,
      connected: true,
      control: a.kind === 'bot' ? 'piloto' : 'jugador',
      offlineSince: null,
      nextThinkAt: startAt + rng.int(300, 2500),
      favor: 0,
    } as unknown as ActorState;
  });
  for (const a of actors) initSurvival(a);
  const w: World = {
    v: 1,
    seed: opts.seed,
    map,
    tick: 0,
    t: 0,
    phase: 'presentacion',
    phaseEndsAt: opts.rules.presentationMs,
    paused: null,
    vote: null,
    actors,
    rng,
    rules: opts.rules,
    winnerId: null,
    ...emptyPhase8(map, actors.length),
    ...emptyPhase9(opts.seed, map, opts.rules),
    ...emptyRest(),
  };
  giveStartingKit(w);
  assignObjectives(w);
  return w;
}

/** Lo que completa las fases 8 y 9 (0.8.1): arena, pactos, historial y favor. */
function emptyRest() {
  return { ...emptyArena(), ...emptySocial(), firstBlood: false, coWinnerId: null as string | null };
}

/** Lo que la fase 8 añade al mundo (también para partidas guardadas antes de la 0.7). */
function emptyPhase8(map: GameMap, n: number) {
  return {
    drops: [] as Drop[],
    dropSeq: 1,
    encounters: [] as Encounter[],
    encSeq: 1,
    alliances: [] as Alliance[],
    allianceSeq: 1,
    offers: [] as Offer[],
    offerSeq: 1,
    searched: [] as { x: number; y: number; t: number }[],
    cache: Math.ceil(n * OBELISK_PER_ACTOR),
    poiStock: map.pois.map((p) => (p.kind === 'obelisco' ? 0 : POI_STOCK)),
    truces: {} as Record<string, number>,
    betrayals: [] as { by: string; victim: string; t: number }[],
  };
}

export function actorById(w: World, id: string): ActorState | undefined {
  return w.actors.find((a) => a.id === id);
}

export function actorOfUser(w: World, userId: string): ActorState | undefined {
  return w.actors.find((a) => a.kind === 'human' && a.userId === userId);
}

export function positionAt(a: ActorState, t: number): { x: number; y: number } {
  return a.route ? routePosition(a.route, t) : { x: a.x, y: a.y };
}

/** Radio de visión según el terreno que pisa en ese punto. */
export function visionAt(w: World, a: ActorState, p: { x: number; y: number }): number {
  const x = Math.min(w.map.size - 1, Math.max(0, Math.round(p.x)));
  const y = Math.min(w.map.size - 1, Math.max(0, Math.round(p.y)));
  const tile = tileAt(w.map, x, y);
  const day = a.visionBy?.[tile] ?? a.vision;
  const carries = (k: ItemKey) => !!a.inv?.some((s) => s.k === k);
  // Gafas nocturnas: de noche casi como de día. Prismáticos: +20 % de día. Niebla espesa y eclipse la recortan.
  // Una antorcha encendida alumbra: de noche se ve la mitad más (sin pasar de lo que se ve de día).
  const ev = eventVision(w);
  if (w.night) {
    if (carries('gafas')) return day * 0.9 * ev;
    const base = a.visionNight ? (a.visionNight[tile] ?? a.vision * 0.6) : day * 0.6;
    return (torchLit(a) ? Math.min(day, base * 1.5) : base) * ev;
  }
  return (carries('prismaticos') ? day * 1.2 : day) * ev;
}

const coverAt = (w: World, p: { x: number; y: number }) => {
  const x = Math.min(w.map.size - 1, Math.max(0, Math.round(p.x)));
  const y = Math.min(w.map.size - 1, Math.max(0, Math.round(p.y)));
  // La ceniza de un incendio y el agua de una inundación no tapan nada; un refugio, sí.
  if (isAsh(w, x, y) || isFlooded(w, x, y)) return 0;
  const cover = TERRAIN_RULES[TERRAIN_KINDS[tileAt(w.map, x, y)] ?? 'pradera'].cover;
  return w.props?.length && shelterAt(w, x, y) ? Math.max(cover, HIDE_COVER) : cover;
};

/** Escondido de verdad: en postura de esconderse, quieto y con cobertura (o Camuflaje). */
export function isHidden(w: World, a: ActorState, p = positionAt(a, w.t)): boolean {
  if (a.stance !== 'esconder' || isMoving(w, a) || torchLit(a)) return false;
  return coverAt(w, p) >= HIDE_COVER || (a.build?.abilities ?? []).includes('camuflaje' as never);
}

/** Fracción de su radio de visión a la que un observador descubre a alguien escondido (GDD §5.1). */
function spotFactor(w: World, obs: ActorState, o: ActorState, p: { x: number; y: number }): number {
  const det = statsOf(obs).detectionPower + (obs.stance === 'vigilar' ? 5 : 0) - (obs.stance === 'descansar' ? 8 : 0);
  const stealth = statsOf(o).stealthPower + coverAt(w, p) + (w.night ? 5 : 0) + (raining(w) ? 3 : 0);
  return Math.max(0.12, Math.min(0.8, 0.35 + (det - stealth) / 25));
}

/**
 * A quién ve `a` ahora mismo (GDD §7.4 y §10): con niebla, a quien cae en su radio de visión; a los
 * escondidos, solo de cerca; y todo lo que ven sus aliados (visión compartida), que además se ven siempre.
 * Es la misma regla para la vista de un humano y para la percepción de un bot.
 */
export function seenBy(w: World, a: ActorState): Set<string> {
  const out = new Set<string>();
  // El Ojo de los Arquitectos: durante 10 s todos ven a todos, escondidos incluidos.
  if (revealing(w)) {
    for (const o of w.actors) if (o !== a && o.alive) out.add(o.id);
    return out;
  }
  const observers: ActorState[] = [a];
  for (const id of allianceOf(w, a)?.members ?? []) {
    const o = actorById(w, id);
    if (o && o !== a && o.alive) {
      observers.push(o);
      out.add(o.id);
    }
  }
  // Arena abierta: sin límite. Información parcial (0.9.3): la vista, pero al menos `partialRadius` (se nota a quien
  // anda cerca aunque el terreno lo tape). Niebla de guerra (o niebla espesa y eclipse): solo la vista.
  const mode = visibilityMode(w);
  const fog = mode !== 'visible' && w.phase === 'en_curso';
  const near = mode === 'parcial' ? partialRadius(w) : 0;
  const pos = observers.map((o) => positionAt(o, w.t));
  const radius = observers.map((o, i) => visionAt(w, o, pos[i]));
  // Humo: tapa a quien está dentro (y quien está dentro solo ve de muy cerca). Bengala: lo de dentro lo ve todo el mundo.
  const smoky = w.props?.some((p) => p.kind === 'humo');
  const flares = w.props?.some((p) => p.kind === 'bengala');
  const obsSmoke = smoky ? pos.map((p) => smokeAt(w, p)) : [];
  for (const o of w.actors) {
    if (o === a || !o.alive || out.has(o.id)) continue;
    const p = positionAt(o, w.t);
    if (flares && w.phase === 'en_curso' && inFlare(w, p)) {
      out.add(o.id);
      continue;
    }
    const hidden = w.phase === 'en_curso' && isHidden(w, o, p);
    const tSmoke = smoky ? smokeAt(w, p) : undefined;
    // Una antorcha de noche se ve desde mucho más lejos.
    const lit = fog && !!w.night && torchLit(o);
    for (let i = 0; i < observers.length; i++) {
      let r = fog ? Math.max(near, radius[i] * (lit ? 1.8 : 1)) : Infinity;
      if (smoky && (tSmoke || obsSmoke[i]) && tSmoke !== obsSmoke[i]) r = Math.min(r, 1.6);
      else if (smoky && tSmoke && obsSmoke[i]) r = Math.min(r, 2.5);
      if (hidden) r = Math.max(1.5, Math.min(r, radius[i]) * spotFactor(w, observers[i], o, p));
      if (Math.hypot(p.x - pos[i].x, p.y - pos[i].y) <= r) {
        out.add(o.id);
        break;
      }
    }
  }
  return out;
}

export function aliveCount(w: World): number {
  return w.actors.reduce((n, a) => n + (a.alive ? 1 : 0), 0);
}

// ------------------------------------------------------------------ avance
/**
 * Avanza un tick. `now` es la hora real (pausas y votaciones se miden en tiempo real);
 * `eligible` son los usuarios humanos vivos y conectados, que son quienes votan y reanudan.
 */
export function tick(w: World, now: number, eligible: string[]): WorldEvent[] {
  const ev: WorldEvent[] = [];
  if (w.vote && now >= w.vote.endsAt) {
    ev.push({ type: 'votacion', result: 'caducada', byName: w.vote.byName });
    w.vote = null;
  }
  if (w.phase === 'terminada') return ev;
  if (w.paused) {
    evaluateResume(w, now, eligible);
    if (w.paused.resumeAt == null || now < w.paused.resumeAt) return ev;
    w.paused = null;
    ev.push({ type: 'reanudada' });
  }
  w.tick++;
  w.t += TICK_MS;
  if (w.phaseEndsAt != null && w.t >= w.phaseEndsAt) {
    if (w.phase === 'presentacion') {
      w.phase = 'cuenta_atras';
      w.phaseEndsAt = w.t + w.rules.countdownMs;
    } else if (w.phase === 'cuenta_atras') {
      w.phase = 'en_curso';
      w.phaseEndsAt = null;
    }
    ev.push({ type: 'fase', phase: w.phase });
  }
  if (w.phase !== 'en_curso') return ev;
  const night = dayPhase(w.t, dayCycle(w)).night || (w.nightUntil ?? 0) > w.t;
  if (night !== !!w.night) {
    w.night = night;
    ev.push({ type: night ? 'anochece' : 'amanece' });
  }
  beginTickBudget(w);
  try {
    pursuitStep(w, ev);
    if (w.phase === 'en_curso') arenaStep(w, ev);
    if (w.phase === 'en_curso') encountersStep(w, ev);
    if (w.phase === 'en_curso' && w.tick % 10 === 0) survivalStep(w, ev);
    if (w.phase === 'en_curso' && w.tick % 10 === 0) directorStep(w, ev);
    if (w.phase === 'en_curso' && w.tick % 10 === 0) rumorStep(w, ev);
    if (w.phase === 'en_curso' && w.tick % 10 === 0) metricsStep(w);
    if (w.phase === 'en_curso' && w.tick % 10 === 0) ev.push(...finaleStep(w));
    if (w.phase === 'en_curso' && w.tick % 10 === 0) {
      arenaSecond(w, ev);
      pactsStep(w, ev);
      objectivesStep(w, ev);
      missionsStep(w, ev);
    }
    if (w.phase === 'en_curso') busyStep(w, ev);
    if (w.phase === 'en_curso') offersStep(w, ev);
    if (w.phase === 'en_curso') actorsStep(w, ev);
  } finally {
    endTickBudget(w);
  }
  speechTriggers(w, ev);
  return ev;
}

/** Avance de cada participante en un tick: llegadas, regiones, desconexiones y decisiones de la IA. */
function actorsStep(w: World, ev: WorldEvent[]): void {
  for (const a of w.actors) {
    if (!a.alive) continue;
    if (a.route && routeEndTime(a.route) <= w.t) {
      const end = routeEnd(a.route);
      a.x = end.x;
      a.y = end.y;
      a.route = null;
    }
    const p = positionAt(a, w.t);
    trackMove(a, p.x, p.y);
    if (w.map.pois.length) {
      const region = regionAt(w.map, p.x, p.y);
      if (!(a.explored & (1 << region))) {
        a.explored |= 1 << region;
        ev.push({ type: 'descubre', actorId: a.id, region });
        gainFavor(w, a, 'region', ev, 0, true);
        scoutIntel(w, a, region, ev);
      }
    }
    if (a.kind === 'human' && !a.connected && w.rules.disconnectPolicy === 'eliminar' && a.offlineSince != null && w.t - a.offlineSince >= w.rules.disconnectGraceMs) {
      ev.push(...eliminate(w, a.id, 'desconexion'));
      if ((w.phase as MatchPhase) === 'terminada') break;
      continue;
    }
    if ((a.control === 'piloto' || a.control === 'protegido') && w.t >= a.nextThinkAt) ev.push(...think(w, a));
  }
}

// ------------------------------------------------------------------ intenciones
function requireActive(w: World, a: ActorState | undefined): ActorState {
  if (!a) throw new IntentError('No participas en esta partida');
  if (w.phase === 'terminada') throw new IntentError('La partida ha terminado');
  if (!a.alive) throw new IntentError('Has caído: ahora solo puedes mirar');
  if (w.paused) throw new IntentError('La partida está en pausa');
  if (w.phase !== 'en_curso') throw new IntentError('Espera a que termine la cuenta atrás');
  return a;
}

function concat(head: Route | null, tail: Route): Route {
  if (!head) return tail;
  return { cells: [...head.cells, ...tail.cells.slice(2)], times: [...head.times, ...tail.times.slice(1)] };
}

export type PlanResult = { ok: true; route: Route | null; arrival: number } | { ok: false; error: string };

/**
 * La ruta que haría una orden de ir a `to`, sin aplicarla: el tramo en curso hasta la casilla siguiente más
 * el nuevo. La usan el servidor (`moveIntent`) y la vista previa del cliente, así que lo que se ve antes de
 * ir es lo que luego hace el servidor. `route: null` si el destino es esa misma casilla y se queda allí.
 */
export function planRoute(map: GameMap, from: { x: number; y: number; route: Route | null }, to: Cell, t: number, speed: number, costs?: readonly number[], avoid?: ReadonlySet<number>): PlanResult {
  if (!inBounds(map, to.x, to.y)) return { ok: false, error: 'Ese destino está fuera de la arena' };
  const stop = nextStop(from.route, { x: from.x, y: from.y }, t);
  const head = from.route ? truncateAfterCurrent(from.route, t) : null;
  const kept = head && head.times.length > 1 ? head : null;
  if (stop.cell.x === to.x && stop.cell.y === to.y) return { ok: true, route: kept, arrival: stop.time };
  const path = findPath(map, stop.cell, to, undefined, costs, avoid);
  if (!path) return { ok: false, error: 'No hay camino hasta ahí' };
  if (path.length > MAX_ROUTE_CELLS) return { ok: false, error: 'Demasiado lejos para una sola orden: elige un punto más cercano' };
  const route = concat(kept, buildRoute(map, stop.cell, path, stop.time, speed, costs));
  return { ok: true, route, arrival: routeEndTime(route) };
}

/** Ir a una casilla. Si está a mitad de un paso, lo termina y sigue desde ahí. Moverse corta lo que hacía. */
export function moveIntent(w: World, actorId: string, to: Cell): void {
  const a = requireActive(w, actorById(w, actorId));
  if (a.enc != null) throw new IntentError('Estás en pleno combate: para irte, elige Huir');
  if ((a.fx.atrapado ?? 0) > w.t) throw new IntentError(`Estás atrapado: te sueltas en ${Math.ceil((a.fx.atrapado! - w.t) / 1000)} s (o te libera alguien)`);
  if ((a.fx.aturdido ?? 0) > w.t) throw new IntentError('Estás aturdido: espera un momento');
  const plan = planRoute(arenaMap(w), a, to, w.t, effectiveSpeed(a), a.costs, hazardsFor(w, a));
  if (!plan.ok) throw new IntentError(plan.error);
  if (!a.route && plan.route) {
    a.x = plan.route.cells[0];
    a.y = plan.route.cells[1];
  }
  a.route = plan.route;
  a.busy = null;
  a.pursuit = null;
  if (plan.route) a.stance = 'normal';
}

export function stopIntent(w: World, actorId: string): void {
  const a = requireActive(w, actorById(w, actorId));
  a.pursuit = null;
  if (a.route) {
    const r = truncateAfterCurrent(a.route, w.t);
    a.route = r.times.length > 1 ? r : null;
  }
}

/** Cae un participante (combate, sed, hambre, heridas, abandono o desconexión). Si queda uno o ninguno, termina. */
export function eliminate(w: World, actorId: string, cause: EliminationCause, killerId: string | null = null): WorldEvent[] {
  const a = actorById(w, actorId);
  if (!a || !a.alive || w.phase === 'terminada') return [];
  const place = aliveCount(w);
  const pos = positionAt(a, w.t);
  a.x = Math.round(pos.x);
  a.y = Math.round(pos.y);
  a.alive = false;
  a.place = place;
  a.cause = cause;
  a.eliminatedAt = w.t;
  a.route = null;
  a.busy = null;
  a.pursuit = null;
  a.stance = 'normal';
  if (killerId) {
    a.killerId = killerId;
    noteFirstBlood(w, killerId, actorId);
  }
  const ev: WorldEvent[] = [{ type: 'eliminado', actorId, cause, place, ...(killerId ? { killerId } : {}), x: a.x, y: a.y }];
  onDeath(w);
  // Sus cosas quedan en el suelo; sale de su combate (le releva su apoyo) y de su alianza.
  dropAll(w, a);
  leaveEncounter(w, a, ev);
  ev.push(...forgetActor(w, a));
  for (const o of w.actors) if (o.pursuit === a.id) o.pursuit = null;
  ev.push(...resolveNext(w, actorId));
  const remaining = w.actors.filter((x) => x.alive);
  // Victoria de distrito (opción de sala, GDD §2): si los dos últimos son del mismo distrito, ganan juntos.
  const together = !!w.rules.districtVictory && remaining.length === 2 && remaining[0].district === remaining[1].district;
  if (remaining.length > 1 && !together) {
    onElimination(w, actorId);
    ev.push(...finaleCheck(w));
  }
  if (remaining.length <= 1 || together) {
    // Gana quien tiene más salud (y después, más eliminaciones y más favor); su compañero de distrito, con él.
    const sorted = [...remaining].sort((x, y) => y.hp - x.hp || y.kills - x.kills || (y.favor ?? 0) - (x.favor ?? 0));
    const winner = sorted[0] ?? null;
    for (const x of remaining) {
      const p = positionAt(x, w.t);
      x.x = Math.round(p.x);
      x.y = Math.round(p.y);
      x.route = null;
      x.place = 1;
    }
    w.winnerId = winner?.id ?? null;
    w.coWinnerId = together ? (sorted[1]?.id ?? null) : null;
    w.phase = 'terminada';
    w.phaseEndsAt = null;
    w.vote = null;
    w.paused = null;
    ev.push({ type: 'fase', phase: 'terminada' }, { type: 'fin', winnerId: w.winnerId, ...(w.coWinnerId ? { coWinnerId: w.coWinnerId } : {}), ...(winner ? { x: winner.x, y: winner.y } : {}) });
    const cheer = winner ? victoryLine(w, winner) : null;
    if (cheer) ev.push(cheer);
    ev.push(...resolveWinner(w));
  }
  return ev;
}

/**
 * Acciones de la fase 8 (buscar, beber, usar, equipar, tirar, recoger, fabricar, posturas, atacar, combatir,
 * aliarse, responder, abandonar, dar). Las mismas para humanos y bots: la IA también pasa por aquí.
 */
export function actIntent(w: World, actorId: string, act: Act): WorldEvent[] {
  const a = requireActive(w, actorById(w, actorId));
  if ((a.fx.aturdido ?? 0) > w.t && act.type !== 'responder' && act.type !== 'cancelar' && act.type !== 'combate') throw new IntentError('Estás aturdido: espera un momento');
  switch (act.type) {
    case 'buscar':
      return startSearch(w, a);
    case 'beber':
      return startDrink(w, a);
    case 'usar':
      return useItem(w, a, act.item);
    case 'equipar':
      return equipItem(w, a, act.item);
    case 'tirar':
      return dropItem(w, a, act.item, act.n ?? 1);
    case 'recoger':
      return pickUp(w, a, act.drop);
    case 'fabricar':
      return startCraft(w, a, act.recipe);
    case 'postura':
      return setStance(w, a, act.stance);
    case 'atacar':
      return attackIntent(w, a, act.target);
    case 'combate':
      return combatChoice(w, a, act.choice);
    case 'aliarse':
      return proposeAlliance(w, a, act.target);
    case 'responder':
      return respondOffer(w, a, act.offer, act.yes);
    case 'abandonar':
      return leaveAlliance(w, a);
    case 'dar': {
      const t = actorById(w, act.target);
      if (!t) throw new IntentError('No está en la partida');
      const ev = giveItem(w, a, t, act.item, areAllies(w, a.id, t.id));
      if (w.t - (a.sharedAt ?? -Infinity) >= 120_000) {
        a.sharedAt = w.t;
        changeRep(a, 3);
      }
      return ev;
    }
    case 'cancelar':
      a.busy = null;
      a.pursuit = null;
      return [];
    case 'fuego':
      return startFire(w, a);
    case 'trampa':
      return startTrap(w, a, act.item);
    case 'montar':
      return startShelter(w, a);
    case 'lanzar':
      return throwItem(w, a, act.item, act.x, act.y);
    case 'robar':
      return startSteal(w, a, act.target);
    case 'pacto':
      return proposePact(w, a, act.target, act.min);
    case 'trueque':
      return proposeTrade(w, a, act.target, act.give, act.get);
    case 'informar':
      return shareInfo(w, a, act.target);
    case 'mecenas':
      return requestSponsor(w, a, act.item);
    case 'comprar':
      return buyMarket(w, a, act.item);
    case 'liberar':
      return startFree(w, a, act.target);
    case 'burla':
      return taunt(w, a, act.target ?? null);
  }
}

/** Conexión de un humano. Según la configuración de sala, lo lleva el piloto o se queda a cubierto. */
export function setConnected(w: World, actorId: string, connected: boolean): WorldEvent[] {
  const a = actorById(w, actorId);
  if (!a || a.kind !== 'human' || a.connected === connected) return [];
  a.connected = connected;
  if (connected) {
    a.offlineSince = null;
    a.control = 'jugador';
    if (a.route && a.alive) {
      // Lo que planeó el piloto se acaba en el paso actual: el jugador decide desde ahí.
      const r = truncateAfterCurrent(a.route, w.t);
      a.route = r.times.length > 1 ? r : null;
    }
  } else {
    a.offlineSince = w.t;
    if (w.rules.disconnectPolicy === 'piloto') {
      a.control = 'piloto';
      a.nextThinkAt = Math.max(w.t + 1500, a.route ? routeEndTime(a.route) : 0);
    } else {
      a.control = 'protegido';
      if (a.route) {
        const r = truncateAfterCurrent(a.route, w.t);
        a.route = r.times.length > 1 ? r : null;
      }
    }
  }
  return a.alive ? [{ type: 'conexion', actorId, connected }] : [];
}

// ------------------------------------------------------------------ pausa por votación
function votesNeeded(w: World, eligible: string[]): number {
  return w.rules.pauseVote === 'unanimidad' ? eligible.length : Math.floor(eligible.length / 2) + 1;
}

function evaluateVote(w: World, eligible: string[]): WorldEvent[] {
  const v = w.vote;
  if (!v) return [];
  const yes = v.yes.filter((u) => eligible.includes(u)).length;
  const no = v.no.filter((u) => eligible.includes(u)).length;
  const needed = votesNeeded(w, eligible);
  if (yes >= needed) {
    w.vote = null;
    w.paused = { reason: 'votacion', since: 0, ready: [], resumeAt: null };
    return [{ type: 'votacion', result: 'aprobada', byName: v.byName }, { type: 'pausa', reason: 'votacion' }];
  }
  if (no > eligible.length - needed) {
    w.vote = null;
    return [{ type: 'votacion', result: 'rechazada', byName: v.byName }];
  }
  return [];
}

export function proposePause(w: World, userId: string, name: string, eligible: string[], now: number): WorldEvent[] {
  if (w.phase !== 'en_curso') throw new IntentError('Solo se puede pausar con la partida en marcha');
  if (w.paused) throw new IntentError('La partida ya está en pausa');
  if (!eligible.includes(userId)) throw new IntentError('Solo votan los participantes vivos y conectados');
  if (w.vote) return castVote(w, userId, true, eligible);
  w.vote = { byUserId: userId, byName: name, yes: [userId], no: [], endsAt: now + VOTE_MS };
  const ev: WorldEvent[] = [{ type: 'votacion', result: 'abierta', byName: name }];
  const res = evaluateVote(w, eligible);
  const p = w.paused as PauseState | null;
  if (p) p.since = now;
  return [...ev, ...res];
}

export function castVote(w: World, userId: string, yes: boolean, eligible: string[], now = Date.now()): WorldEvent[] {
  const v = w.vote;
  if (!v) throw new IntentError('No hay ninguna votación abierta');
  if (!eligible.includes(userId)) throw new IntentError('Solo votan los participantes vivos y conectados');
  v.yes = v.yes.filter((u) => u !== userId);
  v.no = v.no.filter((u) => u !== userId);
  (yes ? v.yes : v.no).push(userId);
  const res = evaluateVote(w, eligible);
  if (w.paused && w.paused.since === 0) w.paused.since = now;
  return res;
}

function evaluateResume(w: World, now: number, eligible: string[]) {
  const p = w.paused;
  if (!p) return;
  const allReady = eligible.length > 0 && eligible.every((u) => p.ready.includes(u));
  if (allReady && p.resumeAt == null) p.resumeAt = now + RESUME_COUNTDOWN_MS;
  if (!allReady) p.resumeAt = null;
}

export function setResumeReady(w: World, userId: string, ready: boolean, eligible: string[], now: number): void {
  const p = w.paused;
  if (!p) throw new IntentError('La partida no está en pausa');
  if (!eligible.includes(userId)) throw new IntentError('Solo los participantes vivos y conectados deciden cuándo seguir');
  p.ready = p.ready.filter((u) => u !== userId);
  if (ready) p.ready.push(userId);
  evaluateResume(w, now, eligible);
}

/** Tras reiniciar el servidor la partida vuelve en pausa y sin nadie conectado (GDD §3). */
export function pauseForRestart(w: World, now: number): void {
  if (w.phase === 'terminada') return;
  w.vote = null;
  w.paused = { reason: 'reinicio', since: now, ready: [], resumeAt: null };
  for (const a of w.actors) if (a.kind === 'human') setConnected(w, a.id, false);
}

// ------------------------------------------------------------------ vista por destinatario
/** Lo que se le ve hacer (para la figura y la tarjeta). */
function activityOf(w: World, a: ActorState): ActorActivity | null {
  if (a.enc != null) return 'combate';
  if (a.busy && w.t >= a.busy.from) {
    const k = a.busy.kind;
    return k === 'alijo' ? 'buscar' : k === 'esconderse' ? 'esconder' : (k as ActorActivity);
  }
  if (a.stance === 'descansar' || a.stance === 'vigilar') return a.stance;
  if (a.stance === 'esconder' && isHidden(w, a)) return 'esconder';
  return null;
}

/** Estados que se le notan; los íntimos (oculto, envenenado, enfermo) solo los ven él y sus aliados. */
function visibleFx(w: World, a: ActorState, intimate: boolean, self: boolean): StatusKey[] {
  const out: StatusKey[] = [];
  const st = statsOf(a);
  if (a.hp / st.maxHp < SURVIVAL.hurt) out.push('herido');
  if ((a.fx.sangrado ?? 0) > w.t) out.push('sangrado');
  if (a.energy <= 0) out.push('exhausto');
  if (a.stance === 'descansar') out.push('descansando');
  if (a.stance === 'vigilar') out.push('vigilando');
  // Lo que se nota desde fuera: quemaduras, aturdimiento, cojera y estar atrapado.
  for (const s of ['quemado', 'aturdido', 'fractura', 'atrapado'] as const) if ((a.fx[s] ?? 0) > w.t) out.push(s);
  if (intimate) {
    if ((a.fx.envenenado ?? 0) > w.t) out.push('envenenado');
    if ((a.fx.enfermo ?? 0) > w.t) out.push('enfermo');
    if ((a.fx.frio ?? 0) > w.t) out.push('frio');
    if ((a.fx.panico ?? 0) > w.t) out.push('panico');
    if (isHidden(w, a)) out.push('oculto');
  }
  if (self) {
    if (a.water < SURVIVAL.warn) out.push('sediento');
    if (a.food < SURVIVAL.warn) out.push('hambriento');
    if (a.venganza && actorById(w, a.venganza)?.alive) out.push('venganza');
  }
  return out;
}

/** Medidores, inventario, combate y ofertas: solo para el propio personaje. */
function selfView(w: World, a: ActorState): SelfDTO {
  const st = statsOf(a);
  const c = a.route ? routeEnd(a.route) : { x: a.x, y: a.y };
  const status = visibleFx(w, a, true, true).map((key) => {
    const until = (a.fx as Record<string, number | undefined>)[key];
    return until ? { key, until } : { key };
  });
  return {
    hp: Math.round(a.hp),
    maxHp: st.maxHp,
    energy: Math.round(a.energy),
    maxEnergy: st.maxEnergy,
    water: Math.round(a.water),
    food: Math.round(a.food),
    status,
    inv: a.inv.map((x) => ({ ...x })),
    slots: slotsOf(a.inv),
    kg: weightOf(a.inv),
    maxKg: maxKgOf(a),
    eq: { ...a.eq },
    poison: a.poison,
    busy: a.busy ? { kind: activityOf(w, a) ?? 'buscar', until: a.busy.until, label: busyLabel(a.busy) } : null,
    stance: a.stance,
    pursuit: a.pursuit,
    combat: combatView(w, a),
    allies: alliesOf(w, a),
    offers: w.offers
      .filter((o) => o.to === a.id || o.from === a.id)
      .map((o) => ({ id: o.id, from: o.from, to: o.to, kind: o.kind, expiresAt: o.expiresAt, ...(o.min ? { min: o.min } : {}), ...(o.give ? { give: o.give, get: o.get } : {}) })),
    rep: a.rep,
    kills: a.kills,
    ingenio: a.build?.attributes.ingenio ?? 5,
    water_here: a.alive ? waterKind(w, c.x, c.y) : null,
    search_here: a.alive ? searchKind(w, c.x, c.y) : null,
    favor: a.favor ?? 0,
    objective: objectiveView(w, a),
    mission: missionView(a),
    sponsor: (() => {
      const d = w.props.find((p) => p.kind === 'dron' && p.owner === a.id);
      return d ? { item: d.sub ?? '', at: d.at ?? w.t } : null;
    })(),
    market: a.alive && marketNear(w, a),
    shop: SPONSOR_CATALOG.map(([k, , n]) => ({ k, n: n ?? 1, cost: costFor(a, k) ?? 0, market: costFor(a, k, true) ?? 0 })),
    pacts: w.pacts.filter((p) => p.a === a.id || p.b === a.id).map((p) => ({ with: p.a === a.id ? p.b : p.a, until: p.until })),
    relations: relationsFor(w, a, !a.alive),
    fire_here: a.alive && !!fireNear(w, c.x, c.y),
    torch: torchLit(a),
    traps: w.props.filter((p) => p.kind === 'trampa' && p.owner === a.id).length,
    trapMax: trapMax(a),
    tauntAt: a.tauntAt ?? null,
  };
}

function toView(w: World, a: ActorState, self: boolean, seen: boolean, ally = false): ActorView {
  const live = seen && a.alive;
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
    alive: a.alive,
    place: a.place,
    cause: a.cause,
    connected: a.connected,
    control: a.control,
    seen,
    vision: self ? visionAt(w, a, positionAt(a, w.t)) : null,
    explored: self ? a.explored : null,
    move: self ? { speed: effectiveSpeed(a), costs: a.costs } : null,
    x: seen ? a.x : -1,
    y: seen ? a.y : -1,
    route: seen && a.route ? (self ? a.route : routeGlimpse(a.route, w.t)) : null,
    hp: live ? Math.round((a.hp / statsOf(a).maxHp) * 20) / 20 : null,
    weapon: live ? a.eq.w : null,
    act: live ? activityOf(w, a) : null,
    fx: live ? visibleFx(w, a, self || ally, self) : [],
    ally: ally || undefined,
    rep: a.rep,
    foe: live && a.enc != null ? foeOf(w, a) : null,
    ...(live && torchLit(a) ? { torch: true } : {}),
    ...(live && a.tauntAt !== undefined && w.t - a.tauntAt < TAUNT_MS ? { taunt: a.tauntAt } : {}),
    self: self ? selfView(w, a) : null,
  };
}

/**
 * Lo que ve cada uno (GDD §7.4). Con niebla, un vivo solo ve a quien está dentro de su radio de
 * visión; los caídos y quien no juega lo ven todo. Los bots usarán esta misma función (fase 6).
 */
export function computeView(w: World, viewerUserId: string | null): { me: string | null; actors: ActorView[] } {
  const me = viewerUserId ? actorOfUser(w, viewerUserId) : undefined;
  const seen = me && me.alive && w.phase === 'en_curso' ? seenBy(w, me) : null;
  const allies = new Set(me ? alliesOf(w, me) : []);
  const actors = w.actors.map((a) => {
    const self = a.id === me?.id;
    return toView(w, a, self, self || !a.alive || !seen || seen.has(a.id), allies.has(a.id));
  });
  return { me: me?.id ?? null, actors };
}

/**
 * Si quien mira ve ese punto (él o un aliado lo tienen en su radio de visión): así se reparten los combates a
 * los espectadores cercanos (GDD §9.10). Los caídos y quien no juega lo ven todo.
 */
export function seesPoint(w: World, viewerUserId: string | null, x: number, y: number): boolean {
  const me = viewerUserId ? actorOfUser(w, viewerUserId) : undefined;
  if (!me || !me.alive || w.phase !== 'en_curso') return true;
  return [me, ...alliesOf(w, me).map((id) => actorById(w, id)!)].some((o) => {
    const p = positionAt(o, w.t);
    return Math.hypot(p.x - x, p.y - y) <= visionAt(w, o, p);
  });
}

/** Objetos del suelo a la vista de quien mira (o de sus aliados). Los espectadores y los caídos ven todos. */
export function dropsFor(w: World, viewerUserId: string | null): DropDTO[] {
  const me = viewerUserId ? actorOfUser(w, viewerUserId) : undefined;
  const all = !me || !me.alive || w.phase !== 'en_curso';
  const eyes = all ? [] : [me, ...alliesOf(w, me).map((id) => actorById(w, id)!)].map((o) => ({ p: positionAt(o, w.t), r: visionAt(w, o, positionAt(o, w.t)) }));
  const out: DropDTO[] = [];
  for (const d of w.drops) {
    if (all || eyes.some((e) => Math.hypot(d.x - e.p.x, d.y - e.p.y) <= e.r)) out.push({ id: d.id, x: d.x, y: d.y, k: d.k, n: d.n });
  }
  return out;
}

export function pauseDTO(w: World, eligible: string[]): PauseDTO | null {
  return w.paused ? { reason: w.paused.reason, since: w.paused.since, ready: [...w.paused.ready], needed: [...eligible], resumeAt: w.paused.resumeAt } : null;
}

export function voteDTO(w: World, eligible: string[]): VoteDTO | null {
  return w.vote ? { byUserId: w.vote.byUserId, byName: w.vote.byName, yes: [...w.vote.yes], no: [...w.vote.no], needed: votesNeeded(w, eligible), endsAt: w.vote.endsAt } : null;
}

/**
 * Lugares tal como los conoce quien mira: los nombres de las regiones que aún no ha pisado van vacíos, para
 * que no se puedan leer en los datos antes de descubrirlas (GDD §7.4). Los sitios se ven en el mapa igual.
 */
export function poisFor(w: World, viewerUserId: string | null): Poi[] {
  const me = viewerUserId ? w.actors.find((a) => a.userId === viewerUserId) : undefined;
  if (!me || w.phase === 'terminada') return w.map.pois;
  return w.map.pois.map((p) => (p.kind === 'obelisco' || (me.explored & (1 << p.id)) !== 0 ? p : { ...p, name: '' }));
}

export function snapshotFor(w: World, matchId: string, viewerUserId: string | null, now: number, eligible: string[]): MatchSnapshot {
  const view = computeView(w, viewerUserId);
  const watching = !!viewerUserId && !actorOfUser(w, viewerUserId)?.alive;
  return {
    ...(watching ? { predictions: predictionState(w, viewerUserId!) } : {}),
    matchId,
    seed: w.seed,
    map: { size: w.map.size, tiles: encodeTiles(w.map.tiles), heights: encodeTiles(w.map.heights), center: w.map.center, pois: poisFor(w, viewerUserId), rivers: flatPaths(w.map.rivers), roads: flatPaths(w.map.roads) },
    phase: w.phase,
    phaseEndsAt: w.phaseEndsAt,
    clock: { t: w.t, now, running: !w.paused && w.phase !== 'terminada' },
    paused: pauseDTO(w, eligible),
    vote: voteDTO(w, eligible),
    actors: view.actors,
    me: view.me,
    winnerId: w.winnerId,
    visibility: w.rules.visibility,
    day: dayCycle(w),
    drops: dropsFor(w, viewerUserId),
    cache: w.cache,
    stage: w.stage,
    zone: zoneView(w),
    events: eventsView(w),
    marks: marksView(w),
    ...fireView(w),
    props: propsFor(w, viewerUserId),
    flood: [...(w.flood ?? [])],
    rubble: [...(w.rubble ?? [])],
  };
}

const flatPaths = (paths: Cell[][]) => paths.map((p) => p.flatMap((c) => [c.x, c.y]));
const unflatPaths = (paths: number[][] | undefined): Cell[][] => (paths ?? []).map((p) => Array.from({ length: p.length / 2 }, (_, i) => ({ x: p[2 * i], y: p[2 * i + 1] })));

/** Ciclo de día y noche de la partida: empieza de día al acabar la cuenta atrás. */
export function dayCycle(w: World): DayCycle {
  return { dayMs: w.rules.dayMs ?? 480_000, nightMs: w.rules.nightMs ?? 240_000, startAt: w.rules.presentationMs + w.rules.countdownMs };
}

// ------------------------------------------------------------------ instantáneas
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export interface WorldJSON extends Omit<World, 'map' | 'rng'> {
  map: { size: number; tiles: string; heights?: string; center: Cell; pois?: Poi[]; rivers?: number[][]; roads?: number[][] };
  rng: RngState;
}

export function serializeWorld(w: World): WorldJSON {
  const map = { size: w.map.size, tiles: encodeTiles(w.map.tiles), heights: encodeTiles(w.map.heights), center: { ...w.map.center }, pois: clone(w.map.pois), rivers: flatPaths(w.map.rivers), roads: flatPaths(w.map.roads) };
  return { ...clone({ ...w, map: undefined, rng: undefined }), map, rng: w.rng.state() } as WorldJSON;
}

export function restoreWorld(j: WorldJSON): World {
  const tiles = decodeTiles(j.map.tiles);
  const map: GameMap = {
    size: j.map.size,
    tiles,
    // Partidas anteriores a la fase 7: relieve aproximado y sin puntos de interés.
    heights: j.map.heights ? decodeTiles(j.map.heights) : heightsFromTiles(tiles),
    center: { ...j.map.center },
    pois: j.map.pois ? clone(j.map.pois) : [],
    rivers: unflatPaths(j.map.rivers),
    roads: unflatPaths(j.map.roads),
  };
  const w = { ...clone(j), map, rng: new Rng(j.rng) } as World;
  // Partidas guardadas por la 0.4: siguen con las reglas de entonces (sin ventajas de terreno).
  for (const a of w.actors) {
    a.costs ??= TERRAIN.map((t) => t.cost);
    a.visionBy ??= TERRAIN.map(() => a.vision);
    a.explored ??= 1;
    initSurvival(a); // y las anteriores a la 0.7, con los medidores llenos y sin inventario
    a.favor ??= 0;
  }
  const fresh = { ...emptyPhase8(map, w.actors.length), ...emptyPhase9(w.seed, map, w.rules), ...emptyRest() };
  for (const k of Object.keys(fresh) as (keyof typeof fresh)[]) (w as unknown as Record<string, unknown>)[k] ??= fresh[k];
  return w;
}

export function hashWorld(w: World): number {
  return hashString(JSON.stringify(serializeWorld(w)));
}
