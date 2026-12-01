/**
 * Ayudas de la interfaz (0.9.3, auditoría de diversión): que la supervivencia y el inventario sean decisiones, no
 * papeleo. Con varios estados a la vez, una sola frase con lo más urgente y la acción que lo arregla (en lugar de
 * cinco avisos rojos); en el inventario, el mejor arma y la mejor protección que llevas, para qué sirve cada material
 * y qué te sobra cuando vas lleno. Funciones puras: las usa la web con lo que el servidor le manda de sí mismo.
 */
import { ARMORS, WEAPONS } from './items.js';
import { ITEMS, RECIPES, RECIPE_KEYS, isItemKey, type ItemKey } from './catalog.js';

type Act = { type: 'usar'; item: string } | { type: 'beber' } | { type: 'postura'; stance: 'descansar' };

export interface UrgentAdvice {
  /** Una frase: qué pasa y qué hacer. */
  text: string;
  /** Lo que se puede hacer ya con un botón (si se puede). */
  act?: Act;
}

interface SelfLike {
  hp: number;
  maxHp: number;
  energy: number;
  water: number;
  food: number;
  status: readonly { key: string }[];
  inv: readonly { k: string; n: number }[];
  water_here?: 'potable' | 'turbia' | null;
  fire_here?: boolean;
  combat?: unknown;
}

const has = (s: SelfLike, k: string) => s.inv.some((x) => x.k === k);
const first = (s: SelfLike, ks: readonly string[]) => ks.find((k) => has(s, k));
const name = (k: string) => (isItemKey(k) ? ITEMS[k].name.toLowerCase() : k);
const DRINKS = ['aguaPotable', 'cantimplora', 'aguaTurbia'] as const;
const FOODS = ['carneAsada', 'pescadoAsado', 'racion', 'galleta', 'bayas', 'raices', 'pescado', 'carneCruda'] as const;

/** Lo más urgente ahora (o nada si no hay nada grave). Por orden: lo que mata antes va primero. */
export function urgentAdvice(s: SelfLike): UrgentAdvice | null {
  const st = new Set(s.status.map((x) => x.key));
  const hp = s.hp / Math.max(1, s.maxHp);
  if (s.combat && hp < 0.3) return { text: 'Te queda muy poca vida: huye (o escapa con una bomba de humo si la llevas).' };
  if (st.has('sangrado')) {
    const k = first(s, ['vendas', 'botiquin']);
    return k ? { text: `Sangras: usa ${name(k)}.`, act: { type: 'usar', item: k } } : { text: 'Sangras y no llevas vendas: fabrícalas (tela) o busca un botiquín; descansar no lo para.' };
  }
  if (st.has('envenenado')) {
    const k = first(s, ['antidoto', 'botiquin']);
    return k ? { text: `Estás envenenado: usa ${name(k)}.`, act: { type: 'usar', item: k } } : { text: 'Estás envenenado: un antídoto o un botiquín lo curan; si no, aguanta lejos de peleas.' };
  }
  if (s.water < 15) {
    const k = first(s, DRINKS);
    if (k) return { text: `Tienes mucha sed: bebe (${name(k)}).`, act: { type: 'usar', item: k } };
    if (s.water_here) return { text: s.water_here === 'turbia' ? 'Tienes mucha sed: bebe aquí (turbia: puede sentarte mal).' : 'Tienes mucha sed: bebe aquí.', act: { type: 'beber' } };
    return { text: 'Tienes mucha sed: ve a una orilla, un río o un manantial (el azul del mapa).' };
  }
  if (st.has('quemado')) {
    const k = first(s, ['unguento', 'botiquin']);
    return k ? { text: `Te quemas: usa ${name(k)} (o métete en el agua).`, act: { type: 'usar', item: k } } : { text: 'Te quemas: métete en el agua o usa un ungüento.' };
  }
  if (st.has('frio')) return { text: s.fire_here ? 'Tienes frío: quédate junto al fuego.' : 'Tienes frío: enciende un fuego (madera y yesca) o monta un refugio; baja de la montaña de noche.' };
  if (s.food < 15) {
    const k = first(s, FOODS);
    return k ? { text: `Tienes mucha hambre: come (${name(k)}).`, act: { type: 'usar', item: k } } : { text: 'Tienes mucha hambre: busca en el bosque o en un lugar con nombre.' };
  }
  if (hp < 0.3) {
    const k = first(s, ['botiquin', 'vendas']);
    return k ? { text: `Estás muy herido: cúrate (${name(k)}).`, act: { type: 'usar', item: k } } : { text: 'Estás muy herido: escóndete y descansa antes de buscar pelea.', act: { type: 'postura', stance: 'descansar' } };
  }
  if (s.energy <= 5) return { text: 'Estás agotado: descansa un poco (mejor escondido).', act: { type: 'postura', stance: 'descansar' } };
  if (st.has('fractura')) {
    const k = first(s, ['botiquin']);
    return k ? { text: 'Tienes una fractura: el botiquín la cura.', act: { type: 'usar', item: k } } : { text: 'Tienes una fractura: vas más lento hasta que uses un botiquín.' };
  }
  return null;
}

const weaponBase = (k: string | null) => {
  const w = k && isItemKey(k) ? ITEMS[k].weapon : undefined;
  return w ? WEAPONS[w].base : WEAPONS.punos.base;
};
const armorProt = (k: string | null) => {
  const a = k && isItemKey(k) ? ITEMS[k].armor : undefined;
  return a ? ARMORS[a].protection : 0;
};

/** El arma y la protección mejores que lo que llevas puesto (las que hay), para ponértelas de un toque. */
export function bestGear(inv: readonly { k: string; n?: number }[], eq: { w: string | null; a: string | null }): { weapon?: ItemKey; armor?: ItemKey } {
  let weapon: ItemKey | undefined;
  let armor: ItemKey | undefined;
  for (const { k } of inv) {
    if (!isItemKey(k)) continue;
    if (ITEMS[k].weapon && weaponBase(k) > weaponBase(weapon ?? eq.w)) weapon = k;
    if (ITEMS[k].armor && armorProt(k) > armorProt(armor ?? eq.a)) armor = k;
  }
  return { ...(weapon ? { weapon } : {}), ...(armor ? { armor } : {}) };
}

/** Las recetas en las que entra un objeto (para decir «sirve para…»). */
export function usesOf(k: string): string[] {
  return RECIPE_KEYS.filter((r) => (RECIPES[r].inputs as Record<string, number | undefined>)[k]).map((r) => RECIPES[r].name);
}

/**
 * Lo que menos falta te hace (para tirarlo si vas lleno): un arma o una protección peor que la puesta, una herramienta
 * repetida o un material que no entra en ninguna receta. Nada de comer, beber ni curarse.
 */
export function spareItem(inv: readonly { k: string; n: number }[], eq: { w: string | null; a: string | null }): ItemKey | null {
  for (const { k, n } of inv) {
    if (!isItemKey(k) || k === eq.w || k === eq.a) continue;
    const d = ITEMS[k];
    if (d.weapon && weaponBase(k) <= weaponBase(eq.w)) return k;
    if (d.armor && armorProt(k) <= armorProt(eq.a)) return k;
    if (d.kind === 'herramienta' && n > 1) return k;
    if (d.kind === 'material' && usesOf(k).length === 0) return k;
  }
  return null;
}
