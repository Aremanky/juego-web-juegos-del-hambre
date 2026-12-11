import { describe, expect, it } from 'vitest';
import { fromNCHW, toNCHW } from './tensor';

describe('imagen a tensor y de vuelta', () => {
  it('RGBA a NCHW en [−1, 1] y de vuelta, opaco', () => {
    const rgba = new Uint8ClampedArray([255, 0, 128, 255, 0, 255, 64, 255]);
    const x = toNCHW(rgba, 2, 1);
    expect(x[0]).toBe(1);
    expect(x[1]).toBe(-1);
    const back = fromNCHW(x, 2, 1);
    expect([...back]).toEqual([255, 0, 128, 255, 0, 255, 64, 255]);
  });
});
