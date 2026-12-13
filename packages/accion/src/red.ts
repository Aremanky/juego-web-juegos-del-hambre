import type { Arena, Arma, Causa, Consumible, Estado, Evento, Fase, Modo, TipoProyectil, TipoSuelo } from './tipos';

/** Lo que viaja por el socket. Los estados van como listas de números para ocupar poco. */
export interface JugadorMeta {
  id: string;
  nombre: string;
  distrito: number;
  color: string;
  bot: boolean;
  /** Apariencia resuelta (`Appearance` de @ceniza/shared) para dibujar su tributo en 3D; puede faltar. */
  aspecto?: unknown;
}

export interface InicioRed {
  episodio: number;
  semilla: number;
  arena: Arena;
  jugadores: JugadorMeta[];
  /** Índice de tu tributo (-1 si solo miras). */
  tu: number;
  /** Sin valor, partida; si no, el patio o la galería de tiro de la sala de espera. */
  modo?: Modo;
}

export interface EstadoRed {
  t: number;
  f: number;
  fh: number;
  tg: number;
  m: number;
  /** Última entrada tuya que ha procesado el servidor. */
  k: number;
  j: number[];
  p: number[];
  o: number[];
  c: number[];
  e: Evento[];
  /** Galería de tiro: puntos y pasos que quedan. */
  g?: [number, number];
}

export interface ResultadoRed {
  i: number;
  puesto: number;
  bajas: number;
  causa: Causa | null;
  asesino: number;
}

export interface FinRed {
  episodio: number;
  ganador: number;
  resultados: ResultadoRed[];
  /** Milisegundos hasta la revancha automática. */
  revanchaEn: number;
}

export interface EntradaRed {
  s: number;
  mx: number;
  my: number;
  ax: number;
  ay: number;
  b: number;
}

const ARMAS: Arma[] = ['punos', 'sarten', 'arco', 'lanza'];
const CONSUMIBLES: Consumible[] = ['pan', 'botiquin'];
const SUELO: TipoSuelo[] = ['sarten', 'arco', 'lanza', 'flechas', 'bomba', 'pan', 'botiquin'];
const PROYECTILES: TipoProyectil[] = ['flecha', 'lanza', 'bomba'];
const FASES: Fase[] = ['plataformas', 'juego', 'fin'];

/** Campos por jugador en `EstadoRed.j`. */
export const CAMPOS_JUGADOR = 31;
const F = { VIVO: 1, NADA: 2, PLATAFORMA: 4, CHAMUSCADO: 8, CLAVAR: 16 };

const c100 = (v: number): number => Math.round(v * 100);
const armaCod = (a: Arma | null): number => (a ? ARMAS.indexOf(a) : -1);

/** Parte común de una instantánea (el servidor añade `k` para cada jugador). */
export function codificar(est: Estado, eventos: Evento[], enLago: (x: number, y: number) => boolean): Omit<EstadoRed, 'k'> {
  const j: number[] = [];
  for (const p of est.jugadores) {
    const flags =
      (p.vivo ? F.VIVO : 0) |
      (p.vivo && enLago(p.x, p.y) ? F.NADA : 0) |
      (p.plataforma >= 0 ? F.PLATAFORMA : 0) |
      (p.chamuscado > 0 ? F.CHAMUSCADO : 0) |
      (p.clavar ? F.CLAVAR : 0);
    j.push(
      c100(p.x),
      c100(p.y),
      c100(p.vx),
      c100(p.vy),
      Math.round(p.mira * 1000),
      p.hp,
      flags,
      armaCod(p.armas[p.activa] ?? 'punos'),
      p.carga,
      armaCod(p.armas[0]),
      armaCod(p.armas[1]),
      p.activa,
      p.flechas,
      p.bombas,
      p.consumible ? CONSUMIBLES.indexOf(p.consumible) : -1,
      p.nConsumible,
      p.rodar,
      p.rodarCd,
      p.inmune,
      p.aturdido,
      p.vuela,
      p.agarra,
      p.agarradoPor,
      p.abriendo,
      p.comiendo,
      Math.min(p.bloqueo, 99),
      p.lanzadoPor,
      c100(p.rx),
      c100(p.ry),
      p.bajas,
      p.prevB,
    );
  }
  const pr: number[] = [];
  for (const q of est.proyectiles) pr.push(q.id, PROYECTILES.indexOf(q.tipo), c100(q.x), c100(q.y), c100(q.vx), c100(q.vy), q.mecha, c100(q.carga));
  const o: number[] = [];
  for (const s of est.suelo) o.push(s.id, SUELO.indexOf(s.tipo), c100(s.x), c100(s.y), s.n);
  return {
    t: est.tick,
    f: FASES.indexOf(est.fase),
    fh: est.faseHasta,
    tg: est.tGong,
    m: c100(est.muro),
    j,
    p: pr,
    o,
    c: est.cofres.map((c) => c.estado),
    e: eventos,
    ...(est.galeria ? { g: [est.galeria.puntos, Math.max(0, est.galeria.hasta - est.tick)] as [number, number] } : {}),
  };
}

export interface JugadorVista {
  x: number;
  y: number;
  vx: number;
  vy: number;
  mira: number;
  hp: number;
  vivo: boolean;
  nada: boolean;
  plataforma: boolean;
  chamuscado: boolean;
  clavar: boolean;
  arma: Arma;
  carga: number;
  armas: (Arma | null)[];
  activa: number;
  flechas: number;
  bombas: number;
  consumible: Consumible | null;
  nConsumible: number;
  rodar: number;
  rodarCd: number;
  inmune: number;
  aturdido: number;
  vuela: number;
  agarra: number;
  agarradoPor: number;
  abriendo: number;
  comiendo: number;
  bloqueo: number;
  lanzadoPor: number;
  rx: number;
  ry: number;
  bajas: number;
  prevB: number;
}

export interface ProyectilVista {
  id: number;
  tipo: TipoProyectil;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mecha: number;
  carga: number;
}

export interface SueloVista {
  id: number;
  tipo: TipoSuelo;
  x: number;
  y: number;
  n: number;
}

export interface EstadoVista {
  t: number;
  fase: Fase;
  faseHasta: number;
  tGong: number;
  muro: number;
  ack: number;
  /** Galería de tiro: puntos y pasos que quedan (null fuera de la galería). */
  galeria: { puntos: number; restante: number } | null;
  jugadores: JugadorVista[];
  proyectiles: ProyectilVista[];
  suelo: SueloVista[];
  cofres: number[];
  eventos: Evento[];
}

const armaDe = (c: number): Arma | null => (c >= 0 ? (ARMAS[c] ?? null) : null);

export function decodificar(r: EstadoRed): EstadoVista {
  const jugadores: JugadorVista[] = [];
  for (let i = 0; i + CAMPOS_JUGADOR <= r.j.length; i += CAMPOS_JUGADOR) {
    const v = r.j;
    const flags = v[i + 6];
    jugadores.push({
      x: v[i] / 100,
      y: v[i + 1] / 100,
      vx: v[i + 2] / 100,
      vy: v[i + 3] / 100,
      mira: v[i + 4] / 1000,
      hp: v[i + 5],
      vivo: (flags & F.VIVO) !== 0,
      nada: (flags & F.NADA) !== 0,
      plataforma: (flags & F.PLATAFORMA) !== 0,
      chamuscado: (flags & F.CHAMUSCADO) !== 0,
      clavar: (flags & F.CLAVAR) !== 0,
      arma: armaDe(v[i + 7]) ?? 'punos',
      carga: v[i + 8],
      armas: [armaDe(v[i + 9]), armaDe(v[i + 10])],
      activa: v[i + 11],
      flechas: v[i + 12],
      bombas: v[i + 13],
      consumible: v[i + 14] >= 0 ? (CONSUMIBLES[v[i + 14]] ?? null) : null,
      nConsumible: v[i + 15],
      rodar: v[i + 16],
      rodarCd: v[i + 17],
      inmune: v[i + 18],
      aturdido: v[i + 19],
      vuela: v[i + 20],
      agarra: v[i + 21],
      agarradoPor: v[i + 22],
      abriendo: v[i + 23],
      comiendo: v[i + 24],
      bloqueo: v[i + 25],
      lanzadoPor: v[i + 26],
      rx: v[i + 27] / 100,
      ry: v[i + 28] / 100,
      bajas: v[i + 29],
      prevB: v[i + 30],
    });
  }
  const proyectiles: ProyectilVista[] = [];
  for (let i = 0; i + 8 <= r.p.length; i += 8) {
    const v = r.p;
    proyectiles.push({ id: v[i], tipo: PROYECTILES[v[i + 1]] ?? 'flecha', x: v[i + 2] / 100, y: v[i + 3] / 100, vx: v[i + 4] / 100, vy: v[i + 5] / 100, mecha: v[i + 6], carga: v[i + 7] / 100 });
  }
  const suelo: SueloVista[] = [];
  for (let i = 0; i + 5 <= r.o.length; i += 5) {
    const v = r.o;
    suelo.push({ id: v[i], tipo: SUELO[v[i + 1]] ?? 'pan', x: v[i + 2] / 100, y: v[i + 3] / 100, n: v[i + 4] });
  }
  return {
    t: r.t,
    fase: FASES[r.f] ?? 'juego',
    faseHasta: r.fh,
    tGong: r.tg,
    muro: r.m / 100,
    ack: r.k,
    galeria: r.g ? { puntos: r.g[0], restante: r.g[1] } : null,
    jugadores,
    proyectiles,
    suelo,
    cofres: r.c,
    eventos: r.e,
  };
}

/** Valida una entrada que llega del cliente (números finitos y acotados). */
export function entradaValida(p: unknown): EntradaRed | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  const num = (v: unknown, a: number, b: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : null);
  const s = num(o.s, 0, 2 ** 31);
  const mx = num(o.mx, -1, 1);
  const my = num(o.my, -1, 1);
  const ax = num(o.ax, -1, 1);
  const ay = num(o.ay, -1, 1);
  const b = num(o.b, 0, 127);
  if (s === null || mx === null || my === null || ax === null || ay === null || b === null) return null;
  return { s: Math.floor(s), mx, my, ax, ay, b: Math.floor(b) };
}
