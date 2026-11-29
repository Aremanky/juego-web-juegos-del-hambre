/**
 * Fase 9: etapas de la partida, zona segura y Director de eventos (GDD §2, §7.3 y §12). Sin E/S y con azar
 * determinista: la zona se planifica al crear el mundo con su propio generador (no altera el del mundo) y el
 * Director tira del azar del mundo.
 *
 * Reglas contra la injusticia: todo lo dañino avisa con 10 s o más, siempre hay por dónde escapar, nada
 * apunta a una sola persona salvo lo social y la anti-acampada (que se evitan moviéndose), y entre la zona y
 * los eventos nadie pierde más del 35 % de su salud máxima en un minuto (`hurt`).
 */
import {
  BASIC_KIT,
  ESTALLIDO_MS,
  EVENT_DAMAGE_CAP,
  EVENT_INFO,
  EVENT_INTENSITY,
  OBELISK_LOOT,
  Rng,
  STAGE_LABEL,
  TARGET_MS,
  TERRAIN_KINDS,
  TERRAIN_RULES,
  ZONE,
  ZONE_SPEED,
  addItem,
  isItemKey,
  rollLoot,
  zoneCircleAt,
  type EventDTO,
  type EventKey,
  type ItemKey,
  type LootTable,
  type MarkDTO,
  type MatchStage,
  type ZoneCircle,
  type ZoneDTO,
} from '@ceniza/shared';
import { inBounds, tileAt, type GameMap } from './map.js';
import { cellOf, dropAt, give, maxHpOf, maxKgOf, noteFor, statsOf } from './survival.js';
import { T } from './terrain.js';
import { eliminate, positionAt, type ActorState, type World, type WorldEvent, type WorldRules } from './world.js';

export interface ZonePlan {
  start: ZoneCircle;
  stages: { to: ZoneCircle; warnAt: number; closeAt: number; doneAt: number; damage: number }[];
}

export interface ActiveEvent {
  id: number;
  key: EventKey;
  phase: 'aviso' | 'activo';
  startsAt: number;
  until: number;
  x?: number;
  y?: number;
  r?: number;
  /** Estado propio de cada evento (líder señalado, rayos pendientes…). */
  data: Record<string, unknown>;
}

export interface Mark {
  kind: MarkDTO['kind'];
  x: number;
  y: number;
  at?: number;
  actorId?: string;
  until: number;
  eventId?: number;
}

export interface DirectorState {
  nextAt: number;
  lastFightAt: number;
  lastDeathAt: number;
  /** Tras un clímax (una caída) hay respiro: nada dañino durante 90 s. */
  respiteUntil: number;
  recent: { key: EventKey; t: number }[];
}

const startOf = (w: World) => w.rules.presentationMs + w.rules.countdownMs;
const SIDE = (w: World) => w.map.size;
const walkable = (m: GameMap, x: number, y: number) => inBounds(m, x, y) && tileAt(m, x, y) !== T.AGUA && tileAt(m, x, y) !== T.CUMBRE;

function nearestLand(m: GameMap, x: number, y: number, radius = 8): { x: number; y: number } | null {
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (walkable(m, cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ zona
/** Planifica los cinco cierres al crear el mundo (o null si la sala no tiene zona). */
export function planZone(seed: string, map: GameMap, rules: WorldRules): ZonePlan | null {
  const target = TARGET_MS[rules.pace ?? 'estandar'];
  const speed = ZONE_SPEED[rules.zone ?? 'normal'];
  if (!target || !speed) return null;
  const D = target * speed;
  const S = map.size;
  const rng = new Rng(`${seed}:zona`);
  const startAt = rules.presentationMs + rules.countdownMs;
  const start: ZoneCircle = { x: map.center.x, y: map.center.y, r: S * 0.75 };
  const span = (D * ZONE.span) / ZONE.radii.length;
  const closeMs = Math.max(ZONE.minCloseMs, Math.min(ZONE.maxCloseMs, span * 0.35));
  let cur = start;
  const stages = ZONE.radii.map((f, k) => {
    const r = Math.max(2.5, S * f);
    const room = Math.max(0, Math.min(cur.r, S * 0.5) - r);
    let x = cur.x;
    let y = cur.y;
    for (let i = 0; i < 12; i++) {
      const ang = rng.next() * Math.PI * 2;
      const d = Math.sqrt(rng.next()) * room;
      const cx = Math.max(r * 0.6, Math.min(S - 1 - r * 0.6, cur.x + Math.cos(ang) * d));
      const cy = Math.max(r * 0.6, Math.min(S - 1 - r * 0.6, cur.y + Math.sin(ang) * d));
      const land = nearestLand(map, cx, cy, 6);
      if (land && Math.hypot(land.x - cur.x, land.y - cur.y) + r <= cur.r + 0.5) {
        x = land.x;
        y = land.y;
        break;
      }
    }
    const warnAt = Math.round(startAt + D * ZONE.firstAt + k * span);
    const stage = { to: { x, y, r: Math.round(r * 10) / 10 }, warnAt, closeAt: warnAt + ZONE.warnMs, doneAt: Math.round(warnAt + ZONE.warnMs + closeMs), damage: ZONE.damagePerMin[k] };
    cur = stage.to;
    return stage;
  });
  // El derrumbe final: dos minutos después del último cierre, el círculo se cierra del todo. Así ninguna
  // partida se queda con dos escondidos que no se cruzan (GDD §2: «el Director empuja al encuentro»).
  const last = stages[stages.length - 1];
  const warnAt = last.doneAt + 120_000;
  stages.push({ to: { x: last.to.x, y: last.to.y, r: 0.5 }, warnAt, closeAt: warnAt + ZONE.warnMs, doneAt: warnAt + ZONE.warnMs + 120_000, damage: ZONE.damagePerMin[ZONE.damagePerMin.length - 1] });
  return { start, stages };
}

/** La zona tal como se conoce ahora: el centro del siguiente círculo no se sabe hasta su aviso. */
export function zoneView(w: World): ZoneDTO | null {
  const z = w.zone;
  if (!z) return null;
  const n = z.stages.length;
  let k = 0;
  while (k < n && z.stages[k].doneAt <= w.t) k++;
  if (k >= n) {
    const last = z.stages[n - 1];
    return { stage: n, stages: n, from: last.to, to: last.to, warnAt: last.doneAt, closeAt: last.doneAt, doneAt: last.doneAt, damage: last.damage };
  }
  const s = z.stages[k];
  const from = k === 0 ? z.start : z.stages[k - 1].to;
  const warned = w.t >= s.warnAt;
  const closing = w.t >= s.closeAt;
  return {
    stage: k + (closing ? 1 : 0),
    stages: n,
    from,
    to: warned ? s.to : from,
    warnAt: s.warnAt,
    closeAt: warned ? s.closeAt : s.warnAt + ZONE.warnMs,
    doneAt: warned ? s.doneAt : s.warnAt + ZONE.warnMs + (s.doneAt - s.closeAt),
    damage: closing ? s.damage : k > 0 ? z.stages[k - 1].damage : 0,
  };
}

/** Círculo seguro ahora mismo (o null sin zona). */
export function zoneCircle(w: World): ZoneCircle | null {
  const z = zoneView(w);
  return z ? zoneCircleAt(z, w.t) : null;
}

/** El círculo al que hay que ir: el siguiente si ya se ha avisado, si no el actual. */
export function zoneGoal(w: World): ZoneCircle | null {
  const z = zoneView(w);
  if (!z) return null;
  return w.t >= z.warnAt ? z.to : zoneCircleAt(z, w.t);
}

// ------------------------------------------------------------------ daño de la zona y de los eventos
/**
 * Daño de la zona o de un evento, con el tope de las reglas: entre todo, como mucho el 35 % de la salud
 * máxima en cualquier minuto (ventana deslizante).
 */
export function hurt(w: World, a: ActorState, amount: number, cause: 'zona' | 'evento', ev: WorldEvent[]): number {
  if (!a.alive || amount <= 0) return 0;
  // Aunque el tope no deje quitarle más, mientras le hagan daño no se regenera.
  a.hurtAt = w.t;
  const log = (w.evDmg[a.id] ??= []);
  while (log.length && w.t - log[0][0] >= 60_000) log.shift();
  const used = log.reduce((s, [, d]) => s + d, 0);
  const d = Math.min(amount, maxHpOf(a) * EVENT_DAMAGE_CAP - used);
  if (d <= 0) return 0;
  log.push([w.t, d]);
  a.hp -= d;
  if (a.hp <= 0) {
    a.hp = 0;
    ev.push(...eliminate(w, a.id, cause));
  }
  return d;
}

function zoneStep(w: World, ev: WorldEvent[]): void {
  const z = zoneView(w);
  if (!z) return;
  // Avisos del cierre (una vez por etapa).
  const k = w.zone!.stages.findIndex((s) => s.doneAt > w.t);
  if (k >= 0) {
    const s = w.zone!.stages[k];
    if (w.t >= s.warnAt && w.zoneNotice < k * 2 + 1) {
      w.zoneNotice = k * 2 + 1;
      ev.push({ type: 'zona', phase: 'aviso', stage: k + 1, stages: z.stages, at: s.closeAt });
    }
    if (w.t >= s.closeAt && w.zoneNotice < k * 2 + 2) {
      w.zoneNotice = k * 2 + 2;
      ev.push({ type: 'zona', phase: 'cierre', stage: k + 1, stages: z.stages, at: s.doneAt });
    }
  }
  if (z.damage <= 0) return;
  const c = zoneCircleAt(z, w.t);
  for (const a of w.actors) {
    if (!a.alive) continue;
    const p = positionAt(a, w.t);
    // Con el derrumbe final (radio por debajo de 1) ya no queda sitio seguro: todos pierden salud.
    const out = c.r < 1 || Math.hypot(p.x - c.x, p.y - c.y) > c.r;
    if (out && !a.outZone) noteFor(ev, a, 'Estás fuera de la zona: pierdes salud hasta que vuelvas.');
    if (!out && a.outZone) noteFor(ev, a, 'Vuelves a la zona segura.');
    a.outZone = out;
    if (out) {
      hurt(w, a, (maxHpOf(a) * z.damage) / 60, 'zona', ev);
      if (w.phase !== 'en_curso') return;
    }
  }
}

// ------------------------------------------------------------------ etapas
export function stageOf(w: World): MatchStage {
  const t0 = startOf(w);
  if (w.t < t0 + ESTALLIDO_MS) return 'estallido';
  if (w.actors.filter((a) => a.alive).length <= 3) return 'final';
  const z = w.zone;
  if (z) {
    if (w.t >= z.stages[Math.min(z.stages.length, ZONE.radii.length) - 1].warnAt) return 'final';
    return w.t >= z.stages[0].warnAt ? 'intensificacion' : 'desarrollo';
  }
  const target = TARGET_MS[w.rules.pace ?? 'estandar'] ?? 50 * 60_000;
  return w.t >= t0 + target * 0.55 ? 'intensificacion' : 'desarrollo';
}

/** En la intensificación escasean los recursos (GDD §2). */
export function scarcity(w: World): number {
  return w.stage === 'final' ? 0.6 : w.stage === 'intensificacion' ? 0.8 : 1;
}

// ------------------------------------------------------------------ efectos que consultan otros sistemas
const active = (w: World, k: EventKey) => w.events.some((e) => e.key === k && e.phase === 'activo');

/** Multiplicador de visión por eventos (niebla espesa ×0,4, eclipse ×0,5). */
export function eventVision(w: World): number {
  return (active(w, 'niebla') ? 0.4 : 1) * (active(w, 'eclipse') ? 0.5 : 1);
}

/** Con niebla o eclipse hay «niebla de guerra» aunque la sala sea visible. */
export const eventFog = (w: World) => active(w, 'niebla') || active(w, 'eclipse');
export const thirstFactor = (w: World) => (active(w, 'calor') ? 2.5 : 1);
export const raining = (w: World) => active(w, 'lluvia');
export const revealing = (w: World) => w.revealUntil > w.t;
export const silenced = (w: World) => w.silentUntil > w.t;
export const frozen = (w: World) => active(w, 'helada');

const cellIndex = (w: World, x: number, y: number) => y * SIDE(w) + x;
export const isAsh = (w: World, x: number, y: number) => w.fire.ash.includes(cellIndex(w, x, y));
export const isBurning = (w: World, x: number, y: number) => w.fire.burning[cellIndex(w, x, y)] !== undefined;

/** Resguardado del frío: en cueva o espesura, o descansando con algo de cobertura. */
export function sheltered(w: World, a: ActorState): boolean {
  const c = cellOf(w, a);
  const cover = isAsh(w, c.x, c.y) ? 0 : TERRAIN_RULES[TERRAIN_KINDS[tileAt(w.map, c.x, c.y)] ?? 'pradera'].cover;
  return cover >= 6 || (a.stance === 'descansar' && cover >= 4);
}

// ------------------------------------------------------------------ eventos
interface EventDef {
  weight: number;
  harmful?: boolean;
  /** Atrae a la gente a un sitio (más probable cuando lleva rato sin pasar nada). */
  convergence?: boolean;
  warnMs: number;
  durMs: number;
  ok(w: World): boolean;
  /** Elige la zona o los datos; false si ahora no tiene sentido. */
  setup?(w: World, e: ActiveEvent): boolean;
  start?(w: World, e: ActiveEvent, ev: WorldEvent[]): void;
  tick?(w: World, e: ActiveEvent, ev: WorldEvent[]): void;
  end?(w: World, e: ActiveEvent, ev: WorldEvent[]): void;
  /** El evento sigue aunque haya pasado su hora (el fuego se apaga solo). */
  lingers?(w: World, e: ActiveEvent): boolean;
}

const alive = (w: World) => w.actors.filter((a) => a.alive);
const night = (w: World) => !!w.night;

/** Un punto al azar dentro de la zona segura (o del mapa), lejos de todos si se puede. */
function spot(w: World, minDist = 6, maxR?: number): { x: number; y: number } | null {
  const c = zoneGoal(w) ?? { x: w.map.center.x, y: w.map.center.y, r: SIDE(w) * 0.45 };
  const r = Math.max(2, Math.min(maxR ?? c.r * 0.8, c.r * 0.8));
  let best: { x: number; y: number; d: number } | null = null;
  for (let i = 0; i < 16; i++) {
    const ang = w.rng.next() * Math.PI * 2;
    const d = Math.sqrt(w.rng.next()) * r;
    const p = nearestLand(w.map, c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d, 4);
    if (!p) continue;
    const near = Math.min(...alive(w).map((a) => Math.hypot(positionAt(a, w.t).x - p.x, positionAt(a, w.t).y - p.y)));
    if (near >= minDist) return p;
    if (!best || near > best.d) best = { ...p, d: near };
  }
  return best ? { x: best.x, y: best.y } : null;
}

const REWARD: LootTable = [['espadaCorta', 2], ['arco', 2], ['armadura', 1], ['botiquin', 3, 2], ['mochila', 2], ['gafas', 2], ['arrojadizos', 2, 3]];

function mark(w: World, m: Omit<Mark, 'until'> & { until?: number }, e?: ActiveEvent): void {
  w.marks.push({ until: e?.until ?? w.t + 30_000, ...m, ...(e ? { eventId: e.id } : {}) });
}

const VEGETATION: ReadonlySet<number> = new Set([T.BOSQUE, T.DENSO, T.PRADERA]);

const DEFS: Record<EventKey, EventDef> = {
  suministros: {
    weight: 3,
    convergence: true,
    warnMs: 20_000,
    durMs: 120_000,
    ok: (w) => alive(w).length >= 2,
    setup(w, e) {
      const p = spot(w, 8);
      if (!p) return false;
      Object.assign(e, p, { r: 1 });
      mark(w, { kind: 'caja', x: p.x, y: p.y }, e);
      return true;
    },
    start(w, e) {
      const n = 2 + w.rng.int(0, 1);
      for (let i = 0; i < n; i++) {
        const got = rollLoot(() => w.rng.next(), OBELISK_LOOT);
        dropAt(w, e.x!, e.y!, got.k, got.n);
      }
    },
  },
  reabastecimiento: {
    weight: 1.5,
    convergence: true,
    warnMs: 15_000,
    durMs: 1_000,
    ok: (w) => w.cache < 3,
    start(w) {
      w.cache += Math.ceil(alive(w).length * 0.8);
    },
  },
  desafio: {
    weight: 2,
    convergence: true,
    warnMs: 15_000,
    durMs: 180_000,
    ok: (w) => alive(w).length >= 3,
    setup(w, e) {
      const p = spot(w, 10);
      if (!p) return false;
      Object.assign(e, p, { r: 1.5 });
      mark(w, { kind: 'desafio', x: p.x, y: p.y }, e);
      return true;
    },
    tick(w, e, ev) {
      for (const a of alive(w)) {
        const p = positionAt(a, w.t);
        if (Math.hypot(p.x - e.x!, p.y - e.y!) > 1.5) continue;
        const got = rollLoot(() => w.rng.next(), REWARD);
        give(w, a, got.k, got.n, ev);
        e.data.winner = a.id;
        e.data.prize = got.k;
        e.until = w.t;
        return;
      }
    },
  },
  niebla: { weight: 2, warnMs: 10_000, durMs: 120_000, ok: () => true },
  eclipse: { weight: 1, warnMs: 10_000, durMs: 60_000, ok: (w) => !night(w) },
  calor: { weight: 1.5, warnMs: 10_000, durMs: 180_000, ok: (w) => !night(w) },
  helada: {
    weight: 2,
    harmful: true,
    warnMs: 15_000,
    durMs: 180_000,
    ok: (w) => night(w),
    tick(w, _e, ev) {
      for (const a of alive(w)) {
        if (sheltered(w, a)) continue;
        if (!a.cold) noteFor(ev, a, 'Tienes frío: busca refugio (cueva o espesura) o descansa a cubierto.');
        a.cold = true;
        a.energy = Math.max(0, a.energy - 0.3);
        hurt(w, a, maxHpOf(a) * 0.002, 'evento', ev);
        if (w.phase !== 'en_curso') return;
      }
    },
    end(w) {
      for (const a of w.actors) a.cold = false;
    },
  },
  tormenta: {
    weight: 2,
    harmful: true,
    warnMs: 12_000,
    durMs: 90_000,
    ok: (w) => alive(w).length >= 2,
    setup(w, e) {
      // Sobre una zona con gente (no sobre una persona): el centroide de unos cuantos, con un desplazamiento.
      const people = alive(w).map((a) => positionAt(a, w.t));
      const c = people[w.rng.int(0, people.length - 1)];
      const p = nearestLand(w.map, c.x + w.rng.int(-6, 6), c.y + w.rng.int(-6, 6), 6) ?? { x: Math.round(c.x), y: Math.round(c.y) };
      Object.assign(e, p, { r: Math.max(8, Math.round(SIDE(w) * 0.16)) });
      return true;
    },
    tick(w, e, ev) {
      // Rayos con 3 s de aviso (la marca se ve antes de caer).
      for (const m of w.marks) {
        if (m.kind !== 'rayo' || m.eventId !== e.id || (m.at ?? 0) > w.t || m.until <= w.t) continue;
        m.until = w.t;
        for (const a of alive(w)) {
          const p = positionAt(a, w.t);
          if (Math.hypot(p.x - m.x, p.y - m.y) > 1.3) continue;
          if (a.district === 5) {
            noteFor(ev, a, 'Un rayo cae a tu lado y no te hace nada: el Distrito V conoce la electricidad.');
            continue;
          }
          const d = hurt(w, a, maxHpOf(a) * 0.18, 'evento', ev);
          if (d > 0) noteFor(ev, a, `¡Te alcanza un rayo! −${Math.round(d)} de salud.`);
          if (w.phase !== 'en_curso') return;
        }
      }
      if (w.t >= e.until - 3000) return;
      const strikes = w.rng.chance(0.6) ? 1 + (w.rng.chance(0.3) ? 1 : 0) : 0;
      for (let i = 0; i < strikes; i++) {
        const ang = w.rng.next() * Math.PI * 2;
        const d = Math.sqrt(w.rng.next()) * e.r!;
        const x = Math.round(e.x! + Math.cos(ang) * d);
        const y = Math.round(e.y! + Math.sin(ang) * d);
        if (inBounds(w.map, x, y)) w.marks.push({ kind: 'rayo', x, y, at: w.t + 3000, until: w.t + 3500, eventId: e.id });
      }
    },
  },
  incendio: {
    weight: 2,
    harmful: true,
    warnMs: 15_000,
    durMs: 90_000,
    ok: (w) => !raining(w),
    setup(w, e) {
      for (let i = 0; i < 20; i++) {
        const p = spot(w, 5);
        if (!p) return false;
        if (VEGETATION.has(tileAt(w.map, p.x, p.y)) && !isAsh(w, p.x, p.y)) {
          Object.assign(e, p, { r: 6 });
          return true;
        }
      }
      return false;
    },
    start(w, e) {
      w.fire.burning[cellIndex(w, e.x!, e.y!)] = w.t;
    },
    tick(w, e, ev) {
      const S = SIDE(w);
      const spreading = w.t < e.until && !raining(w);
      const next: number[] = [];
      for (const [k, since] of Object.entries(w.fire.burning)) {
        const i = Number(k);
        if (w.t - since >= 12_000 || raining(w)) {
          delete w.fire.burning[i];
          if (!w.fire.ash.includes(i)) w.fire.ash.push(i);
          continue;
        }
        if (!spreading || w.t - since < 2000 || w.fire.ash.length + next.length > 400) continue;
        const x = i % S;
        const y = Math.floor(i / S);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(w.map, nx, ny)) continue;
          const j = ny * S + nx;
          const t = tileAt(w.map, nx, ny);
          if (!VEGETATION.has(t) || w.fire.burning[j] !== undefined || w.fire.ash.includes(j)) continue;
          if (w.rng.chance(t === T.PRADERA ? 0.12 : 0.2)) next.push(j);
        }
      }
      for (const j of next) w.fire.burning[j] = w.t;
      for (const a of alive(w)) {
        const c = cellOf(w, a);
        if (w.fire.burning[cellIndex(w, c.x, c.y)] === undefined) continue;
        const d = hurt(w, a, maxHpOf(a) * 0.05, 'evento', ev);
        if (d > 0) noteFor(ev, a, '¡Te quemas! Sal del fuego.');
        if (w.phase !== 'en_curso') return;
      }
    },
    lingers: (w) => Object.keys(w.fire.burning).length > 0,
  },
  lluvia: { weight: 1.5, warnMs: 10_000, durMs: 150_000, ok: () => true },
  clemencia: {
    weight: 1,
    warnMs: 10_000,
    durMs: 1_000,
    ok: (w) => alive(w).some((a) => a.hp < maxHpOf(a) * 0.5),
    start(w) {
      for (const a of alive(w)) a.hp = Math.min(maxHpOf(a), a.hp + maxHpOf(a) * 0.2);
    },
  },
  ojo: {
    weight: 1,
    convergence: true,
    warnMs: 10_000,
    durMs: 10_000,
    ok: (w) => alive(w).length >= 3,
    start(w, e) {
      w.revealUntil = e.until;
    },
  },
  recompensa: {
    weight: 1.5,
    convergence: true,
    warnMs: 10_000,
    durMs: 120_000,
    ok: (w) => alive(w).length >= 4 && alive(w).some((a) => a.kills >= 2),
    setup(w, e) {
      const leader = [...alive(w)].sort((a, b) => b.kills - a.kills || (a.id < b.id ? -1 : 1))[0];
      if (!leader || leader.kills < 2) return false;
      e.data.leader = leader.id;
      return true;
    },
    tick(w, e) {
      const a = w.actors.find((x) => x.id === e.data.leader);
      if (!a?.alive) {
        e.until = w.t;
        return;
      }
      if ((e.data.lastPing as number | undefined) !== undefined && w.t - (e.data.lastPing as number) < 30_000) return;
      e.data.lastPing = w.t;
      const p = positionAt(a, w.t);
      w.marks = w.marks.filter((m) => !(m.kind === 'posicion' && m.actorId === a.id));
      mark(w, { kind: 'posicion', x: Math.round(p.x), y: Math.round(p.y), at: w.t, actorId: a.id, until: Math.min(e.until, w.t + 30_000) });
    },
  },
  acampada: {
    weight: 1.5,
    convergence: true,
    warnMs: 10_000,
    durMs: 60_000,
    ok: (w) => (w.stage === 'intensificacion' || w.stage === 'final') && campers(w).length > 0,
    setup(w, e) {
      const list = campers(w);
      if (!list.length) return false;
      e.data.who = list.map((a) => a.id);
      return true;
    },
    start(w, e, ev) {
      for (const id of e.data.who as string[]) {
        const a = w.actors.find((x) => x.id === id);
        if (a) noteFor(ev, a, 'Los Arquitectos te señalan por no moverte: muévete o te encontrarán.');
      }
    },
    tick(w, e) {
      if ((e.data.lastPing as number | undefined) !== undefined && w.t - (e.data.lastPing as number) < 15_000) return;
      e.data.lastPing = w.t;
      for (const id of e.data.who as string[]) {
        const a = w.actors.find((x) => x.id === id);
        if (!a?.alive || w.t - (a.campSince ?? w.t) < 4 * 60_000) continue;
        const p = positionAt(a, w.t);
        w.marks = w.marks.filter((m) => !(m.kind === 'posicion' && m.actorId === a.id));
        mark(w, { kind: 'posicion', x: Math.round(p.x), y: Math.round(p.y), at: w.t, actorId: a.id, until: Math.min(e.until, w.t + 15_000) });
      }
    },
  },
  silencio: {
    weight: 1,
    warnMs: 10_000,
    durMs: 120_000,
    ok: () => true,
    start(w, e) {
      w.silentUntil = e.until;
    },
  },
};

/** Quien lleva 4 min o más sin alejarse 4 casillas (anti-acampada). */
function campers(w: World): ActorState[] {
  return alive(w).filter((a) => w.t - (a.campSince ?? w.t) >= 4 * 60_000);
}

function trackCamping(w: World): void {
  for (const a of alive(w)) {
    const p = positionAt(a, w.t);
    if (!a.campAt || Math.hypot(p.x - a.campAt.x, p.y - a.campAt.y) > 4) {
      a.campAt = { x: Math.round(p.x), y: Math.round(p.y) };
      a.campSince = w.t;
    }
  }
}

function startEvent(w: World, key: EventKey, ev: WorldEvent[]): boolean {
  const def = DEFS[key];
  const e: ActiveEvent = { id: w.eventSeq++, key, phase: 'aviso', startsAt: w.t + def.warnMs, until: w.t + def.warnMs + def.durMs, data: {} };
  if (def.setup && !def.setup(w, e)) {
    w.eventSeq--;
    w.marks = w.marks.filter((m) => m.eventId !== e.id);
    return false;
  }
  w.events.push(e);
  w.director.recent.push({ key, t: w.t });
  if (w.director.recent.length > 20) w.director.recent.shift();
  ev.push({ type: 'evento', key, phase: 'aviso', id: e.id, at: e.startsAt, ...(e.x !== undefined ? { x: e.x, y: e.y, r: e.r } : {}) });
  return true;
}

/** Elige el siguiente evento por peso entre los posibles (más convergencia si hay calma; nada dañino en el respiro). */
function schedule(w: World, ev: WorldEvent[]): void {
  const d = w.director;
  const k = EVENT_INTENSITY[w.rules.events ?? 'media'];
  if (w.stage === 'estallido' || w.t < d.nextAt) return;
  const stageGap = w.stage === 'final' ? 0.6 : w.stage === 'intensificacion' ? 0.75 : 1;
  const gap = () => Math.round(((4 * 60_000) / k) * stageGap * (0.7 + w.rng.next() * 0.6));
  if (w.events.length >= (k >= 2 ? 3 : 2)) {
    d.nextAt = w.t + 20_000;
    return;
  }
  const calmLimit = w.stage === 'final' ? 90_000 : w.stage === 'intensificacion' ? 150_000 : 240_000;
  const calm = w.t - Math.max(d.lastFightAt, d.lastDeathAt, startOf(w) + ESTALLIDO_MS) > calmLimit;
  const respite = w.t < d.respiteUntil;
  const options = (Object.keys(DEFS) as EventKey[]).filter((key) => {
    const def = DEFS[key];
    if (w.events.some((e) => e.key === key)) return false;
    if (d.recent.some((r) => r.key === key && w.t - r.t < 6 * 60_000)) return false;
    if (def.harmful && respite) return false;
    return def.ok(w);
  });
  const weighted = options.map((key) => ({ key, w: DEFS[key].weight * (calm && DEFS[key].convergence ? 3 : 1) }));
  while (weighted.length) {
    const total = weighted.reduce((s, x) => s + x.w, 0);
    let r = w.rng.next() * total;
    let i = 0;
    for (; i < weighted.length - 1; i++) {
      r -= weighted[i].w;
      if (r < 0) break;
    }
    const pick = weighted.splice(i, 1)[0];
    if (startEvent(w, pick.key, ev)) break;
  }
  d.nextAt = w.t + gap();
}

/** Lanza un evento ya (pruebas y diagnóstico). */
export function forceEvent(w: World, key: EventKey): WorldEvent[] {
  const ev: WorldEvent[] = [];
  startEvent(w, key, ev);
  return ev;
}

/** Un segundo de juego del Director: etapa, zona, eventos en curso y el siguiente evento. */
export function directorStep(w: World, ev: WorldEvent[]): void {
  const stage = stageOf(w);
  if (stage !== w.stage) {
    w.stage = stage;
    ev.push({ type: 'etapa', stage, zone: !!w.zone });
  }
  trackCamping(w);
  if (w.encounters.length) w.director.lastFightAt = w.t;
  zoneStep(w, ev);
  if (w.phase !== 'en_curso') return;
  for (const e of [...w.events]) {
    const def = DEFS[e.key];
    if (e.phase === 'aviso' && w.t >= e.startsAt) {
      e.phase = 'activo';
      def.start?.(w, e, ev);
      ev.push({ type: 'evento', key: e.key, phase: 'inicio', id: e.id, at: e.until, ...(e.x !== undefined ? { x: e.x, y: e.y, r: e.r } : {}) });
    }
    if (e.phase === 'activo') def.tick?.(w, e, ev);
    if (w.phase !== 'en_curso') return;
    if (w.t >= e.until && !(def.lingers?.(w, e) ?? false)) {
      def.end?.(w, e, ev);
      w.events = w.events.filter((x) => x !== e);
      w.marks = w.marks.filter((m) => m.eventId !== e.id || m.kind === 'posicion');
      ev.push({ type: 'evento', key: e.key, phase: 'fin', id: e.id, ...(e.data.winner ? { winnerId: e.data.winner as string, prize: e.data.prize as string } : {}) });
    }
  }
  w.marks = w.marks.filter((m) => m.until > w.t);
  schedule(w, ev);
}

/** Una caída marca un clímax: 90 s sin eventos dañinos. */
export function onDeath(w: World): void {
  w.director.lastDeathAt = w.t;
  w.director.respiteUntil = w.t + 90_000;
}

// ------------------------------------------------------------------ vistas públicas
export function eventsView(w: World): EventDTO[] {
  return w.events.map((e) => ({ id: e.id, key: e.key, phase: e.phase, startsAt: e.startsAt, until: e.until, ...(e.x !== undefined ? { x: e.x, y: e.y, r: e.r } : {}) }));
}

export function marksView(w: World): MarkDTO[] {
  return w.marks.map((m) => ({ kind: m.kind, x: m.x, y: m.y, ...(m.at !== undefined ? { at: m.at } : {}), ...(m.actorId ? { actorId: m.actorId } : {}) }));
}

export function fireView(w: World): { fire: number[]; ash: number[] } {
  return { fire: Object.keys(w.fire.burning).map(Number).sort((a, b) => a - b), ash: [...w.fire.ash] };
}

// ------------------------------------------------------------------ estado inicial
export function emptyPhase9(seed: string, map: GameMap, rules: WorldRules) {
  const startAt = rules.presentationMs + rules.countdownMs;
  return {
    zone: planZone(seed, map, rules),
    zoneNotice: 0,
    stage: 'estallido' as MatchStage,
    director: { nextAt: startAt + ESTALLIDO_MS + 60_000, lastFightAt: 0, lastDeathAt: 0, respiteUntil: 0, recent: [] } as DirectorState,
    events: [] as ActiveEvent[],
    eventSeq: 1,
    marks: [] as Mark[],
    fire: { burning: {} as Record<number, number>, ash: [] as number[] },
    evDmg: {} as Record<string, [number, number][]>,
    revealUntil: 0,
    silentUntil: 0,
  };
}

/** Kit «Básico» de la sala: unas vendas, agua y una ración para cada uno. */
export function giveStartingKit(w: World): void {
  if (w.rules.startingKit !== 'basico') return;
  for (const a of w.actors) for (const [k, n] of BASIC_KIT) if (isItemKey(k)) addItem(a.inv, k as ItemKey, n, maxKgOf(a));
}

export function eventLabel(key: EventKey): string {
  return EVENT_INFO[key].name;
}

export { STAGE_LABEL, statsOf };
