/** El juego de acción: tipos del motor. Unidades en casillas; tiempo en ticks de 1/30 s. */

export type Arma = 'punos' | 'sarten' | 'arco' | 'lanza';
export type Consumible = 'pan' | 'botiquin';
export type TipoSuelo = 'sarten' | 'arco' | 'lanza' | 'flechas' | 'bomba' | 'pan' | 'botiquin';
export type TipoProyectil = 'flecha' | 'lanza' | 'bomba';
export type Causa = 'golpe' | 'flecha' | 'lanza' | 'bomba' | 'abismo' | 'cascada' | 'muro' | 'mina' | 'lanzado' | 'abandono';
export type Fase = 'plataformas' | 'juego' | 'fin';
/** Partida de verdad, patio de la sala de espera (sin final, quien cae vuelve) o galería de tiro (30 s contra muñecos). */
export type Modo = 'partida' | 'patio' | 'galeria';

/** Botones de una entrada (máscara de bits). */
export const B = { ATACAR: 1, BLOQUEAR: 2, RODAR: 4, ACCION: 8, OBJETO: 16, BOMBA: 32, CAMBIAR: 64 } as const;

/** Lo que manda un jugador en cada tick: movimiento, dirección de la mira y botones pulsados. */
export interface Entrada {
  /** Número de secuencia (para la predicción del cliente). */
  s: number;
  mx: number;
  my: number;
  ax: number;
  ay: number;
  b: number;
}

export interface Circulo {
  x: number;
  y: number;
  r: number;
}

/** Segmento con grosor: el lago, el abismo y el puente. */
export interface Capsula {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

export interface Arena {
  /** Radio del borde de roca. */
  r: number;
  obelisco: { x: number; y: number; w: number; h: number };
  plataformas: { x: number; y: number }[];
  /** La corriente va de A a B; B sale del borde: la cascada. */
  lago: Capsula;
  abismo: Capsula;
  puente: Capsula;
  rocas: Circulo[];
  arboles: Circulo[];
  cofres: { x: number; y: number; bueno: boolean }[];
}

/** Memoria de un bot entre ticks. */
export interface MemoriaBot {
  pensar: number;
  mx: number;
  my: number;
  ax: number;
  ay: number;
  /** Botones mantenidos (cargar, bloquear). */
  mantener: number;
  /** Botones que se pulsan un solo tick. */
  pulsar: number;
  soltarEn: number;
  bloquearHasta: number;
  bombaCd: number;
  cambioCd: number;
  lado: number;
  /** Carácter: 0,25 (cobarde) a 1 (va a por todos). */
  valor: number;
}

export interface Jugador {
  idx: number;
  id: string;
  nombre: string;
  bot: boolean;
  /** 0 fácil, 1 normal, 2 difícil, 3 experto. */
  dificultad: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Ángulo de la mira, en radianes. */
  mira: number;
  /** Medios corazones (8 = cuatro corazones). */
  hp: number;
  vivo: boolean;
  rodar: number;
  rodarCd: number;
  inmune: number;
  rx: number;
  ry: number;
  aturdido: number;
  /** Ticks de vuelo tras un empujón (sin control). */
  vuela: number;
  /** Lo ha lanzado alguien (índice) mientras vuela; -1 si no. */
  lanzadoPor: number;
  clavar: boolean;
  cd: number;
  combo: number;
  comboHasta: number;
  carga: number;
  bloqueo: number;
  abriendo: number;
  cofre: number;
  comiendo: number;
  agarra: number;
  agarradoPor: number;
  escape: number;
  agarreT: number;
  plataforma: number;
  mina: boolean;
  chamuscado: number;
  muroCd: number;
  /** El muro le ha rebotado en este tick (para el daño). */
  muroToque: boolean;
  armas: (Arma | null)[];
  activa: number;
  flechas: number;
  bombas: number;
  consumible: Consumible | null;
  nConsumible: number;
  atacante: number;
  atacanteT: number;
  bajas: number;
  puesto: number;
  causa: Causa | null;
  muerteT: number;
  asesino: number;
  prevB: number;
  ack: number;
  mem: MemoriaBot | null;
  /** Muñeco de paja de la galería de tiro: no ataca y da puntos al tirador. */
  muneco?: boolean;
  /** Patio y galería: paso en que vuelve a la arena tras caer (0 si no está esperando). */
  vuelve?: number;
  /** Patio: se ha ido del patio y no vuelve. */
  fuera?: boolean;
  /** Muñeco: adónde pasea y hasta cuándo. */
  paseo?: { x: number; y: number; hasta: number };
}

export interface Proyectil {
  id: number;
  tipo: TipoProyectil;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dueno: number;
  dano: number;
  empuje: number;
  vida: number;
  /** Carga del disparo (0–1): con 1, la flecha clava. */
  carga: number;
  mecha: number;
  tocados: number[];
}

export interface Suelo {
  id: number;
  tipo: TipoSuelo;
  x: number;
  y: number;
  vx: number;
  vy: number;
  n: number;
  nace: number;
}

export interface Cofre {
  x: number;
  y: number;
  bueno: boolean;
  /** 0 cerrado, 1 abriéndose, 2 abierto. */
  estado: number;
  /** Patio: paso en que se abrió (para cerrarlo de nuevo). */
  abiertoT?: number;
}

export type TipoEvento =
  | 'gong'
  | 'ataque'
  | 'golpe'
  | 'esquiva'
  | 'bloqueo'
  | 'parada'
  | 'rebote'
  | 'disparo'
  | 'lanzar'
  | 'patada'
  | 'explosion'
  | 'apagada'
  | 'rodar'
  | 'agarrar'
  | 'escapa'
  | 'cofre'
  | 'coger'
  | 'comer'
  | 'muerte'
  | 'mina'
  | 'muro'
  | 'chapuzon'
  | 'calcomania'
  | 'clavado'
  | 'fin';

export interface Evento {
  k: TipoEvento;
  x: number;
  y: number;
  /** Quién lo hace (índice de jugador). */
  a?: number;
  /** A quién le pasa (índice de jugador). */
  b?: number;
  v?: number;
  s?: string;
}

export interface JugadorInicial {
  id: string;
  nombre: string;
  bot: boolean;
  dificultad?: number;
  muneco?: boolean;
}

export interface Estado {
  semilla: number;
  tick: number;
  fase: Fase;
  faseHasta: number;
  tGong: number;
  arena: Arena;
  jugadores: Jugador[];
  proyectiles: Proyectil[];
  suelo: Suelo[];
  cofres: Cofre[];
  muro: number;
  /** Ritmo del muro (opción de la sala): 1 normal, menos es más rápido, Infinity sin muro. */
  ritmoMuro: number;
  sigId: number;
  eventos: Evento[];
  ganador: number;
  finTick: number;
  /** Estado del generador pseudoaleatorio. */
  azar: number;
  /** Sin valor, partida. */
  modo?: Modo;
  galeria?: Galeria;
}

/** Galería de tiro: un tirador contra muñecos durante un tiempo; los puntos dan la nota de los jueces. */
export interface Galeria {
  tirador: number;
  /** Paso en que termina. */
  hasta: number;
  puntos: number;
  golpes: number;
  derribos: number;
  /** Derribos con el escenario (agua, abismo o lanzado contra algo). */
  escenario: number;
}
