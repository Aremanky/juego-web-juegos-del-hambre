import type { Arma } from './tipos';

/**
 * Ajustes del juego de acción. Afinados el 11/12/2026 con miles de episodios de bots
 * (`packages/accion/scripts/ajustar.ts`, informe en `docs/ajuste-fase1.md`).
 */
export const HZ = 30;
export const DT = 1 / HZ;
/** Segundos a ticks. */
export const seg = (s: number): number => Math.round(s * HZ);

/** Radio del cuerpo de un tributo. */
export const RADIO = 0.45;
/** Velocidad andando, en casillas por segundo. */
export const VEL = 5;
/** Vida máxima en medios corazones. */
export const VIDA = 8;

export const AJ = {
  plataformas: seg(10),
  radioPlataforma: 0.85,
  velPlataforma: 0.12,
  nadar: 0.6,
  cargando: 0.6,
  bloqueando: 0.5,
  llevando: 0.75,
  aceleracion: 0.34,
  rodarDur: seg(0.35),
  rodarInmune: seg(0.2),
  rodarCd: seg(1.5),
  rodarVel: 12,
  vueloMin: 6,
  vueloDur: seg(0.55),
  /** Velocidad mínima contra una pared para quedarse pegado como una calcomanía. */
  calcomania: 7,
  pegado: seg(0.5),
  clavado: seg(1),
  agarreAlcance: 1.15,
  agarreMax: seg(3),
  escape: 7,
  lanzarVel: 14,
  lanzarVuelo: seg(0.5),
  abrir: seg(0.5),
  botiquin: seg(2),
  muroEmpuje: 9,
  /** Cuánto más empuja cada golpe por cada medio corazón perdido (como en Smash). */
  empujePorVida: 0.5,
  muroCd: seg(0.8),
  creditoBaja: seg(5),
  recoger: 0.8,
  alcanceUsar: 1.3,
};

export interface DefGolpe {
  alcance: number;
  /** Ángulo total del golpe, en grados. */
  arco: number;
  dano: number;
  empuje: number;
  cd: number;
  aturde: number;
}

export const ARMAS: Record<Exclude<Arma, 'arco'>, DefGolpe> = {
  punos: { alcance: 1.15, arco: 110, dano: 1, empuje: 4.2, cd: seg(0.43), aturde: 0 },
  sarten: { alcance: 1.4, arco: 120, dano: 2, empuje: 6, cd: seg(0.73), aturde: seg(0.3) },
  lanza: { alcance: 2.1, arco: 40, dano: 2, empuje: 8.5, cd: seg(0.73), aturde: 0 },
};

/** El tercer puñetazo seguido empuja mucho. */
export const COMBO = { ventana: seg(0.8), empuje: 11, cd: seg(0.6) };
export const ARCO = { cargaMax: seg(1), velMin: 14, velMax: 28, alcance: 18, flechasMax: 6, cd: seg(0.6), danoMin: 1, danoMax: 3 };
export const LANZA = { cargaLanzar: seg(0.35), vel: 20, dano: 3, empuje: 10.5, alcance: 16, atraviesa: 2 };
export const BOMBA = { vel: 11, mecha: seg(2), radio: 2.8, dano: 4, empuje: 15, max: 3 };
/** Ventana del contragolpe con la sartén. */
export const PARADA = seg(0.15);

/**
 * Tamaño de la arena: radio = base + porJugador · n (n de 1 a 24). El lago mide `lago`·radio (mínimo 3,2) y el
 * abismo es una zanja de radio `abismo` (o `abismoProp`·radio si es mayor) que empieza a `abismoInicio`·radio del centro.
 * La corriente del lago suma hasta `corriente` casillas por segundo junto a la cascada.
 */
export const ARENA = { base: 25, porJugador: 2.3, lago: 0.27, abismo: 3, abismoProp: 0.075, abismoInicio: 0.2, corriente: 3.4 };

/**
 * Muro de fuerza (segundos): espera tras el gong, se cierra durante `cierre` hasta el radio `fin` y luego aprieta
 * en `apreton` segundos hasta `finFinal`. Los «porJugador» alargan la espera y el cierre con más tributos.
 */
export const MURO = { espera: 45, esperaPorJugador: 2, cierre: 110, cierrePorJugador: 6, fin: 5.5, finFinal: 2.2, apreton: 40 };

/** Radio del muro de fuerza que cierra, según los ticks desde el gong. */
/**
 * Radio del muro de fuego `t` pasos después del gong. `ritmo` estira o encoge la espera y el cierre (opción de la sala:
 * rápido, normal o lento); con `Infinity` no hay muro.
 */
export function radioMuro(t: number, n: number, r: number, ritmo = 1): number {
  if (!Number.isFinite(ritmo)) return r + 1;
  const ini = seg((MURO.espera + MURO.esperaPorJugador * n) * ritmo);
  const dur = seg((MURO.cierre + MURO.cierrePorJugador * n) * ritmo);
  const fin = MURO.fin;
  if (t < ini) return r + 1;
  if (t < ini + dur) return r + 1 - (r + 1 - fin) * ((t - ini) / dur);
  const k = Math.min(1, (t - ini - dur) / seg(MURO.apreton));
  return fin - (fin - MURO.finFinal) * k;
}
