import { describe, expect, it } from 'vitest';
import { bestGear, spareItem, urgentAdvice, usesOf } from './advice.js';

const base = { hp: 80, maxHp: 100, energy: 60, maxEnergy: 100, water: 70, food: 70, status: [] as { key: string }[], inv: [] as { k: string; n: number }[], eq: { w: null as string | null, a: null as string | null }, water_here: null as 'potable' | 'turbia' | null, fire_here: false, combat: null as unknown };

describe('lo más urgente (0.9.3)', () => {
  it('sin nada grave, nada', () => {
    expect(urgentAdvice(base)).toBeNull();
  });
  it('sangrar va antes que la sed, y dice con qué', () => {
    const a = urgentAdvice({ ...base, water: 10, status: [{ key: 'sangrado' }], inv: [{ k: 'vendas', n: 1 }] })!;
    expect(a.text).toMatch(/Sangras/);
    expect(a.act).toEqual({ type: 'usar', item: 'vendas' });
    const b = urgentAdvice({ ...base, status: [{ key: 'sangrado' }] })!;
    expect(b.act).toBeUndefined();
    expect(b.text).toMatch(/vendas/);
  });
  it('la sed: beber lo que llevas, o aquí, o buscar agua', () => {
    expect(urgentAdvice({ ...base, water: 8, inv: [{ k: 'aguaPotable', n: 1 }] })!.act).toEqual({ type: 'usar', item: 'aguaPotable' });
    expect(urgentAdvice({ ...base, water: 8, water_here: 'potable' })!.act).toEqual({ type: 'beber' });
    expect(urgentAdvice({ ...base, water: 8 })!.text).toMatch(/orilla|río|manantial/);
  });
  it('en combate con poca vida, huir', () => {
    expect(urgentAdvice({ ...base, hp: 20, combat: {} })!.text).toMatch(/[Hh]uye/);
  });
});

describe('inventario sin papeleo (0.9.3)', () => {
  it('el mejor arma y la mejor protección que llevas, si son mejores que lo puesto', () => {
    expect(bestGear([{ k: 'cuchillo', n: 1 }, { k: 'machete', n: 1 }, { k: 'chaqueta', n: 1 }], { w: 'cuchillo', a: null })).toEqual({ weapon: 'machete', armor: 'chaqueta' });
    expect(bestGear([{ k: 'machete', n: 1 }], { w: 'machete', a: null })).toEqual({});
  });
  it('para qué sirve un material y qué sobra cuando vas lleno', () => {
    expect(usesOf('palo').length).toBeGreaterThan(0);
    expect(spareItem([{ k: 'cuchillo', n: 1 }, { k: 'machete', n: 1 }, { k: 'pedernal', n: 1 }], { w: 'machete', a: null })).toBe('cuchillo');
  });
});
