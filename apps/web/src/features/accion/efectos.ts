/**
 * «Jugo» del cliente: temblor por trauma, parón al golpear, cámara lenta, destellos, partículas y textos.
 * Nada de esto toca la simulación: solo la cámara, el reloj de dibujo y lo que se pinta.
 */
export interface Particula {
  x: number;
  y: number;
  vx: number;
  vy: number;
  vida: number;
  max: number;
  color: string;
  tam: number;
  /** Frenado por segundo (0 = ninguno). */
  roce: number;
  forma: 'punto' | 'chispa' | 'humo' | 'estrella' | 'anillo';
}

export interface TextoFlotante {
  x: number;
  y: number;
  vida: number;
  max: number;
  texto: string;
  color: string;
  tam: number;
}

export interface OpcionesEfectos {
  /** 0 … 1: cuánto tiembla la cámara. */
  temblor: number;
  /** false: sin destellos de pantalla completa (se cambian por un tinte suave). */
  destellos: boolean;
}

const MAX_PARTICULAS = 420;

export class Efectos {
  trauma = 0;
  /** Reloj real en segundos (para el temblor). */
  t = 0;
  paronHasta = 0;
  lentaHasta = 0;
  lentaFactor = 1;
  destello = 0;
  destelloColor = '#fff';
  zoom = 1;
  zoomFoco: { x: number; y: number } | null = null;
  particulas: Particula[] = [];
  textos: TextoFlotante[] = [];
  /** Destello blanco por jugador (segundos que le quedan). */
  brillo = new Map<number, number>();
  /** Aplastar y estirar por jugador: escala x/y que vuelve a 1 con rebote. */
  estiron = new Map<number, { sx: number; sy: number; t: number }>();

  constructor(public opciones: OpcionesEfectos = { temblor: 1, destellos: true }) {}

  sacudir(cantidad: number): void {
    this.trauma = Math.min(1, this.trauma + cantidad * this.opciones.temblor);
  }

  /** Parón al golpear: se queda el más largo pendiente, así dos golpes seguidos no lo cortan antes de tiempo. */
  paron(ms: number, ahora: number): void {
    this.paronHasta = Math.max(this.paronHasta, ahora + Math.min(ms, 150));
  }

  camaraLenta(factor: number, ms: number, ahora: number, foco?: { x: number; y: number }): void {
    this.lentaFactor = factor;
    this.lentaHasta = ahora + ms;
    if (foco) this.zoomFoco = foco;
  }

  /** Velocidad del reloj de dibujo en este instante (parón y cámara lenta). */
  escalaTiempo(ahora: number): number {
    if (ahora < this.paronHasta) return 0.05;
    if (ahora < this.lentaHasta) return this.lentaFactor;
    return 1;
  }

  destellar(alfa: number, color = '#fff'): void {
    // Con los destellos quitados queda un tinte flojo; nunca más de tres por segundo (WCAG 2.3.1).
    const a = this.opciones.destellos ? alfa : Math.min(alfa, 0.12);
    if (a > this.destello) {
      this.destello = a;
      this.destelloColor = color;
    }
  }

  iluminar(idx: number, seg = 0.09): void {
    this.brillo.set(idx, seg);
  }

  estirar(idx: number, sx: number, sy: number): void {
    this.estiron.set(idx, { sx, sy, t: 0 });
  }

  escalaDe(idx: number): [number, number] {
    const e = this.estiron.get(idx);
    if (!e) return [1, 1];
    // Vuelta a 1 con rebote (easeOutBack) en 0,22 s.
    const p = Math.min(1, e.t / 0.22);
    const c1 = 1.70158;
    const k = 1 + (c1 + 1) * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
    return [e.sx + (1 - e.sx) * k, e.sy + (1 - e.sy) * k];
  }

  particula(p: Omit<Particula, 'max'>): void {
    if (this.particulas.length >= MAX_PARTICULAS) this.particulas.shift();
    this.particulas.push({ ...p, max: p.vida });
  }

  /** Ráfaga radial de partículas. `azar` permite repetirla en pruebas. */
  rafaga(x: number, y: number, n: number, opt: { color: string; vel: number; tam: number; vida: number; forma?: Particula['forma']; roce?: number }, azar: () => number = Math.random): void {
    for (let i = 0; i < n; i++) {
      const a = azar() * Math.PI * 2;
      const v = opt.vel * (0.4 + azar() * 0.8);
      this.particula({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vida: opt.vida * (0.6 + azar() * 0.6),
        color: opt.color,
        tam: opt.tam * (0.6 + azar() * 0.7),
        roce: opt.roce ?? 3,
        forma: opt.forma ?? 'punto',
      });
    }
  }

  texto(x: number, y: number, texto: string, color = '#efe7da', tam = 0.5): void {
    if (this.textos.length > 24) this.textos.shift();
    this.textos.push({ x, y, texto, color, tam, vida: 0.9, max: 0.9 });
  }

  /** `dtReal` en segundos reales; `dtJuego` ya escalado por parón y cámara lenta. */
  actualizar(dtReal: number, dtJuego: number): void {
    this.t += dtReal;
    this.trauma = Math.max(0, this.trauma - 1.25 * dtReal);
    this.destello = Math.max(0, this.destello - 3.5 * dtReal);
    for (const [k, v] of this.brillo) {
      const n = v - dtReal;
      if (n <= 0) this.brillo.delete(k);
      else this.brillo.set(k, n);
    }
    for (const [k, e] of this.estiron) {
      e.t += dtReal;
      if (e.t >= 0.22) this.estiron.delete(k);
    }
    const objetivo = this.zoomFoco ? 1.35 : 1;
    this.zoom += (objetivo - this.zoom) * Math.min(1, dtReal * 4);
    let w = 0;
    for (const p of this.particulas) {
      p.vida -= dtJuego;
      if (p.vida <= 0) continue;
      const f = Math.exp(-p.roce * dtJuego);
      p.vx *= f;
      p.vy *= f;
      p.x += p.vx * dtJuego;
      p.y += p.vy * dtJuego;
      this.particulas[w++] = p;
    }
    this.particulas.length = w;
    w = 0;
    for (const t of this.textos) {
      t.vida -= dtReal;
      if (t.vida <= 0) continue;
      t.y -= 0.9 * dtReal;
      this.textos[w++] = t;
    }
    this.textos.length = w;
  }

  /** Desplazamiento de cámara (en unidades de mundo) y giro: trauma², senos a ritmos distintos. */
  temblor(): [number, number, number] {
    const s = this.trauma * this.trauma;
    if (s <= 0) return [0, 0, 0];
    const t = this.t * 30;
    return [0.45 * s * Math.sin(t * 1.7), 0.32 * s * Math.sin(t * 2.3 + 1.3), 0.035 * s * Math.sin(t * 1.1 + 0.4)];
  }

  quitarZoom(): void {
    this.zoomFoco = null;
    this.lentaHasta = 0;
  }
}
