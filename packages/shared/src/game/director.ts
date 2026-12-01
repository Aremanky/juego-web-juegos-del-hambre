/**
 * Fase 9 (GDD §2, §7.3 y §12): etapas de la partida, zona segura y catálogo de eventos del Director de los
 * Arquitectos. Aquí van los datos y la geometría que comparten el motor (que decide) y el cliente (que pinta
 * el círculo interpolado sin esperar al servidor).
 */

/** Etapas de una partida (GDD §2). */
export const MATCH_STAGES = ['estallido', 'desarrollo', 'intensificacion', 'final'] as const;
export type MatchStage = (typeof MATCH_STAGES)[number];
export const STAGE_LABEL: Record<MatchStage, string> = {
  estallido: 'Estallido',
  desarrollo: 'Desarrollo',
  intensificacion: 'Intensificación',
  final: 'Final',
};

/** Duración objetivo por ritmo (centro de la horquilla del GDD §3); la Ilimitada no cierra la zona. */
export const TARGET_MS: Record<'rapida' | 'estandar' | 'larga' | 'ilimitada', number | null> = {
  rapida: 20 * 60_000,
  estandar: 40 * 60_000,
  larga: 90 * 60_000,
  ilimitada: null,
};

/** Velocidad de la zona (opción de sala): multiplica la duración objetivo. */
export const ZONE_SPEED: Record<'desactivada' | 'lenta' | 'normal' | 'rapida', number | null> = {
  desactivada: null,
  lenta: 1.25,
  normal: 1,
  rapida: 0.75,
};

export const ESTALLIDO_MS = 3 * 60_000;

/**
 * Zona segura: cinco cierres. El primero avisa al 45 % de la duración objetivo y el último termina hacia el
 * 90 %. Cada cierre avisa 30 s antes y se cierra en 60–90 s; fuera se pierde un porcentaje de la salud máxima
 * por minuto que crece con cada etapa, sin pasar nunca del 35 % por minuto (GDD §12, reglas contra la
 * injusticia).
 */
export const ZONE = {
  firstAt: 0.45,
  span: 0.45,
  warnMs: 30_000,
  minCloseMs: 60_000,
  maxCloseMs: 90_000,
  /** Radio de cada etapa como fracción del lado del mapa. */
  radii: [0.4, 0.28, 0.18, 0.1, 0.035],
  /** Salud máxima perdida por minuto fuera, por etapa. */
  damagePerMin: [0.1, 0.15, 0.22, 0.3, 0.35],
} as const;

/** Tope de daño de los eventos y la zona a una persona: 35 % de su salud máxima por minuto. */
export const EVENT_DAMAGE_CAP = 0.35;

export interface ZoneCircle {
  x: number;
  y: number;
  r: number;
}

/** Lo que se sabe de la zona: el círculo actual (de dónde viene y a dónde va) y cuándo cambia. */
export interface ZoneDTO {
  /** Etapa de cierre (0 = aún entera; 1–5 = cierres). */
  stage: number;
  stages: number;
  from: ZoneCircle;
  to: ZoneCircle;
  /** Aviso del siguiente cierre, inicio y fin del cierre en curso (ms de juego). */
  warnAt: number;
  closeAt: number;
  doneAt: number;
  /** Salud máxima por minuto que quita fuera ahora mismo (fracción). */
  damage: number;
}

/** Círculo en el instante t: quieto antes de cerrar, interpolado mientras cierra, el nuevo después. */
export function zoneCircleAt(z: Pick<ZoneDTO, 'from' | 'to' | 'closeAt' | 'doneAt'>, t: number): ZoneCircle {
  if (t <= z.closeAt) return z.from;
  if (t >= z.doneAt) return z.to;
  const k = (t - z.closeAt) / Math.max(1, z.doneAt - z.closeAt);
  return { x: z.from.x + (z.to.x - z.from.x) * k, y: z.from.y + (z.to.y - z.from.y) * k, r: z.from.r + (z.to.r - z.from.r) * k };
}

export const insideZone = (c: ZoneCircle, x: number, y: number) => Math.hypot(x - c.x, y - c.y) <= c.r;

/** Multiplicador de frecuencia de eventos por intensidad de sala. */
export const EVENT_INTENSITY: Record<'baja' | 'media' | 'alta' | 'caos', number> = { baja: 0.6, media: 1, alta: 1.5, caos: 2.4 };

export const EVENT_KEYS = [
  'suministros',
  'reabastecimiento',
  'desafio',
  'niebla',
  'eclipse',
  'calor',
  'helada',
  'tormenta',
  'incendio',
  'lluvia',
  'clemencia',
  'ojo',
  'recompensa',
  'acampada',
  'silencio',
  'bestias',
  'inundacion',
  'derrumbe',
  'temblor',
  'minas',
  'sellado',
  'mercado',
  'rumor',
  'dilema',
  'tregua',
  'mision',
  'cenizas',
  'intercambio',
  'espejismo',
  'marea',
  'noche',
  'loteria',
] as const;
export type EventKey = (typeof EVENT_KEYS)[number];

export type EventCategory = 'ambiental' | 'organizacion' | 'social' | 'inesperado';

export const EVENT_INFO: Record<EventKey, { name: string; cat: EventCategory; desc: string }> = {
  suministros: { name: 'Envío de suministros', cat: 'organizacion', desc: 'Una caja con buen botín cae en el punto marcado.' },
  reabastecimiento: { name: 'Reabastecimiento del Obelisco', cat: 'organizacion', desc: 'El alijo del Obelisco vuelve a llenarse.' },
  desafio: { name: 'Gran desafío', cat: 'organizacion', desc: 'El primero en llegar al punto marcado se lleva el premio.' },
  niebla: { name: 'Niebla espesa', cat: 'ambiental', desc: 'Se ve mucho menos (×0,4).' },
  eclipse: { name: 'Eclipse', cat: 'inesperado', desc: 'Oscuridad durante un minuto.' },
  calor: { name: 'Ola de calor', cat: 'ambiental', desc: 'La sed corre dos veces y media más rápido.' },
  helada: { name: 'Helada nocturna', cat: 'ambiental', desc: 'Fuera de refugio y sin descansar, el frío cansa y hiere.' },
  tormenta: { name: 'Tormenta eléctrica', cat: 'ambiental', desc: 'Caen rayos con 3 s de aviso. El Distrito V no los teme.' },
  incendio: { name: 'Incendio forestal', cat: 'ambiental', desc: 'El fuego se extiende por bosque y pradera y deja ceniza.' },
  lluvia: { name: 'Lluvia torrencial', cat: 'ambiental', desc: 'Apaga los incendios y disimula los pasos.' },
  clemencia: { name: 'Ronda de clemencia', cat: 'inesperado', desc: '+20 % de salud para todos.' },
  ojo: { name: 'El Ojo de los Arquitectos', cat: 'social', desc: 'Todos ven a todos durante 10 s.' },
  recompensa: { name: 'Recompensa por el líder', cat: 'social', desc: 'Quien más ha eliminado aparece en el mapa cada 30 s.' },
  acampada: { name: 'Cazador de los Arquitectos', cat: 'organizacion', desc: 'Quien lleva mucho rato en el mismo sitio aparece en el mapa.' },
  silencio: { name: 'Silencio', cat: 'inesperado', desc: 'Nadie puede hablar durante 2 min.' },
  bestias: { name: 'Manada de bestias', cat: 'ambiental', desc: 'Cazan por el olfato y temen el fuego. Se pueden abatir.' },
  inundacion: { name: 'Inundación', cat: 'ambiental', desc: 'Las orillas de la zona marcada quedan bajo el agua 3 min.' },
  derrumbe: { name: 'Derrumbe', cat: 'ambiental', desc: 'Las rocas cortan el paso en la zona marcada unos minutos.' },
  temblor: { name: 'Temblor', cat: 'ambiental', desc: 'La tierra aturde a todos y abre una cueva con botín.' },
  minas: { name: 'Campo de minas', cat: 'organizacion', desc: 'Minas ocultas en la zona marcada. Buscar las descubre.' },
  sellado: { name: 'Sector sellado', cat: 'organizacion', desc: 'Dentro del sector marcado se pierde salud: sal de ahí.' },
  mercado: { name: 'Mercado negro', cat: 'organizacion', desc: 'Un puesto vende lo de los mecenas a mitad de favor.' },
  rumor: { name: 'Rumor', cat: 'social', desc: 'Los Arquitectos airean una alianza o un objetivo secreto.' },
  dilema: { name: 'Dilema', cat: 'social', desc: 'Alguien queda atrapado y cae un suministro lejos: ¿liberarle o ir a por él?' },
  tregua: { name: 'Tregua forzada', cat: 'social', desc: 'Un minuto sin poder atacar. Al final, un premio para todos.' },
  mision: { name: 'Misión secreta', cat: 'social', desc: 'Cada uno recibe un punto al que llegar: hay premio.' },
  cenizas: { name: 'Lluvia de ceniza', cat: 'inesperado', desc: 'Se ve peor y cuesta respirar: se recupera menos energía.' },
  intercambio: { name: 'Intercambio forzoso', cat: 'inesperado', desc: 'Los Arquitectos cambian objetos de unas mochilas a otras.' },
  espejismo: { name: 'Espejismo', cat: 'inesperado', desc: 'Tres cajas y solo una es real. Con Instinto 7 se notan las falsas.' },
  marea: { name: 'Marea creciente', cat: 'inesperado', desc: 'El agua sube poco a poco en la zona marcada y luego baja.' },
  noche: { name: 'Noche eterna', cat: 'inesperado', desc: 'Tres minutos de noche cerrada, sea la hora que sea.' },
  loteria: { name: 'Lotería del favor', cat: 'inesperado', desc: 'Los que van por detrás reciben favor del público.' },
};

/** Evento en curso tal como lo ven todos (los eventos son públicos: es la tele de la Ciudadela). */
export interface EventDTO {
  id: number;
  key: EventKey;
  phase: 'aviso' | 'activo';
  /** Fin del aviso y del evento (ms de juego). */
  startsAt: number;
  until: number;
  /** Zona afectada, si no es toda la arena. */
  x?: number;
  y?: number;
  r?: number;
  /** Sector sellado: [x0, y0, x1, y1] (casillas, ambos incluidos). */
  rect?: [number, number, number, number];
}

/** Marcas públicas del mapa: cajas anunciadas, desafíos, rayos a punto de caer y posiciones reveladas. */
export interface MarkDTO {
  /** 0.9.3: «ruido», un rastro sin nombre (una pelea, una explosión, alguien rebuscando en un lugar). */
  kind: 'caja' | 'desafio' | 'rayo' | 'posicion' | 'mercado' | 'jaula' | 'ruido';
  x: number;
  y: number;
  /** Rayo: cuándo cae. Posición: cuándo se tomó. */
  at?: number;
  /** Posición revelada: de quién. */
  actorId?: string;
}

/** Kit de inicio «Básico» (opción de sala). */
export const BASIC_KIT: readonly (readonly [string, number])[] = [
  ['vendas', 1],
  ['aguaPotable', 1],
  ['racion', 1],
];
