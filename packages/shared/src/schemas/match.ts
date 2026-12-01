import { z } from 'zod';
import type { Look, Portrait } from './character.js';
import type { Gender } from '../game/districts.js';
import { STANCES, type Stance, type StatusKey } from '../game/survival.js';
import type { EventDTO, MarkDTO, MatchStage, ZoneDTO } from '../game/director.js';
import type { PropDTO, RelationDTO } from '../game/arena.js';
import type { MissionDTO, ObjectiveDTO } from '../game/favor.js';

/**
 * Protocolo de partida (GDD §3). El servidor es la autoridad: el cliente solo envía intenciones
 * y dibuja lo que recibe. El movimiento viaja como rutas con hora de llegada a cada casilla,
 * así el cliente interpola sin saltos aunque reciba los fotogramas a 5 Hz.
 */

// ---------- Cargas cliente → servidor ----------
export const MovePayload = z.object({ x: z.number().int().min(0).max(255), y: z.number().int().min(0).max(255) });
export const VotePayload = z.object({ yes: z.boolean() });
export const ResumePayload = z.object({ ready: z.boolean() });

/** Lo que se puede elegir en cada ronda de un combate (GDD §9.3). Golpe brutal y contraataque son habilidades. */
export const COMBAT_CHOICES = ['atacar', 'brutal', 'defender', 'esquivar', 'contraataque', 'acercarse', 'alejarse', 'huir', 'intimidar', 'curarse', 'tregua'] as const;
export type CombatChoice = (typeof COMBAT_CHOICES)[number];

const Key = z.string().min(1).max(40);
/**
 * Acciones de la fase 8 (GDD §6, §8–§10). Una sola carga con `type`: el motor valida cada una (objeto conocido,
 * alcance, aliados…) igual para humanos y bots.
 */
export const ActPayload = z.discriminatedUnion('type', [
  z.object({ type: z.literal('buscar') }),
  z.object({ type: z.literal('beber') }),
  z.object({ type: z.literal('usar'), item: Key }),
  z.object({ type: z.literal('equipar'), item: Key }),
  z.object({ type: z.literal('tirar'), item: Key, n: z.number().int().min(1).max(99).optional() }),
  z.object({ type: z.literal('recoger'), drop: z.number().int().min(0) }),
  z.object({ type: z.literal('fabricar'), recipe: Key }),
  z.object({ type: z.literal('postura'), stance: z.enum(STANCES) }),
  z.object({ type: z.literal('atacar'), target: Key }),
  z.object({ type: z.literal('combate'), choice: z.enum(COMBAT_CHOICES) }),
  z.object({ type: z.literal('aliarse'), target: Key }),
  z.object({ type: z.literal('responder'), offer: z.number().int().min(0), yes: z.boolean() }),
  z.object({ type: z.literal('abandonar') }),
  z.object({ type: z.literal('dar'), target: Key, item: Key }),
  z.object({ type: z.literal('cancelar') }),
  // Fase 8 completa: fuego, trampas, refugio, lanzar, robar, pactos, trueques e información.
  z.object({ type: z.literal('fuego') }),
  z.object({ type: z.literal('trampa'), item: Key }),
  z.object({ type: z.literal('montar') }),
  z.object({ type: z.literal('lanzar'), item: Key, x: z.number().int().min(0).max(255), y: z.number().int().min(0).max(255) }),
  z.object({ type: z.literal('robar'), target: Key }),
  z.object({ type: z.literal('pacto'), target: Key, min: z.union([z.literal(5), z.literal(10), z.literal(15)]) }),
  z.object({ type: z.literal('trueque'), target: Key, give: Key, get: Key }),
  z.object({ type: z.literal('informar'), target: Key }),
  // Fase 9 completa: mecenas, mercado negro y liberar a quien está atrapado.
  z.object({ type: z.literal('mecenas'), item: Key }),
  z.object({ type: z.literal('comprar'), item: Key }),
  z.object({ type: z.literal('liberar'), target: Key }),
  // 0.9.1: gesto de burla (a alguien a quien ves, o al aire).
  z.object({ type: z.literal('burla'), target: Key.optional() }),
]);
export type Act = z.infer<typeof ActPayload>;

// ---------- Estado visible ----------
export type MatchPhase = 'presentacion' | 'cuenta_atras' | 'en_curso' | 'terminada';
/** Por qué cae alguien. «heridas»: desangrado o envenenado fuera de un combate. */
export type EliminationCause = 'abandono' | 'desconexion' | 'combate' | 'sed' | 'hambre' | 'heridas' | 'zona' | 'evento' | 'trampa' | 'explosivo';
/** Quién mueve al personaje: su jugador, el piloto automático o nadie (a cubierto). */
export type ActorControl = 'jugador' | 'piloto' | 'protegido';

/** Ruta: casillas en pares x,y y hora de llegada a cada una, en ms de reloj de partida. */
export interface RouteDTO {
  cells: number[];
  times: number[];
}

export interface ActorView {
  id: string;
  kind: 'human' | 'bot';
  userId: string | null;
  name: string;
  epithet: string | null;
  color: string;
  frame: string;
  portrait: Portrait;
  /** Apariencia elegida en el editor (si la hay). */
  look?: Look | null;
  district: number;
  gender: Gender;
  alive: boolean;
  /** Puesto final (1 = ganador). Se fija al caer o al terminar. */
  place: number | null;
  cause: EliminationCause | null;
  connected: boolean;
  control: ActorControl;
  /** false con niebla de guerra si queda fuera de tu vista: entonces no hay posición. */
  seen: boolean;
  /** Radio de visión en casillas (con terreno y noche): solo el del propio personaje. */
  vision: number | null;
  /** Regiones descubiertas (bit i = región i): solo el propio personaje. */
  explored?: number | null;
  /** Velocidad y coste de cada terreno: solo el propio personaje, para prever sus rutas igual que el servidor. */
  move?: { speed: number; costs: number[] } | null;
  /** Casilla donde empieza su ruta, o donde está si no se mueve (−1 si no se ve). */
  x: number;
  y: number;
  route: RouteDTO | null;
  /** Salud (0–1, a pasos de 0,05) de quien se ve: GDD §5.4, «la salud si es visible». */
  hp?: number | null;
  /** Arma en la mano (se ve). */
  weapon?: string | null;
  /** Lo que se le ve hacer, para la figura: buscar, beber, fabricar, curarse, combatir o una postura. */
  act?: ActorActivity | null;
  /** Estados que se le notan (herido, sangrando, agotado…); «oculto» solo lo ven él y sus aliados. */
  fx?: StatusKey[];
  /** Es aliado de quien mira. Las alianzas son secretas para los demás. */
  ally?: boolean;
  /** Reputación pública 0–100 (GDD §10). */
  rep?: number;
  /** Con quién pelea ahora, si se le ve pelear. */
  foe?: string | null;
  /** Lleva una antorcha encendida (se le ve la luz). */
  torch?: boolean;
  /** Se está burlando: hora de reloj de partida a la que empezó el gesto (solo mientras dura). */
  taunt?: number;
  /** Solo el propio personaje: medidores, inventario, combate y ofertas. */
  self?: SelfDTO | null;
}

export type ActorActivity = 'buscar' | 'investigar' | 'beber' | 'fabricar' | 'curarse' | 'combate' | 'descansar' | 'vigilar' | 'esconder' | 'fuego' | 'trampa' | 'montar' | 'robar' | 'liberar';

export interface StackDTO {
  k: string;
  n: number;
  u?: number;
}

/** Combate en curso visto por uno de sus participantes (GDD §9.10). */
export interface CombatDTO {
  id: number;
  foe: string;
  /** Apoyos de cada lado (aliados o espontáneos que se han unido). */
  allies: string[];
  enemies: string[];
  /** true si solo apoyas: no te pueden golpear, pero tampoco eliges la acción. */
  support: boolean;
  distance: 'cerca' | 'lejos';
  round: number;
  /** Cuándo se resuelve la siguiente ronda (ms de juego). */
  nextAt: number;
  foeHp: number;
  /** Lo que tienes elegido para la próxima ronda; null = lo decide tu estrategia. */
  chosen: CombatChoice | null;
  /** Acciones disponibles ahora (habilidades sin gastar, con qué curarse…). */
  can: CombatChoice[];
  /** Últimas líneas del combate. */
  log: string[];
  /** Todos los que pelean (GDD §9.9): de qué bando, su salud (0–1) y contra quién se bate cada uno. */
  roster?: { id: string; mine: boolean; hp: number; vs: string | null }[];
}

export interface OfferDTO {
  id: number;
  from: string;
  to: string;
  kind: 'alianza' | 'pacto' | 'trueque';
  expiresAt: number;
  /** Pacto: minutos. Trueque: lo que da quien propone y lo que pide. */
  min?: number;
  give?: string;
  get?: string;
}

export interface SelfDTO {
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  water: number;
  food: number;
  /** Estados con su hora de fin (ms de juego) si la tienen. */
  status: { key: StatusKey; until?: number }[];
  inv: StackDTO[];
  slots: number;
  kg: number;
  maxKg: number;
  eq: { w: string | null; a: string | null };
  /** Golpes envenenados que le quedan al arma. */
  poison: number;
  busy: { kind: ActorActivity; until: number; label: string } | null;
  stance: Stance;
  /** A quién persigue para atacar. */
  pursuit: string | null;
  combat: CombatDTO | null;
  allies: string[];
  /** Ofertas que te han hecho y la que has hecho tú. */
  offers: OfferDTO[];
  rep: number;
  kills: number;
  /** Ingenio del personaje (algunas recetas lo piden). */
  ingenio: number;
  /** Beber aquí es posible (orilla, río o manantial al lado) y si el agua es potable. */
  water_here: 'potable' | 'turbia' | null;
  /** Qué rinde buscar aquí: alijo del Obelisco, un punto de interés, el terreno o nada (agotado). */
  search_here: 'alijo' | 'lugar' | 'terreno' | 'agotado' | null;
  /** Fase 9: favor del público, objetivo secreto, misión de un evento y envío de mecenas en camino. */
  favor?: number;
  objective?: ObjectiveDTO | null;
  mission?: MissionDTO | null;
  sponsor?: { item: string; at: number } | null;
  /** Al lado de un mercado negro abierto (se puede comprar). */
  market?: boolean;
  /** Catálogo de mecenas con su precio para este personaje (Carisma, Showman) y el del mercado negro. */
  shop?: { k: string; n: number; cost: number; market: number }[];
  /** Pactos de no agresión en vigor. */
  pacts?: { with: string; until: number }[];
  /** Historial de relaciones que conoce (las públicas, las suyas y las de su alianza). */
  relations?: RelationDTO[];
  /** Hay un fuego encendido al lado (se puede cocinar y hervir); si lleva la antorcha encendida; trampas puestas. */
  fire_here?: boolean;
  torch?: boolean;
  traps?: number;
  trapMax?: number;
  /** Hora de tu último gesto de burla (0.9.1), para la espera del botón. */
  tauntAt?: number | null;
}

/** Objetos tirados en el suelo (al soltarlos o al caer alguien). */
export interface DropDTO {
  id: number;
  x: number;
  y: number;
  k: string;
  n: number;
}

export interface PauseDTO {
  reason: 'votacion' | 'reinicio';
  /** Hora real (ms) en que empezó. */
  since: number;
  /** Usuarios que ya han pulsado «Listo» para seguir. */
  ready: string[];
  /** Usuarios conectados que deben pulsarlo. */
  needed: string[];
  /** Hora real en que se reanuda (cuenta atrás de 3 s), o null. */
  resumeAt: number | null;
}

export interface VoteDTO {
  byUserId: string;
  byName: string;
  yes: string[];
  no: string[];
  /** Votos a favor necesarios. */
  needed: number;
  endsAt: number;
}

export interface PoiDTO {
  id: number;
  /** Vacío mientras no lo hayas descubierto (salvo el Obelisco y al terminar la partida). */
  name: string;
  kind: 'ruinas' | 'poblado' | 'cueva' | 'manantial' | 'obelisco';
  x: number;
  y: number;
}

export interface MatchMapDTO {
  size: number;
  /** Casillas en base64, una por byte (ids de terreno). */
  tiles: string;
  /** Alturas 0–255 en base64, una por casilla (relieve del mapa ilustrado). Vacío en partidas de la 0.5. */
  heights?: string;
  center: { x: number; y: number };
  /** Puntos de interés; cada uno da nombre a su región (la casilla más cercana manda). El 0 es el Obelisco. */
  pois?: PoiDTO[];
  /** Recorridos de ríos y caminos, cada uno como [x0, y0, x1, y1, …]. */
  rivers?: number[][];
  roads?: number[][];
}

/** Ciclo de día y noche: empieza de día al acabar la cuenta atrás (ms de juego). */
export interface DayCycleDTO {
  dayMs: number;
  nightMs: number;
  startAt: number;
}

/** Reloj de partida: t (ms de juego) medido en el instante now (ms reales del servidor). */
export interface MatchClock {
  t: number;
  now: number;
  running: boolean;
}

/** Pronósticos de quien mira (0.9.3): lo que tiene pendiente y sus aciertos. */
export interface PredictionStateDTO {
  ganador: string | null;
  siguiente: string | null;
  hits: number;
  tries: number;
}

export const PredictPayload = z.object({ kind: z.enum(['ganador', 'siguiente']), target: z.string().min(1).max(40) });

export interface MatchSnapshot {
  /** 0.9.3: los pronósticos de quien mira (si no está vivo en la partida). */
  predictions?: PredictionStateDTO;
  matchId: string;
  seed: string;
  map: MatchMapDTO;
  phase: MatchPhase;
  /** Fin de la fase de presentación o de cuenta atrás, en ms de juego. */
  phaseEndsAt: number | null;
  clock: MatchClock;
  paused: PauseDTO | null;
  vote: VoteDTO | null;
  actors: ActorView[];
  /** Id del personaje propio, o null si solo se mira. */
  me: string | null;
  winnerId: string | null;
  visibility: 'visible' | 'parcial' | 'niebla';
  day?: DayCycleDTO;
  /** Objetos en el suelo a la vista. */
  drops?: DropDTO[];
  /** Objetos que quedan en el alijo del Obelisco. */
  cache?: number;
  /** Fase 9: etapa de la partida, zona segura, eventos en curso y marcas públicas del mapa. */
  stage?: MatchStage;
  zone?: ZoneDTO | null;
  events?: EventDTO[];
  marks?: MarkDTO[];
  /** Casillas ardiendo y convertidas en ceniza (índices y·lado + x). */
  fire?: number[];
  ash?: number[];
  /** Fuegos, trampas, refugios, humo, bengalas, explosivos, drones, bestias, minas… a la vista de quien mira. */
  props?: PropDTO[];
  /** Casillas inundadas (cuentan como agua) y cortadas por un derrumbe (no se pasa). */
  flood?: number[];
  rubble?: number[];
}

/** Fotograma incremental: solo los personajes que han cambiado para este destinatario. */
export interface MatchFrame {
  matchId: string;
  phase: MatchPhase;
  phaseEndsAt: number | null;
  clock: MatchClock;
  paused: PauseDTO | null;
  vote: VoteDTO | null;
  winnerId: string | null;
  actors: ActorView[];
  gone: string[];
  /** Solo si han cambiado: los objetos en el suelo a la vista (lista completa). */
  drops?: DropDTO[];
  cache?: number;
  stage?: MatchStage;
  zone?: ZoneDTO | null;
  events?: EventDTO[];
  marks?: MarkDTO[];
  /** Solo si han cambiado (pueden ser cientos de casillas). */
  fire?: number[];
  ash?: number[];
  props?: PropDTO[];
  flood?: number[];
  rubble?: number[];
}

export interface MatchEventDTO {
  kind:
    | 'fase'
    | 'eliminado'
    | 'pausa'
    | 'reanudada'
    | 'votacion'
    | 'fin'
    | 'conexion'
    | 'descubre'
    | 'anochece'
    | 'amanece'
    | 'dice'
    | 'nota'
    | 'ataque'
    | 'combate'
    | 'fincombate'
    | 'traicion'
    | 'alianza'
    | 'oferta'
    | 'respuesta'
    | 'evento'
    | 'zona'
    | 'etapa'
    | 'pacto'
    | 'explosion'
    | 'burla'
    | 'rumor'
    | 'pronostico'
    | 'final';
  /** «pronostico» (solo a quien mira): de quién es y, al resolverse, si acertó. */
  pred?: { userId: string; kind: 'ganador' | 'siguiente'; result?: 'acierto' | 'fallo' };
  /** Texto para el registro de la partida («Nombre: «frase»» en las frases de los bots). */
  text: string;
  at: number;
  /** Frases de los bots: quién habla y la frase sola, para el bocadillo sobre su cabeza. */
  actorId?: string;
  say?: string;
  /** «descubre»: el lugar al que se ha llegado, con su nombre (la instantánea no lo trae hasta entonces). */
  poi?: { id: number; name: string };
  /** «fin»: todos los lugares con su nombre. */
  pois?: PoiDTO[];
  /** «combate»: las líneas de la ronda. */
  lines?: string[];
  /** «oferta»: la oferta, para responder desde el aviso. */
  offer?: OfferDTO;
  /** Combates y emboscadas: dónde ha sido. */
  x?: number;
  y?: number;
  /** «eliminado»: quién cae (para la figura) y quién le ha vencido. */
  killerId?: string | null;
}
