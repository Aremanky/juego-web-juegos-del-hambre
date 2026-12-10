import { moverCuerpo, type Arena, type CuerpoJugador, type Entrada, type Fase, type JugadorVista } from '@ceniza/accion';

/** Cuerpo a partir de lo que manda el servidor. */
export function cuerpoDe(v: JugadorVista): CuerpoJugador {
  return {
    x: v.x,
    y: v.y,
    vx: v.vx,
    vy: v.vy,
    mira: v.mira,
    rodar: v.rodar,
    rodarCd: v.rodarCd,
    inmune: v.inmune,
    rx: v.rx,
    ry: v.ry,
    aturdido: v.aturdido,
    vuela: v.vuela,
    lanzadoPor: v.lanzadoPor,
    clavar: v.clavar,
    carga: v.carga,
    bloqueo: v.bloqueo,
    agarra: v.agarra,
    agarradoPor: v.agarradoPor,
    abriendo: v.abriendo,
    comiendo: v.comiendo,
    prevB: v.prevB,
    muroToque: false,
  };
}

/**
 * Predicción del movimiento propio: se aplica cada entrada al momento con la misma función que el servidor
 * y, cuando llega una instantánea, se parte de ella y se repiten las entradas que aún no ha procesado.
 */
export class Prediccion {
  cuerpo: CuerpoJugador | null = null;
  /** Desfase visual tras una corrección; se come en unos 150 ms para que no dé tirones. */
  errX = 0;
  errY = 0;
  private pendientes: Entrada[] = [];

  reiniciar(): void {
    this.cuerpo = null;
    this.pendientes = [];
    this.errX = 0;
    this.errY = 0;
  }

  servidor(v: JugadorVista, ack: number, arena: Arena, fase: Fase, muro: number): void {
    const antes = this.cuerpo ? { x: this.cuerpo.x + this.errX, y: this.cuerpo.y + this.errY } : null;
    this.cuerpo = cuerpoDe(v);
    this.pendientes = this.pendientes.filter((e) => e.s > ack);
    for (const e of this.pendientes) this.simular(e, arena, fase, muro);
    if (antes) {
      const ex = antes.x - this.cuerpo.x;
      const ey = antes.y - this.cuerpo.y;
      // Un salto grande (lo han lanzado, se ha caído) se acepta tal cual.
      if (Math.hypot(ex, ey) > 2) {
        this.errX = 0;
        this.errY = 0;
      } else {
        this.errX = ex;
        this.errY = ey;
      }
    }
  }

  entrada(e: Entrada, arena: Arena, fase: Fase, muro: number): void {
    if (!this.cuerpo) return;
    this.pendientes.push(e);
    if (this.pendientes.length > 90) this.pendientes.shift();
    this.simular(e, arena, fase, muro);
  }

  suavizar(dtSeg: number): void {
    const k = Math.exp(-dtSeg * 14);
    this.errX *= k;
    this.errY *= k;
  }

  get x(): number {
    return (this.cuerpo?.x ?? 0) + this.errX;
  }

  get y(): number {
    return (this.cuerpo?.y ?? 0) + this.errY;
  }

  private simular(e: Entrada, arena: Arena, fase: Fase, muro: number): void {
    const c = this.cuerpo!;
    // Igual que el servidor: primero se gira hacia donde apunta, luego se mueve.
    if (Math.abs(e.ax) + Math.abs(e.ay) > 0.01 && c.aturdido === 0 && c.agarradoPor < 0) c.mira = Math.atan2(e.ay, e.ax);
    moverCuerpo(arena, c, e, fase, muro);
    c.prevB = e.b;
  }
}
