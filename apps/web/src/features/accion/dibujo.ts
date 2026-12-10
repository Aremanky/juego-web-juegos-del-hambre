import {
  AJ,
  ARCO,
  BOMBA,
  LANZA,
  RADIO,
  VIDA,
  type Arena,
  type Arma,
  type Capsula,
  type Fase,
  type JugadorMeta,
  type JugadorVista,
  type ProyectilVista,
  type SueloVista,
} from '@ceniza/accion';
import type { Efectos } from './efectos';

/** Caja gris de la fase 1: formas simples, colores de la identidad «Ceniza y cristal». */
export const PALETA = {
  fondo: '#0d0b09',
  suelo: '#3f3c38',
  suelo2: '#2a2825',
  roca: '#6d655b',
  rocaOsc: '#3f3a34',
  agua: '#1f5563',
  agua2: '#2f7b88',
  orilla: '#7fc3c3',
  abismo: '#050404',
  madera: '#8a6136',
  maderaOsc: '#5b3d20',
  oro: '#c9a24b',
  oro2: '#e6c97e',
  ascua: '#f26a2e',
  hueso: '#efe7da',
  holo: '#5fe3d0',
  sangre: '#c2263a',
  hoja: '#3f6b3a',
  hoja2: '#5a8f4e',
} as const;

export interface JugadorDibujo extends JugadorVista {
  idx: number;
}

export interface Escena {
  arena: Arena;
  meta: JugadorMeta[];
  tu: number;
  fase: Fase;
  muro: number;
  jugadores: JugadorDibujo[];
  proyectiles: ProyectilVista[];
  suelo: SueloVista[];
  cofres: number[];
  /** Golpes cuerpo a cuerpo en curso: segundos desde que empezaron. */
  columpios: Map<number, { t: number; arma: Arma }>;
  tumbas: { x: number; y: number; t: number; color: string }[];
  /** Hacia dónde apunta tu tributo (para la mira). */
  mira: [number, number] | null;
  /** Segundos reales (animaciones). */
  t: number;
}

export interface Camara {
  x: number;
  y: number;
  /** Píxeles CSS por unidad de mundo. */
  esc: number;
  rot: number;
  w: number;
  h: number;
  dpr: number;
}

// ------------------------------------------------------------------ utilidades

function azarDe(semilla: number): () => number {
  let s = semilla >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function capsula(ctx: CanvasRenderingContext2D, c: Capsula, extra = 0): void {
  const a = Math.atan2(c.by - c.ay, c.bx - c.ax);
  const r = Math.max(0.01, c.r + extra);
  ctx.beginPath();
  ctx.arc(c.ax, c.ay, r, a + Math.PI / 2, a + (Math.PI * 3) / 2);
  ctx.arc(c.bx, c.by, r, a - Math.PI / 2, a + Math.PI / 2);
  ctx.closePath();
}

function dentroCapsula(c: Capsula, x: number, y: number, extra = 0): boolean {
  const dx = c.bx - c.ax;
  const dy = c.by - c.ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (y - c.ay) * dy) / l2));
  return Math.hypot(x - (c.ax + dx * t), y - (c.ay + dy * t)) < c.r + extra;
}

/** Oscurece o aclara un color #rrggbb. */
export function tono(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

// ------------------------------------------------------------------ fondo (se pinta una vez por episodio)

export interface Fondo {
  lienzo: HTMLCanvasElement;
  R: number;
}

export function crearFondo(arena: Arena, semilla: number): Fondo {
  const R = arena.r + 4;
  const pxu = Math.max(8, Math.min(16, 1800 / (2 * R)));
  const lado = Math.ceil(2 * R * pxu);
  const lienzo = document.createElement('canvas');
  lienzo.width = lado;
  lienzo.height = lado;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return { lienzo, R };
  const az = azarDe(semilla ^ 0x5eed);
  ctx.setTransform(pxu, 0, 0, pxu, R * pxu, R * pxu);

  ctx.fillStyle = PALETA.fondo;
  ctx.fillRect(-R, -R, 2 * R, 2 * R);

  // Suelo de ceniza con manchas.
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, arena.r + 1);
  g.addColorStop(0, '#4a4743');
  g.addColorStop(1, PALETA.suelo2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, arena.r + 1.2, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < arena.r * arena.r * 0.9; i++) {
    const a = az() * Math.PI * 2;
    const d = Math.sqrt(az()) * arena.r;
    ctx.fillStyle = az() < 0.5 ? 'rgba(14,12,10,0.16)' : 'rgba(150,144,134,0.07)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 0.15 + az() * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lago: lecho, agua y orilla.
  capsula(ctx, arena.lago, 0.25);
  ctx.fillStyle = '#5b5345';
  ctx.fill();
  capsula(ctx, arena.lago);
  const ga = ctx.createLinearGradient(arena.lago.ax, arena.lago.ay, arena.lago.bx, arena.lago.by);
  ga.addColorStop(0, PALETA.agua2);
  ga.addColorStop(1, PALETA.agua);
  ctx.fillStyle = ga;
  ctx.fill();
  ctx.lineWidth = 0.14;
  ctx.strokeStyle = 'rgba(127,195,195,0.55)';
  ctx.stroke();

  // Abismo: negro con borde que se hunde.
  for (let k = 4; k >= 0; k--) {
    capsula(ctx, arena.abismo, k * 0.18);
    ctx.fillStyle = k === 0 ? PALETA.abismo : `rgba(10,7,5,${0.25 + (4 - k) * 0.15})`;
    ctx.fill();
  }

  // Borde de roca (sin tapar la boca del lago ni el abismo).
  const paso = 0.95;
  const n = Math.ceil((Math.PI * 2 * (arena.r + 0.8)) / paso);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + az() * 0.05;
    for (const capa of [0.75, 1.9, 3.1]) {
      const d = arena.r + capa + (az() - 0.5) * 0.4;
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d;
      if (dentroCapsula(arena.lago, x, y, 0.4) || dentroCapsula(arena.abismo, x, y, 0.4)) continue;
      roca(ctx, x, y, 0.55 + az() * 0.45, capa > 1 ? -0.35 : 0);
    }
  }

  // Puente sobre el abismo.
  const p = arena.puente;
  const ang = Math.atan2(p.by - p.ay, p.bx - p.ax);
  const largo = Math.hypot(p.bx - p.ax, p.by - p.ay) + p.r * 2;
  ctx.save();
  ctx.translate((p.ax + p.bx) / 2, (p.ay + p.by) / 2);
  ctx.rotate(ang);
  for (let x = -largo / 2; x < largo / 2; x += 0.42) {
    ctx.fillStyle = az() < 0.5 ? PALETA.madera : '#7a5430';
    ctx.fillRect(x + 0.03, -p.r * 0.85, 0.36, p.r * 1.7);
  }
  ctx.strokeStyle = '#2b1d10';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(-largo / 2, -p.r * 0.9);
  ctx.lineTo(largo / 2, -p.r * 0.9);
  ctx.moveTo(-largo / 2, p.r * 0.9);
  ctx.lineTo(largo / 2, p.r * 0.9);
  ctx.stroke();
  ctx.restore();

  // Obelisco: piedra oscura con filo dorado y una llama propia (identidad original).
  const o = arena.obelisco;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(o.x - o.w / 2 + 0.25, o.y - o.h / 2 + 0.35, o.w, o.h);
  ctx.fillStyle = '#26211c';
  ctx.fillRect(o.x - o.w / 2, o.y - o.h / 2, o.w, o.h);
  ctx.strokeStyle = PALETA.oro;
  ctx.lineWidth = 0.12;
  ctx.strokeRect(o.x - o.w / 2 + 0.12, o.y - o.h / 2 + 0.12, o.w - 0.24, o.h - 0.24);
  ctx.beginPath();
  ctx.moveTo(o.x, o.y - o.h * 0.32);
  ctx.lineTo(o.x + o.w * 0.32, o.y);
  ctx.lineTo(o.x, o.y + o.h * 0.32);
  ctx.lineTo(o.x - o.w * 0.32, o.y);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = PALETA.ascua;
  ctx.beginPath();
  ctx.moveTo(o.x, o.y - 0.55);
  ctx.quadraticCurveTo(o.x + 0.38, o.y + 0.05, o.x, o.y + 0.42);
  ctx.quadraticCurveTo(o.x - 0.38, o.y + 0.05, o.x, o.y - 0.55);
  ctx.fill();

  // Rocas y troncos.
  for (const r of arena.rocas) roca(ctx, r.x, r.y, r.r, 0);
  for (const a of arena.arboles) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(a.x + 0.12, a.y + 0.16, a.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a3220';
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
    ctx.fill();
  }
  return { lienzo, R };
}

function roca(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, oscuro: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(x + 0.12, y + 0.18, r, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, tono(PALETA.roca, 0.25 + oscuro));
  g.addColorStop(1, tono(PALETA.rocaOsc, oscuro));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 0.06;
  ctx.stroke();
}

// ------------------------------------------------------------------ fotograma

export function dibujar(ctx: CanvasRenderingContext2D, fondo: Fondo | null, esc: Escena, cam: Camara, fx: Efectos): void {
  const { w, h, dpr } = cam;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PALETA.fondo;
  ctx.fillRect(0, 0, w, h);

  // Mundo: centro de pantalla, giro del temblor, escala y cámara.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(cam.rot);
  ctx.scale(cam.esc, cam.esc);
  ctx.translate(-cam.x, -cam.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (fondo) ctx.drawImage(fondo.lienzo, -fondo.R, -fondo.R, fondo.R * 2, fondo.R * 2);
  corriente(ctx, esc.arena, esc.t);
  plataformas(ctx, esc);
  cofres(ctx, esc);
  for (const s of esc.suelo) objetoSuelo(ctx, s, esc.t);
  for (const tb of esc.tumbas) tumba(ctx, tb, esc.t);

  // Sombras primero, luego cuerpos (los de abajo en pantalla delante).
  const orden = [...esc.jugadores].filter((j) => j.vivo).sort((a, b) => a.y - b.y);
  for (const j of orden) sombra(ctx, j);
  for (const j of orden) jugador(ctx, j, esc, fx);
  for (const p of esc.proyectiles) proyectil(ctx, p, esc.t);
  copas(ctx, esc);
  muro(ctx, esc, cam);
  particulas(ctx, fx);
  mira(ctx, esc);

  // Pantalla: textos flotantes, nombres y destello.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const aPantalla = (x: number, y: number): [number, number] => {
    const dx = (x - cam.x) * cam.esc;
    const dy = (y - cam.y) * cam.esc;
    const c = Math.cos(cam.rot);
    const s = Math.sin(cam.rot);
    return [w / 2 + dx * c - dy * s, h / 2 + dx * s + dy * c];
  };
  nombres(ctx, orden, esc, cam, aPantalla);
  textos(ctx, fx, cam, aPantalla);
  if (fx.destello > 0.01) {
    ctx.globalAlpha = Math.min(0.85, fx.destello);
    ctx.fillStyle = fx.destelloColor;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
}

function corriente(ctx: CanvasRenderingContext2D, a: Arena, t: number): void {
  const l = a.lago;
  const dx = l.bx - l.ax;
  const dy = l.by - l.ay;
  const largo = Math.hypot(dx, dy) || 1;
  const ux = dx / largo;
  const uy = dy / largo;
  ctx.save();
  capsula(ctx, l, -0.1);
  ctx.clip();
  ctx.strokeStyle = 'rgba(220,245,245,0.28)';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const fila = ((i * 7919) % 26) / 26;
    const v = (fila * 2 - 1) * l.r * 0.85;
    // Más rápido cerca de la cascada (como la corriente del motor).
    const base = (i * 0.137 + t * 0.12) % 1;
    const u = Math.pow(base, 0.8);
    const x = l.ax + ux * u * largo - uy * v;
    const y = l.ay + uy * u * largo + ux * v;
    const tramo = 0.35 + u * 0.9;
    ctx.moveTo(x, y);
    ctx.lineTo(x + ux * tramo, y + uy * tramo);
  }
  ctx.stroke();
  ctx.restore();
}

function plataformas(ctx: CanvasRenderingContext2D, esc: Escena): void {
  const armadas = esc.fase === 'plataformas';
  for (const p of esc.arena.plataformas) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.arc(p.x + 0.08, p.y + 0.12, AJ.radioPlataforma, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d6669';
    ctx.beginPath();
    ctx.arc(p.x, p.y, AJ.radioPlataforma, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = armadas ? `rgba(242,106,46,${0.55 + 0.35 * Math.sin(esc.t * 6)})` : 'rgba(239,231,218,0.25)';
    ctx.lineWidth = armadas ? 0.12 : 0.06;
    ctx.stroke();
    ctx.fillStyle = '#7d878a';
    ctx.beginPath();
    ctx.arc(p.x, p.y, AJ.radioPlataforma * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cofres(ctx: CanvasRenderingContext2D, esc: Escena): void {
  esc.arena.cofres.forEach((c, i) => {
    const estado = esc.cofres[i] ?? 0;
    const tiembla = estado === 1 ? Math.sin(esc.t * 40) * 0.05 : 0;
    ctx.save();
    ctx.translate(c.x + tiembla, c.y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-0.4, -0.22, 0.86, 0.6);
    ctx.fillStyle = estado === 2 ? '#3b2a1a' : '#7b5331';
    ctx.fillRect(-0.45, -0.3, 0.9, 0.6);
    ctx.strokeStyle = c.bueno ? PALETA.oro2 : '#3a2614';
    ctx.lineWidth = c.bueno ? 0.09 : 0.06;
    ctx.strokeRect(-0.45, -0.3, 0.9, 0.6);
    if (estado === 2) {
      ctx.fillStyle = '#120c07';
      ctx.fillRect(-0.36, -0.2, 0.72, 0.4);
    } else {
      ctx.beginPath();
      ctx.moveTo(-0.45, -0.08);
      ctx.lineTo(0.45, -0.08);
      ctx.stroke();
      ctx.fillStyle = c.bueno ? PALETA.oro2 : '#c9b48a';
      ctx.fillRect(-0.07, -0.13, 0.14, 0.13);
    }
    if (c.bueno && estado !== 2) {
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(esc.t * 3 + i);
      ctx.strokeStyle = PALETA.oro2;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(0, 0, 0.75, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  });
}

function objetoSuelo(ctx: CanvasRenderingContext2D, s: SueloVista, t: number): void {
  const bote = Math.sin(t * 4 + s.id) * 0.05;
  ctx.save();
  ctx.translate(s.x, s.y + bote);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 0.25 - bote, 0.32, 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(95,227,208,0.45)';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.arc(0, 0, 0.42, 0, Math.PI * 2);
  ctx.stroke();
  icono(ctx, s.tipo, 0.9);
  ctx.restore();
}

/** Icono de un objeto en el origen; tamaño ~1 unidad × `k`. */
export function icono(ctx: CanvasRenderingContext2D, tipo: string, k: number): void {
  ctx.save();
  ctx.scale(k, k);
  ctx.lineWidth = 0.08;
  switch (tipo) {
    case 'sarten':
      ctx.strokeStyle = '#2a2622';
      ctx.lineWidth = 0.11;
      ctx.beginPath();
      ctx.moveTo(0.05, 0.05);
      ctx.lineTo(0.38, 0.32);
      ctx.stroke();
      ctx.fillStyle = '#2f2b27';
      ctx.beginPath();
      ctx.arc(-0.08, -0.08, 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8c857c';
      ctx.lineWidth = 0.05;
      ctx.stroke();
      break;
    case 'arco':
      ctx.strokeStyle = PALETA.madera;
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.arc(-0.12, 0, 0.32, -1.2, 1.2);
      ctx.stroke();
      ctx.strokeStyle = PALETA.hueso;
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(-0.12 + Math.cos(-1.2) * 0.32, Math.sin(-1.2) * 0.32);
      ctx.lineTo(-0.12 + Math.cos(1.2) * 0.32, Math.sin(1.2) * 0.32);
      ctx.stroke();
      break;
    case 'lanza':
      ctx.strokeStyle = PALETA.madera;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(-0.38, 0.28);
      ctx.lineTo(0.26, -0.2);
      ctx.stroke();
      ctx.fillStyle = '#c7ccd0';
      ctx.beginPath();
      ctx.moveTo(0.42, -0.32);
      ctx.lineTo(0.2, -0.24);
      ctx.lineTo(0.3, -0.12);
      ctx.closePath();
      ctx.fill();
      break;
    case 'flechas':
      ctx.strokeStyle = PALETA.hueso;
      ctx.lineWidth = 0.04;
      for (const d of [-0.12, 0, 0.12]) {
        ctx.beginPath();
        ctx.moveTo(-0.28 + d, 0.28);
        ctx.lineTo(0.24 + d, -0.26);
        ctx.stroke();
      }
      break;
    case 'bomba':
      ctx.fillStyle = '#1d1b1a';
      ctx.beginPath();
      ctx.arc(0, 0.04, 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a3896a';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.moveTo(0.12, -0.14);
      ctx.quadraticCurveTo(0.22, -0.32, 0.3, -0.3);
      ctx.stroke();
      break;
    case 'pan':
      ctx.fillStyle = '#c8954f';
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.32, 0.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7a5225';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(-0.12, -0.08);
      ctx.lineTo(-0.04, 0.08);
      ctx.moveTo(0.04, -0.12);
      ctx.lineTo(0.12, 0.04);
      ctx.stroke();
      break;
    case 'botiquin':
      ctx.fillStyle = PALETA.hueso;
      ctx.fillRect(-0.26, -0.2, 0.52, 0.4);
      ctx.fillStyle = PALETA.sangre;
      ctx.fillRect(-0.05, -0.15, 0.1, 0.3);
      ctx.fillRect(-0.15, -0.05, 0.3, 0.1);
      break;
    case 'punos':
      ctx.fillStyle = '#d9b08c';
      ctx.beginPath();
      ctx.arc(-0.12, 0.02, 0.15, 0, Math.PI * 2);
      ctx.arc(0.14, -0.04, 0.15, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
  ctx.restore();
}

function tumba(ctx: CanvasRenderingContext2D, tb: { x: number; y: number; t: number; color: string }, t: number): void {
  const edad = t - tb.t;
  if (edad > 5) return;
  ctx.globalAlpha = Math.max(0, 1 - edad / 5);
  ctx.strokeStyle = tb.color;
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  ctx.moveTo(tb.x - 0.25, tb.y - 0.25);
  ctx.lineTo(tb.x + 0.25, tb.y + 0.25);
  ctx.moveTo(tb.x + 0.25, tb.y - 0.25);
  ctx.lineTo(tb.x - 0.25, tb.y + 0.25);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function sombra(ctx: CanvasRenderingContext2D, j: JugadorDibujo): void {
  if (j.nada) return;
  const alto = j.vuela > 0 ? 0.25 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(j.x + 0.08 + alto, j.y + 0.2 + alto, RADIO * 0.95, RADIO * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
}

function jugador(ctx: CanvasRenderingContext2D, j: JugadorDibujo, esc: Escena, fx: Efectos): void {
  const meta = esc.meta[j.idx];
  const color = meta?.color ?? '#999999';
  const [sx0, sy0] = fx.escalaDe(j.idx);
  let sx = sx0;
  let sy = sy0;
  // Rodando o volando se estira en la dirección del movimiento.
  const v = Math.hypot(j.vx, j.vy);
  let ang = 0;
  if ((j.rodar > 0 || j.vuela > 0) && v > 1) {
    ang = Math.atan2(j.vy, j.vx);
    const k = Math.min(0.35, v / 40);
    sx *= 1 + k;
    sy *= 1 - k * 0.8;
  }
  if (j.clavar) {
    sx *= 1.35;
    sy *= 0.55;
  }
  const parpadeo = j.inmune > 0 && Math.floor(esc.t * 20) % 2 === 0;
  ctx.save();
  ctx.translate(j.x, j.y - (j.vuela > 0 ? 0.18 : 0));
  if (j.agarradoPor >= 0) ctx.translate(Math.sin(esc.t * 50) * 0.04, 0);
  if (j.idx === esc.tu) {
    ctx.strokeStyle = 'rgba(230,201,126,0.7)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.16, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = parpadeo ? 0.45 : 1;

  ctx.save();
  ctx.rotate(ang);
  ctx.scale(sx, sy);
  ctx.rotate(-ang);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, RADIO, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.07;
  ctx.strokeStyle = tono(color, -0.55);
  ctx.stroke();
  // Cara: dos ojos hacia donde mira (dibujos animados).
  const ox = Math.cos(j.mira);
  const oy = Math.sin(j.mira);
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    const ex = ox * 0.2 - oy * 0.13 * s;
    const ey = oy * 0.2 + ox * 0.13 * s;
    ctx.beginPath();
    ctx.arc(ex, ey, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#111';
  for (const s of [-1, 1]) {
    const ex = ox * 0.24 - oy * 0.13 * s;
    const ey = oy * 0.24 + ox * 0.13 * s;
    ctx.beginPath();
    ctx.arc(ex, ey, j.aturdido > 0 ? 0.025 : 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  if (j.chamuscado) {
    ctx.fillStyle = 'rgba(20,14,10,0.45)';
    ctx.beginPath();
    ctx.arc(0, 0, RADIO, 0, Math.PI * 2);
    ctx.fill();
  }
  const brillo = fx.brillo.get(j.idx);
  if (brillo) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.9, brillo * 10)})`;
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Arma y manos por encima del cuerpo (vista cenital).
  armaYManos(ctx, j, color, esc.columpios.get(j.idx), esc.t);

  // En el agua: medio cuerpo tapado y onda.
  if (j.nada) {
    ctx.fillStyle = 'rgba(31,85,99,0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.02, 0.15, Math.PI - 0.15);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,245,245,0.5)';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.12 + ((esc.t * 0.6) % 0.3), 0, Math.PI * 2);
    ctx.stroke();
  }
  // Bloqueo con sartén: escudo delante.
  if (j.bloqueo > 0 && j.arma === 'sarten') {
    ctx.strokeStyle = 'rgba(95,227,208,0.85)';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.32, j.mira - 0.95, j.mira + 0.95);
    ctx.stroke();
  }
  // Aturdido: estrellas que giran.
  if (j.aturdido > 0) {
    ctx.fillStyle = PALETA.oro2;
    for (let i = 0; i < 3; i++) {
      const a = esc.t * 6 + (i * Math.PI * 2) / 3;
      estrella(ctx, Math.cos(a) * 0.42, -0.5 + Math.sin(a) * 0.14, 0.09);
    }
  }
  // Carga del arco o la lanza.
  if (j.carga > 0 && (j.arma === 'arco' || j.arma === 'lanza')) {
    const max = j.arma === 'arco' ? ARCO.cargaMax : LANZA.cargaLanzar;
    const p = Math.min(1, j.carga / max);
    ctx.strokeStyle = p >= 1 ? PALETA.oro2 : 'rgba(239,231,218,0.7)';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.22, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();
  }
  // Abriendo un cofre o comiendo: anillo de progreso.
  if (j.abriendo > 0 || j.comiendo > 0) {
    const total = j.abriendo > 0 ? AJ.abrir : AJ.botiquin;
    const resto = j.abriendo > 0 ? j.abriendo : j.comiendo;
    const p = 1 - Math.min(1, resto / total);
    ctx.strokeStyle = PALETA.holo;
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, RADIO + 0.24, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function armaYManos(ctx: CanvasRenderingContext2D, j: JugadorDibujo, color: string, columpio: { t: number; arma: Arma } | undefined, t: number): void {
  const piel = tono(color, 0.35);
  let a = j.mira;
  let alcance = 0;
  if (columpio) {
    const p = Math.min(1, columpio.t / 0.18);
    if (columpio.arma === 'lanza') alcance = Math.sin(p * Math.PI) * 0.7;
    else a = j.mira + 1.1 - p * 2.2;
  }
  const mano = (ang: number, d: number): [number, number] => [Math.cos(ang) * d, Math.sin(ang) * d];
  const [hx, hy] = mano(a + 0.55, 0.5);
  const [ix, iy] = mano(j.mira - 0.7, 0.45);
  ctx.save();
  ctx.lineWidth = 0.05;
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  switch (j.arma) {
    case 'sarten': {
      const bloquea = j.bloqueo > 0;
      const ang = bloquea ? j.mira : a;
      const [px, py] = mano(ang, bloquea ? 0.7 : 0.82);
      ctx.strokeStyle = '#2a2622';
      ctx.lineWidth = 0.09;
      ctx.beginPath();
      ctx.moveTo(hx * 0.8, hy * 0.8);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = '#5d5852';
      ctx.beginPath();
      ctx.arc(px, py, 0.27, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9c1b5';
      ctx.lineWidth = 0.06;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(px, py, 0.31, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'arco': {
      const tension = Math.min(1, j.carga / ARCO.cargaMax);
      ctx.save();
      ctx.rotate(j.mira);
      ctx.beginPath();
      ctx.arc(0.32, 0, 0.42, -1.1, 1.1);
      ctx.strokeStyle = '#2b1d10';
      ctx.lineWidth = 0.14;
      ctx.stroke();
      ctx.strokeStyle = '#c99a5f';
      ctx.lineWidth = 0.08;
      ctx.stroke();
      const cx = 0.32 + Math.cos(1.1) * 0.42;
      const cy = Math.sin(1.1) * 0.42;
      const tira = 0.5 - tension * 0.35;
      ctx.strokeStyle = PALETA.hueso;
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(cx, -cy);
      ctx.lineTo(tira, 0);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      if (j.carga > 0 && j.flechas > 0) {
        ctx.strokeStyle = PALETA.hueso;
        ctx.lineWidth = 0.035;
        ctx.beginPath();
        ctx.moveTo(tira, 0);
        ctx.lineTo(tira + 0.62, 0);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'lanza': {
      const atras = j.carga > 0 ? Math.min(1, j.carga / LANZA.cargaLanzar) * 0.35 : 0;
      ctx.save();
      ctx.rotate(j.mira);
      ctx.translate(alcance - atras, 0.28);
      ctx.strokeStyle = '#2b1d10';
      ctx.lineWidth = 0.13;
      ctx.beginPath();
      ctx.moveTo(-0.6, 0);
      ctx.lineTo(1.05, 0);
      ctx.stroke();
      ctx.strokeStyle = '#c99a5f';
      ctx.lineWidth = 0.07;
      ctx.stroke();
      ctx.fillStyle = '#c7ccd0';
      ctx.beginPath();
      ctx.moveTo(1.35, 0);
      ctx.lineTo(1.02, -0.09);
      ctx.lineTo(1.02, 0.09);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }
    default:
      break;
  }
  // Manos.
  ctx.fillStyle = piel;
  ctx.strokeStyle = tono(color, -0.55);
  ctx.lineWidth = 0.04;
  for (const [x, y] of [
    [hx, hy],
    [ix, iy],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, j.arma === 'punos' ? 0.15 : 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Agarrando a alguien: brazos estirados.
  if (j.agarra >= 0) {
    ctx.strokeStyle = piel;
    ctx.lineWidth = 0.1;
    const [fx2, fy2] = mano(j.mira, 0.75 + Math.sin(t * 10) * 0.03);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(fx2, fy2);
    ctx.moveTo(ix, iy);
    ctx.lineTo(fx2, fy2);
    ctx.stroke();
  }
  ctx.restore();
}

function estrella(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const d = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    else ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

function proyectil(ctx: CanvasRenderingContext2D, p: ProyectilVista, t: number): void {
  const ang = Math.atan2(p.vy, p.vx);
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.tipo === 'bomba') {
    const resto = p.mecha / BOMBA.mecha;
    if (resto < 0.5) {
      ctx.strokeStyle = `rgba(194,38,58,${0.25 + 0.25 * Math.sin(t * (12 + (1 - resto) * 30))})`;
      ctx.lineWidth = 0.06;
      ctx.beginPath();
      ctx.arc(0, 0, BOMBA.radio, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0.06, 0.16, 0.22, 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = Math.floor(t * (6 + (1 - resto) * 20)) % 2 === 0 ? '#1d1b1a' : '#5a1c22';
    ctx.beginPath();
    ctx.arc(0, 0, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = Math.random() < 0.5 ? PALETA.ascua : PALETA.oro2;
    ctx.beginPath();
    ctx.arc(0.14, -0.2, 0.06 + Math.random() * 0.04, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.rotate(ang);
    const largo = p.tipo === 'lanza' ? 1.4 : 0.7;
    ctx.strokeStyle = p.tipo === 'lanza' ? PALETA.madera : PALETA.hueso;
    ctx.lineWidth = p.tipo === 'lanza' ? 0.07 : 0.04;
    ctx.beginPath();
    ctx.moveTo(-largo, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.fillStyle = '#c7ccd0';
    ctx.beginPath();
    ctx.moveTo(0.18, 0);
    ctx.lineTo(-0.06, -0.07);
    ctx.lineTo(-0.06, 0.07);
    ctx.closePath();
    ctx.fill();
    // Estela.
    ctx.strokeStyle = 'rgba(239,231,218,0.25)';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(-largo - 0.6, 0);
    ctx.lineTo(-largo, 0);
    ctx.stroke();
  }
  ctx.restore();
}

function copas(ctx: CanvasRenderingContext2D, esc: Escena): void {
  const yo = esc.jugadores.find((j) => j.idx === esc.tu && j.vivo);
  for (const a of esc.arena.arboles) {
    const debajo = yo && Math.hypot(yo.x - a.x, yo.y - a.y) < a.r + 1.3;
    ctx.globalAlpha = debajo ? 0.35 : 0.9;
    ctx.fillStyle = PALETA.hoja;
    ctx.beginPath();
    ctx.arc(a.x, a.y - 0.25, a.r + 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETA.hoja2;
    ctx.beginPath();
    ctx.arc(a.x - 0.25, a.y - 0.5, a.r + 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function muro(ctx: CanvasRenderingContext2D, esc: Escena, cam: Camara): void {
  if (esc.fase !== 'juego' || esc.muro >= esc.arena.r + 0.5) return;
  const m = esc.muro;
  const R = Math.max(cam.w, cam.h) / cam.esc + Math.hypot(cam.x, cam.y) + esc.arena.r + 10;
  ctx.fillStyle = 'rgba(242,106,46,0.13)';
  ctx.beginPath();
  ctx.rect(-R, -R, 2 * R, 2 * R);
  ctx.arc(0, 0, m, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(242,106,46,0.35)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, m + 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = PALETA.ascua;
  ctx.lineWidth = 0.12;
  ctx.setLineDash([0.6, 0.4]);
  ctx.lineDashOffset = -esc.t * 2;
  ctx.beginPath();
  ctx.arc(0, 0, m, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function particulas(ctx: CanvasRenderingContext2D, fx: Efectos): void {
  for (const p of fx.particulas) {
    const a = Math.max(0, p.vida / p.max);
    ctx.globalAlpha = p.forma === 'humo' ? a * 0.5 : a;
    ctx.fillStyle = p.color;
    ctx.strokeStyle = p.color;
    switch (p.forma) {
      case 'chispa':
        ctx.lineWidth = p.tam * 0.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
        ctx.stroke();
        break;
      case 'estrella':
        estrella(ctx, p.x, p.y, p.tam);
        break;
      case 'anillo':
        ctx.lineWidth = 0.08 * a;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.tam * (1.6 - a), 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'humo':
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.tam * (1.8 - a), 0, Math.PI * 2);
        ctx.fill();
        break;
      default:
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.tam, 0, Math.PI * 2);
        ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function mira(ctx: CanvasRenderingContext2D, esc: Escena): void {
  const yo = esc.jugadores.find((j) => j.idx === esc.tu && j.vivo);
  if (!yo || !esc.mira || esc.fase === 'fin') return;
  const [ax, ay] = esc.mira;
  const largo = yo.arma === 'arco' ? 3.2 : yo.arma === 'lanza' ? 2.4 : 1.4;
  ctx.strokeStyle = 'rgba(230,201,126,0.55)';
  ctx.lineWidth = 0.05;
  ctx.setLineDash([0.12, 0.16]);
  ctx.beginPath();
  ctx.moveTo(yo.x + ax * 0.7, yo.y + ay * 0.7);
  ctx.lineTo(yo.x + ax * (0.7 + largo), yo.y + ay * (0.7 + largo));
  ctx.stroke();
  ctx.setLineDash([]);
}

function nombres(ctx: CanvasRenderingContext2D, js: JugadorDibujo[], esc: Escena, cam: Camara, aPantalla: (x: number, y: number) => [number, number]): void {
  const tam = Math.max(10, Math.min(14, cam.esc * 0.24));
  ctx.font = `600 ${tam}px 'Archivo Variable', system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const j of js) {
    const [x, y] = aPantalla(j.x, j.y - RADIO - 0.28);
    if (x < -60 || y < -40 || x > cam.w + 60 || y > cam.h + 40) continue;
    const meta = esc.meta[j.idx];
    const nombre = meta?.nombre ?? '?';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10,8,6,0.85)';
    ctx.strokeText(nombre, x, y - 6);
    ctx.fillStyle = j.idx === esc.tu ? PALETA.oro2 : PALETA.hueso;
    ctx.fillText(nombre, x, y - 6);
    // Vida: 8 casillas.
    const ancho = 4;
    const total = VIDA * (ancho + 1);
    for (let i = 0; i < VIDA; i++) {
      ctx.fillStyle = i < j.hp ? (j.hp <= 3 ? PALETA.sangre : '#7fd17a') : 'rgba(10,8,6,0.7)';
      ctx.fillRect(x - total / 2 + i * (ancho + 1), y - 4, ancho, 3);
    }
  }
}

function textos(ctx: CanvasRenderingContext2D, fx: Efectos, cam: Camara, aPantalla: (x: number, y: number) => [number, number]): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of fx.textos) {
    const [x, y] = aPantalla(t.x, t.y);
    const p = 1 - t.vida / t.max;
    // Salta un poco al aparecer (rebote) y se desvanece al final.
    const esc = p < 0.15 ? 0.6 + (p / 0.15) * 0.55 : 1.15 - Math.min(0.15, (p - 0.15) * 0.5);
    const tam = Math.max(12, cam.esc * t.tam) * esc;
    ctx.globalAlpha = Math.min(1, t.vida / (t.max * 0.35));
    ctx.font = `800 ${tam}px 'Archivo Variable', system-ui, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,8,6,0.9)';
    ctx.strokeText(t.texto, x, y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.texto, x, y);
  }
  ctx.globalAlpha = 1;
}
