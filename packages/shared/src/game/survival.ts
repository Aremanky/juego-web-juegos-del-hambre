/**
 * Supervivencia (GDD §4): medidores, estados y posturas. Las cifras están pensadas para partidas de 30–50 min
 * con un día de 8 + 4 min: la hidratación llena dura unos 13 min caminando y la nutrición unos 24, así que se
 * bebe 3 o 4 veces y se come 2 o 3 por partida. Al llegar a 0 se pierde salud poco a poco (nada mata de golpe).
 */
export const SURVIVAL = {
  /** Puntos por segundo de juego, quieto y de día. */
  waterPerSec: 100 / (15 * 60),
  foodPerSec: 100 / (27 * 60),
  /** Caminando se gasta más. */
  movingWater: 1.25,
  movingFood: 1.15,
  /** Por debajo: Sediento (−20 % de regeneración de energía) y Hambriento (−20 % también). */
  warn: 25,
  /** Salud por segundo con el medidor a 0 o con el estado. */
  thirstDamage: 0.6,
  hungerDamage: 0.25,
  bleedDamage: 0.4,
  poisonDamage: 0.35,
  /** Duración de los estados con tiempo (ms de juego), antes de la resistencia (Aguante). */
  bleedMs: 30_000,
  poisonMs: 45_000,
  sickMs: 120_000,
  /** Enfermo: regenera la mitad de energía y la sed corre un 50 % más. */
  sickRegen: 0.5,
  sickThirst: 1.5,
  /** Energía por segundo caminando con sobrecarga (más del 100 % de la carga). */
  overloadDrain: 0.3,
  /** Velocidad con sobrecarga y agotado. */
  overloadSpeed: 0.7,
  exhaustedSpeed: 0.85,
  /** Por debajo de esta fracción de salud se ve «Herido». */
  hurt: 0.3,
  /** Quemado (fuego, explosivos): salud por segundo y duración. */
  burnDamage: 0.5,
  burnMs: 8_000,
  /** Frío: energía por segundo, y salud si ya no le queda energía. */
  coldDrain: 0.25,
  coldDamage: 0.12,
  /** Aturdido fuera del combate, fractura (hasta un botiquín, como mucho este rato) y pánico. */
  stunMs: 2_500,
  fractureMs: 5 * 60_000,
  fractureSpeed: 0.8,
  panicMs: 5_000,
} as const;

/** Estados que se guardan con su hora de fin (los demás se deducen de los medidores y la postura). */
export const TIMED_STATUS = ['sangrado', 'envenenado', 'enfermo', 'quemado', 'aturdido', 'fractura', 'frio', 'panico', 'atrapado'] as const;
export type TimedStatus = (typeof TIMED_STATUS)[number];

export const STATUS_KEYS = [...TIMED_STATUS, 'sediento', 'hambriento', 'exhausto', 'herido', 'oculto', 'vigilando', 'descansando', 'venganza'] as const;
export type StatusKey = (typeof STATUS_KEYS)[number];

export const STATUS_INFO: Record<StatusKey, { name: string; desc: string }> = {
  sangrado: { name: 'Sangrando', desc: 'Pierdes salud hasta que te vendes o pase.' },
  envenenado: { name: 'Envenenado', desc: 'Pierdes salud; lo cura un antídoto o un botiquín.' },
  enfermo: { name: 'Enfermo', desc: 'Regeneras la mitad de energía y te da más sed.' },
  quemado: { name: 'Quemado', desc: 'Pierdes salud; lo calma meterte en el agua, un ungüento o un botiquín.' },
  aturdido: { name: 'Aturdido', desc: 'No puedes hacer nada unos segundos.' },
  fractura: { name: 'Fractura', desc: '−20 % de velocidad hasta que uses un botiquín.' },
  frio: { name: 'Frío', desc: 'Te cansa y, sin energía, te hiere: fuego, refugio, chaqueta o una antorcha.' },
  panico: { name: 'Pánico', desc: 'No puedes empezar un ataque; se pasa en unos segundos.' },
  atrapado: { name: 'Atrapado', desc: 'No puedes moverte hasta soltarte (o hasta que te liberen).' },
  sediento: { name: 'Sediento', desc: 'Regeneras menos energía. A 0 pierdes salud.' },
  hambriento: { name: 'Hambriento', desc: 'Regeneras menos energía. A 0 pierdes salud.' },
  exhausto: { name: 'Exhausto', desc: 'Sin energía: −30 % de daño y no esquivas.' },
  herido: { name: 'Herido', desc: 'Te queda menos de un tercio de la salud.' },
  oculto: { name: 'Oculto', desc: 'Escondido: solo te ve quien llega muy cerca.' },
  vigilando: { name: 'Vigilando', desc: 'Ves mejor a los ocultos; no regeneras.' },
  descansando: { name: 'Descansando', desc: 'Regeneras el doble, pero detectas peor.' },
  venganza: { name: 'Sed de venganza', desc: '+10 % de daño contra quien te traicionó.' },
};

/** Posturas: se rompen al moverse (GDD §6). */
export const STANCES = ['normal', 'descansar', 'vigilar', 'esconder'] as const;
export type Stance = (typeof STANCES)[number];

/** Duración base (ms de juego) y energía de las acciones largas (GDD §6), antes de las habilidades. */
export const ACTION_TIMES = { buscar: 8_000, investigar: 14_000, alijo: 3_000, beber: 3_000, curarse: 4_000, esconderse: 2_000, fuego: 5_000, trampa: 6_000, montar: 8_000, robar: 3_000, liberar: 4_000 } as const;
export const ACTION_ENERGY = { buscar: 6, investigar: 8, robar: 10 } as const;

/** Cobertura mínima de la casilla para esconderse (salvo con Camuflaje). */
export const HIDE_COVER = 5;
/** Las casillas buscadas se agotan en este radio durante este tiempo (GDD §6: «agota la casilla»). */
export const SEARCH_RADIUS = 2;
export const SEARCH_REGROW_MS = 5 * 60_000;

/** Reputación pública 0–100 (GDD §10). */
export const REPUTATION = { start: 50, abandon: -5, betray: -30, keep: 2, share: 3, breakPact: -15, keepPact: 3, trade: 2 } as const;
export const MAX_ALLIANCE = 3;
export const OFFER_MS = 30_000;
/** Tras una tregua no se pueden atacar en un rato; tras una huida, la ventaja dura poco. */
export const TRUCE_MS = 60_000;
export const FLED_MS = 8_000;
