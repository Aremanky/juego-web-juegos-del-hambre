import {
  BOT_VOLUNTARIO,
  FAVOR,
  PREGUNTAS,
  PRESENTADOR,
  RESPUESTAS_COMODIN,
  elegirPregunta,
  favorDeNota,
  respuestasDeBots,
  type CeremoniaState,
  type EpisodeCardDTO,
  type FaseCeremonia,
  type Gender,
  type Rng,
  type TiemposCeremonia,
} from '@ceniza/shared';
import { badRequest, conflict, invalidState } from '../../lib/errors';

/**
 * La ceremonia antes de cada episodio (fase 2, bloque 3): la Cosecha nombra a los tributos distrito a distrito y
 * cualquiera puede presentarse voluntario por otro de su género (se cambian de distrito); después, la Entrevista: una
 * pregunta absurda, una línea cada uno y votación de la más graciosa. Lo que se gana es favor.
 */
export interface TributoCeremonia {
  id: string;
  userId: string | null;
  nombre: string;
  genero: Gender;
  distrito: number;
  ficha: EpisodeCardDTO;
  nota: number | null;
}

export interface CeremoniaHost {
  sockets(): Iterable<[string, string]>;
  isOnline(userId: string): boolean;
  /** Ya no juega (se fue de la sala). */
  fuera(userId: string): boolean;
  emit(socketId: string, event: string, payload: unknown): void;
  /** Cambia de distrito a dos tributos del mismo género y lo guarda. */
  cambiar(a: string, b: string): Promise<void>;
  /** Mete una tarea en la cola de la sala (los temporizadores no tocan el estado fuera de ella). */
  enCola(fn: () => Promise<void> | void): void;
  sistema(texto: string): void;
}

export interface ResultadoCeremonia {
  /** Distrito final de cada tributo. */
  distritos: Map<string, number>;
  favor: Map<string, number>;
}

interface Respuesta {
  id: number;
  autor: string;
  userId: string | null;
  texto: string;
  votos: Set<string>;
}

export class CeremoniaCancelada extends Error {}

export class CeremoniaRuntime {
  fase: FaseCeremonia = 'cosecha';
  private hasta = 0;
  private distritos: number[];
  private revelados = 0;
  private porVoluntario = new Map<string, string>();
  private presentados = new Set<string>();
  private pregunta: number;
  private respuestas: Respuesta[] = [];
  private respondidos = new Map<string, string>();
  private votos = new Map<string, number>();
  private seVota = false;
  private favor = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timersBots: ReturnType<typeof setTimeout>[] = [];
  private resolver!: (r: ResultadoCeremonia) => void;
  private rechazar!: (e: Error) => void;
  private terminada = false;
  readonly promesa: Promise<ResultadoCeremonia>;

  constructor(
    private readonly ts: TributoCeremonia[],
    private readonly host: CeremoniaHost,
    readonly episodio: number,
    private readonly tiempos: TiemposCeremonia,
    private readonly rng: Rng,
    preguntasUsadas: Set<number>,
  ) {
    this.distritos = [...new Set(ts.map((t) => t.distrito))].sort((a, b) => a - b);
    this.pregunta = elegirPregunta(rng, preguntasUsadas);
    this.promesa = new Promise((res, rej) => {
      this.resolver = res;
      this.rechazar = rej;
    });
    // Nadie espera la promesa si se cancela antes de tiempo: que no salga como error sin tratar.
    this.promesa.catch(() => undefined);
  }

  private humanos(): TributoCeremonia[] {
    return this.ts.filter((t) => t.userId && !this.host.fuera(t.userId));
  }

  private conectados(): TributoCeremonia[] {
    return this.humanos().filter((t) => this.host.isOnline(t.userId!));
  }

  private tributoDe(userId: string): TributoCeremonia | undefined {
    return this.ts.find((t) => t.userId === userId);
  }

  // ------------------------------------------------------------------ fases

  empezar(): Promise<ResultadoCeremonia> {
    this.fase = 'cosecha';
    this.revelados = 0;
    const t = this.tiempos;
    this.hasta = Date.now() + this.distritos.length * t.revelar + t.voluntarios;
    this.programarBots();
    this.siguienteDistrito();
    return this.promesa;
  }

  private programar(ms: number, fn: () => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.host.enCola(() => (this.terminada ? undefined : fn())), Math.max(0, ms));
  }

  private siguienteDistrito(): void {
    this.revelados++;
    this.difundir();
    if (this.revelados < this.distritos.length) this.programar(this.tiempos.revelar, () => this.siguienteDistrito());
    else this.programar(this.hasta - Date.now(), () => this.empezarEntrevista());
  }

  /** De vez en cuando un bot se presenta voluntario por alguien de su género (solo por humanos: así tiene gracia). */
  private programarBots(): void {
    const total = this.distritos.length * this.tiempos.revelar + this.tiempos.voluntarios;
    for (const b of this.ts.filter((t) => !t.userId)) {
      if (this.rng.next() >= BOT_VOLUNTARIO) continue;
      const ms = this.distritos.length * this.tiempos.revelar + this.rng.next() * this.tiempos.voluntarios * 0.8;
      this.timersBots.push(
        setTimeout(
          () =>
            this.host.enCola(async () => {
              if (this.terminada || this.fase !== 'cosecha') return;
              const objetivo = this.ts.filter((t) => t.userId && t.genero === b.genero && this.libre(t) && this.libre(b));
              if (!objetivo.length) return;
              await this.cambiarPor(b, objetivo[Math.floor(this.rng.next() * objetivo.length)]);
            }),
          Math.min(ms, total - 200),
        ),
      );
    }
  }

  private libre(t: TributoCeremonia): boolean {
    return !this.porVoluntario.has(t.id) && !this.presentados.has(t.id);
  }

  private empezarEntrevista(): void {
    this.fase = 'responder';
    this.hasta = Date.now() + this.tiempos.responder;
    this.difundir();
    this.host.sistema(`${PRESENTADOR}: «${PREGUNTAS[this.pregunta].texto}»`);
    this.programar(this.tiempos.responder, () => this.empezarVotacion());
  }

  private empezarVotacion(): void {
    // Las respuestas de los humanos y, para que haya donde elegir, algunas de los bots.
    const humanos = this.humanos();
    const bots = this.ts.filter((t) => !t.userId);
    const lista: Omit<Respuesta, 'id'>[] = [];
    for (const h of humanos) {
      const texto = this.respondidos.get(h.userId!);
      if (texto) lista.push({ autor: h.nombre, userId: h.userId, texto, votos: new Set() });
    }
    const n = respuestasDeBots(humanos.length, bots.length);
    const frases = mezclar(this.rng, [...PREGUNTAS[this.pregunta].bots]).concat(mezclar(this.rng, [...RESPUESTAS_COMODIN]));
    mezclar(this.rng, bots)
      .slice(0, n)
      .forEach((b, i) => lista.push({ autor: b.nombre, userId: null, texto: frases[i % frases.length], votos: new Set() }));
    this.respuestas = mezclar(this.rng, lista).map((r, id) => ({ ...r, id }));
    this.seVota = this.conectados().length >= 2 && this.respuestas.length >= 2;
    if (!this.seVota) return this.mostrarResultado();
    this.fase = 'votar';
    this.hasta = Date.now() + this.tiempos.votar;
    this.difundir();
    this.programar(this.tiempos.votar, () => this.mostrarResultado());
  }

  private mostrarResultado(): void {
    this.fase = 'resultado';
    this.hasta = Date.now() + this.tiempos.resultado;
    for (const r of this.respuestas) r.votos = new Set([...this.votos].filter(([, id]) => id === r.id).map(([u]) => u));
    const max = Math.max(0, ...this.respuestas.map((r) => r.votos.size));
    for (const t of this.ts) {
      let f = favorDeNota(t.nota);
      if (this.presentados.has(t.id)) f += FAVOR.voluntario;
      const r = this.respuestas.find((x) => x.autor === t.nombre && x.userId === t.userId);
      if (r) {
        f += r.votos.size * FAVOR.voto;
        if (max > 0 && r.votos.size === max) f += FAVOR.ganadora;
        if (!this.seVota && r.userId) f += FAVOR.responder;
      }
      this.favor.set(t.id, f);
    }
    const ganadoras = this.respuestas.filter((r) => max > 0 && r.votos.size === max);
    if (ganadoras.length) this.host.sistema(`La respuesta más graciosa: ${ganadoras.map((r) => `«${r.texto}» (${r.autor}, ${max} ${max === 1 ? 'voto' : 'votos'})`).join(' y ')}.`);
    this.difundir();
    this.programar(this.tiempos.resultado, () => this.terminar());
  }

  private terminar(): void {
    this.terminada = true;
    this.limpiar();
    for (const [sid] of this.host.sockets()) this.host.emit(sid, 'ceremonia:estado', null);
    this.resolver({ distritos: new Map(this.ts.map((t) => [t.id, t.distrito])), favor: this.favor });
  }

  private limpiar(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const t of this.timersBots) clearTimeout(t);
    this.timersBots = [];
  }

  /** Se corta (el anfitrión vuelve a la sala o se cierra): la promesa falla con `CeremoniaCancelada`. */
  dispose(): void {
    if (this.terminada) return;
    this.terminada = true;
    this.limpiar();
    for (const [sid] of this.host.sockets()) this.host.emit(sid, 'ceremonia:estado', null);
    this.rechazar(new CeremoniaCancelada('ceremonia cancelada'));
  }

  // ------------------------------------------------------------------ comandos (siempre dentro de la cola de la sala)

  async voluntario(userId: string, tributoId: string): Promise<void> {
    if (this.terminada || this.fase !== 'cosecha') throw invalidState('La Cosecha ya ha terminado');
    const yo = this.tributoDe(userId);
    if (!yo) throw invalidState('No juegas en este episodio');
    const otro = this.ts.find((t) => t.id === tributoId);
    if (!otro || !this.visible(otro)) throw badRequest('Ese tributo no ha salido todavía');
    if (otro.id === yo.id) throw badRequest('No puedes presentarte voluntario por ti');
    if (otro.genero !== yo.genero) throw badRequest('Solo puedes presentarte por alguien de tu género');
    if (this.presentados.has(yo.id)) throw conflict('Ya te has presentado voluntario');
    if (!this.libre(otro) || this.porVoluntario.has(yo.id)) throw conflict('Alguien se ha presentado antes');
    await this.cambiarPor(yo, otro);
  }

  private async cambiarPor(v: TributoCeremonia, t: TributoCeremonia): Promise<void> {
    await this.host.cambiar(v.id, t.id);
    [v.distrito, t.distrito] = [t.distrito, v.distrito];
    v.ficha = { ...v.ficha, district: v.distrito };
    t.ficha = { ...t.ficha, district: t.distrito };
    this.porVoluntario.set(t.id, v.nombre);
    this.presentados.add(v.id);
    this.host.sistema(`¡${v.nombre} se presenta ${v.genero === 'F' ? 'voluntaria' : 'voluntario'} en lugar de ${t.nombre}! Pasa al distrito ${v.distrito}.`);
    this.difundir();
  }

  responder(userId: string, texto: string): void {
    if (this.terminada || this.fase !== 'responder') throw invalidState('Ya no se puede responder');
    if (!this.tributoDe(userId)) throw invalidState('No juegas en este episodio');
    this.respondidos.set(userId, texto);
    // Si ya ha respondido todo el que está conectado, se pasa a votar.
    if (this.conectados().every((t) => this.respondidos.has(t.userId!))) this.programar(400, () => this.empezarVotacion());
    this.difundir();
  }

  votar(userId: string, respuestaId: number): void {
    if (this.terminada || this.fase !== 'votar') throw invalidState('Ya no se puede votar');
    if (!this.tributoDe(userId)) throw invalidState('No juegas en este episodio');
    const r = this.respuestas.find((x) => x.id === respuestaId);
    if (!r) throw badRequest('Esa respuesta no existe');
    if (r.userId === userId) throw badRequest('No puedes votarte a ti');
    this.votos.set(userId, respuestaId);
    if (this.conectados().every((t) => this.votos.has(t.userId!) || !this.puedeVotar(t.userId!))) this.programar(400, () => this.mostrarResultado());
    this.difundir();
  }

  private puedeVotar(userId: string): boolean {
    return this.respuestas.some((r) => r.userId !== userId);
  }

  // ------------------------------------------------------------------ estado

  private visible(t: TributoCeremonia): boolean {
    return this.fase !== 'cosecha' || this.distritos.indexOf(t.distrito) < this.revelados;
  }

  private faltan(): number {
    const c = this.conectados();
    if (this.fase === 'responder') return c.filter((t) => !this.respondidos.has(t.userId!)).length;
    if (this.fase === 'votar') return c.filter((t) => !this.votos.has(t.userId!) && this.puedeVotar(t.userId!)).length;
    return 0;
  }

  estadoPara(userId: string): CeremoniaState {
    const yo = this.tributoDe(userId);
    const tributos = this.ts
      .filter((t) => this.visible(t))
      .sort((a, b) => a.distrito - b.distrito || (a.genero === b.genero ? 0 : a.genero === 'F' ? -1 : 1))
      .map((t) => ({ id: t.id, nombre: t.nombre, genero: t.genero, bot: !t.userId, ficha: t.ficha, nota: t.nota, voluntarioPor: this.porVoluntario.get(t.id) ?? null, tuyo: t.id === yo?.id }));
    const resultado = this.fase === 'resultado';
    const pregunta = PREGUNTAS[this.pregunta].texto;
    const mia = this.respondidos.get(userId);
    const max = Math.max(0, ...this.respuestas.map((r) => r.votos.size));
    return {
      episodio: this.episodio,
      fase: this.fase,
      hasta: this.hasta,
      ahora: Date.now(),
      presentador: PRESENTADOR,
      tributos,
      totalTributos: this.ts.length,
      puedesPresentarte: this.fase === 'cosecha' && !!yo && this.libre(yo),
      entrevista:
        this.fase === 'cosecha'
          ? null
          : {
              pregunta,
              respuestas:
                this.fase === 'responder'
                  ? mia
                    ? [{ id: -1, texto: mia, tuya: true }]
                    : []
                  : this.respuestas.map((r) => ({
                      id: r.id,
                      texto: r.texto,
                      tuya: r.userId === userId,
                      ...(resultado ? { autor: r.autor, votos: r.votos.size, ganadora: max > 0 && r.votos.size === max } : {}),
                    })),
              respondida: !!mia,
              miVoto: this.votos.get(userId) ?? null,
              faltan: this.faltan(),
              seVota: this.fase === 'responder' ? this.conectados().length >= 2 : this.seVota,
            },
      favor: resultado ? this.ts.map((t) => ({ id: t.id, nombre: t.nombre, favor: this.favor.get(t.id) ?? 0 })).sort((a, b) => b.favor - a.favor) : [],
    };
  }

  attach(socketId: string, userId: string): void {
    if (!this.terminada) this.host.emit(socketId, 'ceremonia:estado', this.estadoPara(userId));
  }

  private difundir(): void {
    for (const [sid, uid] of this.host.sockets()) this.host.emit(sid, 'ceremonia:estado', this.estadoPara(uid));
  }
}

function mezclar<T>(rng: Rng, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(rng.next() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}
