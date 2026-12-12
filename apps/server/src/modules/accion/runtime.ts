import {
  HZ,
  Marcador,
  abandonar,
  codificar,
  crearPartida,
  enLago,
  entradaBot,
  paso,
  resultadoEpisodio,
  type Entrada,
  type EntradaRed,
  type Estado,
  type Evento,
  type FinRed,
  type InicioRed,
  type JugadorMeta,
  type ResultadoEpisodio,
} from '@ceniza/accion';
import type { ArenaSize, DisconnectPolicy, EpisodeCardDTO, EpisodeSavedDTO, WallSpeed } from '@ceniza/shared';

/** Juego de acción: cada episodio vive en memoria y va a 30 pasos por segundo. */
export interface AccionParticipante {
  id: string;
  /** null si es un bot. */
  userId: string | null;
  nombre: string;
  distrito: number;
  color: string;
  /** Apariencia resuelta del personaje (para el tributo 3D). */
  aspecto?: unknown;
  /** Cómo se ve en el historial (retrato del momento). */
  ficha?: EpisodeCardDTO;
  /** Favor ganado en la ceremonia (nota de los jueces, voluntario y entrevista): lo gastará el palco. */
  favor?: number;
}

/** Lo que sabe el servidor de un episodio que acaba de terminar (para guardarlo). */
export interface FinEpisodio {
  episodio: number;
  semilla: number;
  empezado: Date;
  ganador: string | null;
  participantes: AccionParticipante[];
  resultado: ResultadoEpisodio;
}

export interface AccionHost {
  sockets(): Iterable<[string, string]>;
  isOnline(userId: string): boolean;
  emit(socketId: string, event: string, payload: unknown): void;
  /** Al terminar: se guarda y devuelve el id del episodio y los logros nuevos de cada usuario. */
  onFin(fin: FinEpisodio): Promise<{ id: string; logros: Map<string, string[]> } | null>;
  /**
   * Antes de cada episodio (Cosecha y Entrevista): recibe a los que siguen y devuelve cómo quedan (distritos y favor).
   * Si falla (se cancela), el episodio no empieza.
   */
  preludio?(ps: AccionParticipante[], episodio: number): Promise<AccionParticipante[]>;
}

/** Opciones de la sala que usa el juego de acción. */
export interface OpcionesAccion {
  arena: ArenaSize;
  muro: WallSpeed;
  /** Quien se desconecta: lo lleva un bot o cae pasados `graciaMs`. */
  desconexion: DisconnectPolicy;
  graciaMs: number;
}

const ESCALA_ARENA: Record<ArenaSize, number> = { pequena: 0.85, normal: 1, grande: 1.2 };
const RITMO_MURO: Record<WallSpeed, number> = { rapido: 0.65, normal: 1, lento: 1.5, sin: Infinity };
const OPCIONES_POR_DEFECTO: OpcionesAccion = { arena: 'normal', muro: 'normal', desconexion: 'bot', graciaMs: 3 * 60_000 };

const PASO_MS = 1000 / HZ;
/** Entradas guardadas por jugador como mucho (unos 200 ms); las más viejas se tiran. */
const COLA_MAX = 6;

export class AccionRuntime {
  episodio = 0;
  est: Estado | null = null;
  private ps: AccionParticipante[];
  private meta: JugadorMeta[] = [];
  private idxUsuario = new Map<string, number>();
  private colas: EntradaRed[][] = [];
  private ultima: (Entrada | undefined)[] = [];
  private eventos: Evento[] = [];
  private fuera = new Set<string>();
  private fin: FinRed | null = null;
  private marcador = new Marcador(0);
  private empezado = new Date();
  private guardado: { episodio: number; id: string; logros: Map<string, string[]> } | null = null;
  private revanchaAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private revanchaTimer: ReturnType<typeof setTimeout> | null = null;
  private acumulado = 0;
  private antes = 0;
  /** Desde cuándo está desconectado cada humano (para «cae pasados unos minutos»). */
  private sinConexion = new Map<string, number>();
  /** Hay una ceremonia en marcha (el número sirve para descartar la que se cancela). */
  enPreludio = false;
  private preludioN = 0;
  private cerrado = false;

  constructor(
    participantes: AccionParticipante[],
    private readonly host: AccionHost,
    private readonly revanchaMs = 15_000,
    /** Cuenta atrás en las plataformas (por defecto la del motor, 10 s). */
    private readonly plataformasMs?: number,
    private readonly opciones: OpcionesAccion = OPCIONES_POR_DEFECTO,
  ) {
    this.ps = participantes;
  }

  get terminada(): boolean {
    return this.fin != null;
  }

  /** Ceremonia (si la hay) y después el episodio, con los que siguen en la sala. */
  async siguiente(semilla?: number): Promise<void> {
    if (this.enPreludio || this.cerrado) return;
    this.parar();
    if (this.revanchaTimer) clearTimeout(this.revanchaTimer);
    this.revanchaTimer = null;
    if (this.host.preludio) {
      const n = ++this.preludioN;
      this.enPreludio = true;
      try {
        const ps = await this.host.preludio(
          this.ps.filter((p) => !p.userId || !this.fuera.has(p.userId)),
          this.episodio + 1,
        );
        if (n !== this.preludioN || this.cerrado) return;
        this.ps = ps;
      } catch {
        return;
      } finally {
        if (n === this.preludioN) this.enPreludio = false;
      }
    }
    this.empezar(semilla);
  }

  /** ¿Se ha ido de la sala? (no vuelve a jugar). */
  haSalido(userId: string): boolean {
    return this.fuera.has(userId);
  }

  /** Empieza un episodio nuevo con los que siguen en la sala (los que se fueron no vuelven). */
  empezar(semilla = Math.floor(Math.random() * 2 ** 32) >>> 0): void {
    this.parar();
    if (this.revanchaTimer) clearTimeout(this.revanchaTimer);
    this.revanchaTimer = null;
    this.ps = this.ps.filter((p) => !p.userId || !this.fuera.has(p.userId));
    this.meta = this.ps.map((p) => ({ id: p.id, nombre: p.nombre, distrito: p.distrito, color: p.color, bot: p.userId == null, aspecto: p.aspecto }));
    this.idxUsuario = new Map(this.ps.flatMap((p, i) => (p.userId ? [[p.userId, i] as [string, number]] : [])));
    this.episodio++;
    this.fin = null;
    this.guardado = null;
    this.marcador = new Marcador(this.ps.length);
    this.empezado = new Date();
    this.sinConexion.clear();
    this.eventos = [];
    this.colas = this.ps.map(() => []);
    this.ultima = this.ps.map(() => undefined);
    this.est = crearPartida(
      semilla,
      this.ps.map((p) => ({ id: p.id, nombre: p.nombre, bot: p.userId == null })),
      this.plataformasMs != null ? Math.round(this.plataformasMs / PASO_MS) : undefined,
      { escalaArena: ESCALA_ARENA[this.opciones.arena], ritmoMuro: RITMO_MURO[this.opciones.muro] },
    );
    for (const [sid, uid] of this.host.sockets()) this.host.emit(sid, 'accion:inicio', this.inicioPara(uid));
    this.antes = performance.now();
    this.acumulado = 0;
    this.timer = setInterval(() => this.bucle(), PASO_MS / 2);
  }

  inicioPara(userId: string): InicioRed | null {
    if (!this.est) return null;
    return { episodio: this.episodio, semilla: this.est.semilla, arena: this.est.arena, jugadores: this.meta, tu: this.idxUsuario.get(userId) ?? -1 };
  }

  /** Un socket que entra (o vuelve) recibe el inicio y, si ya ha acabado, el resultado. */
  attach(socketId: string, userId: string): void {
    const ini = this.inicioPara(userId);
    if (!ini) return;
    this.host.emit(socketId, 'accion:inicio', ini);
    if (this.fin) this.host.emit(socketId, 'accion:fin', this.finAhora());
    if (this.fin && this.guardado?.episodio === this.episodio) this.host.emit(socketId, 'accion:guardado', this.guardadoPara(userId));
  }

  input(userId: string, e: EntradaRed): void {
    const i = this.idxUsuario.get(userId);
    if (i == null || this.fin) return;
    const cola = this.colas[i];
    cola.push(e);
    if (cola.length > COLA_MAX) cola.splice(0, cola.length - COLA_MAX);
  }

  /** Quien se va de la sala cae en el acto y no entra en las revanchas. */
  abandonar(userId: string): void {
    this.fuera.add(userId);
    const i = this.idxUsuario.get(userId);
    if (i == null || !this.est || this.fin) return;
    if (this.est.jugadores[i]?.vivo) abandonar(this.est, i);
  }

  revancha(): void {
    void this.siguiente();
  }

  dispose(): void {
    this.cerrado = true;
    this.preludioN++;
    this.parar();
    if (this.revanchaTimer) clearTimeout(this.revanchaTimer);
    this.revanchaTimer = null;
  }

  // ------------------------------------------------------------------ bucle

  private parar(): void {
    if (this.timer) clearInterval(this.timer);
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
      if (this.fin) return;
    }
    // Si el servidor se queda atrás no intenta recuperar de golpe.
    if (n === 5) this.acumulado = 0;
  }

  /** Un paso: entradas de cada uno (o del bot), simulación e instantánea cada 2 pasos. */
  tick(): void {
    const est = this.est;
    if (!est || this.fin) return;
    const entradas: (Entrada | undefined)[] = [];
    const ahora = Date.now();
    for (const j of est.jugadores) {
      if (!j.vivo) continue;
      const p = this.ps[j.idx];
      if (p.userId && this.host.isOnline(p.userId)) this.sinConexion.delete(p.userId);
      else if (p.userId && this.opciones.desconexion === 'caer') {
        // Sin conexión lo lleva un bot mientras dura la gracia; después, cae.
        const desde = this.sinConexion.get(p.userId) ?? ahora;
        this.sinConexion.set(p.userId, desde);
        if (ahora - desde >= this.opciones.graciaMs) {
          abandonar(est, j.idx);
          continue;
        }
      }
      if (p.userId && this.host.isOnline(p.userId)) {
        // Sin entrada nueva se repite la última (movimiento y botones mantenidos).
        const e = this.colas[j.idx].shift() ?? this.ultima[j.idx];
        this.ultima[j.idx] = e;
        entradas[j.idx] = e;
      } else {
        // Bots, y humanos sin conexión, los lleva la máquina.
        entradas[j.idx] = entradaBot(est, j);
      }
    }
    paso(est, entradas);
    if (est.eventos.length) {
      this.marcador.observar(est.eventos);
      this.eventos.push(...est.eventos);
      est.eventos.length = 0;
    }
    if (est.tick % 2 === 0 || est.fase === 'fin') this.enviar();
    if (est.fase === 'fin') this.terminar();
  }

  private enviar(): void {
    const est = this.est!;
    const comun = codificar(est, this.eventos, (x, y) => enLago(est.arena, x, y));
    this.eventos = [];
    for (const [sid, uid] of this.host.sockets()) {
      const i = this.idxUsuario.get(uid);
      this.host.emit(sid, 'accion:estado', { ...comun, k: i != null ? est.jugadores[i].ack : 0 });
    }
  }

  private terminar(): void {
    this.parar();
    const est = this.est!;
    this.revanchaAt = Date.now() + this.revanchaMs;
    this.fin = {
      episodio: this.episodio,
      ganador: est.ganador,
      resultados: est.jugadores.map((j) => ({ i: j.idx, puesto: j.puesto, bajas: j.bajas, causa: j.causa, asesino: j.asesino })),
      revanchaEn: this.revanchaMs,
    };
    for (const [sid] of this.host.sockets()) this.host.emit(sid, 'accion:fin', this.fin);
    const episodio = this.episodio;
    void this.host
      .onFin({ episodio, semilla: est.semilla, empezado: this.empezado, ganador: est.ganador >= 0 ? this.meta[est.ganador].nombre : null, participantes: [...this.ps], resultado: resultadoEpisodio(est, this.marcador) })
      .then((g) => {
        // Si ya ha empezado otro episodio, el aviso llega tarde y no se manda.
        if (!g || this.episodio !== episodio || !this.fin) return;
        this.guardado = { episodio, ...g };
        for (const [sid, uid] of this.host.sockets()) this.host.emit(sid, 'accion:guardado', this.guardadoPara(uid));
      })
      .catch(() => undefined);
    this.revanchaTimer = setTimeout(() => {
      this.revanchaTimer = null;
      // Sin nadie conectado no se gasta CPU en partidas de bots solos.
      if (this.ps.some((p) => p.userId && this.host.isOnline(p.userId))) void this.siguiente();
    }, this.revanchaMs);
  }

  private guardadoPara(userId: string): EpisodeSavedDTO {
    const g = this.guardado!;
    return { episodio: g.episodio, id: g.id, achievements: g.logros.get(userId) ?? [] };
  }

  private finAhora(): FinRed {
    return { ...this.fin!, revanchaEn: this.revanchaTimer ? Math.max(0, this.revanchaAt - Date.now()) : -1 };
  }
}
