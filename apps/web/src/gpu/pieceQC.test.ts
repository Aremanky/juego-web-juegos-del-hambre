import { describe, expect, it } from 'vitest';
import { PIECE_PX } from '@ceniza/shared';
import { checkPiece, finishPiece, slotMask } from './pieceQC';

/** Imagen del modelo de prueba: fondo liso y una figura en medio. */
function canvas(size: number, bg: number[], draw: (x: number, y: number) => number[] | null): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) out.set([...(draw(x, y) ?? bg), 255], (y * size + x) * 4);
  return out;
}

describe('control de las piezas generadas (GDD §5.9, paso 5)', () => {
  it('una figura sobre fondo liso queda recortada, con pocos colores y dentro de la ranura', () => {
    const img = canvas(512, [245, 242, 235], (x, y) => (Math.hypot(x - 256, y - 256) < 120 ? (x < 256 ? [160, 30, 40] : [30, 30, 30]) : null));
    for (const slot of ['marca', 'emblema'] as const) {
      const { rgba, check } = finishPiece(img, 512, slot);
      expect(rgba.length).toBe(PIECE_PX[slot] ** 2 * 4);
      expect(check.ok, check.problems.join(', ')).toBe(true);
      expect(check.coverage).toBeGreaterThan(0.15);
      expect(check.coverage).toBeLessThan(0.3);
      expect(check.edge).toBe(0);
      expect(check.colors).toBeLessThanOrEqual(10);
      // El fondo es transparente.
      expect(rgba[3]).toBe(0);
    }
  });

  it('una imagen vacía o que llena toda la ranura no pasa', () => {
    const empty = finishPiece(canvas(512, [200, 200, 200], () => null), 512, 'marca');
    expect(empty.check.ok).toBe(false);
    expect(empty.check.problems).toContain('Ha salido casi vacía');
    // Un bloque que lo tapa todo menos un marco fino: llena la ranura entera, sin forma.
    const block = canvas(512, [240, 240, 240], (x, y) => (x > 12 && y > 12 && x < 500 && y < 500 ? [40, 90, 160] : null));
    const full = finishPiece(block, 512, 'emblema');
    expect(full.check.problems).toContain('Llena toda la ranura y no tiene forma');
  });

  it('gafas: una banda ancha y baja; tocado: la parte de arriba (0.9.2)', () => {
    const g = slotMask('gafas', 64);
    const row = (m: Float32Array, y: number) => Array.from(m.slice(y * 64, y * 64 + 64)).filter((v) => v > 0.5).length;
    expect(row(g, 32)).toBeGreaterThan(55);
    expect(row(g, 8)).toBe(0);
    const t = slotMask('tocado', 64);
    const upper = Array.from(t.slice(0, 32 * 64)).reduce((a, b) => a + b, 0);
    const lower = Array.from(t.slice(32 * 64)).reduce((a, b) => a + b, 0);
    expect(upper).toBeGreaterThan(lower);
  });

  it('la máscara de la ranura es 0 en el borde y 1 en el centro; lo que se sale se detecta', () => {
    const m = slotMask('emblema');
    const s = PIECE_PX.emblema;
    expect(m[0]).toBe(0);
    expect(m[Math.floor(s / 2) * s + Math.floor(s / 2)]).toBe(1);
    const out = new Uint8ClampedArray(s * s * 4).fill(255);
    expect(checkPiece(out, 'emblema').problems).toContain('Se sale de la ranura');
  });
});
