import { describe, expect, it } from 'vitest';
import { HAIR_COLORS, SKIN_TONES, skinOf } from '@ceniza/shared';
import { nearestSkinTone, lookFromPixels, type PixelImage } from './photoLook';

const rgb = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Retrato de prueba: fondo, pelo (arriba y, si es largo, a los lados), cara ovalada y barba opcional. */
function portrait(o: { back: string; skin: string; hair: string | null; long: boolean; beard: boolean }): PixelImage {
  const W = 100;
  const data = new Uint8ClampedArray(W * W * 4);
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const fx = (x - 50) / 26;
      const fy = (y - 55) / 36;
      const inFace = fx * fx + fy * fy <= 1;
      const inHairTop = o.hair && y < 30 && Math.abs(x - 50) < 32 && y > 3;
      const inHairSide = o.hair && o.long && y >= 25 && y < 88 && (x < 26 || x > 74) && x > 6 && x < 94;
      const inBeard = o.beard && inFace && y > 74;
      const c = inBeard ? o.hair ?? '#3b2a1e' : inFace ? o.skin : inHairTop || inHairSide ? o.hair! : o.back;
      const [r, g, b] = rgb(c);
      data.set([r, g, b, 255], (y * W + x) * 4);
    }
  return { width: W, height: W, data };
}

describe('personaje desde una foto (sin GPU)', () => {
  it('piel morena, melena castaña oscura y barba', () => {
    const r = lookFromPixels(portrait({ back: '#3060a0', skin: SKIN_TONES[3][0], hair: HAIR_COLORS[1][0], long: true, beard: true }));
    expect(r.look).toMatchObject({ skin: 3, hairColor: 1, hairStyle: 'melena', beard: 'corta' });
    expect(r.notes).toContain('Barba');
  });

  it('piel clara, pelo corto rubio y sin barba', () => {
    const r = lookFromPixels(portrait({ back: '#d8d4cc', skin: SKIN_TONES[0][0], hair: HAIR_COLORS[4][0], long: false, beard: false }));
    expect(r.look).toMatchObject({ skin: 0, hairColor: 4, hairStyle: 'corto', beard: 'ninguna' });
  });

  it('sin pelo arriba: rapado', () => {
    const r = lookFromPixels(portrait({ back: '#2b2b2b', skin: SKIN_TONES[6][0], hair: null, long: false, beard: false }));
    expect(r.look.hairStyle).toBe('rapado');
    expect(r.look.skin).toBe(6);
  });

  it('el tono de piel sale continuo: entre dos del muestrario, el de en medio', () => {
    const mid = skinOf(0.37)[0];
    const r = lookFromPixels(portrait({ back: '#3060a0', skin: mid, hair: HAIR_COLORS[1][0], long: false, beard: false }));
    expect(Math.abs(r.look.skinTone! - 0.37)).toBeLessThanOrEqual(0.03);
    expect(nearestSkinTone([0xf4, 0xdc, 0xc4])).toBe(0);
    expect(nearestSkinTone([0x5a, 0x38, 0x24])).toBe(1);
  });
});
