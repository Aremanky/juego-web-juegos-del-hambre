import type { Capsula } from './tipos';

/** Generador pseudoaleatorio con estado de 32 bits (mulberry32): la misma semilla da siempre lo mismo. */
export function siguiente(estado: number): [number, number] {
  let t = (estado + 0x6d2b79f5) >>> 0;
  const nuevo = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, nuevo];
}

/** Envoltorio cómodo para generar la arena con una semilla. */
export class Azar {
  constructor(public s: number) {}
  sig(): number {
    const [v, s] = siguiente(this.s);
    this.s = s;
    return v;
  }
  entre(a: number, b: number): number {
    return a + (b - a) * this.sig();
  }
  ent(n: number): number {
    return Math.floor(this.sig() * n);
  }
}

/** Semilla numérica a partir de un texto. */
export function semillaDe(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** Distancia de un punto al eje de una cápsula y posición (0–1) a lo largo del eje. */
export function aEje(c: Capsula, x: number, y: number): { d: number; t: number; cx: number; cy: number } {
  const ex = c.bx - c.ax;
  const ey = c.by - c.ay;
  const l2 = ex * ex + ey * ey || 1;
  const t = clamp(((x - c.ax) * ex + (y - c.ay) * ey) / l2, 0, 1);
  const cx = c.ax + ex * t;
  const cy = c.ay + ey * t;
  return { d: Math.hypot(x - cx, y - cy), t, cx, cy };
}

export const dentroCapsula = (c: Capsula, x: number, y: number, margen = 0): boolean => aEje(c, x, y).d < c.r + margen;

/** Diferencia absoluta entre dos ángulos (0–π). */
export function difAngulo(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d < -Math.PI) d += Math.PI * 2;
  if (d > Math.PI) d -= Math.PI * 2;
  return Math.abs(d);
}
