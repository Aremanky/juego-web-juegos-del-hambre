/** Conversiones de imagen a tensor para el modelo del retrato pintado (funciones puras, con prueba). */

/** RGBA a NCHW en [−1, 1]. */
export function toNCHW(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const out = new Float32Array(3 * w * h);
  const plane = w * h;
  for (let i = 0; i < plane; i++) {
    out[i] = rgba[i * 4] / 127.5 - 1;
    out[plane + i] = rgba[i * 4 + 1] / 127.5 - 1;
    out[2 * plane + i] = rgba[i * 4 + 2] / 127.5 - 1;
  }
  return out;
}

/** NCHW en [−1, 1] a RGBA opaco. */
export function fromNCHW(x: ArrayLike<number>, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const plane = w * h;
  for (let i = 0; i < plane; i++) {
    out[i * 4] = (x[i] + 1) * 127.5;
    out[i * 4 + 1] = (x[plane + i] + 1) * 127.5;
    out[i * 4 + 2] = (x[2 * plane + i] + 1) * 127.5;
    out[i * 4 + 3] = 255;
  }
  return out;
}
