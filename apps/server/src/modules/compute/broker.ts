import { LIVE_SITUATIONS, LINES_PER_JOB, MAX_POOL_LINES, linePrompt, linesFrom, type ComputeCaps, type ComputeJobDTO, type ComputeResult, type ComputeStatusDTO, type PersonalityKey, type SpeechSituation } from '@ceniza/shared';
import type { LinePool } from '@ceniza/engine';

/**
 * Cómputo en la GPU del anfitrión (GDD §13 y §17), uno por sala. Hoy encarga un trabajo: frases de los bots con un
 * modelo de lenguaje, por carácter y situación, sin nada de la partida. El anfitrión calcula y el servidor decide:
 * cada frase se comprueba (`linesFrom`) y solo entonces entra en el repertorio (`pool`), que el motor usa a veces en
 * lugar de las plantillas. Un trabajo cada vez y con plazo; si vence o el anfitrión se va, el trabajo vuelve a la cola
 * y lo hace otro jugador con GPU que lo haya ofrecido, o nadie (las plantillas de siempre). Las decisiones de los bots
 * no se encargan nunca: un anfitrión tramposo podría hacer que no le atacaran (ver GDD §13).
 */
export interface BrokerDeps {
  emit(socketId: string, event: 'compute:job' | 'compute:status', payload: unknown): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(t: unknown): void;
}

export interface BrokerOptions {
  /** El primer trabajo de cada dispositivo incluye bajar el modelo (unos 500 MB). */
  firstDeadlineMs: number;
  deadlineMs: number;
  /** Fallos seguidos (plazos vencidos o nada válido) antes de dejar de pedírselo a ese dispositivo. */
  maxFailures: number;
}

const DEFAULTS: BrokerOptions = { firstDeadlineMs: 10 * 60_000, deadlineMs: 60_000, maxFailures: 3 };

/** Las situaciones que más se oyen, primero. */
const ORDER: readonly SpeechSituation[] = ['acecho', 'huida', 'caida', 'estallido', 'region', 'anochecer', 'amanecer', 'propuesta', 'acepta', 'rechaza', 'traicion', 'suplica', 'victoria'];

interface Worker {
  socketId: string;
  userId: string;
  failures: number;
  warm: boolean;
}

export class ComputeBroker {
  /** Repertorio de frases comprobadas. El motor lo lee (mismo objeto) con `setLinePool`. */
  readonly pool: LinePool = {};
  private readonly offers = new Map<string, Worker>();
  private queue: { personality: PersonalityKey; situation: SpeechSituation }[] = [];
  private inFlight: { job: ComputeJobDTO; worker: Worker; timer: unknown } | null = null;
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
    const busy = this.inFlight ? `${this.inFlight.job.personality}.${this.inFlight.job.situation}` : null;
    this.queue = this.queue.filter((q) => want.includes(q.personality));
    for (const situation of ORDER.filter((s) => LIVE_SITUATIONS.includes(s)))
      for (const personality of want) {
        const k = `${personality}.${situation}`;
        if (queued.has(k) || busy === k || (this.pool[personality]?.[situation]?.length ?? 0) >= LINES_PER_JOB) continue;
        this.queue.push({ personality, situation });
      }
    this.next();
  }

  /** Un navegador dice si presta su GPU. Se prefiere al anfitrión de la sala. */
  offer(socketId: string, userId: string, caps: ComputeCaps): void {
    if (caps.lenguaje) {
      if (!this.offers.has(socketId)) this.offers.set(socketId, { socketId, userId, failures: 0, warm: false });
    } else this.drop(socketId);
    this.next();
    this.status();
  }

  /** El socket se ha ido: su trabajo vuelve a la cola. */
  detach(socketId: string): void {
    if (this.offers.has(socketId)) this.drop(socketId);
    this.next();
  }

  result(socketId: string, r: ComputeResult): void {
    const f = this.inFlight;
    if (!f || f.job.id !== r.id || f.worker.socketId !== socketId) return;
    this.deps.clearTimer(f.timer);
    this.inFlight = null;
    f.worker.warm = true;
    const lines = r.lines ? linesFrom(r.lines, f.job.situation) : [];
    if (lines.length) {
      f.worker.failures = 0;
      const byP = (this.pool[f.job.personality] ??= {});
      const list = (byP[f.job.situation] ??= []);
      for (const l of lines) if (!list.includes(l) && list.length < MAX_POOL_LINES) list.push(l);
    } else this.fail(f.worker, f.job);
    this.next();
    this.status();
  }

  get lines(): number {
    let n = 0;
    for (const byS of Object.values(this.pool)) for (const l of Object.values(byS ?? {})) n += l?.length ?? 0;
    return n;
  }

  /** Quién hace los trabajos ahora: el anfitrión si lo ofrece; si no, el primero que lo haya ofrecido. */
  private pick(): Worker | null {
    const host = this.hostOf();
    let first: Worker | null = null;
    for (const w of this.offers.values()) {
      if (w.failures >= this.opts.maxFailures) continue;
      if (w.userId === host) return w;
      first ??= w;
    }
    return first;
  }

  private next(): void {
    if (this.inFlight || !this.queue.length) return;
    const worker = this.pick();
    if (!worker) return;
    const { personality, situation } = this.queue.shift()!;
    const p = linePrompt(personality, situation);
    const job: ComputeJobDTO = { id: ++this.seq, kind: 'frases', personality, situation, system: p.system, user: p.user, max: LINES_PER_JOB };
    const timer = this.deps.setTimer(() => {
      if (this.inFlight?.job.id !== job.id) return;
      this.inFlight = null;
      this.fail(worker, job);
      this.next();
      this.status();
    }, worker.warm ? this.opts.deadlineMs : this.opts.firstDeadlineMs);
    this.inFlight = { job, worker, timer };
    this.deps.emit(worker.socketId, 'compute:job', job);
  }

  private fail(worker: Worker, job: ComputeJobDTO): void {
    worker.failures++;
    this.queue.push({ personality: job.personality, situation: job.situation });
  }

  private drop(socketId: string): void {
    this.offers.delete(socketId);
    const f = this.inFlight;
    if (f && f.worker.socketId === socketId) {
      this.deps.clearTimer(f.timer);
      this.inFlight = null;
      this.queue.unshift({ personality: f.job.personality, situation: f.job.situation });
    }
  }

  /** A quien presta la GPU se le cuenta cómo va (para la sala). */
  private status(): void {
    const s: ComputeStatusDTO = { active: !!this.pick(), lines: this.lines, pending: this.queue.length + (this.inFlight ? 1 : 0) };
    for (const w of this.offers.values()) this.deps.emit(w.socketId, 'compute:status', s);
  }
}
