import { LIVE_SITUATIONS, LINES_PER_JOB, MAX_POOL_LINES, linePrompt, linesFrom, piecePrompt, type ComputeCaps, type ComputeJobDTO, type ComputeResult, type ComputeStatusDTO, type PersonalityKey, type PieceDTO, type PieceDoneDTO, type PieceSlotGen, type SpeechSituation } from '@ceniza/shared';
import type { LinePool } from '@ceniza/engine';

/**
 * Cómputo en la GPU de quien la presta en la sala (GDD §13 y §17), uno por sala. Dos trabajos:
 * - Frases de los bots con un modelo de lenguaje, por carácter y situación, sin nada de la partida. Cada frase se
 *   comprueba (`linesFrom`) y solo entonces entra en el repertorio (`pool`), que el motor usa a veces en lugar de las
 *   plantillas. Una tanda cada vez, con plazo.
 * - Piezas generadas (0.9.2) para un jugador cuyo equipo no puede: el servidor arma la indicación (`piecePrompt`) y
 *   la foto de partida, y el PNG que vuelve pasa el mismo control que una subida (`savePiece`) antes de guardarse en
 *   las piezas de quien la pidió. Van antes que las frases (hay alguien esperando).
 * Quien presta calcula y el servidor decide. Si vence el plazo o se va, el trabajo vuelve a la cola y lo hace otro (o
 * nadie: las plantillas de siempre; la pieza se reintenta una vez y si no, se avisa). Las decisiones de los bots no
 * se encargan nunca: un anfitrión tramposo podría hacer que no le atacaran (ver GDD §13).
 */
export interface BrokerDeps {
  emit(socketId: string, event: 'compute:job' | 'compute:status', payload: unknown): void;
  /** Aviso a todas las pestañas de un usuario de la sala (la pieza que encargó). */
  notifyUser(userId: string, event: 'compute:pieceDone', payload: PieceDoneDTO): void;
  /** Comprueba el PNG y lo guarda en las piezas del usuario (`PieceService.create`); lanza si no vale. */
  savePiece(userId: string, slot: PieceSlotGen, label: string, png: Buffer): Promise<PieceDTO>;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(t: unknown): void;
}

export interface BrokerOptions {
  /** El primer trabajo de frases de cada dispositivo incluye bajar el modelo (unos 500 MB). */
  firstDeadlineMs: number;
  deadlineMs: number;
  /** Las piezas: la primera incluye bajar SD-Turbo (unos 2,6 GB). */
  firstPieceDeadlineMs: number;
  pieceDeadlineMs: number;
  /** Fallos seguidos (plazos vencidos o nada válido) antes de dejar de pedírselo a ese dispositivo. */
  maxFailures: number;
  /** Piezas esperando en la sala, como mucho. */
  maxPieceQueue: number;
}

const DEFAULTS: BrokerOptions = { firstDeadlineMs: 10 * 60_000, deadlineMs: 60_000, firstPieceDeadlineMs: 20 * 60_000, pieceDeadlineMs: 3 * 60_000, maxFailures: 3, maxPieceQueue: 4 };

/** Las situaciones que más se oyen, primero. */
const ORDER: readonly SpeechSituation[] = ['acecho', 'huida', 'caida', 'estallido', 'region', 'anochecer', 'amanecer', 'propuesta', 'acepta', 'rechaza', 'traicion', 'suplica', 'victoria'];

/** Error que se le cuenta al jugador tal cual (la sala lo convierte en su error de siempre). */
export class BrokerError extends Error {}

interface PieceOrder {
  userId: string;
  slot: PieceSlotGen;
  desc: string;
  init: string | null;
  tries: number;
}

type Phrase = { personality: PersonalityKey; situation: SpeechSituation };
type InFlight = { job: ComputeJobDTO; timer: unknown; order?: PieceOrder; phrase?: Phrase };

interface Worker {
  socketId: string;
  userId: string;
  caps: ComputeCaps;
  failures: number;
  warm: { frases: boolean; pieza: boolean };
  busy: InFlight | null;
}

export class ComputeBroker {
  /** Repertorio de frases comprobadas. El motor lo lee (mismo objeto) con `setLinePool`. */
  readonly pool: LinePool = {};
  private readonly workers = new Map<string, Worker>();
  private queue: Phrase[] = [];
  private pieces: PieceOrder[] = [];
  private seq = 0;
  private readonly opts: BrokerOptions;

  constructor(
    private readonly deps: BrokerDeps,
    private readonly hostOf: () => string | null,
    opts: Partial<BrokerOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  /** Caracteres de los bots de la sala: se piden frases para las situaciones que aún tienen pocas. */
  setPersonalities(list: Iterable<PersonalityKey>): void {
    const want = [...new Set(list)];
    const queued = new Set(this.queue.map((q) => `${q.personality}.${q.situation}`));
    const busy = new Set([...this.workers.values()].flatMap((w) => (w.busy?.phrase ? [`${w.busy.phrase.personality}.${w.busy.phrase.situation}`] : [])));
    this.queue = this.queue.filter((q) => want.includes(q.personality));
    for (const situation of ORDER.filter((s) => LIVE_SITUATIONS.includes(s)))
      for (const personality of want) {
        const k = `${personality}.${situation}`;
        if (queued.has(k) || busy.has(k) || (this.pool[personality]?.[situation]?.length ?? 0) >= LINES_PER_JOB) continue;
        this.queue.push({ personality, situation });
      }
    this.next();
  }

  /** Un navegador dice qué presta (frases, piezas o nada). Se prefiere al anfitrión de la sala. */
  offer(socketId: string, userId: string, caps: ComputeCaps): void {
    if (caps.lenguaje || caps.pieza) {
      const w = this.workers.get(socketId);
      if (w) {
        w.caps = caps;
        // Si deja de prestar lo que está haciendo, ese trabajo vuelve a la cola.
        if (w.busy && ((w.busy.phrase && !caps.lenguaje) || (w.busy.order && !caps.pieza))) this.requeue(w);
      } else this.workers.set(socketId, { socketId, userId, caps, failures: 0, warm: { frases: false, pieza: false }, busy: null });
    } else this.drop(socketId);
    this.next();
    this.status();
  }

  /** El socket se ha ido: su trabajo vuelve a la cola. */
  detach(socketId: string): void {
    if (this.workers.has(socketId)) this.drop(socketId);
    this.next();
    this.status();
  }

  /**
   * Un jugador encarga una pieza. Lanza `BrokerError` si nadie de la sala puede, si ya tiene una esperando o si hay
   * demasiadas. Devuelve cuántas van delante.
   */
  requestPiece(o: { userId: string; slot: PieceSlotGen; desc: string; init: string | null }): { ahead: number } {
    if (!this.capable('pieza')) throw new BrokerError('Nadie de la sala presta una GPU que pueda generar piezas');
    const mine = (x: PieceOrder | undefined) => x?.userId === o.userId;
    if (this.pieces.some(mine) || [...this.workers.values()].some((w) => mine(w.busy?.order))) throw new BrokerError('Ya tienes una pieza encargada: espera a que salga');
    if (this.pieces.length >= this.opts.maxPieceQueue) throw new BrokerError('Hay demasiadas piezas encargadas en la sala: prueba dentro de un rato');
    this.pieces.push({ ...o, tries: 0 });
    const ahead = this.pieces.length - 1 + [...this.workers.values()].filter((w) => w.busy?.order).length;
    this.next();
    this.status();
    return { ahead };
  }

  result(socketId: string, r: ComputeResult): void {
    const w = this.workers.get(socketId);
    const f = w?.busy;
    if (!w || !f || f.job.id !== r.id) return;
    this.deps.clearTimer(f.timer);
    w.busy = null;
    if (f.phrase) {
      w.warm.frases = true;
      const lines = r.lines ? linesFrom(r.lines, f.phrase.situation) : [];
      if (lines.length) {
        w.failures = 0;
        const byP = (this.pool[f.phrase.personality] ??= {});
        const list = (byP[f.phrase.situation] ??= []);
        for (const l of lines) if (!list.includes(l) && list.length < MAX_POOL_LINES) list.push(l);
      } else this.failPhrase(w, f.phrase);
    } else if (f.order) {
      w.warm.pieza = true;
      const order = f.order;
      if (!r.png) this.failPiece(w, order, r.error ? `No ha salido: ${r.error}` : 'No ha salido ninguna imagen');
      else {
        // El control y el guardado son asíncronos (sharp y la base de datos); mientras, el que presta sigue.
        void this.deps
          .savePiece(order.userId, order.slot, order.desc.slice(0, 40), Buffer.from(r.png, 'base64'))
          .then((piece) => {
            w.failures = 0;
            this.deps.notifyUser(order.userId, 'compute:pieceDone', { ok: true, piece });
          })
          .catch((e: unknown) => {
            this.failPiece(w, order, e instanceof Error ? e.message : 'La pieza no pasa el control');
            this.next();
            this.status();
          });
      }
    }
    this.next();
    this.status();
  }

  get lines(): number {
    let n = 0;
    for (const byS of Object.values(this.pool)) for (const l of Object.values(byS ?? {})) n += l?.length ?? 0;
    return n;
  }

  private capable(kind: 'lenguaje' | 'pieza'): boolean {
    return [...this.workers.values()].some((w) => w.caps[kind] && w.failures < this.opts.maxFailures);
  }

  /** Quién hace el siguiente trabajo de ese tipo: el anfitrión si lo presta y está libre; si no, el primero libre. */
  private pick(kind: 'lenguaje' | 'pieza'): Worker | null {
    const host = this.hostOf();
    let first: Worker | null = null;
    for (const w of this.workers.values()) {
      if (w.busy || !w.caps[kind] || w.failures >= this.opts.maxFailures) continue;
      if (w.userId === host) return w;
      first ??= w;
    }
    return first;
  }

  private next(): void {
    // Piezas primero: alguien está esperando. Puede haber varias a la vez en dispositivos distintos.
    for (let w = this.pick('pieza'); w && this.pieces.length; w = this.pick('pieza')) this.startPiece(w, this.pieces.shift()!);
    // Frases: una tanda cada vez en toda la sala.
    if (!this.queue.length || [...this.workers.values()].some((w) => w.busy?.phrase)) return;
    const w = this.pick('lenguaje');
    if (!w) return;
    const phrase = this.queue.shift()!;
    const p = linePrompt(phrase.personality, phrase.situation);
    const job: ComputeJobDTO = { id: ++this.seq, kind: 'frases', personality: phrase.personality, situation: phrase.situation, system: p.system, user: p.user, max: LINES_PER_JOB };
    const timer = this.deps.setTimer(() => {
      if (w.busy?.job.id !== job.id) return;
      w.busy = null;
      this.failPhrase(w, phrase);
      this.next();
      this.status();
    }, w.warm.frases ? this.opts.deadlineMs : this.opts.firstDeadlineMs);
    w.busy = { job, timer, phrase };
    this.deps.emit(w.socketId, 'compute:job', job);
  }

  private startPiece(w: Worker, order: PieceOrder): void {
    const job: ComputeJobDTO = { id: ++this.seq, kind: 'pieza', slot: order.slot, prompt: piecePrompt(order.slot, order.desc), seed: (this.seq * 2_654_435_761) % 2 ** 31, init: order.init, strength: 0.55 };
    const timer = this.deps.setTimer(() => {
      if (w.busy?.job.id !== job.id) return;
      w.busy = null;
      this.failPiece(w, order, 'Quien presta la GPU ha tardado demasiado');
      this.next();
      this.status();
    }, w.warm.pieza ? this.opts.pieceDeadlineMs : this.opts.firstPieceDeadlineMs);
    w.busy = { job, timer, order };
    this.deps.emit(w.socketId, 'compute:job', job);
  }

  private failPhrase(w: Worker, phrase: Phrase): void {
    w.failures++;
    this.queue.push(phrase);
  }

  /** Una pieza que no ha salido se reintenta una vez (con otra semilla y, si hay, en otro dispositivo); luego se avisa. */
  private failPiece(w: Worker, order: PieceOrder, why: string): void {
    w.failures++;
    if (order.tries < 1 && this.capable('pieza')) this.pieces.unshift({ ...order, tries: order.tries + 1 });
    else this.deps.notifyUser(order.userId, 'compute:pieceDone', { ok: false, slot: order.slot, error: why });
  }

  /** Su trabajo en curso vuelve a la cola, tal cual (no es culpa de nadie). */
  private requeue(w: Worker): void {
    const f = w.busy;
    if (!f) return;
    this.deps.clearTimer(f.timer);
    w.busy = null;
    if (f.phrase) this.queue.unshift(f.phrase);
    if (f.order) this.pieces.unshift(f.order);
  }

  private drop(socketId: string): void {
    const w = this.workers.get(socketId);
    if (!w) return;
    this.requeue(w);
    this.workers.delete(socketId);
    // Si ya nadie puede generar piezas, se avisa a quien esperaba.
    if (!this.capable('pieza'))
      for (const o of this.pieces.splice(0)) this.deps.notifyUser(o.userId, 'compute:pieceDone', { ok: false, slot: o.slot, error: 'Quien prestaba la GPU se ha ido de la sala' });
  }

  /** A quien presta la GPU se le cuenta cómo va (para la sala). */
  private status(): void {
    const busy = [...this.workers.values()];
    const s: ComputeStatusDTO = {
      active: !!this.pick('lenguaje') || busy.some((w) => w.busy?.phrase),
      lines: this.lines,
      pending: this.queue.length + (busy.some((w) => w.busy?.phrase) ? 1 : 0),
      pieces: this.pieces.length + busy.filter((w) => w.busy?.order).length,
    };
    for (const w of this.workers.values()) this.deps.emit(w.socketId, 'compute:status', s);
  }
}
