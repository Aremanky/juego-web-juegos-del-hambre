import type { ItemKey } from './catalog.js';
import type { TerrainKind } from './terrain.js';

/**
 * Botín (GDD §6 y §8): qué se encuentra al buscar según el terreno, al investigar un punto de interés y en
 * el alijo del Obelisco. Cada entrada es [objeto, peso relativo, unidades]. Las cifras siguen la escalera de
 * fabricación: lo básico (palos, piedras, hierbas, bayas) sale en casi cualquier sitio; cuerda, tela y comida
 * envasada, en poblados y ruinas; las armas buenas, en el Obelisco y, muy de vez en cuando, en las ruinas.
 */
export type LootEntry = readonly [ItemKey, number, number?];
export type LootTable = readonly LootEntry[];

export const TERRAIN_LOOT: Partial<Record<TerrainKind, LootTable>> = {
  pradera: [['bayas', 5, 2], ['raices', 4], ['hierbas', 5, 2], ['palo', 3], ['piedra', 2], ['plumas', 3, 2], ['yesca', 3, 2]],
  bosque: [['palo', 6, 2], ['madera', 4], ['ramaFlexible', 3], ['bayas', 4, 2], ['bayasOscuras', 3, 2], ['hierbas', 3, 2], ['plumas', 3, 2], ['yesca', 3, 2], ['resina', 3]],
  denso: [['madera', 5], ['ramaFlexible', 4], ['bayasOscuras', 4, 2], ['hierbas', 4, 2], ['palo', 3, 2], ['raices', 2], ['resina', 3], ['carneCruda', 1]],
  roca: [['piedra', 6, 2], ['pedernal', 2], ['raices', 2], ['hierbas', 1]],
  montana: [['piedra', 6, 2], ['pedernal', 3], ['plumas', 2, 2]],
  orilla: [['pescado', 5], ['aguaTurbia', 4], ['piedra', 3], ['raices', 2], ['hierbas', 2, 2]],
  rio: [['pescado', 6], ['aguaTurbia', 4], ['piedra', 3]],
  pantano: [['hierbas', 5, 2], ['raices', 4], ['aguaTurbia', 4], ['bayasOscuras', 3, 2], ['palo', 2], ['yesca', 2]],
  camino: [['piedra', 3], ['palo', 3], ['tela', 1], ['hierbas', 2], ['chatarra', 2]],
  ruinas: [['tela', 5], ['cuerda', 4], ['piedra', 3], ['vendas', 2], ['racion', 2], ['cuchillo', 1], ['pastillas', 2, 2], ['chatarra', 3], ['lona', 1], ['bengala', 1], ['humo', 1]],
  poblado: [['tela', 5], ['cuerda', 4], ['racion', 3], ['aguaPotable', 3], ['vendas', 2], ['madera', 3], ['pastillas', 2, 2], ['lona', 2], ['yesca', 2, 2]],
};

/** Probabilidad base de encontrar algo al buscar en cada terreno (la sube Instinto y Forrajeo). */
export const FIND_CHANCE: Partial<Record<TerrainKind, number>> = {
  pradera: 0.6,
  bosque: 0.75,
  denso: 0.75,
  roca: 0.55,
  montana: 0.5,
  orilla: 0.65,
  rio: 0.6,
  pantano: 0.6,
  camino: 0.35,
  ruinas: 0.7,
  poblado: 0.7,
};

export type PoiLootKind = 'ruinas' | 'poblado' | 'cueva' | 'manantial';

/** Investigar un punto de interés (14 s): botín más raro, con existencias limitadas por lugar. */
export const POI_LOOT: Record<PoiLootKind, LootTable> = {
  ruinas: [['cuchillo', 3], ['machete', 2], ['chaleco', 2], ['cuerda', 3], ['tela', 3], ['botiquin', 1], ['prismaticos', 1], ['arrojadizos', 2, 3], ['chatarra', 2, 2], ['bengala', 1], ['humo', 1]],
  poblado: [['mochila', 3], ['racion', 4, 2], ['cantimplora', 3], ['encendedor', 2], ['chaqueta', 2], ['vendas', 3, 2], ['antidoto', 2], ['galleta', 3, 2], ['lona', 2]],
  cueva: [['pedernal', 3], ['gafas', 2], ['arpon', 1], ['honda', 2], ['analgesico', 2, 2], ['estimulante', 2], ['aguaPotable', 2], ['resina', 2, 2], ['antorcha', 1]],
  manantial: [['aguaPotable', 5, 2], ['hierbas', 4, 3], ['pescado', 3], ['unguento', 2], ['antidoto', 1]],
};

/** Existencias de cada punto de interés al empezar. */
export const POI_STOCK = 5;

/** El alijo del Obelisco: lo mejor de la arena, para quien se atreva a correr al centro al empezar. */
export const OBELISK_LOOT: LootTable = [
  ['cuchillo', 5], ['lanza', 4], ['machete', 3], ['arco', 3], ['flechas', 4, 8], ['espadaCorta', 1], ['hacha', 2], ['maza', 2], ['arrojadizos', 2, 3],
  ['mochila', 4], ['chaleco', 2], ['armadura', 1], ['racion', 4, 2], ['aguaPotable', 4, 2], ['botiquin', 2], ['vendas', 3, 2], ['galleta', 3, 2], ['cantimplora', 2],
  ['encendedor', 2], ['bengala', 1], ['humo', 1],
];

/** Objetos del alijo por participante (redondeado hacia arriba). */
export const OBELISK_PER_ACTOR = 1.6;

/** Elige una entrada por peso. `next` devuelve [0, 1). */
export function rollLoot(next: () => number, table: LootTable): { k: ItemKey; n: number } {
  let total = 0;
  for (const [, w] of table) total += w;
  let r = next() * total;
  for (const [k, w, n] of table) {
    r -= w;
    if (r < 0) return { k, n: n ?? 1 };
  }
  const [k, , n] = table[table.length - 1];
  return { k, n: n ?? 1 };
}
