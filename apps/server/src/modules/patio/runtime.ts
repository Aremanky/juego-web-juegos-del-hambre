import {
  HZ,
  codificar,
  crearGaleria,
  crearPatio,
  enLago,
  entrarPatio,
  notaDeLosJueces,
  pasoPractica,
  salirPatio,
  type Entrada,
  type EntradaRed,
  type Estado,
  type Evento,
  type InicioRed,
  type JugadorMeta,
} from '@ceniza/accion';
import { appearanceOf, type GaleriaResultadoDTO } from '@ceniza/shared';

/**
 * La sala de espera (fase 2, bloque 3): un patio compartido para moverse, pegarse y probar armas (sin final; quien cae
 * vuelve) y la galería de tiro de cada uno (30 s contra muñecos), que da la nota de los jueces. Va a 30 pasos por segundo
 * solo mientras hay alguien dentro y usa los mismos mensajes que la partida (`accion:*`).
 */
export interface PatioHost {
  /** Sockets de un usuario. */
  socketsDe(userId: string): Iterable<string>;
  isOnline(userId: string): boolean;
  emit(socketId: string, event: string, payload: unknown): void;
  /** Ha terminado una galería: el resultado (con la mejor nota) se le manda al usuario. */
  onGaleria(userId: string, puntos: number, nota: number, est: Estado): GaleriaResultadoDTO;
  /** Alguien ha entrado o salido del patio (cambia la lista de la sala). */
  onCambio(): void;
}

const PASO_MS = 1000 / HZ;
const COLA_MAX = 6;
/** Sin conexión durante este tiempo, se sale del patio solo. */
const AUSENCIA_MS = 20_000;

/** Dónde se quedó en el patio quien está en su galería (ahí espera, quieto y sin que le hagan nada). */
interface Ancla {
  x: number;
  y: number;
}

interface Sesion {
  est: Estado;
  meta: JugadorMeta[];
  episodio: number;
  colas: EntradaRed[][];
  ultima: (Entrada | undefined)[];
  eventos: Evento[];
}

/** Muñeco de paja: color de saco, sombrero de ala ancha y sin pelo. */
const ASPECTO_MUNECO = appearanceOf({
  portrait: { kind: 'generated', seed: 'muneco-de-paja' },
  color: '#a5793a',
  district: 11,
  gender: 'M',
  name: 'Muñeco',
  look: { hairStyle: 'rapado', hat: 'sombrero', skinTone: 0.25, outfit: '#a5793a', beard: 'ninguna', moustache: 'ninguno' },
});

export class PatioRuntime {
  private patio: Sesion | null = null;
  /** userId → índice en el patio. */
  private enPatio = new Map<string, number>();
  private galerias = new Map<string, Sesion>();
  private anclas = new Map<string, Ancla>();
  private ausente = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private acumulado = 0;
  private antes = 0;
  private n = 0;

  constructor(
    private readonly host: PatioHost,
    /** Duración de la galería (las pruebas la acortan). */
    private readonly galeriaMs = 30_000,
  ) {}

  /** Usuarios en el patio o en su galería. */
  get usuarios(): string[] {
    return [...this.enPatio.keys()];
  }

  dentro(userId: string): boolean {
    return this.enPatio.has(userId);
  }

  enGaleria(userId: string): boolean {
    return this.galerias.has(userId);
  }

  entrar(userId: string, meta: Omit<JugadorMeta, 'bot'>): void {
    if (this.enPatio.has(userId)) {
      this.reenviar(userId);
      return;
    }
    const p = (this.patio ??= { est: crearPatio(), meta: [], episodio: 0, colas: [], ultima: [], eventos: [] });
    const idx = entrarPatio(p.est, { id: meta.id, nombre: meta.nombre, bot: false });
    p.meta[idx] = { ...meta, bot: false };
    p.colas[idx] = [];
    p.ultima[idx] = undefined;
    this.enPatio.set(userId, idx);
    // La lista de tributos cambia: todos los del patio reciben el inicio de nuevo.
    p.episodio++;
    for (const uid of this.enPatio.keys()) if (!this.galerias.has(uid)) this.reenviar(uid);
    this.arrancar();
    this.host.onCambio();
  }

  salir(userId: string): void {
    const idx = this.enPatio.get(userId);
    if (idx == null) return;
    this.enPatio.delete(userId);
    this.galerias.delete(userId);
    this.anclas.delete(userId);
    this.ausente.delete(userId);
    if (this.patio) salirPatio(this.patio.est, idx);
    if (!this.enPatio.size) this.patio = null;
    this.pararSiVacio();
    this.host.onCambio();
  }

  /** Empieza la galería de tiro (30 s y una cuenta atrás de 3). Desde el patio. */
  galeria(userId: string): void {
    const idx = this.enPatio.get(userId);
    if (idx == null || !this.patio) throw new Error('fuera');
    if (this.galerias.has(userId)) return;
    const meta = this.patio.meta[idx];
    const est = crearGaleria({ id: meta.id, nombre: meta.nombre, bot: false }, Math.round(this.galeriaMs / PASO_MS));
    const munecos: JugadorMeta[] = est.jugadores.slice(1).map((j) => ({ id: j.id, nombre: 'Muñeco', distrito: 0, color: '#c79a3c', bot: true, aspecto: ASPECTO_MUNECO }));
    const s: Sesion = { est, meta: [meta, ...munecos], episodio: ++this.n, colas: est.jugadores.map(() => []), ultima: est.jugadores.map(() => undefined), eventos: [] };
    this.galerias.set(userId, s);
    // En el patio se queda quieto donde estaba, sin que le arrastre el agua ni le peguen.
    const j = this.patio.est.jugadores[idx];
    if (j?.vivo) this.anclas.set(userId, { x: j.x, y: j.y });
    this.reenviar(userId);
    this.arrancar();
  }

  input(userId: string, e: EntradaRed): void {
    const g = this.galerias.get(userId);
    if (g) return encolar(g, 0, e);
    const idx = this.enPatio.get(userId);
    if (idx != null && this.patio) encolar(this.patio, idx, e);
  }

  inicioPara(userId: string): InicioRed | null {
    const g = this.galerias.get(userId);
    if (g) return { episodio: 1_000_000 + g.episodio, semilla: g.est.semilla, arena: g.est.arena, jugadores: g.meta, tu: 0, modo: 'galeria' };
    const idx = this.enPatio.get(userId);
    if (idx == null || !this.patio) return null;
    const p = this.patio;
    return { episodio: p.episodio, semilla: p.est.semilla, arena: p.est.arena, jugadores: p.meta.map((m, i) => m ?? { id: `x${i}`, nombre: '', distrito: 0, color: '#888', bot: true }), tu: idx, modo: 'patio' };
  }

  /** Para la partida (empieza el juego o se cierra la sala): todos fuera. */
  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const habia = this.enPatio.size > 0;
    this.patio = null;
    this.enPatio.clear();
    this.galerias.clear();
    this.anclas.clear();
    this.ausente.clear();
    if (habia) this.host.onCambio();
  }

  private reenviar(userId: string): void {
    const ini = this.inicioPara(userId);
    if (!ini) return;
    for (const sid of this.host.socketsDe(userId)) this.host.emit(sid, 'accion:inicio', ini);
  }

  attach(socketId: string, userId: string): void {
    const ini = this.inicioPara(userId);
    if (ini) this.host.emit(socketId, 'accion:inicio', ini);
  }

  // ------------------------------------------------------------------ bucle

  private arrancar(): void {
    if (this.timer) return;
    this.antes = performance.now();
    this.acumulado = 0;
    this.timer = setInterval(() => this.bucle(), PASO_MS / 2);
  }

  private pararSiVacio(): void {
    if (this.enPatio.size || this.galerias.size || !this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private bucle(): void {
    const ahora = performance.now();
    this.acumulado += Math.min(ahora - this.antes, 250);
    this.antes = ahora;
    let n = 0;
    while (this.acumulado >= PASO_MS && n < 5) {
      this.acumulado -= PASO_MS;
      n++;
      this.tick();
    }
    if (n === 5) this.acumulado = 0;
  }

  tick(): void {
    const t = Date.now();
    for (const uid of [...this.enPatio.keys()]) {
      if (this.host.isOnline(uid)) this.ausente.delete(uid);
      else if (t - (this.ausente.get(uid) ?? (this.ausente.set(uid, t), t)) > AUSENCIA_MS) this.salir(uid);
    }
    if (this.patio) {
      const p = this.patio;
      const quien = new Map([...this.enPatio].map(([u, k]) => [k, u]));
      const entradas = p.est.jugadores.map((_, i) => {
        const uid = quien.get(i);
        // Quien está en su galería o sin conexión se queda quieto en el patio.
        if (!uid || this.galerias.has(uid) || !this.host.isOnline(uid)) return undefined;
        return siguiente(p, i);
      });
      pasoPractica(p.est, entradas);
      for (const [uid, a] of this.anclas) {
        const j = p.est.jugadores[this.enPatio.get(uid) ?? -1];
        if (!j?.vivo) continue;
        j.x = a.x;
        j.y = a.y;
        j.vx = j.vy = 0;
        j.vuela = 0;
        j.inmune = 2;
      }
      volcar(p);
      if (p.est.tick % 2 === 0) for (const [uid, i] of this.enPatio) if (!this.galerias.has(uid)) this.enviar(uid, p, i);
      if (p.est.tick % 2 === 0) p.eventos = [];
    }
    for (const [uid, g] of [...this.galerias]) {
      pasoPractica(g.est, [this.host.isOnline(uid) ? siguiente(g, 0) : undefined]);
      volcar(g);
      const fin = g.est.fase === 'fin';
      if (g.est.tick % 2 === 0 || fin) {
        this.enviar(uid, g, 0);
        g.eventos = [];
      }
      if (fin) this.terminarGaleria(uid, g);
    }
    this.pararSiVacio();
  }

  private enviar(userId: string, s: Sesion, idx: number): void {
    const est = s.est;
    const comun = codificar(est, s.eventos, (x, y) => enLago(est.arena, x, y));
    for (const sid of this.host.socketsDe(userId)) this.host.emit(sid, 'accion:estado', { ...comun, k: est.jugadores[idx]?.ack ?? 0 });
  }

  private terminarGaleria(userId: string, g: Sesion): void {
    this.galerias.delete(userId);
    this.anclas.delete(userId);
    const puntos = g.est.galeria!.puntos;
    const r = this.host.onGaleria(userId, puntos, notaDeLosJueces(puntos), g.est);
    for (const sid of this.host.socketsDe(userId)) this.host.emit(sid, 'patio:galeria', r);
    // De vuelta al patio.
    this.reenviar(userId);
  }
}

function encolar(s: Sesion, i: number, e: EntradaRed): void {
  const cola = (s.colas[i] ??= []);
  cola.push(e);
  if (cola.length > COLA_MAX) cola.splice(0, cola.length - COLA_MAX);
}

function siguiente(s: Sesion, i: number): Entrada | undefined {
  const e = s.colas[i]?.shift() ?? s.ultima[i];
  s.ultima[i] = e;
  return e;
}

function volcar(s: Sesion): void {
  if (!s.est.eventos.length) return;
  s.eventos.push(...s.est.eventos);
  s.est.eventos.length = 0;
}
