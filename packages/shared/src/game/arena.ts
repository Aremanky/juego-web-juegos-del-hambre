/**
 * Lo que hay sobre la arena además de los participantes (GDD §4, §6, §8 y §12): fuegos, trampas, refugios,
 * humo, bengalas, explosivos, drones de mecenas, bestias, minas, cuevas nuevas y las cajas del espejismo.
 * El motor decide quién ve cada cosa (una trampa, solo su dueño y su alianza; el humo, a 25 casillas…) y
 * manda a cada uno su lista; el cliente solo la dibuja.
 */
export const PROP_KINDS = ['fuego', 'trampa', 'refugio', 'humo', 'bengala', 'explosivo', 'dron', 'bestia', 'mina', 'cueva', 'espejismo', 'mision'] as const;
export type PropKind = (typeof PROP_KINDS)[number];

export interface PropDTO {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  /** Radio (humo, bengala). */
  r?: number;
  /** Dueño (fuego, trampa, refugio, explosivo, dron, misión). */
  owner?: string;
  /** Tipo concreto: la trampa (lazo o pinchos) o el objeto que trae el dron. */
  sub?: string;
  /** Explosivo: cuándo estalla. Dron: cuándo llega. */
  at?: number;
  until?: number;
  /** Bestia: salud que le queda (0–1). */
  hp?: number;
  /** Espejismo: falsa (solo lo sabe quien tiene Instinto 7 o más). */
  fake?: boolean;
}

/** Cifras de las fases 8 y 9 para lo que se monta o se lanza en la arena. */
export const ARENA = {
  /** Un fuego dura 3 min; su humo se ve a 25 casillas (GDD §4) y da calor y luz a 2,5. */
  fireMs: 180_000,
  smokeSight: 25,
  fireWarmth: 2.5,
  /** Trampas activas por persona (Trampero: una más). */
  trapMax: 2,
  /** Lazo: atrapa unos segundos. Pinchos: daño, sangrado y quizá fractura. */
  snareMs: 6_000,
  snareDamage: 6,
  spikeDamage: 22,
  /** Buscar descubre trampas y minas a esta distancia. */
  revealRadius: 2.5,
  /** Bomba de humo y bengala. */
  smokeMs: 25_000,
  smokeRadius: 2.5,
  flareMs: 30_000,
  flareRadius: 7,
  flareRange: 14,
  /** Explosivo: alcance del lanzamiento, mecha, radio y daño en el centro y en el borde. */
  blastRange: 6,
  blastFuseMs: 2_000,
  blastRadius: 2.2,
  blastDamage: 45,
  blastEdge: 14,
  /** Antorcha: segundos de llama. */
  torchSecs: 300,
  /** Robar: a esta distancia o menos. */
  stealReach: 1.6,
  /** Bestias: velocidad (casillas/s), salud, daño y cadencia, olfato y lo que temen el fuego. */
  beastSpeed: 1.15,
  beastHp: 45,
  beastDamage: 7,
  beastEveryMs: 1_600,
  beastSense: 12,
  beastFear: 3,
  /** El dron del mecenas se ve a esta distancia. */
  droneSight: 12,
} as const;

/** Entradas del historial de relaciones de la partida (GDD §10). */
export const RELATION_KINDS = ['alianza', 'abandono', 'traicion', 'pacto', 'pactoRoto', 'pactoCumplido', 'trueque', 'robo', 'informacion', 'regalo', 'rescate', 'rumor'] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

export interface RelationDTO {
  t: number;
  kind: RelationKind;
  a: string;
  b: string;
  /** Pública (traiciones, pactos rotos, rumores) o solo de quienes estaban. */
  pub?: boolean;
  /** Objeto (trueque, robo, regalo) o minutos (pacto). */
  item?: string;
  min?: number;
}

export const RELATION_TEXT: Record<RelationKind, (a: string, b: string, extra?: string) => string> = {
  alianza: (a, b) => `${a} y ${b} se alían`,
  abandono: (a, b) => `${a} deja la alianza con ${b}`,
  traicion: (a, b) => `${a} traiciona a ${b}`,
  pacto: (a, b, x) => `${a} y ${b} firman un pacto de no agresión${x ? ` de ${x} min` : ''}`,
  pactoRoto: (a, b) => `${a} rompe su pacto con ${b}`,
  pactoCumplido: (a, b) => `${a} y ${b} cumplen su pacto`,
  trueque: (a, b, x) => `${a} y ${b} hacen un trueque${x ? ` (${x})` : ''}`,
  robo: (a, b, x) => `${a} le roba a ${b}${x ? ` ${x}` : ''}`,
  informacion: (a, b) => `${a} le cuenta a ${b} lo que sabe`,
  regalo: (a, b, x) => `${a} le da ${x ?? 'algo'} a ${b}`,
  rescate: (a, b) => `${a} libera a ${b}`,
  rumor: (a, b) => `Rumor: ${a} y ${b} van juntos`,
};

/** Duraciones de un pacto de no agresión (GDD §10). */
export const PACT_MINUTES = [5, 10, 15] as const;
