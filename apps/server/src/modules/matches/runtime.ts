import { EVENT_INFO, ITEMS, STAGE_LABEL, districtById, isItemKey, type Act, type ActorView, type MatchEventDTO, type MatchSnapshot, type PredictionStateDTO } from '@ceniza/shared';
import {
  IntentError,
  TICK_MS,
  actIntent,
  actorById,
  actorOfUser,
  allianceOf,
  dropsFor,
  eventsView,
  fireView,
  marksView,
  propsFor,
  seesPoint,
  silenced,
  zoneView,
  castVote,
  computeView,
  eliminate,
  hearsLine,
  moveIntent,
  pauseDTO,
  pauseForRestart,
  proposePause,
  restoreWorld,
  serializeWorld,
  setConnected,
  setResumeReady,
  snapshotFor,
  stopIntent,
  tick,
  voteDTO,
  predict,
  predictionState,
  type PredictionKind,
  type World,
  type WorldEvent,
} from '@ceniza/engine';
import { AppError, invalidState } from '../../lib/errors';
import { SerialQueue } from '../../lib/util';
import type { RoomIO } from '../rooms/runtime';
import type { MatchEventInsert, MatchRepository, MatchRow } from './repository';

export interface MatchTimings {
  lobbyCountdownMs: number;
  presentationMs: number;
  countdownMs: number;
  snapshotMs: number;
  /** Solo pruebas: día y noche más cortos que los del ritmo de sala. */
  dayMs?: number;
  nightMs?: number;
  /** Prueba de acción: espera hasta la revancha automática (solo se cambia en pruebas). */
  revanchaMs?: number;
  /** Prueba de acción: cuenta atrás en las plataformas (solo pruebas). */
  plataformasMs?: number;
}

/** Lo que la partida necesita de su sala: sockets conectados, presencia y avisos. */
export interface MatchHost {
  sockets(): Iterable<[socketId: string, userId: string]>;
  isOnline(userId: string): boolean;
  onFinished(winnerParticipantId: string | null): Promise<void>;
}

export interface MatchDeps {
  repo: MatchRepository;
  io: RoomIO;
  log: { warn(obj: unknown, msg?: string): void; error(obj: unknown, msg?: string): void };
  timings: MatchTimings;
}

interface SentState {
  actors: Map<string, string>;
  header: string;
  clockAt: number;
  /** Objetos del suelo enviados (JSON), para mandar la lista solo cuando cambia. */
  drops: string;
  /** Fuego y ceniza enviados (JSON): pueden ser cientos de casillas, solo cuando cambian. */
  fire: string;
  /** Lo que hay en la arena a la vista (JSON) y las capas de inundación y derrumbes. */
  props: string;
  layers: string;
}

const POLICY_TEXT = {
  piloto: 'le lleva el piloto automático',
  proteger: 'se pone a cubierto hasta que vuelva',
  eliminar: 'queda fuera si no vuelve a tiempo',
} as const;

/** Rendimiento del bucle: duración de los últimos ticks y lo enviado a los jugadores. */
export class MatchPerf {
  private readonly ticks = new Float64Array(1200); // dos minutos a 10 Hz
  private n = 0;
  frames = 0;
  /** Aproximado: longitud del JSON de cada fotograma (sin la envoltura de Socket.IO). */
  bytes = 0;

  tick(ms: number): void {
    this.ticks[this.n++ % this.ticks.length] = ms;
  }

  stats() {
    const k = Math.min(this.n, this.ticks.length);
    const v = Array.from(this.ticks.subarray(0, k)).sort((a, b) => a - b);
    const q = (p: number) => (k ? v[Math.min(k - 1, Math.floor(p * k))] : 0);
    return { ticks: this.n, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: k ? v[k - 1] : 0, frames: this.frames, bytes: this.bytes };
  }

  reset(): void {
    this.n = 0;
    this.frames = 0;
    this.bytes = 0;
  }
}

/**
 * Bucle de una partida: avanza el mundo a 10 Hz, difunde a cada jugador su propia vista a 5 Hz
 * (solo lo que ha cambiado), guarda instantáneas periódicas y registra cada evento.
 */
export class MatchRuntime {
  private timer: NodeJS.Timeout | null = null;
  private steps = 0;
  private sent = new Map<string, SentState>();
  private pending: MatchEventInsert[] = [];
  private lastSnapshotAt = Date.now();
  private persist = new SerialQueue();
  private done: Promise<void> | null = null;
  lastActivity = Date.now();
  readonly perf = new MatchPerf();

  constructor(
    readonly id: string,
    readonly world: World,
    private readonly host: MatchHost,
    private readonly deps: MatchDeps,
  ) {}

  /** Recupera una partida guardada. Si estaba viva, vuelve en pausa (GDD §3). */
  static restore(row: MatchRow, host: MatchHost, deps: MatchDeps): MatchRuntime {
    const world = restoreWorld(row.snapshot);
    const rt = new MatchRuntime(row.id, world, host, deps);
    if (world.phase !== 'terminada') {
      pauseForRestart(world, Date.now());
      rt.record([{ type: 'pausa', reason: 'reinicio' }]);
    }
    return rt;
  }

  get finished(): boolean {
    return this.world.phase === 'terminada';
  }

  start(): void {
    if (this.timer || this.finished) return;
    this.timer = setInterval(() => this.step(), TICK_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Para el bucle y guarda la instantánea (cierre del servidor o descarga de la sala). */
  async dispose(): Promise<void> {
    this.stop();
    if (!this.finished) this.queueSnapshot();
    this.flushEvents();
    await this.persist.run(async () => undefined);
  }

  /** Humanos vivos y conectados: los que votan la pausa y deciden cuándo seguir. */
  eligible(): string[] {
    return this.world.actors.filter((a) => a.kind === 'human' && a.alive && a.connected && a.userId && this.host.isOnline(a.userId)).map((a) => a.userId!);
  }

  step(now = Date.now()): void {
    const t0 = performance.now();
    this.steps++;
    const ev = tick(this.world, now, this.eligible());
    if (ev.length) this.handle(ev);
    if (this.steps % 2 === 0 || ev.length) this.broadcast(now);
    if (this.steps % 10 === 0) this.flushEvents();
    if (now - this.lastSnapshotAt >= this.deps.timings.snapshotMs && !this.finished) this.queueSnapshot();
    this.perf.tick(performance.now() - t0);
  }

  // ------------------------------------------------------------------ sockets
  attach(socketId: string, userId: string): void {
    this.sendSnapshot(socketId, userId, Date.now());
  }

  detach(socketId: string): void {
    this.sent.delete(socketId);
  }

  /** Presencia de un usuario: si deja de tener sockets, se aplica la política de desconexión. */
  userPresence(userId: string, online: boolean): void {
    const a = actorOfUser(this.world, userId);
    if (!a || this.finished) return;
    const ev = setConnected(this.world, a.id, online);
    if (ev.length) {
      this.handle(ev);
      this.broadcast(Date.now(), true);
    }
  }

  snapshot(userId: string | null): MatchSnapshot {
    return snapshotFor(this.world, this.id, userId, Date.now(), this.eligible());
  }

  private sendSnapshot(socketId: string, userId: string, now: number) {
    const snap = snapshotFor(this.world, this.id, userId, now, this.eligible());
    this.deps.io.emitToSocket(socketId, 'match:snapshot', snap);
    this.sent.set(socketId, {
      actors: new Map(snap.actors.map((a) => [a.id, JSON.stringify(a)])),
      header: JSON.stringify(this.header(this.eligible())),
      clockAt: now,
      drops: JSON.stringify(snap.drops ?? []),
      fire: JSON.stringify({ fire: snap.fire ?? [], ash: snap.ash ?? [] }),
      props: JSON.stringify(snap.props ?? []),
      layers: JSON.stringify({ flood: snap.flood ?? [], rubble: snap.rubble ?? [] }),
    });
  }

  private header(eligible: string[]) {
    const w = this.world;
    return {
      phase: w.phase,
      phaseEndsAt: w.phaseEndsAt,
      paused: pauseDTO(w, eligible),
      vote: voteDTO(w, eligible),
      winnerId: w.winnerId,
      cache: w.cache,
      stage: w.stage,
      zone: zoneView(w),
      events: eventsView(w),
      marks: marksView(w),
    };
  }

  /** Fotograma por destinatario con solo lo que ha cambiado desde lo último que recibió. */
  private broadcast(now: number, force = false) {
    const w = this.world;
    const eligible = this.eligible();
    const header = this.header(eligible);
    const headerJson = JSON.stringify(header);
    const views = new Map<string, ActorView[]>();
    const drops = new Map<string, string>();
    const fireJson = JSON.stringify(fireView(w));
    const layersJson = JSON.stringify({ flood: w.flood, rubble: w.rubble });
    const props = new Map<string, string>();
    for (const [socketId, userId] of this.host.sockets()) {
      const st = this.sent.get(socketId);
      if (!st) {
        this.sendSnapshot(socketId, userId, now);
        continue;
      }
      let actors = views.get(userId);
      if (!actors) views.set(userId, (actors = computeView(w, userId).actors));
      const changed: ActorView[] = [];
      let bytes = 0;
      for (const a of actors) {
        const j = JSON.stringify(a);
        if (st.actors.get(a.id) !== j) {
          changed.push(a);
          st.actors.set(a.id, j);
          bytes += j.length + 1;
        }
      }
      let dj = drops.get(userId);
      if (dj === undefined) drops.set(userId, (dj = JSON.stringify(dropsFor(w, userId))));
      const dropsChanged = dj !== st.drops;
      const fireChanged = fireJson !== st.fire;
      let pj = props.get(userId);
      if (pj === undefined) props.set(userId, (pj = JSON.stringify(propsFor(w, userId))));
      const propsChanged = pj !== st.props;
      const layersChanged = layersJson !== st.layers;
      const clockDue = now - st.clockAt >= 2000;
      if (!force && !changed.length && st.header === headerJson && !clockDue && !dropsChanged && !fireChanged && !propsChanged && !layersChanged) continue;
      st.header = headerJson;
      st.clockAt = now;
      if (dropsChanged) st.drops = dj;
      if (fireChanged) st.fire = fireJson;
      if (propsChanged) st.props = pj;
      if (layersChanged) st.layers = layersJson;
      this.perf.frames++;
      this.perf.bytes += headerJson.length + bytes + 120 + (dropsChanged ? dj.length : 0) + (propsChanged ? pj.length : 0) + (layersChanged ? layersJson.length : 0);
      this.deps.io.emitToSocket(socketId, 'match:frame', {
        matchId: this.id,
        ...header,
        clock: { t: w.t, now, running: !w.paused && w.phase !== 'terminada' },
        actors: changed,
        gone: [],
        ...(dropsChanged ? { drops: JSON.parse(dj) } : {}),
        ...(fireChanged ? JSON.parse(fireJson) : {}),
        ...(propsChanged ? { props: JSON.parse(pj) } : {}),
        ...(layersChanged ? JSON.parse(layersJson) : {}),
      });
    }
  }

  // ------------------------------------------------------------------ eventos
  private name(actorId: string): string {
    return actorById(this.world, actorId)?.name ?? 'Alguien';
  }

  private text(e: WorldEvent): string | null {
    switch (e.type) {
      case 'burla':
        // Va aparte, con su texto para cada uno (`taunted`).
        return null;
      case 'final': {
        const n = e.members.map((id) => this.name(id));
        const who = n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}` : (n[0] ?? '');
        return e.phase === 'aviso'
          ? `Solo puede quedar uno. Los Arquitectos disolverán la alianza de ${who} en un minuto: quien quiera golpear primero, que lo piense.`
          : `La alianza de ${who} se disuelve: todos contra todos.`;
      }
      case 'pronostico': {
        const t = this.name(e.target);
        if (!e.result) return e.kind === 'ganador' ? `${e.name} pronostica que ganará ${t}.` : `${e.name} pronostica que ${t} será el siguiente en caer.`;
        const said = e.kind === 'ganador' ? `que ganaría ${t}` : `que caería ${t}`;
        return e.result === 'acierto' ? `${e.name} acierta: había dicho ${said}.` : `${e.name} falla: había dicho ${said}.`;
      }
      case 'rumor':
        // Información parcial (0.9.3): la Audiencia comenta por dónde anda alguien (el sector, no la casilla).
        return `Se rumorea que ${this.name(e.actorId)} anda por el sector ${e.sector}.`;
      case 'fase':
        if (e.phase === 'cuenta_atras') return 'Cuenta atrás: todos en el anillo del Obelisco.';
        if (e.phase === 'en_curso') return '¡Que empiecen los Juegos!';
        return null;
      case 'eliminado': {
        const who = this.name(e.actorId);
        const tail = ` Puesto ${e.place}.`;
        switch (e.cause) {
          case 'abandono':
            return `${who} abandona la arena.${tail}`;
          case 'desconexion':
            return `${who} queda fuera por desconexión.${tail}`;
          case 'combate':
            return e.killerId ? `${who} cae ante ${this.name(e.killerId)}.${tail}` : `${who} cae en combate.${tail}`;
          case 'sed':
            return `${who} muere de sed.${tail}`;
          case 'hambre':
            return `${who} muere de hambre.${tail}`;
          case 'heridas':
            return `${who} sucumbe a sus heridas.${tail}`;
          case 'zona':
            return `La zona alcanza a ${who}.${tail}`;
          case 'evento':
            return `${who} cae ante la arena.${tail}`;
          case 'trampa':
            return e.killerId ? `${who} cae en una trampa de ${this.name(e.killerId)}.${tail}` : `${who} cae en una trampa.${tail}`;
          case 'explosivo':
            return e.killerId ? `Una explosión de ${this.name(e.killerId)} acaba con ${who}.${tail}` : `Una explosión acaba con ${who}.${tail}`;
        }
        return `${who} cae.${tail}`;
      }
      case 'fin': {
        if (e.winnerId && e.coWinnerId) {
          const d = districtById(actorById(this.world, e.winnerId)?.district ?? 0);
          return `${this.name(e.winnerId)} y ${this.name(e.coWinnerId)}${d ? `, del Distrito ${d.roman},` : ''} ganan juntos los Juegos de la Ceniza.`;
        }
        return e.winnerId ? `${this.name(e.winnerId)} gana los Juegos de la Ceniza.` : 'La partida termina sin ganador.';
      }
      case 'pausa':
        return e.reason === 'reinicio' ? 'La partida se ha recuperado tras una interrupción del servidor: sigue en pausa hasta que todos pulséis «Listo».' : 'Partida en pausa por votación.';
      case 'reanudada':
        return 'Se reanuda la partida.';
      case 'votacion':
        if (e.result === 'abierta') return `${e.byName} propone una pausa.`;
        if (e.result === 'rechazada') return 'Se rechaza la pausa.';
        if (e.result === 'caducada') return 'La votación de pausa ha caducado.';
        return null;
      case 'conexion':
        return e.connected ? `${this.name(e.actorId)} ha vuelto.` : `${this.name(e.actorId)} se ha desconectado: ${POLICY_TEXT[this.world.rules.disconnectPolicy]}.`;
      case 'descubre': {
        const poi = this.world.map.pois.find((p) => p.id === e.region);
        return poi ? `Has llegado a ${poi.name}.` : null;
      }
      case 'anochece':
        return 'Cae la noche: se ve menos y es más fácil esconderse.';
      case 'amanece':
        return 'Amanece en la arena.';
      case 'dice':
        return null; // se reparte aparte, solo a quien oye al bot (`say`)
      case 'nota':
        return e.text;
      case 'ataque':
        return e.surprise ? `¡${this.name(e.by)} embosca a ${this.name(e.to)}!` : `${this.name(e.by)} ataca a ${this.name(e.to)}.`;
      case 'combate':
        return e.lines.join(' ');
      case 'fincombate':
        if (e.result === 'cae') return e.loserId ? (e.winnerId ? `${this.name(e.winnerId)} vence a ${this.name(e.loserId)}.` : `${this.name(e.loserId)} cae.`) : null;
        if (e.result === 'huye') return `${this.name(e.loserId ?? e.a)} huye de ${this.name(e.winnerId ?? e.b)}.`;
        if (e.result === 'tregua') return `${this.name(e.a)} y ${this.name(e.b)} acuerdan una tregua.`;
        return `${this.name(e.a)} y ${this.name(e.b)} se separan sin vencedor.`;
      case 'traicion':
        return `¡TRAICIÓN! ${this.name(e.by)} traiciona a ${this.name(e.victim)}.`;
      case 'alianza': {
        const actor = this.name(e.actorId);
        if (e.result === 'formada') return `Alianza formada: ${e.members.map((id) => this.name(id)).join(' y ')}.`;
        if (e.result === 'entra') return `${actor} se une a la alianza.`;
        const gone = actorById(this.world, e.actorId)?.alive === false ? `${actor} ha caído` : `${actor} deja la alianza`;
        return e.result === 'deshecha' ? `${gone}: la alianza se deshace.` : `${gone}.`;
      }
      case 'etapa':
        if (e.stage === 'desarrollo') return 'Termina el estallido: empieza el desarrollo de los Juegos.';
        if (e.stage === 'intensificacion') return e.zone ? 'Intensificación: la arena empieza a cerrarse y escasean los recursos.' : 'Intensificación: los Arquitectos aprietan y escasean los recursos.';
        if (e.stage === 'final') return 'Final: quedan pocos. Los Arquitectos empujan al encuentro.';
        return `Etapa: ${STAGE_LABEL[e.stage]}.`;
      case 'zona':
        return e.phase === 'aviso'
          ? `La zona se cerrará en 30 s (cierre ${e.stage} de ${e.stages}): ve al nuevo círculo.`
          : e.stage >= e.stages
            ? 'El último cierre: no quedará ningún sitio seguro.'
            : `La zona se está cerrando (cierre ${e.stage} de ${e.stages}).`;
      case 'evento': {
        const info = EVENT_INFO[e.key];
        if (e.phase === 'aviso') return `Los Arquitectos anuncian: ${info.name}. ${info.desc}`;
        if (e.phase === 'inicio') return this.eventStart(e);
        if (e.key === 'desafio' && e.winnerId) return `${this.name(e.winnerId)} gana el gran desafío${e.prize && isItemKey(e.prize) ? ` y se lleva ${ITEMS[e.prize].name.toLowerCase()}` : ''}.`;
        return `${info.name}: termina.`;
      }
      case 'oferta': {
        const o = e.offer;
        if (o.kind === 'pacto') return `${this.name(o.from)} te propone un pacto de no agresión de ${o.min ?? 5} min.`;
        if (o.kind === 'trueque') return `${this.name(o.from)} te propone un trueque: te da ${this.item(o.give)} a cambio de ${this.item(o.get)}.`;
        return `${this.name(o.from)} te propone una alianza.`;
      }
      case 'respuesta':
        return `${this.name(e.to)} ${e.yes ? 'acepta' : 'rechaza'} tu ${e.kind === 'pacto' ? 'pacto' : e.kind === 'trueque' ? 'trueque' : 'alianza'}.`;
      case 'pacto':
        if (e.result === 'roto') return `¡${this.name(e.a)} rompe su pacto con ${this.name(e.b)}!`;
        if (e.result === 'cumplido') return `Pacto cumplido entre ${this.name(e.a)} y ${this.name(e.b)}: +3 de reputación.`;
        return `Pacto de no agresión entre ${this.name(e.a)} y ${this.name(e.b)} (${e.min ?? 5} min).`;
      case 'explosion':
        return e.by ? `¡Explosión! ${this.name(e.by)} ha lanzado un explosivo.` : '¡Explosión!';
    }
  }

  private item(k: string | undefined): string {
    return k && isItemKey(k) ? ITEMS[k].name.toLowerCase() : 'algo';
  }

  /** Texto del inicio de cada evento (los que tienen algo que contar, con sus nombres o sus cifras). */
  private eventStart(e: Extract<WorldEvent, { type: 'evento' }>): string {
    const info = EVENT_INFO[e.key];
    const names = (e.who ?? []).map((id) => this.name(id));
    switch (e.key) {
      case 'suministros':
        return 'Los suministros han caído: la caja está en el punto marcado.';
      case 'bestias':
        return '¡Las bestias andan sueltas! Cazan por el olfato y temen el fuego.';
      case 'inundacion':
        return 'El agua se desborda: las orillas marcadas quedan inundadas.';
      case 'marea':
        return 'La marea empieza a subir en la zona marcada.';
      case 'derrumbe':
        return '¡Derrumbe! Las rocas cortan el paso en la zona marcada.';
      case 'temblor':
        return '¡Temblor! La tierra aturde a todos y abre una cueva con botín.';
      case 'minas':
        return 'El campo de minas está armado: no lo pises sin buscar antes.';
      case 'sellado':
        return 'El sector marcado queda sellado: dentro se pierde salud.';
      case 'mercado':
        return 'El mercado negro abre en el punto marcado: mitad de favor.';
      case 'rumor':
        if (e.info === 'alianza' && names.length >= 2) return `Rumor de la Ciudadela: ${names.slice(0, -1).join(', ')} y ${names[names.length - 1]} van juntos.`;
        if (names[0] && e.info) return `Rumor de la Ciudadela: ${names[0]} tiene un objetivo secreto: «${e.info}».`;
        return 'Rumor de la Ciudadela: nadie sabe nada.';
      case 'dilema':
        return 'Dilema: alguien ha quedado atrapado y ha caído un suministro lejos.';
      case 'tregua':
        return 'Tregua forzada: nadie puede atacar durante un minuto.';
      case 'mision':
        return 'Cada uno tiene una misión secreta marcada en su mapa.';
      case 'intercambio':
        return `Intercambio forzoso: ${e.info === '1' ? 'una pareja cambia' : `${e.info ?? 'varias'} parejas cambian`} objetos de mochila.`;
      case 'espejismo':
        return 'Tres cajas en el mapa… y solo una es de verdad.';
      case 'noche':
        return 'Noche eterna: los Arquitectos apagan el cielo.';
      case 'loteria':
        return `Lotería del favor: ${e.info ?? 'algunos'} reciben favor del público.`;
      default:
        return `${info.name}: empieza.`;
    }
  }

  /** Usuarios que deben recibir un evento (null = todos). Los privados van a sus protagonistas; los combates, a quien los ve. */
  private audience(e: WorldEvent): ((userId: string) => boolean) | null {
    const w = this.world;
    const users = (ids: string[]) => {
      const set = new Set(ids.map((id) => actorById(w, id)?.userId).filter((u): u is string => !!u));
      return (u: string) => set.has(u);
    };
    switch (e.type) {
      case 'pronostico':
        // Solo a los que miran: los vivos juegan sin saber qué apuestan los demás.
        return (u: string) => !(actorOfUser(w, u)?.alive && w.phase !== 'terminada');
      case 'descubre':
      case 'nota':
        return users([e.actorId]);
      case 'alianza':
        return users([...e.members, e.actorId]);
      case 'oferta':
        return users([e.offer.from, e.offer.to]);
      case 'respuesta':
        return users([e.from, e.to]);
      case 'pacto':
        return e.result === 'roto' ? null : users([e.a, e.b]);
      case 'explosion': {
        const own = users(e.by ? [e.by] : []);
        return (u) => own(u) || seesPoint(w, u, e.x, e.y);
      }
      case 'ataque': {
        const own = users([e.by, e.to]);
        return (u) => own(u) || seesPoint(w, u, e.x, e.y);
      }
      case 'combate':
      case 'fincombate': {
        const own = users([e.a, e.b]);
        return (u) => own(u) || seesPoint(w, u, e.x, e.y);
      }
      default:
        return null;
    }
  }

  /** Texto para cada destinatario cuando no es el mismo para todos (ofertas y respuestas). */
  private textFor(e: WorldEvent, userId: string, base: string): string {
    const me = actorOfUser(this.world, userId)?.id;
    if (e.type === 'oferta' && me === e.offer.from) {
      const o = e.offer;
      if (o.kind === 'pacto') return `Propones un pacto de no agresión a ${this.name(o.to)}.`;
      if (o.kind === 'trueque') return `Propones un trueque a ${this.name(o.to)}: ${this.item(o.give)} por ${this.item(o.get)}.`;
      return `Propones una alianza a ${this.name(o.to)}.`;
    }
    if (e.type === 'respuesta' && me === e.to) return `${e.yes ? 'Aceptas' : 'Rechazas'} ${e.kind === 'pacto' ? 'el pacto' : e.kind === 'trueque' ? 'el trueque' : 'la alianza'} de ${this.name(e.from)}.`;
    if (e.type === 'pacto' && e.result !== 'roto' && (me === e.a || me === e.b)) {
      const other = this.name(me === e.a ? e.b : e.a);
      return e.result === 'cumplido' ? `Pacto cumplido con ${other}: +3 de reputación.` : `Pacto de no agresión con ${other} (${e.min ?? 5} min). Atacarle antes lo rompe.`;
    }
    return base;
  }

  /**
   * Frase de un bot: solo la reciben quienes lo ven, con la misma regla que las posiciones (niebla), y si
   * nombra a alguien, quienes también ven a ese alguien (`hearsLine`).
   */
  private say(e: Extract<WorldEvent, { type: 'dice' }>, now: number) {
    const dto: MatchEventDTO = { kind: 'dice', text: `${this.name(e.actorId)}: «${e.text}»`, at: now, actorId: e.actorId, say: e.text };
    const hears = new Map<string, boolean>();
    for (const [socketId, userId] of this.host.sockets()) {
      let ok = hears.get(userId);
      if (ok === undefined) hears.set(userId, (ok = hearsLine(this.world, userId, e)));
      if (ok) this.deps.io.emitToSocket(socketId, 'match:event', dto);
    }
  }

  /**
   * Gesto de burla: lo ven quienes ven a quien se burla (igual que su figura). De quién se burla solo lo sabe quien
   * también ve a ese alguien; los demás leen «se burla» sin más, para no delatar dónde está.
   */
  private taunted(e: Extract<WorldEvent, { type: 'burla' }>, now: number) {
    const who = this.name(e.actorId);
    const views = new Map<string, Set<string>>();
    for (const [socketId, userId] of this.host.sockets()) {
      let seen = views.get(userId);
      if (!seen) views.set(userId, (seen = new Set(computeView(this.world, userId).actors.filter((x) => x.seen).map((x) => x.id))));
      if (!seen.has(e.actorId)) continue;
      const me = actorOfUser(this.world, userId)?.id;
      const target = e.to && seen.has(e.to) ? e.to : null;
      const text =
        me === e.actorId
          ? e.to
            ? `Te burlas de ${this.name(e.to)}.`
            : 'Te burlas de todos.'
          : target
            ? target === me
              ? `${who} se burla de ti.`
              : `${who} se burla de ${this.name(target)}.`
            : `${who} se burla.`;
      this.deps.io.emitToSocket(socketId, 'match:event', { kind: 'burla', text, at: now, actorId: e.actorId } satisfies MatchEventDTO);
    }
  }

  private record(ev: WorldEvent[]) {
    // Los avisos privados (botín, estados…) no forman parte del registro de la partida.
    for (const e of ev) if (e.type !== 'nota') this.pending.push({ tick: this.world.tick, t: this.world.t, type: e.type, payload: { ...e } as Record<string, unknown> });
  }

  private handle(ev: WorldEvent[]) {
    this.record(ev);
    const now = Date.now();
    for (const e of ev) {
      if (e.type === 'dice') {
        this.say(e, now);
        continue;
      }
      if (e.type === 'burla') {
        this.taunted(e, now);
        continue;
      }
      const text = this.text(e);
      if (text) {
        const dto: MatchEventDTO = { kind: e.type, text, at: now };
        if (e.type === 'descubre') {
          // El nombre del lugar solo se conoce al llegar: la instantánea no lo trae hasta entonces.
          const poi = this.world.map.pois.find((p) => p.id === e.region);
          if (poi) dto.poi = { id: poi.id, name: poi.name };
        }
        // Al terminar se revelan todos los nombres.
        if (e.type === 'fin') dto.pois = this.world.map.pois;
        if (e.type === 'eliminado') {
          dto.actorId = e.actorId;
          dto.killerId = e.killerId ?? null;
        }
        if (e.type === 'combate') dto.lines = e.lines;
        if (e.type === 'ataque' || e.type === 'combate' || e.type === 'fincombate') Object.assign(dto, { x: e.x, y: e.y });
        if (e.type === 'ataque') dto.actorId = e.by;
        if (e.type === 'oferta') dto.offer = { id: e.offer.id, from: e.offer.from, to: e.offer.to, kind: e.offer.kind, expiresAt: e.offer.expiresAt, ...(e.offer.min ? { min: e.offer.min } : {}), ...(e.offer.give ? { give: e.offer.give, get: e.offer.get } : {}) };
        if (e.type === 'explosion') Object.assign(dto, { x: e.x, y: e.y });
        if (e.type === 'pronostico') dto.pred = { userId: e.userId, kind: e.kind, ...(e.result ? { result: e.result } : {}) };
        // Descubrir una región o encontrar algo es privado (contarlo revelaría dónde está con niebla); los
        // combates los ven quienes están cerca, y las alianzas, sus miembros.
        const who = this.audience(e);
        const cache = new Map<string, boolean>();
        for (const [socketId, userId] of this.host.sockets()) {
          if (who) {
            let ok = cache.get(userId);
            if (ok === undefined) cache.set(userId, (ok = who(userId)));
            if (!ok) continue;
          }
          const t = this.textFor(e, userId, text);
          this.deps.io.emitToSocket(socketId, 'match:event', t === text ? dto : { ...dto, text: t });
        }
      }
      if (e.type === 'fase' && e.phase !== 'terminada') this.queueSnapshot();
      if (e.type === 'fin') void this.finish();
    }
  }

  private flushEvents() {
    if (!this.pending.length) return;
    const rows = this.pending.splice(0);
    void this.persist.run(() => this.deps.repo.addEvents(this.id, rows)).catch((e) => this.deps.log.error({ err: e }, 'no se pudieron guardar los eventos de la partida'));
  }

  private queueSnapshot() {
    this.lastSnapshotAt = Date.now();
    const json = serializeWorld(this.world);
    const phase = this.world.phase;
    void this.persist.run(() => this.deps.repo.saveSnapshot(this.id, phase, json)).catch((e) => this.deps.log.error({ err: e }, 'no se pudo guardar la instantánea de la partida'));
  }

  private finish(): Promise<void> {
    return (this.done ??= this.close());
  }

  private async close() {
    this.broadcast(Date.now(), true);
    this.stop();
    this.flushEvents();
    const w = this.world;
    const results = w.actors.map((a) => ({ participantId: a.id, place: a.place, cause: a.cause, eliminatedAtMs: a.eliminatedAt }));
    try {
      await this.persist.run(() => this.deps.repo.finish(this.id, serializeWorld(w), w.winnerId, results));
      await this.host.onFinished(w.winnerId);
    } catch (e) {
      this.deps.log.error({ err: e }, 'no se pudo cerrar la partida');
      return;
    }
    // Fase 10: resumen, estadísticas y logros (la web lo pide al ver la partida terminada).
    try {
      await this.deps.repo.finalize(this.id, w);
    } catch (e) {
      this.deps.log.error({ err: e }, 'no se pudo calcular el resumen de la partida');
    }
  }

  /** La administración cierra la sala: la partida termina sin ganador y se guarda como cualquier otra. */
  async abort(): Promise<void> {
    if (this.finished) return this.finish();
    const w = this.world;
    w.phase = 'terminada';
    w.phaseEndsAt = null;
    w.paused = null;
    w.vote = null;
    w.winnerId = null;
    w.coWinnerId = null;
    this.handle([{ type: 'fase', phase: 'terminada' }, { type: 'fin', winnerId: null }]);
    return this.finish();
  }

  // ------------------------------------------------------------------ intenciones
  private guard<T>(fn: () => T): T {
    try {
      this.lastActivity = Date.now();
      return fn();
    } catch (e) {
      if (e instanceof IntentError) throw invalidState(e.message);
      if (e instanceof AppError) throw e;
      throw e;
    }
  }

  private actorFor(userId: string) {
    const a = actorOfUser(this.world, userId);
    if (!a) throw invalidState('No participas en esta partida');
    return a;
  }

  private after(ev: WorldEvent[] = []) {
    if (ev.length) this.handle(ev);
    // Respuesta inmediata solo a quien le cambia algo (el que da la orden y quien lo ve). Forzar un
    // fotograma a todos multiplicaba el tráfico por el número de jugadores (prueba de carga).
    this.broadcast(Date.now());
  }

  /** Acciones de la fase 8: lo que devuelve el motor (avisos, combates…) se reparte igual que lo del tick. */
  act(userId: string, act: Act): void {
    const ev = this.guard(() => actIntent(this.world, this.actorFor(userId).id, act));
    this.after(ev);
  }

  /** El Silencio de los Arquitectos: nadie puede hablar en la sala mientras dura. */
  silenced(): boolean {
    return silenced(this.world);
  }

  /**
   * Chat de espectadores (GDD §10): si quien escribe ya no está vivo en la arena (o solo mira), los sockets de
   * los demás espectadores; null si es un participante vivo (los vivos no leen a los espectadores).
   */
  spectatorSockets(userId: string): string[] | null {
    const w = this.world;
    const aliveUser = (u: string) => !!actorOfUser(w, u)?.alive && w.phase !== 'terminada';
    if (aliveUser(userId)) return null;
    return [...this.host.sockets()].filter(([, u]) => !aliveUser(u)).map(([s]) => s);
  }

  /** Sockets de los miembros de la alianza de un usuario (para su chat privado), o null si no tiene. */
  allianceSockets(userId: string): string[] | null {
    const a = actorOfUser(this.world, userId);
    const al = a ? allianceOf(this.world, a) : undefined;
    if (!a || !a.alive || !al) return null;
    const users = new Set(al.members.map((id) => actorById(this.world, id)?.userId).filter((u): u is string => !!u));
    return [...this.host.sockets()].filter(([, u]) => users.has(u)).map(([s]) => s);
  }

  move(userId: string, x: number, y: number): void {
    this.guard(() => moveIntent(this.world, this.actorFor(userId).id, { x, y }));
    this.after();
  }

  stopMoving(userId: string): void {
    this.guard(() => stopIntent(this.world, this.actorFor(userId).id));
    this.after();
  }

  pause(userId: string): void {
    const a = this.actorFor(userId);
    const ev = this.guard(() => proposePause(this.world, userId, a.name, this.eligible(), Date.now()));
    this.after(ev);
  }

  vote(userId: string, yes: boolean): void {
    const ev = this.guard(() => castVote(this.world, userId, yes, this.eligible(), Date.now()));
    this.after(ev);
  }

  resume(userId: string, ready: boolean): void {
    this.guard(() => setResumeReady(this.world, userId, ready, this.eligible(), Date.now()));
    this.after();
  }

  /** Pronóstico de quien mira (0.9.3): no toca la partida; lo ven los demás que miran. */
  predict(userId: string, name: string, kind: PredictionKind, target: string): PredictionStateDTO {
    const ev = this.guard(() => predict(this.world, userId, name, kind, target));
    this.after(ev);
    return predictionState(this.world, userId);
  }

  forfeit(userId: string): void {
    const a = this.actorFor(userId);
    if (!a.alive) throw invalidState('Ya estás fuera de la partida');
    if (this.finished) throw invalidState('La partida ha terminado');
    this.after(eliminate(this.world, a.id, 'abandono'));
  }
}
