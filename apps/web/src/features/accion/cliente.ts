import {
  B,
  HZ,
  VIDA,
  decodificar,
  type Arma,
  type Causa,
  type EntradaRed,
  type EstadoRed,
  type EstadoVista,
  type Evento,
  type Fase,
  type Modo,
  type FinRed,
  type InicioRed,
  type JugadorVista,
  type ProyectilVista,
  type SueloVista,
} from '@ceniza/accion';
import type { EpisodeSavedDTO } from '@ceniza/shared';
import { emitAck, type GameSocket } from '../../lib/socket';
import { Controles } from './controles';
import { PALETA, crearFondo, dibujar, type Camara, type Escena, type Fondo, type JugadorDibujo } from './dibujo';
import { Efectos } from './efectos';
import { Prediccion } from './prediccion';
import { Sonido, type ClaveSonido } from './sonido';
import { fraseMuerte, nombreObjeto, TEXTO_CAUSA } from './textos';
import { webgl } from './webgl';
import type { Calidad, Render3D } from './tres/render3d';
import type { dibujarCapa as DibujarCapa } from './tres/capa';
import type { ArmaTributo } from './tres/tributo';

/** Cómo se dibuja la partida: 3D (con su calidad) o la caja gris 2D de la fase 1. */
/** «2d» no sale en el menú: es la vista de reserva (sin WebGL o con la gráfica sin acelerar) y la de las pruebas. */
export type Graficos = 'auto' | 'alta' | 'baja' | '2d';

/** Pasos de retraso de la interpolación de los demás (~117 ms): dos instantáneas y algo de margen. */
const RETRASO = 3.5;

export interface EntradaFeed {
  id: number;
  texto: string;
  mio: boolean;
}

export interface UiAccion {
  inicio: InicioRed | null;
  fase: Fase;
  /** Segundos que faltan para el gong (en las plataformas). */
  segundosGong: number;
  /** Segundos desde el gong. */
  segundos: number;
  muroCerrando: boolean;
  vivos: number;
  yo: JugadorVista | null;
  puesto: number | null;
  mirando: string | null;
  feed: EntradaFeed[];
  fin: FinRed | null;
  finRecibido: number;
  /** El episodio ya está guardado: su id (para el resumen y la encuesta) y tus logros nuevos. */
  guardado: EpisodeSavedDTO | null;
  /** Por qué se juega en 2D aunque se pidiera 3D (para avisar), o null. */
  sin3d: string | null;
  banner: { texto: string; id: number; tono: 'oro' | 'ascua' | 'hueso' } | null;
  /** Partida, patio de la sala de espera o galería de tiro. */
  modo: Modo;
  /** Galería de tiro: puntos y segundos que quedan. */
  galeria: { puntos: number; segundos: number } | null;
}

type Oyente = () => void;

/** Tienda mínima para `useSyncExternalStore`. */
export class Tienda<T> {
  private oyentes = new Set<Oyente>();
  constructor(private v: T) {}
  get = (): T => this.v;
  set(p: Partial<T>): void {
    this.v = { ...this.v, ...p };
    for (const o of this.oyentes) o();
  }
  subscribe = (o: Oyente): (() => void) => {
    this.oyentes.add(o);
    return () => this.oyentes.delete(o);
  };
}

const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;

const r2 = (v: number): number => Math.round(v * 100) / 100;
function lerpAngulo(a: number, b: number, f: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * f;
}

export class ClienteAccion {
  readonly ui = new Tienda<UiAccion>({
    inicio: null,
    fase: 'plataformas',
    segundosGong: 0,
    segundos: 0,
    muroCerrando: false,
    vivos: 0,
    yo: null,
    puesto: null,
    mirando: null,
    feed: [],
    fin: null,
    finRecibido: 0,
    guardado: null,
    sin3d: null,
    banner: null,
    modo: 'partida',
    galeria: null,
  });
  readonly efectos = new Efectos();
  readonly sonido = new Sonido();
  readonly controles: Controles;
  private pred = new Prediccion();
  private inicio: InicioRed | null = null;
  private fondo: Fondo | null = null;
  private buffer: EstadoVista[] = [];
  private ultimo: EstadoVista | null = null;
  private ultimoLlegada = 0;
  private reloj = 0;
  private colaEventos: { t: number; e: Evento }[] = [];
  private seq = 0;
  private prevB = 0;
  private mira: [number, number] | null = null;
  private columpios = new Map<number, { t: number; arma: Arma }>();
  private tumbas: Escena['tumbas'] = [];
  private cam: Camara = { x: 0, y: 0, esc: 40, rot: 0, w: 1, h: 1, dpr: 1 };
  private camX = 0;
  private camY = 0;
  private camLista = false;
  private seguir = -1;
  private puesto: number | null = null;
  private feed: EntradaFeed[] = [];
  private feedId = 0;
  private bannerId = 0;
  private uiCada = 0;
  private antes = 0;
  private raf = 0;
  private intervalo: ReturnType<typeof setInterval> | null = null;
  private quitar: (() => void)[] = [];
  private ctx: CanvasRenderingContext2D | null;
  private dibujados: JugadorDibujo[] = [];
  private r3: Render3D | null = null;
  private capa: typeof DibujarCapa | null = null;
  private graficos: Graficos = 'auto';
  private pedido3d = 0;
  /** Para pruebas y el HUD: '3d' cuando ya se dibuja en 3D. */
  modo: '2d' | '3d' | 'cargando' = '2d';

  constructor(
    private readonly socket: GameSocket,
    private readonly lienzo: HTMLCanvasElement,
    private readonly lienzo3d: HTMLCanvasElement | null = null,
  ) {
    this.ctx = lienzo.getContext('2d');
    this.controles = new Controles(lienzo, {
      jugadorEnPantalla: () => this.jugadorEnPantalla(),
      activa: () => this.yoUltimo()?.activa ?? 0,
      autoApuntar: () => this.autoApuntar(),
      apuntar: (x, y) => this.apuntarRaton(x, y),
    });
  }

  /** Cambia entre 3D (alto o ligero) y la caja gris 2D. Si el 3D no puede cargar, se queda en 2D. */
  ponerGraficos(g: Graficos): void {
    if (g === this.graficos && (this.r3 || this.modo === 'cargando' || g === '2d')) return;
    this.graficos = g;
    const id = ++this.pedido3d;
    this.r3?.destruir();
    this.r3 = null;
    const gl = g === '2d' || !this.lienzo3d ? 'no' : webgl();
    if (!this.lienzo3d || gl === 'no' || (g === 'auto' && gl === 'lento')) {
      this.modo = '2d';
      if (this.lienzo3d) this.lienzo3d.style.visibility = 'hidden';
      if (g !== '2d') this.ui.set({ sin3d: gl === 'lento' ? 'La gráfica de este equipo no acelera el 3D' : 'Este navegador no puede dibujar el 3D' });
      return;
    }
    const tactil = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
    const calidad: Calidad = g === 'alta' || g === 'baja' ? g : tactil ? 'baja' : 'alta';
    this.modo = 'cargando';
    const lienzo3d = this.lienzo3d;
    void import('./tres')
      .then(async (m) => {
        const kit = await m.cargarKit();
        if (id !== this.pedido3d) return;
        this.capa = m.dibujarCapa;
        this.r3 = new m.Render3D(lienzo3d, kit, calidad);
        lienzo3d.style.visibility = 'visible';
        this.modo = '3d';
        this.ui.set({ sin3d: null });
        if (this.inicio) this.r3.iniciar(this.inicio);
      })
      .catch((e: unknown) => {
        if (id !== this.pedido3d) return;
        console.warn('Sin 3D, se sigue en 2D:', e);
        this.modo = '2d';
        lienzo3d.style.visibility = 'hidden';
        this.ui.set({ sin3d: 'El 3D no ha podido cargar' });
      });
  }

  iniciar(): void {
    const s = this.socket;
    const alInicio = (i: InicioRed) => this.alInicio(i);
    const alEstado = (e: EstadoRed) => this.alEstado(e);
    const alFin = (f: FinRed) => this.alFin(f);
    const alGuardado = (g: EpisodeSavedDTO) => {
      if (this.inicio && g.episodio === this.inicio.episodio) this.ui.set({ guardado: g });
    };
    s.on('accion:inicio', alInicio);
    s.on('accion:estado', alEstado);
    s.on('accion:fin', alFin);
    s.on('accion:guardado', alGuardado);
    this.quitar.push(() => {
      s.off('accion:inicio', alInicio);
      s.off('accion:estado', alEstado);
      s.off('accion:fin', alFin);
      s.off('accion:guardado', alGuardado);
    });
    this.quitar.push(this.controles.conectar());
    const gesto = () => this.sonido.desbloquear();
    window.addEventListener('pointerdown', gesto);
    window.addEventListener('keydown', gesto);
    this.quitar.push(() => {
      window.removeEventListener('pointerdown', gesto);
      window.removeEventListener('keydown', gesto);
    });
    // Al recargar la página el inicio pudo llegar antes de montar: se pide otra vez.
    void emitAck<InicioRed | null>('accion:sync')
      .then((i) => {
        if (i && (!this.inicio || this.inicio.episodio !== i.episodio)) this.alInicio(i);
      })
      .catch(() => undefined);
    this.intervalo = setInterval(() => this.muestrear(), 1000 / HZ);
    const bucle = (t: number) => {
      this.fotograma(t);
      this.raf = requestAnimationFrame(bucle);
    };
    this.raf = requestAnimationFrame(bucle);
  }

  destruir(): void {
    this.pedido3d++;
    this.r3?.destruir();
    this.r3 = null;
    cancelAnimationFrame(this.raf);
    if (this.intervalo) clearInterval(this.intervalo);
    for (const q of this.quitar.splice(0)) q();
  }

  /** Para pruebas: estado legible de la partida tal como se ve. */
  texto(): string {
    const v = this.ultimo;
    const i = this.inicio;
    if (!v || !i) return JSON.stringify({ modo: 'esperando' });
    const yo = i.tu >= 0 ? v.jugadores[i.tu] : null;
    return JSON.stringify({
      modo: v.fase,
      graficos: this.modo,
      coordenadas: 'x a la derecha, y hacia abajo; unidades del mundo; centro del Obelisco en (0,0)',
      tick: v.t,
      muro: Math.round(v.muro * 10) / 10,
      yo: yo && { x: r2(this.pred.cuerpo ? this.pred.x : yo.x), y: r2(this.pred.cuerpo ? this.pred.y : yo.y), hp: yo.hp, vivo: yo.vivo, arma: yo.arma, armas: yo.armas, activa: yo.activa, flechas: yo.flechas, bombas: yo.bombas, consumible: yo.consumible, nConsumible: yo.nConsumible, carga: yo.carga, bloqueo: yo.bloqueo, rodar: yo.rodar, rodarCd: yo.rodarCd, aturdido: yo.aturdido },
      vivos: v.jugadores.filter((j) => j.vivo).length,
      rivales: v.jugadores
        .map((j, idx) => ({ idx, nombre: i.jugadores[idx]?.nombre, x: r2(j.x), y: r2(j.y), hp: j.hp, vivo: j.vivo, arma: j.arma }))
        .filter((j) => j.idx !== i.tu && j.vivo),
      cofresCerrados: i.arena.cofres.map((c, n) => ({ x: c.x, y: c.y, bueno: c.bueno, estado: v.cofres[n] })).filter((c) => c.estado !== 2),
      suelo: v.suelo.map((o) => ({ tipo: o.tipo, x: r2(o.x), y: r2(o.y), n: o.n })),
      proyectiles: v.proyectiles.map((p) => ({ tipo: p.tipo, x: r2(p.x), y: r2(p.y) })),
      lago: i.arena.lago,
      abismo: i.arena.abismo,
      fin: this.ui.get().fin ? { ganador: this.ui.get().fin!.ganador } : null,
    });
  }

  // ------------------------------------------------------------------ red

  private alInicio(i: InicioRed): void {
    this.inicio = i;
    this.fondo = crearFondo(i.arena, i.semilla);
    this.buffer = [];
    this.ultimo = null;
    this.colaEventos = [];
    this.pred.reiniciar();
    this.columpios.clear();
    this.tumbas = [];
    this.controles.limpiar();
    this.efectos.quitarZoom();
    this.seguir = -1;
    this.puesto = null;
    this.feed = [];
    this.camLista = false;
    this.r3?.iniciar(i);
    this.ui.set({ inicio: i, fin: null, guardado: null, feed: [], fase: 'plataformas', banner: null, yo: null, puesto: null, mirando: null, modo: i.modo ?? 'partida', galeria: null });
  }

  private alEstado(r: EstadoRed): void {
    if (!this.inicio) return;
    const v = decodificar(r);
    if (v.jugadores.length !== this.inicio.jugadores.length) return;
    if (this.ultimo && v.t <= this.ultimo.t) return;
    if (!this.ultimo) this.reloj = v.t - RETRASO;
    this.ultimo = v;
    this.ultimoLlegada = performance.now();
    this.buffer.push(v);
    if (this.buffer.length > 40) this.buffer.shift();
    for (const e of v.eventos) this.colaEventos.push({ t: v.t, e });
    const yo = this.yoUltimo();
    if (yo?.vivo && yo.agarradoPor < 0) this.pred.servidor(yo, v.ack, this.inicio.arena, v.fase, v.muro);
    else this.pred.reiniciar();
  }

  private alFin(f: FinRed): void {
    if (!this.inicio || f.episodio !== this.inicio.episodio) return;
    const tu = this.inicio.tu;
    this.sonido.tocar('fin', 1);
    const nombre = f.ganador >= 0 ? this.inicio.jugadores[f.ganador]?.nombre : null;
    this.banner(f.ganador === tu && tu >= 0 ? '¡HAS GANADO!' : nombre ? `${nombre} gana` : 'No queda nadie en pie', 'oro');
    this.ui.set({ fin: f, finRecibido: performance.now() });
  }

  private muestrear(): void {
    const i = this.inicio;
    const v = this.ultimo;
    if (!i || !v) return;
    const m = this.controles.muestra();
    const yo = this.yoUltimo();
    if (!yo?.vivo || v.fase === 'fin') {
      this.prevB = m.b;
      return;
    }
    const e: EntradaRed = { s: ++this.seq, ...m };
    this.socket.emit('accion:input', e);
    this.pred.entrada(e, i.arena, v.fase, v.muro);
    this.mira = [m.ax, m.ay];
    // Anticipación: el golpe propio se ve y suena al momento, sin esperar al servidor.
    const pulsa = m.b & ~this.prevB;
    if (v.fase === 'juego' && yo.aturdido === 0 && yo.agarradoPor < 0) {
      if (pulsa & B.ATACAR && (yo.arma === 'punos' || yo.arma === 'sarten') && yo.agarra < 0) {
        this.columpios.set(i.tu, { t: 0, arma: yo.arma });
        this.r3?.golpePropio(i.tu, yo.arma);
        this.sonido.tocar('swing', 0.8);
      }
      if (pulsa & B.RODAR && yo.rodarCd === 0 && yo.rodar === 0) this.sonido.tocar('rodar', 0.7);
      // Con la vida llena no se gasta la comida: se avisa en vez de no hacer nada.
      if (pulsa & B.OBJETO && yo.consumible && yo.hp >= VIDA) this.efectos.texto(this.pred.x, this.pred.y - 0.9, 'Vida llena', PALETA.hueso, 0.34);
    }
    this.prevB = m.b;
  }

  // ------------------------------------------------------------------ fotograma

  private fotograma(tms: number): void {
    const dtReal = Math.min(0.1, Math.max(0, (tms - this.antes) / 1000));
    this.antes = tms;
    this.ajustarLienzo();
    const ctx = this.ctx;
    const i = this.inicio;
    const v = this.ultimo;
    if (!ctx) return;
    if (!i || !v) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = PALETA.fondo;
      ctx.fillRect(0, 0, this.lienzo.width, this.lienzo.height);
      return;
    }
    const ahora = performance.now();
    const escala = this.efectos.escalaTiempo(ahora);
    const objetivo = v.t + ((ahora - this.ultimoLlegada) / 1000) * HZ - RETRASO;
    if (escala < 1) this.reloj += dtReal * HZ * escala;
    else {
      const atraso = objetivo - this.reloj;
      if (Math.abs(atraso) > 12) this.reloj = objetivo;
      else this.reloj += dtReal * HZ * Math.max(0.5, Math.min(1.8, 1 + atraso * 0.5));
    }
    this.reloj = Math.min(this.reloj, v.t);
    const dtJuego = dtReal * escala;

    while (this.colaEventos.length && this.colaEventos[0].t <= this.reloj + 0.5) this.disparar(this.colaEventos.shift()!.e, ahora);
    for (const [k, c] of this.columpios) {
      c.t += dtJuego;
      if (c.t > 0.25) this.columpios.delete(k);
    }
    this.efectos.actualizar(dtReal, dtJuego);
    this.pred.suavizar(dtReal);

    const escena = this.escena(i, this.reloj);
    this.camara(escena, dtReal);
    const r3 = this.r3;
    if (r3 && this.capa) {
      r3.dibujar(escena, this.cam, this.efectos, dtJuego);
      this.capa(ctx, escena, this.cam, this.efectos, (idx) => r3.cabeza(idx), (x, h, y) => r3.proyectar(x, h, y));
    } else dibujar(ctx, this.fondo, escena, this.cam, this.efectos);

    this.uiCada -= dtReal;
    if (this.uiCada <= 0) {
      this.uiCada = 0.1;
      this.actualizarUi(i, v);
    }
  }

  private ajustarLienzo(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.lienzo.clientWidth || 1;
    const h = this.lienzo.clientHeight || 1;
    if (this.lienzo.width !== Math.round(w * dpr) || this.lienzo.height !== Math.round(h * dpr)) {
      this.lienzo.width = Math.round(w * dpr);
      this.lienzo.height = Math.round(h * dpr);
    }
    this.cam.w = w;
    this.cam.h = h;
    this.cam.dpr = dpr;
  }

  /** Estado interpolado entre las dos instantáneas que rodean al reloj de dibujo; el tuyo, predicho. */
  private escena(i: InicioRed, t: number): Escena {
    const b = this.buffer;
    let k = -1;
    for (let n = b.length - 1; n >= 0; n--)
      if (b[n].t <= t) {
        k = n;
        break;
      }
    const A = b[Math.max(0, k)];
    const Bv = k >= 0 && k < b.length - 1 ? b[k + 1] : A;
    const f = A === Bv ? 0 : Math.max(0, Math.min(1, (t - A.t) / (Bv.t - A.t || 1)));
    const D = f < 0.5 ? A : Bv;

    const jugadores: JugadorDibujo[] = Bv.jugadores.map((pb, idx) => {
      const pa = A.jugadores[idx] ?? pb;
      const base = f < 0.5 ? pa : pb;
      const salto = Math.hypot(pb.x - pa.x, pb.y - pa.y) > 4;
      return { ...base, idx, x: salto ? pb.x : lerp(pa.x, pb.x, f), y: salto ? pb.y : lerp(pa.y, pb.y, f), mira: lerpAngulo(pa.mira, pb.mira, f) };
    });
    // El tuyo: lo último del servidor para el estado y la predicción para la posición.
    const yo = this.yoUltimo();
    if (i.tu >= 0 && yo && jugadores[i.tu]) {
      const c = this.pred.cuerpo;
      jugadores[i.tu] = c
        ? { ...yo, idx: i.tu, x: this.pred.x, y: this.pred.y, mira: c.mira, vx: c.vx, vy: c.vy, rodar: c.rodar, vuela: c.vuela }
        : { ...yo, idx: i.tu, x: jugadores[i.tu].x, y: jugadores[i.tu].y };
    }
    this.dibujados = jugadores;

    const proyectiles: ProyectilVista[] = Bv.proyectiles.map((pb) => {
      const pa = A.proyectiles.find((q) => q.id === pb.id);
      return pa ? { ...pb, x: lerp(pa.x, pb.x, f), y: lerp(pa.y, pb.y, f) } : pb;
    });
    const suelo: SueloVista[] = D.suelo.map((sb) => {
      const sa = A.suelo.find((q) => q.id === sb.id);
      const sc = Bv.suelo.find((q) => q.id === sb.id);
      return sa && sc ? { ...sb, x: lerp(sa.x, sc.x, f), y: lerp(sa.y, sc.y, f) } : sb;
    });
    return {
      arena: i.arena,
      meta: i.jugadores,
      tu: i.tu,
      fase: D.fase,
      muro: lerp(A.muro, Bv.muro, f),
      jugadores,
      proyectiles,
      suelo,
      cofres: D.cofres,
      columpios: this.columpios,
      tumbas: this.tumbas,
      mira: this.mira,
      t: this.efectos.t,
    };
  }

  private camara(esc: Escena, dt: number): void {
    const tu = esc.tu;
    let foco = esc.jugadores.find((j) => j.idx === tu && j.vivo);
    // En el patio y la galería, mientras vuelves, la cámara se queda donde caíste.
    if (!foco && this.practica) foco = esc.jugadores.find((j) => j.idx === tu);
    if (!foco) {
      if (this.seguir < 0 || !esc.jugadores[this.seguir]?.vivo) {
        const vivos = esc.jugadores.filter((j) => j.vivo).sort((a, b) => b.bajas - a.bajas);
        this.seguir = vivos[0]?.idx ?? -1;
      }
      foco = this.seguir >= 0 ? esc.jugadores[this.seguir] : undefined;
    }
    let tx = foco?.x ?? 0;
    let ty = foco?.y ?? 0;
    // Un poco hacia donde apuntas, para ver lo que viene (poco: más marea).
    if (foco && foco.idx === tu && this.mira) {
      tx += this.mira[0] * 0.8;
      ty += this.mira[1] * 0.8;
    }
    const zf = this.efectos.zoomFoco;
    if (zf) {
      tx = lerp(tx, zf.x, 0.7);
      ty = lerp(ty, zf.y, 0.7);
    }
    if (!this.camLista) {
      this.camX = tx;
      this.camY = ty;
      this.camLista = true;
    } else {
      const k = Math.min(1, dt * 7);
      this.camX += (tx - this.camX) * k;
      this.camY += (ty - this.camY) * k;
    }
    const corto = Math.min(this.cam.w, this.cam.h);
    const unidades = corto < 560 ? 12.5 : 17;
    const [dx, dy, rot] = this.efectos.temblor();
    this.cam.esc = (corto / unidades) * this.efectos.zoom;
    this.cam.x = this.camX + dx;
    this.cam.y = this.camY + dy;
    this.cam.rot = rot;
  }

  private actualizarUi(i: InicioRed, v: EstadoVista): void {
    const yo = i.tu >= 0 ? (v.jugadores[i.tu] ?? null) : null;
    const mirando = !yo?.vivo && this.seguir >= 0 ? (i.jugadores[this.seguir]?.nombre ?? null) : null;
    this.ui.set({
      fase: v.fase,
      segundosGong: Math.max(0, (v.faseHasta - v.t) / HZ),
      segundos: v.fase === 'plataformas' ? 0 : Math.max(0, (v.t - v.tGong) / HZ),
      muroCerrando: v.fase === 'juego' && v.muro < i.arena.r - 0.2,
      vivos: v.jugadores.filter((j) => j.vivo).length,
      yo,
      puesto: this.puesto,
      mirando,
      galeria: v.galeria ? { puntos: v.galeria.puntos, segundos: v.galeria.restante / HZ } : null,
    });
  }

  /** Patio o galería: quien cae vuelve, no hay tumbas ni puestos. */
  private get practica(): boolean {
    return !!this.inicio?.modo && this.inicio.modo !== 'partida';
  }

  // ------------------------------------------------------------------ jugo por evento

  private disparar(e: Evento, ahora: number): void {
    const i = this.inicio!;
    const tu = i.tu;
    if (e.k !== 'ataque' || e.a !== tu) this.r3?.evento(e, e.k === 'ataque' ? ((e.s as ArmaTributo) ?? 'punos') : undefined);
    const fx = this.efectos;
    const mio = tu >= 0 && (e.a === tu || e.b === tu);
    const d = Math.hypot(e.x - this.camX, e.y - this.camY);
    const vol = mio ? 1 : Math.max(0, 1 - d / 22);
    const pan = Math.max(-1, Math.min(1, (e.x - this.camX) / 12));
    const suena = (c: ClaveSonido, v = 1, tono = 1) => this.sonido.tocar(c, vol * v, pan, tono);
    switch (e.k) {
      case 'gong':
        this.sonido.tocar('gong', 1);
        fx.sacudir(0.35);
        this.banner('¡GONG!', 'ascua');
        break;
      case 'ataque':
        if (e.a !== undefined && e.a !== tu) {
          this.columpios.set(e.a, { t: 0, arma: (e.s as Arma) ?? 'punos' });
          suena('swing', 0.6);
        }
        break;
      case 'golpe': {
        const victima = e.b ?? -1;
        const dano = e.v ?? 1;
        if (victima >= 0) {
          fx.iluminar(victima);
          fx.estirar(victima, 1.28, 0.78);
        }
        fx.rafaga(e.x, e.y, 5 + dano * 2, { color: '#ffffff', vel: 5, tam: 0.08, vida: 0.35, forma: 'estrella' });
        fx.rafaga(e.x, e.y, 4, { color: PALETA.oro2, vel: 8, tam: 0.12, vida: 0.2, forma: 'chispa' });
        fx.texto(e.x, e.y - 0.8, `-${dano}`, victima === tu ? PALETA.sangre : PALETA.hueso, 0.42 + dano * 0.05);
        const s = e.s;
        suena(s === 'sarten' ? 'sarten' : s === 'flecha' ? 'flechazo' : s === 'lanza' ? 'lanzada' : 'punetazo', 1, 0.95 + Math.random() * 0.1);
        fx.sacudir(mio ? 0.3 + dano * 0.05 : 0.1 * vol);
        if (mio) fx.paron(dano >= 3 ? 60 : 45, ahora);
        break;
      }
      case 'esquiva':
        fx.texto(e.x, e.y - 0.8, '¡ESQUIVA!', PALETA.holo, 0.36);
        suena('rodar', 0.6, 1.3);
        break;
      case 'bloqueo':
        fx.texto(e.x, e.y - 0.8, 'BLOQUEO', PALETA.holo, 0.34);
        fx.rafaga(e.x, e.y, 6, { color: PALETA.holo, vel: 6, tam: 0.12, vida: 0.25, forma: 'chispa' });
        suena('bloqueo');
        if (mio) fx.sacudir(0.15);
        break;
      case 'parada':
        fx.texto(e.x, e.y - 0.9, '¡PARADA!', PALETA.oro2, 0.5);
        fx.rafaga(e.x, e.y, 12, { color: PALETA.oro2, vel: 9, tam: 0.14, vida: 0.35, forma: 'chispa' });
        fx.particula({ x: e.x, y: e.y, vx: 0, vy: 0, vida: 0.35, color: PALETA.oro2, tam: 0.9, roce: 0, forma: 'anillo' });
        suena('parada');
        if (mio) {
          fx.paron(60, ahora);
          fx.sacudir(0.3);
        }
        break;
      case 'rebote':
        fx.rafaga(e.x, e.y, 6, { color: PALETA.hueso, vel: 7, tam: 0.1, vida: 0.2, forma: 'chispa' });
        suena('parada', 0.5, 1.4);
        break;
      case 'disparo':
        suena('arco', 0.9, 0.8 + Math.min(1, (e.v ?? 0) / 24) * 0.5);
        break;
      case 'lanzar':
        suena('zas', 0.9);
        if (e.s === 'persona') fx.texto(e.x, e.y - 0.9, '¡A VOLAR!', PALETA.oro2, 0.5);
        break;
      case 'patada':
        suena('punetazo', 0.5, 0.7);
        break;
      case 'explosion': {
        const cerca = Math.max(0, 1 - d / 16);
        suena('explosion', 1.2);
        fx.sacudir(0.75 * cerca + (mio ? 0.2 : 0));
        fx.destellar(0.3 * cerca, '#ffd9a8');
        fx.particula({ x: e.x, y: e.y, vx: 0, vy: 0, vida: 0.28, color: PALETA.oro2, tam: 1.5, roce: 0, forma: 'humo' });
        fx.rafaga(e.x, e.y, 8, { color: PALETA.ascua, vel: 4, tam: 0.6, vida: 0.4, forma: 'humo', roce: 3 });
        fx.rafaga(e.x, e.y, 22, { color: PALETA.ascua, vel: 9, tam: 0.16, vida: 0.45, forma: 'punto' });
        fx.rafaga(e.x, e.y, 10, { color: PALETA.oro2, vel: 12, tam: 0.14, vida: 0.3, forma: 'chispa' });
        fx.rafaga(e.x, e.y, 10, { color: '#5b524a', vel: 2.5, tam: 0.45, vida: 0.9, forma: 'humo', roce: 2 });
        fx.particula({ x: e.x, y: e.y, vx: 0, vy: 0, vida: 0.4, color: PALETA.ascua, tam: 2.2, roce: 0, forma: 'anillo' });
        if (mio) fx.paron(70, ahora);
        break;
      }
      case 'apagada':
        suena('apagada', 0.7);
        fx.rafaga(e.x, e.y, 6, { color: '#c9d6d6', vel: 1.5, tam: 0.3, vida: 0.7, forma: 'humo', roce: 2 });
        break;
      case 'agarrar':
        suena('agarrar');
        fx.texto(e.x, e.y - 0.9, '¡TE PILLÉ!', PALETA.oro2, 0.4);
        break;
      case 'escapa':
        fx.texto(e.x, e.y - 0.9, '¡SE ESCAPA!', PALETA.holo, 0.4);
        suena('rodar', 0.6, 0.8);
        break;
      case 'cofre':
        suena('cofre');
        fx.rafaga(e.x, e.y, 10, { color: PALETA.oro2, vel: 4, tam: 0.1, vida: 0.6, forma: 'estrella' });
        break;
      case 'coger':
        suena('coger', mio ? 1 : 0.4);
        if (e.a === tu) fx.texto(e.x, e.y - 0.7, `+${nombreObjeto(e.s, e.v)}`, PALETA.hueso, 0.32);
        break;
      case 'comer':
        suena('comer');
        fx.texto(e.x, e.y - 0.8, `+${e.v ?? 1}`, '#7fd17a', 0.44);
        break;
      case 'mina':
        suena('explosion', 0.8, 1.3);
        fx.texto(e.x, e.y - 0.9, '¡MINA!', PALETA.ascua, 0.5);
        fx.rafaga(e.x, e.y, 14, { color: PALETA.ascua, vel: 7, tam: 0.14, vida: 0.4 });
        fx.rafaga(e.x, e.y, 6, { color: '#5b524a', vel: 2, tam: 0.4, vida: 0.8, forma: 'humo', roce: 2 });
        fx.sacudir(mio ? 0.6 : 0.2 * vol);
        break;
      case 'muro':
        suena('muro');
        fx.texto(e.x, e.y - 0.8, '¡QUEMA!', PALETA.ascua, 0.38);
        fx.rafaga(e.x, e.y, 8, { color: PALETA.ascua, vel: 6, tam: 0.12, vida: 0.3, forma: 'chispa' });
        if (e.b !== undefined) fx.iluminar(e.b, 0.12);
        if (mio) fx.sacudir(0.3);
        break;
      case 'calcomania':
      case 'clavado':
        suena(e.k === 'clavado' ? 'flechazo' : 'plaf', 1.1);
        fx.texto(e.x, e.y - 0.9, e.k === 'clavado' ? '¡CLAVADO!' : '¡PLAF!', PALETA.oro2, 0.52);
        if (e.b !== undefined) fx.estirar(e.b, 1.5, 0.45);
        fx.sacudir(mio ? 0.4 : 0.15 * vol);
        if (mio) fx.paron(55, ahora);
        break;
      case 'muerte':
        this.muerte(e, ahora, vol, pan);
        break;
      case 'fin':
        break;
    }
  }

  private muerte(e: Evento, ahora: number, vol: number, pan: number): void {
    const i = this.inicio!;
    const tu = i.tu;
    const fx = this.efectos;
    const v = e.b ?? -1;
    const k = e.a ?? -1;
    const causa = (e.s ?? 'golpe') as Causa;
    const color = i.jugadores[v]?.color ?? PALETA.hueso;
    const caida = causa === 'abismo' || causa === 'cascada';
    this.sonido.tocar(caida ? 'chapuzon' : 'muerte', Math.max(vol, v === tu ? 1 : 0), pan);
    fx.rafaga(e.x, e.y, 12, { color: '#8f877b', vel: 3, tam: 0.4, vida: 0.8, forma: 'humo', roce: 2.5 });
    fx.rafaga(e.x, e.y, 10, { color, vel: 7, tam: 0.12, vida: 0.6, forma: 'estrella' });
    fx.texto(e.x, e.y - 1, TEXTO_CAUSA[causa] ?? '¡FUERA!', PALETA.ascua, 0.6);
    if (!caida && !this.practica) this.tumbas.push({ x: e.x, y: e.y, t: fx.t, color });
    fx.sacudir(v === tu || k === tu ? 0.6 : 0.2 * vol);
    this.feed = [...this.feed, { id: ++this.feedId, texto: fraseMuerte(i.jugadores, k, v, causa), mio: v === tu || k === tu }].slice(-6);
    this.ui.set({ feed: this.feed });
    if (this.practica) {
      if (v === tu && tu >= 0) this.banner('¡Al suelo! Vuelves en 2 s', 'ascua');
      else if (k === tu && tu >= 0) this.banner(i.jugadores[v]?.bot ? '¡DERRIBADO!' : '¡BAJA!', 'oro');
      return;
    }
    if (v === tu && tu >= 0) {
      this.puesto = e.v ?? null;
      this.seguir = k >= 0 && k !== tu ? k : -1;
      this.banner(`Has caído · puesto ${e.v ?? '?'}`, 'ascua');
    } else if (k === tu && tu >= 0) this.banner('¡BAJA!', 'oro');
    // Última baja: cámara lenta y zoom sobre ella.
    const vivos = this.ultimo?.jugadores.filter((j) => j.vivo).length ?? 2;
    if (vivos <= 1) fx.camaraLenta(0.3, 1600, ahora, { x: e.x, y: e.y });
  }

  private banner(texto: string, tono: 'oro' | 'ascua' | 'hueso' = 'hueso'): void {
    this.ui.set({ banner: { texto, id: ++this.bannerId, tono } });
  }

  // ------------------------------------------------------------------ ayudas

  private yoUltimo(): JugadorVista | null {
    const i = this.inicio;
    const v = this.ultimo;
    if (!i || !v || i.tu < 0) return null;
    return v.jugadores[i.tu] ?? null;
  }

  private posYo(): { x: number; y: number } | null {
    const i = this.inicio;
    if (!i || i.tu < 0) return null;
    if (this.pred.cuerpo) return { x: this.pred.x, y: this.pred.y };
    const d = this.dibujados[i.tu];
    return d ? { x: d.x, y: d.y } : null;
  }

  private jugadorEnPantalla(): { x: number; y: number } | null {
    const p = this.posYo();
    if (!p) return null;
    if (this.r3) {
      const [x, y] = this.r3.proyectar(p.x, 0.8, p.y);
      return { x, y };
    }
    return { x: this.cam.w / 2 + (p.x - this.cam.x) * this.cam.esc, y: this.cam.h / 2 + (p.y - this.cam.y) * this.cam.esc };
  }

  /** En 3D, la mira sale del punto del suelo bajo el ratón (la perspectiva engaña si se mide en pantalla). */
  private apuntarRaton(x: number, y: number): [number, number] | null {
    if (!this.r3) return null;
    const p = this.posYo();
    const s = this.r3.sueloBajo(x, y);
    if (!p || !s) return null;
    const dx = s[0] - p.x;
    const dy = s[1] - p.y;
    const d = Math.hypot(dx, dy);
    return d > 0.15 ? [dx / d, dy / d] : null;
  }

  /** En el móvil se apunta solo al rival vivo más cercano (hasta 9 unidades). */
  private autoApuntar(): [number, number] | null {
    const i = this.inicio;
    const p = this.posYo();
    if (!i || !p) return null;
    let mejor: [number, number] | null = null;
    let dm = 9;
    for (const j of this.dibujados) {
      if (j.idx === i.tu || !j.vivo) continue;
      const d = Math.hypot(j.x - p.x, j.y - p.y);
      if (d < dm && d > 0.01) {
        dm = d;
        mejor = [(j.x - p.x) / d, (j.y - p.y) / d];
      }
    }
    return mejor;
  }
}
