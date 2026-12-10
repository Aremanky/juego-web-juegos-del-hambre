import type { Arma } from './tipos';

/** Ajustes de la prueba de acción. Son valores de partida para afinar jugando. */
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
  vueloDur: seg(0.45),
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
  muroCd: seg(0.5),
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
  punos: { alcance: 1.15, arco: 110, dano: 1, empuje: 3.5, cd: seg(0.3), aturde: 0 },
  sarten: { alcance: 1.4, arco: 120, dano: 2, empuje: 5, cd: seg(0.6), aturde: seg(0.4) },
  lanza: { alcance: 2.1, arco: 40, dano: 2, empuje: 7, cd: seg(0.6), aturde: 0 },
};

/** El tercer puñetazo seguido empuja mucho. */
export const COMBO = { ventana: seg(0.8), empuje: 9, cd: seg(0.5) };
export const ARCO = { cargaMax: seg(0.8), velMin: 14, velMax: 28, alcance: 18, flechasMax: 12, cd: seg(0.3) };
export const LANZA = { cargaLanzar: seg(0.35), vel: 20, dano: 3, empuje: 9, alcance: 16, atraviesa: 2 };
export const BOMBA = { vel: 11, mecha: seg(2), radio: 2.8, dano: 4, empuje: 15, max: 3 };
/** Ventana del contragolpe con la sartén. */
export const PARADA = seg(0.15);

/** Radio del muro de fuerza que cierra, según los ticks desde el gong. */
export function radioMuro(t: number, n: number, r: number): number {
  const ini = seg(40 + 2 * n);
  const dur = seg(100 + 6 * n);
  const fin = 5.5;
  if (t < ini) return r + 1;
  if (t < ini + dur) return r + 1 - (r + 1 - fin) * ((t - ini) / dur);
  const k = Math.min(1, (t - ini - dur) / seg(40));
  return fin - (fin - 2.2) * k;
}
