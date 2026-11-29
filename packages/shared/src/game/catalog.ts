import type { ArmorKey, WeaponKey } from './items.js';
import type { TimedStatus } from './survival.js';

/**
 * Objetos, inventario y recetas (GDD §8). Datos puros que comparten el motor (que valida y aplica) y el cliente
 * (que pinta el inventario y avisa de lo que falta antes de pedirlo). Cada arma y cada protección de
 * `items.ts` tiene aquí su objeto con la misma clave.
 */
export type ItemKind = 'comida' | 'agua' | 'material' | 'herramienta' | 'arma' | 'municion' | 'proteccion' | 'medicina' | 'especial';

export interface ItemDef {
  key: string;
  name: string;
  kind: ItemKind;
  /** Kilos por unidad. */
  kg: number;
  /** Unidades por hueco. */
  stack: number;
  /** Al comer o beber: lo que suma a cada medidor. */
  food?: number;
  water?: number;
  energy?: number;
  hp?: number;
  /** Probabilidad de enfermar o de envenenarse al tomarlo (antes de la resistencia). */
  sick?: number;
  poison?: number;
  cures?: readonly TimedStatus[];
  /** Arma o protección que se equipa con este objeto. */
  weapon?: WeaponKey;
  armor?: ArmorKey;
  /** Munición que gasta el arma en cada disparo (la honda, piedras; el arco, flechas). */
  ammo?: string;
  /** Usos por unidad (cantimplora). */
  uses?: number;
  /** Cuenta como botiquín en el combate (acción Curarse). */
  medkit?: boolean;
  desc: string;
}

const ITEM_DATA = {
  // ---- comida
  bayas: { key: 'bayas', name: 'Bayas', kind: 'comida', kg: 0.1, stack: 10, food: 9, water: 3, desc: 'Un puñado de bayas dulces.' },
  bayasOscuras: { key: 'bayasOscuras', name: 'Bayas oscuras', kind: 'comida', kg: 0.1, stack: 10, food: 7, poison: 0.6, desc: 'Casi seguro que son venenosas. Sirven para hacer veneno.' },
  raices: { key: 'raices', name: 'Raíces', kind: 'comida', kg: 0.2, stack: 6, food: 13, desc: 'Amargas, pero llenan.' },
  pescado: { key: 'pescado', name: 'Pescado crudo', kind: 'comida', kg: 0.5, stack: 4, food: 18, sick: 0.25, desc: 'Mejor asado: crudo puede sentarte mal.' },
  pescadoAsado: { key: 'pescadoAsado', name: 'Pescado asado', kind: 'comida', kg: 0.4, stack: 4, food: 32, desc: 'Caliente y seguro.' },
  racion: { key: 'racion', name: 'Ración', kind: 'comida', kg: 0.5, stack: 4, food: 40, desc: 'Comida envasada de los Arquitectos.' },
  galleta: { key: 'galleta', name: 'Galleta energética', kind: 'comida', kg: 0.2, stack: 6, food: 16, energy: 30, desc: 'Llena poco, pero devuelve las fuerzas.' },
  carneCruda: { key: 'carneCruda', name: 'Carne cruda', kind: 'comida', kg: 0.6, stack: 4, food: 20, sick: 0.3, desc: 'De una bestia de los Arquitectos. Mejor asada al fuego.' },
  carneAsada: { key: 'carneAsada', name: 'Carne asada', kind: 'comida', kg: 0.5, stack: 4, food: 38, desc: 'Huele a gloria.' },
  // ---- agua
  aguaTurbia: { key: 'aguaTurbia', name: 'Agua turbia', kind: 'agua', kg: 1, stack: 3, water: 30, sick: 0.35, desc: 'Sin hervir ni potabilizar puede enfermarte.' },
  aguaPotable: { key: 'aguaPotable', name: 'Agua potable', kind: 'agua', kg: 1, stack: 3, water: 35, desc: 'Limpia y segura.' },
  cantimplora: { key: 'cantimplora', name: 'Cantimplora', kind: 'agua', kg: 1.2, stack: 1, water: 30, uses: 3, desc: 'Agua potable para tres tragos.' },
  // ---- materiales
  palo: { key: 'palo', name: 'Palo', kind: 'material', kg: 0.5, stack: 6, desc: 'Para lanzas y flechas.' },
  ramaFlexible: { key: 'ramaFlexible', name: 'Rama flexible', kind: 'material', kg: 0.4, stack: 4, desc: 'Para un arco.' },
  piedra: { key: 'piedra', name: 'Piedra', kind: 'material', kg: 0.5, stack: 8, desc: 'Puntas, mazas… y munición de honda.' },
  pedernal: { key: 'pedernal', name: 'Pedernal', kind: 'herramienta', kg: 0.2, stack: 1, desc: 'Saca chispas para encender un fuego (no se gasta).' },
  cuerda: { key: 'cuerda', name: 'Cuerda', kind: 'material', kg: 0.3, stack: 5, desc: 'Ata casi cualquier cosa.' },
  tela: { key: 'tela', name: 'Tela', kind: 'material', kg: 0.2, stack: 6, desc: 'Vendas, hondas.' },
  plumas: { key: 'plumas', name: 'Plumas', kind: 'material', kg: 0.05, stack: 10, desc: 'Para emplumar flechas.' },
  hierbas: { key: 'hierbas', name: 'Hierbas', kind: 'material', kg: 0.1, stack: 10, desc: 'Ungüento y fibras para trenzar cuerda.' },
  madera: { key: 'madera', name: 'Madera', kind: 'material', kg: 1.5, stack: 4, desc: 'Leña y mangos.' },
  pastillas: { key: 'pastillas', name: 'Pastillas potabilizadoras', kind: 'material', kg: 0.05, stack: 10, desc: 'Vuelven potable el agua turbia.' },
  yesca: { key: 'yesca', name: 'Yesca', kind: 'material', kg: 0.05, stack: 10, desc: 'Hierba seca y corteza: prende el fuego.' },
  resina: { key: 'resina', name: 'Resina', kind: 'material', kg: 0.1, stack: 6, desc: 'Pega y arde: antorchas y explosivos.' },
  lona: { key: 'lona', name: 'Lona', kind: 'material', kg: 1.5, stack: 2, desc: 'Para montar un refugio.' },
  chatarra: { key: 'chatarra', name: 'Chatarra', kind: 'material', kg: 0.6, stack: 6, desc: 'Metal viejo: pinchos y explosivos.' },
  // ---- herramientas
  encendedor: { key: 'encendedor', name: 'Encendedor', kind: 'herramienta', kg: 0.1, stack: 1, desc: 'Enciende un fuego al instante (no se gasta).' },
  mochila: { key: 'mochila', name: 'Mochila', kind: 'herramienta', kg: 1, stack: 1, desc: '+4 huecos en el inventario.' },
  prismaticos: { key: 'prismaticos', name: 'Prismáticos', kind: 'herramienta', kg: 0.6, stack: 1, desc: '+20 % de visión de día.' },
  gafas: { key: 'gafas', name: 'Gafas nocturnas', kind: 'herramienta', kg: 0.4, stack: 1, desc: 'De noche ves casi como de día.' },
  antorcha: { key: 'antorcha', name: 'Antorcha', kind: 'herramienta', kg: 0.6, stack: 1, uses: 300, desc: 'Encendida: ves de noche, das calor y espantas a las bestias… y todos te ven.' },
  mapaSector: { key: 'mapaSector', name: 'Mapa del sector', kind: 'herramienta', kg: 0.1, stack: 1, desc: 'Al usarlo descubres todas las regiones de la arena.' },
  // ---- armas y munición
  cuchillo: { key: 'cuchillo', name: 'Cuchillo', kind: 'arma', kg: 0.4, stack: 1, weapon: 'cuchillo', desc: 'Rápido; hace sangrar.' },
  honda: { key: 'honda', name: 'Honda', kind: 'arma', kg: 0.2, stack: 1, weapon: 'honda', ammo: 'piedra', desc: 'A distancia. Dispara piedras.' },
  arrojadizos: { key: 'arrojadizos', name: 'Cuchillos arrojadizos', kind: 'arma', kg: 0.3, stack: 3, weapon: 'arrojadizos', ammo: 'arrojadizos', desc: 'A distancia: cada lanzamiento gasta uno.' },
  lanza: { key: 'lanza', name: 'Lanza', kind: 'arma', kg: 2, stack: 1, weapon: 'lanza', desc: 'Alcance: golpea primero a quien se acerca.' },
  machete: { key: 'machete', name: 'Machete', kind: 'arma', kg: 1.2, stack: 1, weapon: 'machete', desc: 'Filo pesado y fiable.' },
  maza: { key: 'maza', name: 'Maza', kind: 'arma', kg: 2.5, stack: 1, weapon: 'maza', desc: 'Lenta; puede aturdir.' },
  arco: { key: 'arco', name: 'Arco', kind: 'arma', kg: 1, stack: 1, weapon: 'arco', ammo: 'flechas', desc: 'A distancia. Necesita flechas.' },
  arpon: { key: 'arpon', name: 'Arpón', kind: 'arma', kg: 2.5, stack: 1, weapon: 'arpon', desc: 'Alcance y punta de metal.' },
  espadaCorta: { key: 'espadaCorta', name: 'Espada corta', kind: 'arma', kg: 1.5, stack: 1, weapon: 'espadaCorta', desc: 'Rara. Rápida y letal.' },
  hacha: { key: 'hacha', name: 'Hacha', kind: 'arma', kg: 3, stack: 1, weapon: 'hacha', desc: 'Lenta y brutal (Potencia 5).' },
  flechas: { key: 'flechas', name: 'Flechas', kind: 'municion', kg: 0.05, stack: 20, desc: 'Munición del arco.' },
  // ---- protección
  chaqueta: { key: 'chaqueta', name: 'Chaqueta acolchada', kind: 'proteccion', kg: 2, stack: 1, armor: 'chaqueta', desc: '−10 % de daño.' },
  chaleco: { key: 'chaleco', name: 'Chaleco de cuero', kind: 'proteccion', kg: 3, stack: 1, armor: 'chaleco', desc: '−18 % de daño.' },
  escudo: { key: 'escudo', name: 'Escudo improvisado', kind: 'proteccion', kg: 3, stack: 1, armor: 'escudo', desc: 'Defender bloquea el 70 % del daño.' },
  armadura: { key: 'armadura', name: 'Armadura ligera', kind: 'proteccion', kg: 6, stack: 1, armor: 'armadura', desc: 'Rara. −25 % de daño, −5 % de velocidad.' },
  // ---- medicina
  vendas: { key: 'vendas', name: 'Vendas', kind: 'medicina', kg: 0.1, stack: 5, hp: 8, cures: ['sangrado'], medkit: true, desc: 'Cortan la hemorragia.' },
  unguento: { key: 'unguento', name: 'Ungüento', kind: 'medicina', kg: 0.2, stack: 3, hp: 20, cures: ['quemado'], desc: 'Cura heridas y quemaduras.' },
  antidoto: { key: 'antidoto', name: 'Antídoto', kind: 'medicina', kg: 0.1, stack: 3, cures: ['envenenado'], desc: 'Contra el veneno.' },
  analgesico: { key: 'analgesico', name: 'Analgésico', kind: 'medicina', kg: 0.05, stack: 5, hp: 12, desc: 'Calma el dolor.' },
  estimulante: { key: 'estimulante', name: 'Estimulante', kind: 'medicina', kg: 0.1, stack: 3, energy: 45, desc: 'Energía al momento.' },
  botiquin: { key: 'botiquin', name: 'Botiquín', kind: 'medicina', kg: 1, stack: 2, hp: 35, cures: ['sangrado', 'envenenado', 'enfermo', 'fractura', 'quemado'], medkit: true, desc: 'Lo cura casi todo, fracturas incluidas.' },
  // ---- especiales
  veneno: { key: 'veneno', name: 'Veneno', kind: 'especial', kg: 0.2, stack: 3, desc: 'Unta el arma: tus tres golpes siguientes envenenan.' },
  trampaLazo: { key: 'trampaLazo', name: 'Trampa de lazo', kind: 'especial', kg: 0.5, stack: 3, desc: 'Atrapa unos segundos a quien la pise. Solo la ves tú y tu alianza.' },
  trampaPinchos: { key: 'trampaPinchos', name: 'Trampa de pinchos', kind: 'especial', kg: 1.2, stack: 2, desc: 'Hiere, hace sangrar y puede romper un hueso.' },
  refugio: { key: 'refugio', name: 'Refugio plegado', kind: 'especial', kg: 3, stack: 1, desc: 'Móntalo: resguarda del frío y la lluvia, se descansa mejor y se esconde uno dentro.' },
  bengala: { key: 'bengala', name: 'Bengala', kind: 'especial', kg: 0.3, stack: 3, desc: 'Lánzala a 14 casillas: ilumina la zona 30 s y deja ver a todos los que estén dentro.' },
  humo: { key: 'humo', name: 'Bomba de humo', kind: 'especial', kg: 0.4, stack: 3, desc: 'Una nube que tapa la vista 25 s. En pleno combate, te deja escapar.' },
  explosivo: { key: 'explosivo', name: 'Explosivo improvisado', kind: 'especial', kg: 1, stack: 2, desc: 'Lánzalo a 6 casillas: estalla a los 2 s y hiere a todos alrededor.' },
} as const satisfies Record<string, ItemDef>;

export type ItemKey = keyof typeof ITEM_DATA;
export const ITEMS: Readonly<Record<ItemKey, ItemDef>> = ITEM_DATA;
export const ITEM_KEYS = Object.keys(ITEMS) as ItemKey[];

export function isItemKey(k: string): k is ItemKey {
  return Object.prototype.hasOwnProperty.call(ITEMS, k);
}

export function itemDef(k: ItemKey): ItemDef {
  return ITEMS[k];
}

// ------------------------------------------------------------------ inventario
/** Un hueco del inventario: clave, unidades y usos que le quedan (cantimplora). */
export interface Stack {
  k: ItemKey;
  n: number;
  u?: number;
}

export const BASE_SLOTS = 8;
export const PACK_SLOTS = 4;
/** Por encima de la carga máxima se va más lento; no se puede pasar del 150 %. */
export const MAX_OVERLOAD = 1.5;

export function slotsOf(inv: readonly Stack[]): number {
  return BASE_SLOTS + (inv.some((s) => s.k === 'mochila') ? PACK_SLOTS : 0);
}

export function weightOf(inv: readonly Stack[]): number {
  let kg = 0;
  for (const s of inv) kg += ITEMS[s.k].kg * s.n;
  return Math.round(kg * 100) / 100;
}

export function countOf(inv: readonly Stack[], k: ItemKey): number {
  let n = 0;
  for (const s of inv) if (s.k === k) n += s.n;
  return n;
}

/** Cuántas unidades de `k` caben (huecos libres, pilas a medias y el límite del 150 % del peso). */
export function roomFor(inv: readonly Stack[], k: ItemKey, maxKg: number): number {
  const def = ITEMS[k];
  let byStack = 0;
  for (const s of inv) if (s.k === k && !def.uses) byStack += def.stack - s.n;
  // La mochila no ocupa hueco en sí misma: amplía el inventario al entrar.
  const extraSlots = k === 'mochila' && !inv.some((s) => s.k === 'mochila') ? PACK_SLOTS : 0;
  byStack += Math.max(0, slotsOf(inv) + extraSlots - inv.length) * def.stack;
  const byWeight = def.kg > 0 ? Math.floor((maxKg * MAX_OVERLOAD - weightOf(inv)) / def.kg + 1e-9) : Infinity;
  return Math.max(0, Math.min(byStack, byWeight));
}

/** Mete hasta `n` unidades; devuelve cuántas han entrado. Modifica `inv`. */
export function addItem(inv: Stack[], k: ItemKey, n: number, maxKg: number, uses?: number): number {
  const def = ITEMS[k];
  let left = Math.min(n, roomFor(inv, k, maxKg));
  const added = left;
  if (!def.uses) {
    for (const s of inv) {
      if (left <= 0) break;
      if (s.k !== k || s.n >= def.stack) continue;
      const put = Math.min(left, def.stack - s.n);
      s.n += put;
      left -= put;
    }
  }
  while (left > 0) {
    const put = Math.min(left, def.stack);
    inv.push(def.uses ? { k, n: put, u: uses ?? def.uses } : { k, n: put });
    left -= put;
  }
  return added;
}

/** Quita `n` unidades (de las últimas pilas primero). false si no hay tantas; entonces no toca nada. */
export function removeItem(inv: Stack[], k: ItemKey, n: number): boolean {
  if (countOf(inv, k) < n) return false;
  let left = n;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
    const s = inv[i];
    if (s.k !== k) continue;
    const take = Math.min(left, s.n);
    s.n -= take;
    left -= take;
    if (s.n <= 0) inv.splice(i, 1);
  }
  return true;
}

// ------------------------------------------------------------------ recetas
export interface RecipeDef {
  key: string;
  name: string;
  inputs: Partial<Record<ItemKey, number>>;
  out: ItemKey;
  n: number;
  /** Segundos antes de la habilidad (Ingenio y ventajas). */
  secs: number;
  /** Basta con tener una de estas herramientas (no se gastan). */
  tool?: readonly ItemKey[];
  /** Ingenio mínimo. */
  ingenio?: number;
  /** Hace falta un fuego encendido al lado (cocinar y hervir, GDD §8). */
  station?: 'fuego';
}

/** Con qué se enciende un fuego (no se gasta). */
export const FIRE_TOOLS: readonly ItemKey[] = ['encendedor', 'pedernal'];

const RECIPE_DATA = {
  lanza: { key: 'lanza', name: 'Lanza', inputs: { palo: 1, piedra: 1, cuerda: 1 }, out: 'lanza', n: 1, secs: 12 },
  arco: { key: 'arco', name: 'Arco', inputs: { ramaFlexible: 1, cuerda: 1 }, out: 'arco', n: 1, secs: 18, ingenio: 4 },
  flechas: { key: 'flechas', name: 'Flechas ×5', inputs: { palo: 2, plumas: 1, piedra: 1 }, out: 'flechas', n: 5, secs: 10 },
  honda: { key: 'honda', name: 'Honda', inputs: { cuerda: 1, tela: 1 }, out: 'honda', n: 1, secs: 8 },
  hacha: { key: 'hacha', name: 'Hacha de piedra', inputs: { madera: 1, piedra: 2, cuerda: 1 }, out: 'hacha', n: 1, secs: 16, ingenio: 3 },
  maza: { key: 'maza', name: 'Maza', inputs: { madera: 1, piedra: 2 }, out: 'maza', n: 1, secs: 12 },
  escudo: { key: 'escudo', name: 'Escudo improvisado', inputs: { madera: 2, cuerda: 1 }, out: 'escudo', n: 1, secs: 14 },
  cuerda: { key: 'cuerda', name: 'Cuerda trenzada', inputs: { hierbas: 3 }, out: 'cuerda', n: 1, secs: 10 },
  vendas: { key: 'vendas', name: 'Vendas ×2', inputs: { tela: 1 }, out: 'vendas', n: 2, secs: 6 },
  unguento: { key: 'unguento', name: 'Ungüento', inputs: { hierbas: 2, aguaPotable: 1 }, out: 'unguento', n: 1, secs: 10 },
  veneno: { key: 'veneno', name: 'Veneno', inputs: { bayasOscuras: 2 }, out: 'veneno', n: 1, secs: 8, ingenio: 3 },
  asar: { key: 'asar', name: 'Asar pescado', inputs: { pescado: 1, madera: 1 }, out: 'pescadoAsado', n: 1, secs: 12, station: 'fuego' },
  asarCarne: { key: 'asarCarne', name: 'Asar carne', inputs: { carneCruda: 1, madera: 1 }, out: 'carneAsada', n: 1, secs: 12, station: 'fuego' },
  hervir: { key: 'hervir', name: 'Hervir agua', inputs: { aguaTurbia: 1, madera: 1 }, out: 'aguaPotable', n: 1, secs: 10, station: 'fuego' },
  potabilizar: { key: 'potabilizar', name: 'Potabilizar agua', inputs: { aguaTurbia: 1, pastillas: 1 }, out: 'aguaPotable', n: 1, secs: 2 },
  antorcha: { key: 'antorcha', name: 'Antorcha', inputs: { palo: 1, tela: 1, resina: 1 }, out: 'antorcha', n: 1, secs: 8 },
  trampaLazo: { key: 'trampaLazo', name: 'Trampa de lazo', inputs: { cuerda: 2, palo: 1 }, out: 'trampaLazo', n: 1, secs: 10 },
  trampaPinchos: { key: 'trampaPinchos', name: 'Trampa de pinchos', inputs: { madera: 1, palo: 2, chatarra: 1 }, out: 'trampaPinchos', n: 1, secs: 14, ingenio: 5 },
  refugio: { key: 'refugio', name: 'Refugio', inputs: { lona: 1, palo: 3, cuerda: 1 }, out: 'refugio', n: 1, secs: 16 },
  explosivo: { key: 'explosivo', name: 'Explosivo improvisado', inputs: { chatarra: 2, resina: 1, yesca: 2, cuerda: 1 }, out: 'explosivo', n: 1, secs: 20, ingenio: 8 },
} as const satisfies Record<string, RecipeDef & { out: ItemKey }>;

export type RecipeKey = keyof typeof RECIPE_DATA;
export const RECIPES: Readonly<Record<RecipeKey, RecipeDef>> = RECIPE_DATA;
export const RECIPE_KEYS = Object.keys(RECIPES) as RecipeKey[];

export function isRecipeKey(k: string): k is RecipeKey {
  return Object.prototype.hasOwnProperty.call(RECIPES, k);
}

/**
 * Por qué no se puede fabricar ahora (null si se puede): Ingenio, herramienta, materiales y sitio para el
 * resultado contando lo que liberan los materiales (fabricar es atómico: o todo o nada).
 */
export function recipeProblem(r: RecipeDef, inv: readonly Stack[], ingenio: number, maxKg: number, nearFire = false): string | null {
  if (r.ingenio && ingenio < r.ingenio) return `Necesitas Ingenio ${r.ingenio}`;
  if (r.station === 'fuego' && !nearFire) return 'Necesitas un fuego encendido al lado';
  if (r.tool && !r.tool.some((t) => countOf(inv, t) > 0)) return `Necesitas ${r.tool.map((t) => ITEMS[t].name.toLowerCase()).join(' o ')}`;
  const missing = Object.entries(r.inputs)
    .filter(([k, n]) => countOf(inv, k as ItemKey) < (n ?? 0))
    .map(([k, n]) => `${ITEMS[k as ItemKey].name.toLowerCase()}${(n ?? 0) > 1 ? ` ×${n}` : ''}`);
  if (missing.length) return `Te falta: ${missing.join(', ')}`;
  const after = inv.map((s) => ({ ...s }));
  for (const [k, n] of Object.entries(r.inputs)) removeItem(after, k as ItemKey, n ?? 0);
  if (roomFor(after, r.out, maxKg) < r.n) return 'No te cabe en el inventario';
  return null;
}
