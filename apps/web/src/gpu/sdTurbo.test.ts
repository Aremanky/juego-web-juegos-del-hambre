import { describe, expect, it } from 'vitest';
import { CLIP_BOS, CLIP_EOS, clipIds, fromHalf, fromNCHW, halfArray, floatArray, randn, sigmaAt, timestepsFor, toHalf, toNCHW } from './sdTurbo';

describe('SD-Turbo sin GPU: planificador, fichas y conversiones', () => {
  it('σ y pasos como los de diffusers (Euler, scaled_linear, trailing)', () => {
    expect(sigmaAt(999)).toBeCloseTo(14.6146, 3);
    expect(sigmaAt(0)).toBeCloseTo(0.0292, 3);
    expect(timestepsFor(1)).toEqual([999]);
    expect(timestepsFor(2)).toEqual([999, 499]);
    expect(timestepsFor(4)).toEqual([999, 749, 499, 249]);
    // img2img: 2 pasos con fuerza 0,5 es un paso desde la mitad.
    expect(timestepsFor(2, 0.5)).toEqual([499]);
    expect(timestepsFor(4, 0.5)).toEqual([499, 249]);
  });

  it('el ruido con semilla es repetible y normal', () => {
    const a = randn(42, 20000);
    expect(randn(42, 10)).toEqual(a.slice(0, 10));
    expect(randn(43, 10)).not.toEqual(a.slice(0, 10));
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    const sd = Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length);
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });

  it('fichas de CLIP: inicio, texto, fin y relleno con «!» hasta 77', () => {
    const ids = clipIds([CLIP_BOS, 320, 1125, CLIP_EOS]);
    expect(ids.length).toBe(77);
    expect([...ids.slice(0, 5)]).toEqual([CLIP_BOS, 320, 1125, CLIP_EOS, 0]);
    const long = clipIds(Array.from({ length: 200 }, () => 500));
    expect(long[76]).toBe(CLIP_EOS);
    expect(long[0]).toBe(CLIP_BOS);
  });

  it('media precisión: valores exactos y viaje de ida y vuelta', () => {
    expect(toHalf(1)).toBe(0x3c00);
    expect(toHalf(-2)).toBe(0xc000);
    expect(toHalf(65504)).toBe(0x7bff);
    expect(toHalf(1e6)).toBe(0x7c00);
    expect(toHalf(0)).toBe(0);
    expect(toHalf(1e-9)).toBe(0);
    expect(Number.isNaN(fromHalf(toHalf(NaN)))).toBe(true);
    for (const v of [0.1, -3.14159, 1234.5, 6e-5, 0.00042, -0.75, 14.6146]) expect(Math.abs(fromHalf(toHalf(v)) - v) / Math.abs(v)).toBeLessThan(1e-3);
    expect([...floatArray(halfArray([0.5, -1, 2]), true)]).toEqual([0.5, -1, 2]);
  });

  it('imagen a tensor y de vuelta', () => {
    const rgba = new Uint8ClampedArray([255, 0, 128, 255, 0, 255, 64, 255]);
    const x = toNCHW(rgba, 2, 1);
    expect(x[0]).toBe(1);
    expect(x[1]).toBe(-1);
    const back = fromNCHW(x, 2, 1);
    expect([...back]).toEqual([255, 0, 128, 255, 0, 255, 64, 255]);
  });
});
