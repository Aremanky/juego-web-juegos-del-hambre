import { B } from '@ceniza/accion';

/** Lo que se manda al servidor en cada muestra (sin el número de secuencia). */
export interface Muestra {
  mx: number;
  my: number;
  ax: number;
  ay: number;
  b: number;
}

export interface ContextoControles {
  /** Posición del tributo propio en la pantalla (píxeles CSS), para apuntar con el ratón. */
  jugadorEnPantalla(): { x: number; y: number } | null;
  /** Opcional (3D): dirección de la mira desde un punto de la pantalla; null si no se puede. */
  apuntar?(x: number, y: number): [number, number] | null;
  /** Hueco de arma activo (0 o 1), para que 1 y 2 elijan hueco. */
  activa(): number;
  /** Dirección hacia el rival más cercano (apuntado automático en el móvil). */
  autoApuntar(): [number, number] | null;
}

const MOVER: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

const BOTON: Record<string, number> = {
  Space: B.RODAR,
  ShiftLeft: B.RODAR,
  ShiftRight: B.RODAR,
  KeyE: B.ACCION,
  KeyF: B.ACCION,
  KeyQ: B.OBJETO,
  KeyR: B.BOMBA,
  KeyG: B.BOMBA,
  KeyC: B.BLOQUEAR,
  KeyX: B.CAMBIAR,
  Tab: B.CAMBIAR,
};

const esCampoDeTexto = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

/**
 * Teclado, ratón y controles táctiles en una sola muestra cada 33 ms.
 * Las pulsaciones se «enganchan» hasta la siguiente muestra: un toque más corto que una muestra no se pierde.
 */
export class Controles {
  modo: 'teclado' | 'tactil' = 'teclado';
  joyX = 0;
  joyY = 0;
  apuntarTactil: { x: number; y: number } | null = null;
  private teclas = new Set<string>();
  private retenidos = 0;
  private enganchados = 0;
  private raton: { x: number; y: number } | null = null;
  private mira: [number, number] = [1, 0];

  constructor(
    private readonly el: HTMLElement,
    private readonly ctx: ContextoControles,
  ) {}

  conectar(): () => void {
    const abajo = (e: KeyboardEvent) => {
      if (esCampoDeTexto(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const mov = MOVER[e.code];
      const bit = BOTON[e.code];
      if (e.code === 'Digit1' || e.code === 'Digit2') {
        if (this.ctx.activa() !== (e.code === 'Digit1' ? 0 : 1)) this.enganchados |= B.CAMBIAR;
        e.preventDefault();
        return;
      }
      if (!mov && !bit) return;
      e.preventDefault();
      this.modo = 'teclado';
      if (!this.teclas.has(e.code) && bit) this.enganchados |= bit;
      this.teclas.add(e.code);
    };
    const arriba = (e: KeyboardEvent) => this.teclas.delete(e.code);
    const fuera = () => {
      this.teclas.clear();
      this.retenidos = 0;
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = this.el.getBoundingClientRect();
      this.raton = { x: e.clientX - r.left, y: e.clientY - r.top };
      this.modo = 'teclado';
    };
    const pulsa = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mover(e);
      const bit = e.button === 0 ? B.ATACAR : e.button === 2 ? B.BLOQUEAR : e.button === 1 ? B.CAMBIAR : 0;
      if (!bit) return;
      e.preventDefault();
      this.pulsar(bit);
    };
    const suelta = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (e.button === 0) this.soltar(B.ATACAR);
      else if (e.button === 2) this.soltar(B.BLOQUEAR);
      else if (e.button === 1) this.soltar(B.CAMBIAR);
    };
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) > 4) this.enganchados |= B.CAMBIAR;
    };
    const menu = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', abajo);
    window.addEventListener('keyup', arriba);
    window.addEventListener('blur', fuera);
    this.el.addEventListener('pointermove', mover);
    this.el.addEventListener('pointerdown', pulsa);
    window.addEventListener('pointerup', suelta);
    this.el.addEventListener('wheel', rueda, { passive: false });
    this.el.addEventListener('contextmenu', menu);
    return () => {
      window.removeEventListener('keydown', abajo);
      window.removeEventListener('keyup', arriba);
      window.removeEventListener('blur', fuera);
      this.el.removeEventListener('pointermove', mover);
      this.el.removeEventListener('pointerdown', pulsa);
      window.removeEventListener('pointerup', suelta);
      this.el.removeEventListener('wheel', rueda);
      this.el.removeEventListener('contextmenu', menu);
    };
  }

  /** Botón mantenido (ratón o táctil). */
  pulsar(bit: number): void {
    this.retenidos |= bit;
    this.enganchados |= bit;
  }

  soltar(bit: number): void {
    this.retenidos &= ~bit;
  }

  /** Pulsación suelta (cambiar de arma, etc.). */
  pulso(bit: number): void {
    this.enganchados |= bit;
  }

  /** Suelta todo (al cambiar de episodio o perder el foco). */
  limpiar(): void {
    this.teclas.clear();
    this.retenidos = 0;
    this.enganchados = 0;
    this.joyX = 0;
    this.joyY = 0;
    this.apuntarTactil = null;
  }

  muestra(): Muestra {
    let mx = 0;
    let my = 0;
    for (const k of this.teclas) {
      const d = MOVER[k];
      if (d) {
        mx += d[0];
        my += d[1];
      }
    }
    if (mx === 0 && my === 0) {
      mx = this.joyX;
      my = this.joyY;
    }
    const l = Math.hypot(mx, my);
    if (l > 1) {
      mx /= l;
      my /= l;
    }

    let a: [number, number] | null = null;
    if (this.apuntarTactil) {
      const d = Math.hypot(this.apuntarTactil.x, this.apuntarTactil.y);
      if (d > 0.15) a = [this.apuntarTactil.x / d, this.apuntarTactil.y / d];
    } else if (this.modo === 'teclado' && this.raton) {
      const a3 = this.ctx.apuntar?.(this.raton.x, this.raton.y) ?? null;
      const p = a3 ? null : this.ctx.jugadorEnPantalla();
      if (a3) a = a3;
      else if (p) {
        const dx = this.raton.x - p.x;
        const dy = this.raton.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 6) a = [dx / d, dy / d];
      }
    } else if (this.modo === 'tactil') {
      a = this.ctx.autoApuntar();
    }
    // Sin ratón ni objetivo se mira hacia donde se camina.
    if (!a && l > 0.25) a = [mx / Math.max(l, 1e-6), my / Math.max(l, 1e-6)];
    if (a) this.mira = a;

    let b = this.retenidos | this.enganchados;
    for (const k of this.teclas) b |= BOTON[k] ?? 0;
    this.enganchados = 0;
    return { mx: r3(mx), my: r3(my), ax: r3(this.mira[0]), ay: r3(this.mira[1]), b };
  }
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;
