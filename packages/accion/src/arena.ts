import { Azar, aEje, clamp, dentroCapsula } from './geo';
import type { Arena, Capsula, Circulo } from './tipos';
import { ARENA } from './config';

/** Radio de la arena según el número de tributos: pequeña y densa para que haya encuentros cada poco. */
export function radioArena(n: number): number {
  return Math.round((ARENA.base + ARENA.porJugador * clamp(n, 1, 24)) * 10) / 10;
}

/**
 * Arena de la prueba de diversión: el Obelisco en el centro con su anillo de plataformas, un lago cuya corriente
 * acaba en una cascada, un abismo con un puente, rocas, árboles y cofres. La misma semilla da la misma arena.
 */
export function crearArena(semilla: number, n: number, escala = 1): Arena {
  const az = new Azar((semilla ^ 0x9e3779b9) >>> 0);
  const r = Math.round(radioArena(n) * escala * 10) / 10;
  const polar = (d: number, a: number) => ({ x: Math.cos(a) * d, y: Math.sin(a) * d });
  const obelisco = { x: 0, y: 0, w: 3.2, h: 3.2 };

  const np = Math.max(n, 1);
  const rp = 6.5 + 0.22 * Math.max(np, 4);
  const a0 = az.sig() * Math.PI * 2;
  const plataformas = Array.from({ length: np }, (_, i) => polar(rp, a0 + (i / np) * Math.PI * 2));

  // El lago empieza fuera del anillo de plataformas y sale por el borde: la cascada.
  const aL = az.sig() * Math.PI * 2;
  const lagoR = Math.max(3.2, ARENA.lago * r);
  const la = polar(Math.max(0.38 * r + 0.3 * lagoR, rp + 2.2 + lagoR), aL);
  const lb = polar(r + 3, aL);
  const lago: Capsula = { ax: la.x, ay: la.y, bx: lb.x, by: lb.y, r: lagoR };

  // El abismo, más o menos enfrente, con un puente estrecho.
  const aC = aL + Math.PI + az.entre(-0.5, 0.5);
  const abismoR = Math.max(ARENA.abismo, ARENA.abismoProp * r);
  // Su punta queda siempre fuera del anillo de plataformas, por ancho que sea.
  const inicioAbismo = Math.max(ARENA.abismoInicio * r, rp + 2.5 + abismoR);
  const ca = polar(inicioAbismo, aC);
  const cb = polar(r + 3, aC);
  const abismo: Capsula = { ax: ca.x, ay: ca.y, bx: cb.x, by: cb.y, r: abismoR };
  const pc = polar(Math.max(0.72 * r, inicioAbismo + 3), aC);
  const px = -Math.sin(aC);
  const py = Math.cos(aC);
  // El puente cruza el abismo entero, sea cual sea su ancho, y apoya algo más de una casilla a cada lado.
  const mitadPuente = abismoR + 1.2;
  const puente: Capsula = { ax: pc.x - px * mitadPuente, ay: pc.y - py * mitadPuente, bx: pc.x + px * mitadPuente, by: pc.y + py * mitadPuente, r: 0.9 };

  const rocas: Circulo[] = [];
  const arboles: Circulo[] = [];
  const cofres: Arena['cofres'] = [];
  const libre = (x: number, y: number, rad: number, margen: number): boolean => {
    const d = Math.hypot(x, y);
    if (d + rad > r - 0.8 || d < 3.4 + rad + margen) return false;
    if (plataformas.some((p) => Math.hypot(p.x - x, p.y - y) < 1.7 + rad + margen)) return false;
    for (const c of [lago, abismo, puente]) if (aEje(c, x, y).d < c.r + rad + margen) return false;
    for (const o of [...rocas, ...arboles]) if (Math.hypot(o.x - x, o.y - y) < o.r + rad + margen) return false;
    return !cofres.some((c) => Math.hypot(c.x - x, c.y - y) < 0.6 + rad + margen);
  };
  const colocar = (cuantos: number, rad: () => number, margen: number, minD: number, maxD: number, en: (x: number, y: number, rr: number) => void) => {
    let puestos = 0;
    for (let i = 0; i < cuantos * 40 && puestos < cuantos; i++) {
      const rr = rad();
      const p = polar(az.entre(minD * r, maxD * r), az.sig() * Math.PI * 2);
      if (!libre(p.x, p.y, rr, margen)) continue;
      en(p.x, p.y, rr);
      puestos++;
    }
  };

  // Cuatro cofres buenos pegados al Obelisco; el resto, repartidos.
  for (let k = 0; k < 4; k++) cofres.push({ ...polar(3.1, a0 + Math.PI / 4 + (k * Math.PI) / 2), bueno: true });
  colocar(5 + Math.floor(n * 0.6), () => az.entre(0.7, 1.5), 1.2, 0.25, 0.93, (x, y, rr) => rocas.push({ x, y, r: rr }));
  colocar(6 + Math.floor(n * 0.5), () => 0.55, 1.0, 0.22, 0.95, (x, y, rr) => arboles.push({ x, y, r: rr }));
  colocar(n + 2, () => 0.5, 0.8, 0.3, 0.9, (x, y) => cofres.push({ x, y, bueno: false }));

  return { r, obelisco, plataformas, lago, abismo, puente, rocas, arboles, cofres };
}

export const enLago = (a: Arena, x: number, y: number): boolean => dentroCapsula(a.lago, x, y);
export const enPuente = (a: Arena, x: number, y: number): boolean => dentroCapsula(a.puente, x, y);
export const enAbismo = (a: Arena, x: number, y: number): boolean => dentroCapsula(a.abismo, x, y) && !enPuente(a, x, y);
/** Fuera del borde por la boca del lago: se cae por la cascada. */
export const enCascada = (a: Arena, x: number, y: number): boolean => Math.hypot(x, y) > a.r && enLago(a, x, y);

/** Corriente del lago: va hacia la cascada y es más fuerte cuanto más cerca está de ella. */
export function corriente(a: Arena, x: number, y: number): [number, number] {
  const e = aEje(a.lago, x, y);
  if (e.d >= a.lago.r) return [0, 0];
  const dx = a.lago.bx - a.lago.ax;
  const dy = a.lago.by - a.lago.ay;
  const l = Math.hypot(dx, dy) || 1;
  const v = 0.8 + ARENA.corriente * Math.pow(e.t, 1.5);
  return [(dx / l) * v, (dy / l) * v];
}

/** Por la boca del lago y la del abismo no hay pared: se puede salir… hacia abajo. */
const bocaAbierta = (a: Arena, x: number, y: number): boolean => dentroCapsula(a.lago, x, y, 0.2) || dentroCapsula(a.abismo, x, y, 0.2);

export interface CuerpoFisico {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Saca un cuerpo de rocas, árboles, el Obelisco y el borde. Devuelve la velocidad con la que ha chocado
 * (para quedarse pegado como una calcomanía). Con `rebote` > 0 rebota en vez de frenar en seco.
 */
export function resolverSolidos(a: Arena, c: CuerpoFisico, r: number, rebote = 0): number {
  let impacto = 0;
  const choque = (nx: number, ny: number) => {
    const vn = c.vx * nx + c.vy * ny;
    if (vn < 0) {
      impacto = Math.max(impacto, -vn);
      c.vx -= (1 + rebote) * vn * nx;
      c.vy -= (1 + rebote) * vn * ny;
    }
  };
  const circulo = (s: Circulo) => {
    const dx = c.x - s.x;
    const dy = c.y - s.y;
    const d = Math.hypot(dx, dy);
    const min = r + s.r;
    if (d >= min) return;
    const nx = d > 1e-6 ? dx / d : 1;
    const ny = d > 1e-6 ? dy / d : 0;
    c.x = s.x + nx * min;
    c.y = s.y + ny * min;
    choque(nx, ny);
  };
  for (const s of a.rocas) circulo(s);
  for (const s of a.arboles) circulo(s);

  const o = a.obelisco;
  const hx = o.w / 2;
  const hy = o.h / 2;
  const qx = clamp(c.x, o.x - hx, o.x + hx);
  const qy = clamp(c.y, o.y - hy, o.y + hy);
  const dx = c.x - qx;
  const dy = c.y - qy;
  const d = Math.hypot(dx, dy);
  if (d < r) {
    if (d < 1e-6) {
      const px = hx - Math.abs(c.x - o.x);
      const py = hy - Math.abs(c.y - o.y);
      if (px < py) {
        const s = Math.sign(c.x - o.x) || 1;
        c.x = o.x + s * (hx + r);
        choque(s, 0);
      } else {
        const s = Math.sign(c.y - o.y) || 1;
        c.y = o.y + s * (hy + r);
        choque(0, s);
      }
    } else {
      const nx = dx / d;
      const ny = dy / d;
      c.x = qx + nx * r;
      c.y = qy + ny * r;
      choque(nx, ny);
    }
  }

  const dc = Math.hypot(c.x, c.y);
  if (dc > a.r - r && !bocaAbierta(a, c.x, c.y)) {
    const nx = -c.x / dc;
    const ny = -c.y / dc;
    c.x = -nx * (a.r - r);
    c.y = -ny * (a.r - r);
    choque(nx, ny);
  }
  return impacto;
}

/** ¿El punto está dentro de algo sólido? (para que una flecha se clave). */
export function solidoEn(a: Arena, x: number, y: number): boolean {
  if (a.rocas.some((s) => Math.hypot(x - s.x, y - s.y) < s.r) || a.arboles.some((s) => Math.hypot(x - s.x, y - s.y) < s.r)) return true;
  const o = a.obelisco;
  if (Math.abs(x - o.x) < o.w / 2 && Math.abs(y - o.y) < o.h / 2) return true;
  return Math.hypot(x, y) > a.r && !bocaAbierta(a, x, y);
}
