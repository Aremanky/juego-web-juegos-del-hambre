import { HZ } from './config';
import type { Causa, Estado, Evento } from './tipos';

/** Lo que cuenta como coger un arma (para «A puño limpio»): las flechas sueltas, el pan y el botiquín no. */
const ARMAS = new Set(['sarten', 'arco', 'lanza', 'bomba']);

/** Lo que pasa en un episodio y no queda en el estado del motor: de qué bajas, cofres y armas. */
export interface EstadisticasEpisodio {
  /** Bajas acreditadas por cómo cayó la víctima. */
  bajasPor: Partial<Record<Causa, number>>;
  cofres: number;
  /** Cogió alguna vez sartén, arco, lanza o bomba. */
  armas: boolean;
  /** Hizo la primera baja del episodio. */
  primeraSangre: boolean;
}

/** Va mirando los eventos de cada paso y apunta lo que necesitan el historial y los logros. */
export class Marcador {
  readonly jugadores: EstadisticasEpisodio[];
  private hayBaja = false;

  constructor(n: number) {
    this.jugadores = Array.from({ length: n }, () => ({ bajasPor: {}, cofres: 0, armas: false, primeraSangre: false }));
  }

  observar(eventos: readonly Evento[]): void {
    for (const e of eventos) {
      const j = e.a !== undefined && e.a >= 0 ? this.jugadores[e.a] : undefined;
      if (!j) continue;
      if (e.k === 'muerte') {
        const c = e.s as Causa;
        j.bajasPor[c] = (j.bajasPor[c] ?? 0) + 1;
        if (!this.hayBaja) j.primeraSangre = true;
        this.hayBaja = true;
      } else if (e.k === 'cofre') j.cofres++;
      else if (e.k === 'coger' && e.s && ARMAS.has(e.s)) j.armas = true;
    }
  }
}

export interface ResultadoJugador {
  idx: number;
  puesto: number;
  bajas: number;
  causa: Causa | null;
  /** Quién se lleva la baja (-1 si nadie). */
  asesino: number;
  sobrevivioMs: number;
  stats: EstadisticasEpisodio;
}

export interface ResultadoEpisodio {
  duracionMs: number;
  /** Índice del ganador (-1 si no queda nadie). */
  ganador: number;
  jugadores: ResultadoJugador[];
}

/** Resultado de un episodio terminado: puesto, bajas, cómo cayó y cuánto aguantó cada uno. */
export function resultadoEpisodio(est: Estado, m: Marcador): ResultadoEpisodio {
  const ms = (t: number) => Math.round((t * 1000) / HZ);
  return {
    duracionMs: ms(est.tick),
    ganador: est.ganador,
    jugadores: est.jugadores.map((j) => ({
      idx: j.idx,
      puesto: j.puesto,
      bajas: j.bajas,
      causa: j.causa,
      asesino: j.asesino,
      sobrevivioMs: ms(j.vivo ? est.tick : j.muerteT),
      stats: m.jugadores[j.idx],
    })),
  };
}
