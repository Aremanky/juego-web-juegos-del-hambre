import { ARMAS, LANZA, seg } from './config';
import { aEje } from './geo';
import { azar } from './sim';
import { B, type Arma, type Entrada, type Estado, type Jugador, type MemoriaBot } from './tipos';

function nuevaMemoria(est: Estado): MemoriaBot {
  return { pensar: 0, mx: 0, my: 0, ax: 1, ay: 0, mantener: 0, pulsar: 0, soltarEn: 0, bloquearHasta: 0, bombaCd: 0, cambioCd: 0, lado: azar(est) < 0.5 ? -1 : 1, valor: 0.25 + 0.75 * azar(est) };
}

/** Entrada de un bot para este tick. Piensa unas seis veces por segundo y entre medias mantiene lo decidido. */
export function entradaBot(est: Estado, j: Jugador): Entrada {
  const m = (j.mem ??= nuevaMemoria(est));
  // Agarrado: forcejea pulsando sin parar.
  if (j.agarradoPor >= 0) return { s: 0, mx: 0, my: 0, ax: m.ax, ay: m.ay, b: est.tick % 2 ? B.ACCION : 0 };
  if (est.fase !== 'juego') {
    m.mx = 0;
    m.my = 0;
    m.mantener = 0;
    m.pulsar = 0;
  } else if (est.tick >= m.pensar) {
    pensar(est, j, m);
    m.pensar = est.tick + 4 + Math.floor(azar(est) * 3);
  }
  if (m.mantener & B.ATACAR && est.tick >= m.soltarEn) m.mantener &= ~B.ATACAR;
  if (m.mantener & B.BLOQUEAR && est.tick >= m.bloquearHasta) m.mantener &= ~B.BLOQUEAR;
  let b = m.mantener;
  if (m.pulsar) {
    // Para volver a pulsar hay que soltar antes.
    if (j.prevB & m.pulsar) b &= ~m.pulsar;
    else {
      b |= m.pulsar;
      m.pulsar = 0;
    }
  }
  return { s: 0, mx: m.mx, my: m.my, ax: m.ax, ay: m.ay, b };
}

function mover(m: MemoriaBot, dx: number, dy: number, px: number, py: number, peso = 1): void {
  const d = Math.hypot(dx, dy);
  let x = (d > 0.05 ? dx / d : 0) * peso + px * 1.6;
  let y = (d > 0.05 ? dy / d : 0) * peso + py * 1.6;
  const l = Math.hypot(x, y);
  if (l < 0.05) {
    m.mx = 0;
    m.my = 0;
    return;
  }
  x /= l;
  y /= l;
  m.mx = x;
  m.my = y;
}

function apuntar(m: MemoriaBot, dx: number, dy: number, error: number): void {
  const a = Math.atan2(dy, dx) + error;
  m.ax = Math.cos(a);
  m.ay = Math.sin(a);
}

/** Empuje que aleja de los peligros: abismo, agua y muro. */
function repulsion(est: Estado, x: number, y: number): [number, number] {
  const a = est.arena;
  let rx = 0;
  let ry = 0;
  for (const [c, margen] of [
    [a.abismo, 2.5],
    [a.lago, 1.5],
  ] as const) {
    const e = aEje(c, x, y);
    const borde = e.d - c.r;
    if (borde >= margen) continue;
    const k = Math.min(2, (margen - borde) / margen);
    const nx = e.d > 0.05 ? (x - e.cx) / e.d : 1;
    const ny = e.d > 0.05 ? (y - e.cy) / e.d : 0;
    rx += nx * k;
    ry += ny * k;
    if (c === a.lago && borde < 0) {
      // Dentro del agua: también contra la corriente.
      const ax = a.lago.bx - a.lago.ax;
      const ay = a.lago.by - a.lago.ay;
      const l = Math.hypot(ax, ay) || 1;
      rx -= (ax / l) * 0.5;
      ry -= (ay / l) * 0.5;
    }
  }
  const d = Math.hypot(x, y);
  const holgura = est.muro - d;
  if (holgura < 3.5 && d > 0.1) {
    const k = ((3.5 - holgura) / 3.5) * 1.5;
    rx -= (x / d) * k;
    ry -= (y / d) * k;
  }
  return [rx, ry];
}

/** El peligro más cercano adonde tirar a alguien: el abismo, el lago o el muro. */
function peligroCercano(est: Estado, x: number, y: number): { x: number; y: number; d: number } | null {
  const a = est.arena;
  let mejor: { x: number; y: number; d: number } | null = null;
  for (const c of [a.abismo, a.lago]) {
    const e = aEje(c, x, y);
    if (e.d - c.r > 7) continue;
    const d = Math.hypot(e.cx - x, e.cy - y);
    if (!mejor || d < mejor.d) mejor = { x: e.cx, y: e.cy, d };
  }
  const dc = Math.hypot(x, y);
  if (est.muro - dc < 5 && dc > 0.1) {
    const px = (x / dc) * est.muro;
    const py = (y / dc) * est.muro;
    const d = Math.hypot(px - x, py - y);
    if (!mejor || d < mejor.d) mejor = { x: px, y: py, d };
  }
  return mejor;
}

/** ¿Le viene algo encima? Proyectiles que se acercan o bombas a punto de estallar. */
function amenaza(est: Estado, j: Jugador): boolean {
  for (const p of est.proyectiles) {
    const dx = j.x - p.x;
    const dy = j.y - p.y;
    const d = Math.hypot(dx, dy);
    if (p.tipo === 'bomba') {
      if (d < 3 && p.mecha < 25) return true;
      continue;
    }
    if (p.dueno === j.idx || d > 7) continue;
    const v = Math.hypot(p.vx, p.vy) || 1;
    const t = (dx * p.vx + dy * p.vy) / (v * v);
    if (t <= 0) continue;
    if (Math.hypot(p.x + p.vx * t - j.x, p.y + p.vy * t - j.y) < 0.9) return true;
  }
  return false;
}

const VALOR: Record<Arma, number> = { punos: 0, sarten: 2, lanza: 3, arco: 4 };

function valorArma(a: Arma, d: number, j: Jugador): number {
  if (a === 'arco') return j.flechas > 0 ? (d > 3.5 ? 6 : 1) : -1;
  if (a === 'lanza') return d > 3.5 ? 4 : 3;
  return VALOR[a];
}

function pensar(est: Estado, j: Jugador, m: MemoriaBot): void {
  const dif = j.dificultad;
  const error = (0.3 - 0.07 * dif) * (azar(est) * 2 - 1);
  const [px, py] = repulsion(est, j.x, j.y);
  const arma: Arma = j.armas[j.activa] ?? 'punos';

  // Hasta dónde va a buscar pelea depende de su carácter; si le acaban de pegar, responde.
  const provocado = j.atacante >= 0 && est.tick - j.atacanteT < seg(2);
  const alcance = provocado ? 10 : 5 + 9 * m.valor;
  let obj: Jugador | null = null;
  let mejor = Infinity;
  for (const o of est.jugadores) {
    if (o === j || !o.vivo) continue;
    const d = Math.hypot(o.x - j.x, o.y - j.y);
    const peso = d - (o.hp <= 3 ? 2 : 0) - (o.aturdido > 0 ? 1.5 : 0) - (provocado && o.idx === j.atacante ? 3 : 0);
    if (d < alcance && peso < mejor) {
      obj = o;
      mejor = peso;
    }
  }
  const dObj = obj ? Math.hypot(obj.x - j.x, obj.y - j.y) : Infinity;

  // Lleva a alguien: hacia el peligro más cercano y lo tira.
  if (j.agarra >= 0) {
    const pel = peligroCercano(est, j.x, j.y);
    if (pel) {
      apuntar(m, pel.x - j.x, pel.y - j.y, 0);
      mover(m, pel.x - j.x, pel.y - j.y, px * 0.3, py * 0.3);
      if (pel.d < 4.5 || azar(est) < 0.08) m.pulsar |= B.ATACAR;
    } else m.pulsar |= B.ATACAR;
    return;
  }
  if (j.abriendo > 0 || j.comiendo > 0) {
    m.mx = 0;
    m.my = 0;
    return;
  }
  if (j.hp <= 3 && j.consumible && dObj > 5) m.pulsar |= B.OBJETO;

  // Herido y poco valiente: huye.
  if (obj && j.hp <= 3 && m.valor < 0.85 && dObj < 6) {
    mover(m, j.x - obj.x, j.y - obj.y, px, py);
    apuntar(m, obj.x - j.x, obj.y - j.y, 0);
    if (dObj < 2.5 && j.rodarCd === 0 && azar(est) < 0.3) m.pulsar |= B.RODAR;
    return;
  }

  // Al sonar el gong, los menos valientes se abren hacia los cofres de fuera.
  if (est.tick - est.tGong < seg(8) && m.valor < 0.65 && !(obj && dObj < 2.5)) {
    let ir: { x: number; y: number; d: number } | null = null;
    for (const c of est.cofres) {
      if (c.estado !== 0 || Math.hypot(c.x, c.y) < 6) continue;
      const d = Math.hypot(c.x - j.x, c.y - j.y);
      if (!ir || d < ir.d) ir = { x: c.x, y: c.y, d };
    }
    if (ir) {
      mover(m, ir.x - j.x, ir.y - j.y, px, py);
      apuntar(m, ir.x - j.x, ir.y - j.y, 0);
      if (ir.d < 1.4) m.pulsar |= B.ACCION;
      return;
    }
  }

  // Esquivar rodando de lado.
  if (j.rodarCd === 0 && amenaza(est, j) && azar(est) < 0.25 + 0.15 * dif) {
    m.mx = -Math.sin(j.mira) * m.lado + px;
    m.my = Math.cos(j.mira) * m.lado + py;
    m.lado = -m.lado;
    m.pulsar |= B.RODAR;
    return;
  }

  const armado = j.armas.some((x) => x);
  if (!armado && !(obj && dObj < 3)) {
    let ir: { x: number; y: number; d: number; usar: boolean } | null = null;
    for (const s of est.suelo) {
      if (s.tipo !== 'sarten' && s.tipo !== 'arco' && s.tipo !== 'lanza') continue;
      const d = Math.hypot(s.x - j.x, s.y - j.y);
      if (d < 12 && (!ir || d < ir.d)) ir = { x: s.x, y: s.y, d, usar: d < 1.1 };
    }
    if (!ir) {
      for (const c of est.cofres) {
        if (c.estado !== 0) continue;
        const d = Math.hypot(c.x - j.x, c.y - j.y);
        if (d < 18 && (!ir || d < ir.d)) ir = { x: c.x, y: c.y, d, usar: d < 1.4 };
      }
    }
    if (ir) {
      mover(m, ir.x - j.x, ir.y - j.y, px, py);
      apuntar(m, ir.x - j.x, ir.y - j.y, 0);
      if (ir.usar) {
        m.pulsar |= B.ACCION;
        m.mx = 0;
        m.my = 0;
      }
      return;
    }
  }

  if (!obj) {
    // Nadie cerca: a por cosas del suelo, un cofre o el centro.
    let ir: { x: number; y: number; d: number; usar: boolean } | null = null;
    for (const s of est.suelo) {
      const d = Math.hypot(s.x - j.x, s.y - j.y);
      if (d < 7 && (!ir || d < ir.d)) ir = { x: s.x, y: s.y, d, usar: false };
    }
    for (const c of est.cofres) {
      if (c.estado !== 0) continue;
      const d = Math.hypot(c.x - j.x, c.y - j.y);
      if (d < 14 && (!ir || d < ir.d)) ir = { x: c.x, y: c.y, d, usar: d < 1.4 };
    }
    if (ir) {
      mover(m, ir.x - j.x, ir.y - j.y, px, py);
      if (ir.usar) m.pulsar |= B.ACCION;
    } else if (Math.hypot(j.x, j.y) > 6) mover(m, -j.x, -j.y, px, py, 0.7);
    else mover(m, m.lado * -j.y, m.lado * j.x, px, py, 0.4);
    return;
  }

  // Cambiar al arma que mejor va a esta distancia.
  const otra = j.armas[1 - j.activa];
  if (otra && est.tick >= m.cambioCd && valorArma(otra, dObj, j) > valorArma(arma, dObj, j)) {
    m.pulsar |= B.CAMBIAR;
    m.cambioCd = est.tick + 30;
  }

  const dx = obj.x - j.x;
  const dy = obj.y - j.y;
  if (j.bombas > 0 && dObj > 3.5 && dObj < 7.5 && est.tick >= m.bombaCd && azar(est) < 0.35) {
    apuntar(m, dx + obj.vx * 0.5, dy + obj.vy * 0.5, error * 0.5);
    m.pulsar |= B.BOMBA;
    m.bombaCd = est.tick + 60;
    return;
  }
  // Rival aturdido junto a un peligro: agarrarlo para tirarlo.
  if (obj.aturdido > 0 && dObj < 1.5 && peligroCercano(est, obj.x, obj.y)) {
    apuntar(m, dx, dy, 0);
    mover(m, dx, dy, 0, 0);
    m.pulsar |= B.ACCION;
    return;
  }

  if (arma === 'arco' && j.flechas > 0) {
    const lead = dObj / 22;
    apuntar(m, dx + obj.vx * lead, dy + obj.vy * lead, error);
    if (dObj < 4.5) mover(m, -dx, -dy, px, py);
    else if (dObj > 10) mover(m, dx, dy, px, py);
    else mover(m, -dy * m.lado, dx * m.lado, px, py, 0.6);
    if (!(m.mantener & B.ATACAR) && j.cd === 0) {
      m.mantener |= B.ATACAR;
      m.soltarEn = est.tick + 10 + Math.floor(azar(est) * 14);
    }
    return;
  }
  if (arma === 'lanza') {
    apuntar(m, dx + obj.vx * 0.2, dy + obj.vy * 0.2, error);
    if (dObj > 4 && dObj < 9 && azar(est) < 0.25 && !(m.mantener & B.ATACAR)) {
      m.mantener |= B.ATACAR;
      m.soltarEn = est.tick + LANZA.cargaLanzar + 2;
      return;
    }
    if (dObj > 1.7) mover(m, dx, dy, px, py);
    else mover(m, -dy * m.lado, dx * m.lado, px, py, 0.3);
    if (dObj < ARMAS.lanza.alcance + 0.3 && j.cd === 0) m.pulsar |= B.ATACAR;
    return;
  }
  const def = ARMAS[arma === 'sarten' ? 'sarten' : 'punos'];
  apuntar(m, dx, dy, error);
  if (dObj > def.alcance + 0.2) mover(m, dx, dy, px, py);
  else mover(m, -dy * m.lado, dx * m.lado, px, py, 0.2);
  if (dObj < def.alcance + 0.35 && j.cd === 0) m.pulsar |= B.ATACAR;
  if (arma === 'sarten' && dObj < 2 && obj.cd > 0 && azar(est) < 0.25 + 0.1 * dif) {
    m.mantener |= B.BLOQUEAR;
    m.bloquearHasta = est.tick + 8;
  }
}
