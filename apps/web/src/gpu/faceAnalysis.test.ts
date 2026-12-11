import { describe, expect, it } from 'vitest';
import { EYE_COLORS, HAIR_COLORS, skinOf } from '@ceniza/shared';
import { LABEL, facePoints, labelMapFromMasks, lookFromParsing, type LabelMap, type RGBAImage } from './faceAnalysis';

const S = 128;
const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

interface Face {
  w?: number;
  h?: number;
  skin?: number;
  hair?: number;
  long?: boolean;
  fringe?: boolean;
  glasses?: boolean;
  beard?: boolean;
  eye?: number;
  /** Separación de los ojos (fracción del semiancho de la cara). */
  sep?: number;
}

/** Cara sintética: etiquetas y colores dibujados con elipses, como los daría el modelo. */
function face(o: Face = {}): { map: LabelMap; img: RGBAImage } {
  const labels = new Uint8Array(S * S);
  const data = new Uint8ClampedArray(S * S * 4);
  const cx = 64;
  const cy = 66;
  const fw = o.w ?? 30;
  const fh = o.h ?? 40;
  const paint = (x: number, y: number, lab: number, col: number[]) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    labels[y * S + x] = lab;
    data.set([...col, 255], (y * S + x) * 4);
  };
  const ell = (ex: number, ey: number, rx: number, ry: number, lab: number, col: number[]) => {
    for (let y = Math.floor(ey - ry); y <= ey + ry; y++) for (let x = Math.floor(ex - rx); x <= ex + rx; x++) if (((x - ex) / rx) ** 2 + ((y - ey) / ry) ** 2 <= 1) paint(x, y, lab, col);
  };
  for (let i = 0; i < S * S; i++) data.set([40, 70, 120, 255], i * 4);
  const skin = rgb(skinOf(o.skin ?? 0.4)[0]);
  const hair = rgb(HAIR_COLORS[o.hair ?? 1][0]);
  // Pelo: casco por detrás de la cara y, si es largo, cayendo por los lados hasta bien por debajo de la barbilla.
  ell(cx, cy - fh * 0.35, fw * 1.15, fh * 0.75, LABEL.hair, hair);
  if (o.long) for (let y = cy; y < cy + fh * 1.5; y++) for (let x = cx - fw - 8; x <= cx + fw + 8; x++) if (Math.abs(x - cx) > fw * 0.85) paint(x, y, LABEL.hair, hair);
  ell(cx, cy, fw, fh, LABEL.skin, skin);
  ell(cx, cy + fh + 8, fw * 0.5, 10, LABEL.neck, skin);
  if (o.fringe) for (let y = Math.floor(cy - fh * 0.85); y < cy - fh * 0.38; y++) for (let x = cx - fw + 4; x <= cx + fw - 4; x++) if (labels[y * S + x] === LABEL.skin) paint(x, y, LABEL.hair, hair);
  const eyeY = cy - fh * 0.15;
  const iris = rgb(EYE_COLORS[o.eye ?? 4]);
  for (const ex of [cx - fw * (o.sep ?? 0.42), cx + fw * (o.sep ?? 0.42)]) {
    ell(ex, eyeY, fw * 0.18, fh * 0.07, LABEL.l_eye, iris);
    ell(ex, eyeY - fh * 0.2, fw * 0.22, fh * 0.035, LABEL.l_brow, hair);
    if (o.glasses) for (let y = Math.floor(eyeY - fh * 0.14); y <= eyeY + fh * 0.14; y++) for (let x = Math.floor(ex - fw * 0.3); x <= ex + fw * 0.3; x++) if (Math.abs(y - eyeY) > fh * 0.1 || Math.abs(x - ex) > fw * 0.26) paint(x, y, LABEL.eye_g, [20, 20, 20]);
  }
  // El modelo distingue izquierdo y derecho: el segundo ojo y la segunda ceja, como derechos.
  for (let i = 0; i < S * S; i++) {
    const x = i % S;
    if (x > cx && labels[i] === LABEL.l_eye) labels[i] = LABEL.r_eye;
    if (x > cx && labels[i] === LABEL.l_brow) labels[i] = LABEL.r_brow;
  }
  ell(cx, cy + fh * 0.12, fw * 0.12, fh * 0.16, LABEL.nose, skin.map((v) => v - 15));
  ell(cx, cy + fh * 0.45, fw * 0.32, fh * 0.035, LABEL.u_lip, [150, 70, 70]);
  ell(cx, cy + fh * 0.52, fw * 0.3, fh * 0.04, LABEL.l_lip, [160, 80, 80]);
  if (o.beard) for (let y = Math.floor(cy + fh * 0.6); y <= cy + fh; y++) for (let x = cx - fw; x <= cx + fw; x++) if (labels[y * S + x] === LABEL.skin) paint(x, y, LABEL.skin, hair);
  return { map: { width: S, height: S, labels }, img: { width: S, height: S, data } };
}

describe('puntos de la cara y rasgos con el modelo de partes (GDD §5.9)', () => {
  it('los puntos caen donde están las partes', () => {
    const { map } = face();
    const p = facePoints(map);
    expect(p.eyeL!.x).toBeLessThan(0.5);
    expect(p.eyeR!.x).toBeGreaterThan(0.5);
    expect(Math.abs(p.eyeL!.y - p.eyeR!.y)).toBeLessThan(0.01);
    expect(p.browTop!).toBeLessThan(p.eyeL!.y);
    expect(p.noseTip!.y).toBeGreaterThan(p.eyeL!.y);
    expect(p.mouthL!.y).toBeGreaterThan(p.noseTip!.y);
    expect(p.mouthL!.x).toBeLessThan(p.mouthR!.x);
    expect(p.chin!.y).toBeGreaterThan(p.mouthL!.y);
    expect(p.contour.length).toBeGreaterThan(8);
    for (const r of p.contour) expect(r.l).toBeLessThanOrEqual(r.r);
  });

  it('cara alargada, redonda u ovalada según sus proporciones', () => {
    expect(lookFromParsing(face({ w: 24, h: 42 }).map, face({ w: 24, h: 42 }).img)!.look.face).toBe('alargada');
    const round = face({ w: 36, h: 38 });
    expect(lookFromParsing(round.map, round.img)!.look.face).toBe('redonda');
  });

  it('piel continua, color de ojos y de pelo', () => {
    const f = face({ skin: 0.63, eye: 4, hair: 8 });
    const r = lookFromParsing(f.map, f.img)!;
    expect(Math.abs(r.look.skinTone! - 0.63)).toBeLessThanOrEqual(0.03);
    expect(r.look.eyeColor).toBe(4);
    expect(r.look.hairColor).toBe(8);
  });

  it('melena larga o pelo corto, y flequillo', () => {
    const long = face({ long: true });
    const rl = lookFromParsing(long.map, long.img)!.look;
    expect(rl.hairStyle).toBe('melena');
    const short = face({ fringe: true });
    const rs = lookFromParsing(short.map, short.img)!.look;
    expect(rs.hairStyle).toBe('corto');
    expect(rl.hairLen!).toBeGreaterThan(rs.hairLen!);
    expect(rs.fringe).toBe('recto');
    expect(rl.fringe).toBe('ninguno');
  });

  it('gafas y barba se ven; sin ellas, nada', () => {
    const plain = face();
    const p = lookFromParsing(plain.map, plain.img)!.look;
    expect(p.glasses).toBe('ninguna');
    expect(p.beard).toBe('ninguna');
    const both = face({ glasses: true, beard: true });
    const b = lookFromParsing(both.map, both.img)!;
    expect(b.look.glasses).not.toBe('ninguna');
    expect(['corta', 'larga']).toContain(b.look.beard);
    expect(b.check).toContain('la forma de las gafas');
  });

  it('rasgos continuos para el 3D: dentro de −1..1 y siguiendo la foto (ojos más separados, cara más ancha)', () => {
    const r = (o: Face) => {
      const f = face(o);
      return lookFromParsing(f.map, f.img)!.look.rasgos!;
    };
    const media = r({});
    for (const v of Object.values(media)) expect(Math.abs(v!)).toBeLessThanOrEqual(1);
    expect(r({ sep: 0.5 }).ojosSep!).toBeGreaterThan(r({ sep: 0.34 }).ojosSep!);
    expect(r({ w: 36, h: 40 }).caraAncho!).toBeGreaterThan(r({ w: 24, h: 40 }).caraAncho!);
    expect(r({ w: 24, h: 44 }).caraLargo!).toBeGreaterThan(r({ w: 30, h: 36 }).caraLargo!);
  });

  it('sin cara no inventa nada, y las máscaras de transformers.js se juntan en un mapa', () => {
    expect(lookFromParsing({ width: 8, height: 8, labels: new Uint8Array(64) }, { width: 8, height: 8, data: new Uint8ClampedArray(256) })).toBeNull();
    const mask = (on: number[]) => ({ width: 2, height: 2, data: [0, 1, 2, 3].map((i) => (on.includes(i) ? 255 : 0)) });
    const m = labelMapFromMasks([
      { label: 'background', mask: mask([3]) },
      { label: 'skin', mask: mask([0, 1]) },
      { label: 'hair', mask: mask([2]) },
      { label: 'desconocida', mask: mask([3]) },
    ])!;
    expect([...m.labels]).toEqual([LABEL.skin, LABEL.skin, LABEL.hair, LABEL.background]);
  });
});
