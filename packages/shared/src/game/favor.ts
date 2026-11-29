import type { ItemKey } from './catalog.js';

/**
 * Audiencia, mecenas y objetivos secretos (GDD §5.7 y §11). El favor es la moneda de cada participante: lo da
 * el espectáculo (primera sangre, eliminaciones, huidas por los pelos, traiciones…), lo multiplican el Carisma
 * y algunos rasgos, y se gasta en envíos de mecenas, que llegan en dron a los 20 s.
 */
export const FAVOR = {
  primeraSangre: 25,
  eliminacion: 20,
  /** Extra si la víctima tenía más eliminaciones. */
  eliminacionLider: 10,
  /** Huir con éxito con menos del 30 % de salud. */
  huida: 12,
  traicion: 30,
  alianza: 5,
  objetivo: 40,
  region: 3,
  /** Sobrevivir dentro de un evento dañino. */
  evento: 8,
  mision: 15,
  desafio: 10,
  rescate: 8,
  bestia: 4,
} as const;

/** Catálogo de mecenas: [objeto, favor, unidades]. */
export const SPONSOR_CATALOG: readonly (readonly [ItemKey, number, number?])[] = [
  ['aguaPotable', 12],
  ['racion', 15],
  ['vendas', 18],
  ['flechas', 20, 5],
  ['antidoto', 25],
  ['estimulante', 25],
  ['cuchillo', 30],
  ['mapaSector', 35],
  ['gafas', 40],
  ['botiquin', 45],
  ['chaleco', 50],
  ['arco', 55],
];

export const SPONSOR_MS = 20_000;

/** Precio para alguien: el Carisma abarata un 3 % por punto sobre 5; Showman, un 20 %. El mercado negro, a mitad. */
export function sponsorCost(base: number, carisma = 5, showman = false, market = false): number {
  const k = (1 - 0.03 * (carisma - 5)) * (showman ? 0.8 : 1) * (market ? 0.5 : 1);
  return Math.max(1, Math.round(base * k));
}

export function sponsorEntry(k: string): (typeof SPONSOR_CATALOG)[number] | undefined {
  return SPONSOR_CATALOG.find(([key]) => key === k);
}

// ------------------------------------------------------------------ objetivos secretos
export const OBJECTIVE_KEYS = ['pacifista', 'alianzaLejana', 'traidor', 'matagigantes', 'explorador', 'armero', 'mecenas', 'sanador', 'trampero', 'superviviente', 'finalista'] as const;
export type ObjectiveKey = (typeof OBJECTIVE_KEYS)[number];

export const OBJECTIVE_INFO: Record<ObjectiveKey, { text: string; goal?: number }> = {
  pacifista: { text: 'Sobrevive 10 min seguidos sin combatir', goal: 10 },
  alianzaLejana: { text: 'Alíate con alguien de otro distrito y mantenlo 8 min', goal: 8 },
  traidor: { text: 'Traiciona a un aliado' },
  matagigantes: { text: 'Elimina a alguien con más eliminaciones que tú' },
  explorador: { text: 'Explora 4 regiones', goal: 4 },
  armero: { text: 'Fabrica un arma' },
  mecenas: { text: 'Recoge un envío de mecenas' },
  sanador: { text: 'Dale medicina a un aliado' },
  trampero: { text: 'Que una trampa tuya hiera a alguien' },
  superviviente: { text: 'Sobrevive dentro de un evento de los Arquitectos' },
  finalista: { text: 'Llega entre los 5 últimos' },
};

export interface ObjectiveDTO {
  key: ObjectiveKey;
  text: string;
  /** «2/4», «6 min de 10»… si tiene progreso. */
  progress?: string;
  done: boolean;
}

/** Premio pequeño al cumplir el objetivo (además del favor). */
export const OBJECTIVE_PRIZES: readonly (readonly [ItemKey, number, number?])[] = [
  ['vendas', 3, 2],
  ['racion', 3],
  ['estimulante', 2],
  ['aguaPotable', 3],
  ['botiquin', 1],
  ['flechas', 1, 5],
];

/** Misión individual de un evento de los Arquitectos: llegar a un punto antes de que acabe. */
export interface MissionDTO {
  x: number;
  y: number;
  until: number;
  done: boolean;
}
