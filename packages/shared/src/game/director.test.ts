import { describe, expect, it } from 'vitest';
import { ZONE, zoneCircleAt } from './director.js';

describe('zona segura (geometría compartida)', () => {
  it('quieta antes de cerrar, interpolada mientras cierra y la nueva después', () => {
    const z = { from: { x: 10, y: 10, r: 20 }, to: { x: 14, y: 6, r: 10 }, closeAt: 1000, doneAt: 3000 };
    expect(zoneCircleAt(z, 500)).toEqual(z.from);
    expect(zoneCircleAt(z, 2000)).toEqual({ x: 12, y: 8, r: 15 });
    expect(zoneCircleAt(z, 4000)).toEqual(z.to);
  });
  it('el daño fuera nunca pasa del tope del 35 % por minuto', () => {
    for (const d of ZONE.damagePerMin) expect(d).toBeLessThanOrEqual(0.35);
    expect(ZONE.radii.every((r, i) => i === 0 || r < ZONE.radii[i - 1])).toBe(true);
  });
});
