/** Sonidos sintetizados con ZzFX (MIT): ningún archivo de audio, todo son parámetros propios. */
const SONIDOS = {
  gong: [1.4, 0, 110, 0.01, 0.5, 2.2, 0, 1, 0, 0, 0, 0, 0, 0, 7, 0, 0.12, 0.5, 0.5],
  swing: [0.35, 0.1, 180, 0.01, 0.02, 0.08, 3, 1, -20, 0, 0, 0, 0, 2],
  punetazo: [1.1, 0.05, 170, 0, 0.02, 0.12, 4, 1.6, -6, 0, 0, 0, 0, 1.2, 0, 0.1, 0, 0.7, 0.04],
  sarten: [1, 0.03, 620, 0, 0.02, 0.35, 1, 2.2, 0, 0, 0, 0, 0, 0.4, 13, 0, 0, 0.6, 0.08],
  flechazo: [0.8, 0.05, 120, 0, 0.01, 0.08, 4, 2, -10, 0, 0, 0, 0, 1],
  lanzada: [0.9, 0.05, 140, 0, 0.02, 0.14, 4, 1.8, -12, 0, 0, 0, 0, 1.4],
  arco: [0.6, 0.05, 420, 0.01, 0.03, 0.12, 2, 1.5, -30],
  zas: [0.5, 0.1, 300, 0.02, 0.05, 0.15, 3, 1, -15, 0, 0, 0, 0, 2],
  explosion: [2, 0.1, 60, 0.01, 0.2, 0.7, 4, 0.5, -2, 0, 0, 0, 0, 1.5, 0, 0.6, 0.1, 0.4, 0.2],
  apagada: [0.6, 0.2, 900, 0.02, 0.1, 0.25, 4, 0, -10, 0, 0, 0, 0, 4],
  chapuzon: [0.8, 0.2, 800, 0.01, 0.05, 0.3, 4, 0, -20, 0, 0, 0, 0, 3, 0, 0, 0.05, 0.5],
  cofre: [0.7, 0.02, 330, 0.01, 0.06, 0.2, 1, 1.2, 0, 0, 220, 0.05],
  coger: [0.6, 0.01, 880, 0, 0.04, 0.12, 1, 1.8, 0, 0, 440, 0.04],
  comer: [0.5, 0.1, 200, 0, 0.04, 0.1, 4, 1, 0, 0, 0, 0, 0.05, 2],
  muerte: [1.2, 0.05, 300, 0.01, 0.1, 0.6, 2, 1, -8, 0, -120, 0.1, 0, 0.5],
  parada: [1, 0, 1320, 0, 0.05, 0.4, 0, 1, 0, 0, 660, 0.03],
  bloqueo: [0.8, 0.03, 420, 0, 0.02, 0.18, 1, 2, 0, 0, 0, 0, 0, 0.3, 9, 0, 0, 0.6, 0.05],
  muro: [0.8, 0.1, 90, 0, 0.06, 0.25, 3, 2, 40, 0, 0, 0, 0.02, 0, 25],
  rodar: [0.35, 0.1, 240, 0.01, 0.03, 0.12, 3, 1, -10, 0, 0, 0, 0, 2.5],
  agarrar: [0.6, 0.05, 160, 0, 0.03, 0.08, 4, 1, 6],
  plaf: [1, 0.1, 90, 0, 0.03, 0.15, 4, 2, -4, 0, 0, 0, 0, 2],
  fin: [1, 0, 523, 0.02, 0.2, 0.4, 1, 1, 0, 0, 262, 0.12, 0.12],
  tic: [0.4, 0, 660, 0, 0.01, 0.05, 1],
} satisfies Record<string, number[]>;

export type ClaveSonido = keyof typeof SONIDOS;

type ModZzfx = typeof import('zzfx');

export class Sonido {
  volumen = 0.7;
  activo = true;
  private z: ModZzfx | null = null;
  private cargando: Promise<void> | null = null;
  private muestras = new Map<ClaveSonido, number[]>();
  private ultimo = new Map<ClaveSonido, number>();

  /** ZzFX crea su AudioContext al importarse: se carga con el primer gesto del jugador. */
  desbloquear(): void {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return;
    this.cargando ??= import('zzfx')
      .then((m) => {
        this.z = m;
        m.ZZFX.volume = 0.3;
      })
      .catch(() => {
        this.z = null;
      });
    void this.cargando.then(() => this.z?.ZZFX.audioContext.resume?.());
  }

  /** `pan` de -1 (izquierda) a 1 (derecha); `tono` cambia la velocidad (y la altura). */
  tocar(c: ClaveSonido, vol = 1, pan = 0, tono = 1): void {
    if (!this.activo || !this.z || vol <= 0.02) return;
    const ahora = performance.now();
    if ((this.ultimo.get(c) ?? 0) > ahora - 35) return;
    this.ultimo.set(c, ahora);
    let m = this.muestras.get(c);
    if (!m) {
      m = this.z.ZZFX.buildSamples(...SONIDOS[c]);
      this.muestras.set(c, m);
    }
    try {
      this.z.ZZFX.playSamples([m], Math.min(1.5, vol) * this.volumen, tono, Math.max(-1, Math.min(1, pan)));
    } catch {
      // Sin audio (pestaña en segundo plano, contexto cerrado): no pasa nada.
    }
  }
}
