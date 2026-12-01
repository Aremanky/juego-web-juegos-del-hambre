import { Rng } from '../util/rng.js';
import type { PieceSlotGen } from './pieces.js';
import type { BeardStyle, BrowStyle, EarStyle, EyeShape, FaceShape, Fringe, GlassesStyle, HairPart, HatStyle, JewelStyle, MarkKind, MoustacheStyle, MouthStyle, NoseStyle, OutfitStyle, Streaks } from './appearance.js';

/**
 * Retratos procedurales para bots y participantes sin foto: camafeos de perfil.
 *
 * Dirección de arte (ver GDD §1): un relieve tallado en hueso sobre una concha del
 * color del jugador, como los camafeos con los que la Ciudadela registra a los
 * participantes. Todos miran a la derecha y la luz llega de arriba a la derecha.
 * La identidad la lleva la silueta (peinado, nariz, mentón, cuello), que es lo
 * único que sobrevive a 30–40 px; ojo, oreja y pliegues son detalle para tamaños
 * grandes. Determinista por semilla. Se usa como data URI para aislar los ids.
 */

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]: [number, number, number]): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
export function darken(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex([r * (1 - amt), g * (1 - amt), b * (1 - amt)]);
}
export function lighten(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex([r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt]);
}
function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

const SOOT = '#17130f';
/** Tonos del relieve: piel, ropa y tres tallas de pelo. */
const HAIR_TONES = [
  ['#bcaa89', '#998769'],
  ['#a3906f', '#7f6e52'],
  ['#cbbd9e', '#ab9b7c'],
] as const;
const LINE = '#8f7f66';


export const CAMEO_HAIR_STYLES = ['corto', 'melena', 'mono', 'trenza', 'rizos', 'cresta', 'rapado', 'capucha', 'coleta'] as const;
export type HairStyle = (typeof CAMEO_HAIR_STYLES)[number];

const f = (n: number) => (Math.round(n * 10) / 10).toString();

interface Face {
  nose: 0 | 1 | 2 | 3;
  chin: 0 | 1 | 2;
  fullLips: boolean;
  strongBrow: boolean;
  thickNeck: boolean;
}

/** Silueta de cabeza y cuello, mirando a la derecha. */
function headPath(p: Face): string {
  const browX = 88.4 + (p.strongBrow ? 1.6 : 0);
  const chinX = p.chin === 1 ? 90.2 : p.chin === 2 ? 86.2 : 88.6;
  const lip = p.fullLips ? 1.3 : 0;
  const nk = p.thickNeck ? 3.2 : 0;
  const noses = [
    // recta
    'C 90 57, 94 60.5, 97 63.6 C 97.6 64.4, 96.8 65.9, 95.2 66.1 C 93.4 66.4, 91 66.5, 89.6 67.2',
    // aguileña
    'C 89.5 55, 92.5 55.8, 93.6 58.2 C 94.6 60.3, 96.6 62.6, 96.6 64.6 C 96.6 66, 94.6 66.4, 92.8 66.5 C 91.3 66.6, 90.3 66.8, 89.6 67.2',
    // respingona
    'C 88.5 57, 90 60, 92.6 61.6 C 94.4 62.6, 95 63.8, 94 64.8 C 92.8 66, 90.8 66.2, 89.6 66.8',
    // larga
    'C 90.5 57.5, 95 61.5, 98.8 65.2 C 99.4 66, 98.4 67.4, 96.6 67.4 C 94.4 67.5, 91.6 67.4, 89.9 67.8',
  ];
  return [
    `M ${f(43 - nk)} 116`,
    `C ${f(43 - nk)} 102, 44 93, 45.5 86`,
    'C 38 78, 33 66, 33 52',
    'C 33 32, 46 19, 61 19',
    'C 74 19, 83 25, 86 36',
    `C 87.5 41, ${f(browX)} 45, ${f(browX)} 49`,
    `C ${f(browX)} 51, 87.5 52, 87.5 53.5`,
    noses[p.nose],
    `C 90.4 68.6, ${f(90.6 + lip)} 70, ${f(90.6 + lip)} 71`,
    `C ${f(90.6 + lip)} 72.4, 88.4 73, 87.6 73.4`,
    `C 88.8 74, ${f(89.8 + lip * 0.8)} 75, ${f(89.6 + lip * 0.8)} 76.4`,
    'C 89.4 77.8, 87 78.4, 86.6 79.2',
    `C ${f(chinX - 0.6)} 80.5, ${f(chinX)} 82, ${f(chinX)} 84`,
    `C ${f(chinX)} 87, 86.5 89.2, 83.5 89.6`,
    'C 80 90, 76 89.5, 73 89',
    `C 72.4 92, ${f(72.6 + nk * 0.3)} 96, ${f(74 + nk)} 104`,
    `L ${f(75 + nk)} 116 Z`,
  ].join(' ');
}

/** Coleta con otro largo (0.9.1): lo que cuelga por debajo de la nuca se estira o se encoge. */
function tail(k: number): string {
  const y = (v: number) => f(40 + (v - 40) * k);
  return `M 39 28 C 25 28, 16 42, 18 ${y(60)} C 19 ${y(70)}, 22.5 ${y(77)}, 20.5 ${y(86)} C 29 ${y(80)}, 31.5 ${y(68)}, 32.5 ${y(57)} C 33.5 ${y(47)}, 37 39, 43 34 Z`;
}

/** Flequillo de perfil (0.9.1): cae sobre la frente, más o menos. */
const FRINGE_PATH: Record<Exclude<Fringe, 'ninguno'>, string> = {
  recto: 'M 64 22 C 74 21, 83 25.5, 87.6 33 L 88.8 43.6 C 84.2 42.6, 79 42, 74 41.4 C 71.6 35.4, 68.4 28, 64 22 Z',
  lado: 'M 61 20 C 74 18.6, 85.4 25, 89.8 36 C 90.4 40.4, 89.4 44.4, 87.8 47 C 84.8 43.4, 80 39.6, 74.4 37.6 C 70.8 32, 66.2 25.8, 61 20 Z',
  largo: 'M 61 20 C 75 18.6, 86.4 26, 90.4 38 C 91 45, 89.4 52, 86.2 56.6 C 84.2 50.6, 80 45.4, 74 41.6 C 70 34.6, 66 27, 61 20 Z',
};
/** Raya de perfil (0.9.1): en medio, por arriba; a un lado, más abajo. */
const PART_PATH: Record<Exclude<HairPart, 'ninguna'>, string> = {
  centro: 'M 43 19 C 53 14, 67 13.4, 78.6 18.8',
  lado: 'M 45.6 25 C 55.6 19.6, 68 19.4, 80.4 24.8',
};

/** Peinados: [relleno, mechones, ¿oreja visible?]. Se dibujan sobre cabeza y ropa. */
function hairShape(style: HairStyle, r: Rng, len = 0.5): { fill: string; strands: string; ear: boolean; hood?: string } {
  // Contorno base del pelo corto, compartido por varios peinados.
  const cap =
    'M 84.5 33 C 82 21, 68 14, 55 15 C 41 16, 30 27, 30 44 C 30 57, 34 67, 41 76 L 47.5 75 ' +
    'C 47.5 68, 50.5 62, 55 58 C 57.5 54.5, 62 51.5, 66.5 52 L 68.5 58.5 L 71.5 57.5 C 71.5 48, 76 38.5, 84.5 33 Z';
  const capStrands = 'M 80 30 C 70 23, 56 22, 44 28 M 76 36 C 66 31, 54 32, 42 40 M 40 52 C 41 60, 43 66, 46 71';
  switch (style) {
    case 'corto':
      return { fill: cap, strands: capStrands, ear: true };
    case 'melena':
      return {
        fill:
          'M 86 33 C 84 19, 70 12, 56 13 C 40 14, 28 26, 28 44 C 27 60, 30 78, 26 96 C 25 101, 27 106, 31 107 ' +
          'C 36 108, 41 106, 45 108 C 49 109, 52 106, 51 101 C 49 90, 50 78, 54 68 C 57 61, 62 56, 68 56 ' +
          'L 71.5 61 L 73 58.5 C 73 48, 77 39, 86 33 Z',
        strands: 'M 80 28 C 68 20, 52 21, 40 32 M 74 34 C 64 30, 54 33, 47 41 M 38 44 C 36 62, 37 80, 34 100 M 46 52 C 44 66, 44 82, 44 102',
        ear: false,
      };
    case 'mono': {
      const bx = 32 + r.int(-2, 2);
      const by = 37 + r.int(-3, 3);
      return {
        fill:
          'M 84.5 33 C 82 22, 69 15.5, 56 16 C 43 16.5, 32 26, 31.5 42 C 31 56, 35 66, 41.5 75 L 47.5 74.5 ' +
          'C 47.5 68, 50.5 62, 55 58 C 57.5 54.5, 62 51.5, 66.5 52 L 68.5 58.5 L 71.5 57.5 C 71.5 48, 76 38.5, 84.5 33 Z ' +
          `M ${bx + 12.5} ${by} a 12.5 12 0 1 1 -25 0 a 12.5 12 0 1 1 25 0 Z`,
        strands: `M 80 30 C 66 22, 50 24, 38 34 M 74 38 C 62 33, 50 36, 40 46 M ${bx - 7} ${by - 3} C ${bx - 2} ${by - 9}, ${bx + 6} ${by - 7}, ${bx + 8} ${by}`,
        ear: true,
      };
    }
    case 'trenza': {
      // 0.9.1: el largo cambia los eslabones de la trenza (cinco con el largo de siempre).
      const n = Math.max(2, Math.round(2 + 6 * len));
      const links = Array.from({ length: n }, (_, i) => i)
        .map((i) => {
          const cx = 42 - i * 2.3;
          const cy = 81 + i * 9.2;
          return `M ${f(cx + 5.6)} ${f(cy)} a 5.6 6.2 0 1 1 -11.2 0 a 5.6 6.2 0 1 1 11.2 0 Z`;
        })
        .join(' ');
      return {
        fill: `${cap} ${links}`,
        strands: n === 5 ? `${capStrands} M 38 84 L 46 80 M 36 93 L 44 89 M 33.5 102 L 41.5 98 M 31 111 L 39 107` : `${capStrands} ${Array.from({ length: n - 1 }, (_, i) => `M ${f(38 - i * 2.35)} ${f(84 + i * 9)} L ${f(46 - i * 2.35)} ${f(80 + i * 9)}`).join(' ')}`,
        ear: true,
      };
    }
    case 'rizos': {
      const anchors: [number, number][] = [
        [86, 32], [85, 22], [79, 13], [70, 7], [59, 4.5], [48, 5], [38, 9], [29, 16], [23, 25], [20, 36], [20, 47], [23, 58], [28, 67], [35, 74], [41, 77],
      ];
      let d = `M ${anchors[0][0]} ${anchors[0][1]}`;
      for (let i = 1; i < anchors.length; i++) {
        const [ax, ay] = anchors[i - 1];
        const [bx, by] = anchors[i];
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const len = Math.hypot(mx - 52, my - 40) || 1;
        d += ` Q ${f(mx + ((mx - 52) / len) * 4.2)} ${f(my + ((my - 40) / len) * 4.2)} ${bx} ${by}`;
      }
      d += ' L 47.5 75 C 47.5 68, 50.5 62, 55 58 C 57.5 54.5, 62 51.5, 66.5 52 L 68.5 58.5 L 71.5 57.5 C 71.5 48, 76 38.5, 86 32 Z';
      const marks: [number, number][] = [[72, 16], [60, 11], [47, 12], [36, 19], [28, 30], [26, 43], [29, 55], [35, 64], [44, 22], [54, 20], [64, 22], [38, 34], [36, 47], [44, 30]];
      return {
        fill: d,
        strands: marks.map(([x, y]) => `M ${f(x - 3)} ${f(y + 1.5)} C ${f(x - 2)} ${f(y - 2.2)}, ${f(x + 2.2)} ${f(y - 2.2)}, ${f(x + 3)} ${f(y + 1)}`).join(' '),
        ear: true,
      };
    }
    case 'cresta':
      return {
        fill:
          'M 85 33 C 90 24, 86 13, 75 9.5 C 62 6, 46 10, 37 22 C 32 29, 31 37, 32.5 45 L 40 47 ' +
          'C 41 40, 47 34.5, 55 33 C 63 31.5, 73 32, 85 33 Z',
        strands: 'M 83 27 C 76 16, 62 12, 48 17 M 79 31 C 70 23, 58 21, 45 27 M 38 34 C 40 29, 44 25, 49 23',
        ear: true,
      };
    case 'rapado':
      return {
        fill:
          'M 84 33.5 C 81.5 23, 68 17.5, 56 18 C 43.5 18.5, 33 27.5, 32.5 43 C 32.5 54, 35.5 63, 40.5 71 L 44 70.5 ' +
          'C 41 63, 39.5 55, 40 47 C 41 35, 50 27.5, 60 26.5 C 70 25.5, 79 28.5, 84 33.5 Z',
        strands: '',
        ear: true,
      };
    case 'capucha':
      return {
        fill:
          'M 89 34 C 88 16, 72 5, 54 6 C 34 7, 21 23, 21 46 C 21 70, 26 92, 20 128 L 60 128 ' +
          'C 61 118, 64 100, 66.5 92 C 69 84, 70 74, 70.5 64 C 71 52, 77 40, 89 34 Z',
        strands: 'M 84 28 C 74 16, 56 13, 42 22 M 32 40 C 29 62, 31 86, 28 112 M 44 60 C 41 80, 42 100, 40 124',
        ear: false,
        hood: 'M 88 35 C 77 41, 71.5 52, 71 64 C 70.5 74, 69.5 84, 67 92 C 64.5 100, 62 114, 60.5 140',
      };
    case 'coleta':
    default:
      return {
        fill:
          'M 84.5 33 C 82 22, 69 15.5, 56 16 C 43 16.5, 32 26, 31.5 42 C 31 56, 35 66, 41.5 75 L 47.5 74.5 ' +
          'C 47.5 68, 50.5 62, 55 58 C 57.5 54.5, 62 51.5, 66.5 52 L 68.5 58.5 L 71.5 57.5 C 71.5 48, 76 38.5, 84.5 33 Z ' +
          (len === 0.5 ? 'M 39 28 C 25 28, 16 42, 18 60 C 19 70, 22.5 77, 20.5 86 C 29 80, 31.5 68, 32.5 57 C 33.5 47, 37 39, 43 34 Z' : tail(0.55 + 0.9 * len)),
        strands: 'M 80 30 C 66 22, 50 24, 38 34 M 33 34 C 25 40, 22 52, 23 64 M 37 37 C 31 46, 29 58, 28 72',
        ear: true,
      };
  }
}

/** Lo elegido en el editor de apariencia que se ve en el camafeo (colores ya resueltos). */
export interface CameoLook {
  hairStyle?: HairStyle;
  skin?: string;
  skinShade?: string;
  hair?: string;
  hairShade?: string;
  outfit?: string;
  trim?: string;
  accessory?: string;
  // Fase 10: cara, vello, marcas y complementos (el camafeo es un perfil: se tallan desde el lado derecho).
  face?: FaceShape;
  eyes?: EyeShape;
  eyeColor?: string;
  brows?: BrowStyle;
  nose?: NoseStyle;
  mouth?: MouthStyle;
  ears?: EarStyle;
  wrinkles?: number;
  beard?: BeardStyle;
  moustache?: MoustacheStyle;
  marks?: { k: MarkKind; x: number; y: number; color: string }[];
  hat?: HatStyle;
  glasses?: GlassesStyle;
  jewel?: JewelStyle;
  // 0.9.1: peinado paramétrico y cortes de ropa.
  hairLen?: number;
  hairVol?: number;
  hairPart?: HairPart;
  fringe?: Fringe;
  streaks?: Streaks;
  streakColor?: string;
  outfitStyle?: OutfitStyle;
  /** Piezas generadas, con su imagen ya en `data:` (el camafeo es un SVG suelto: no puede cargar nada de fuera). */
  decals?: { slot: PieceSlotGen; x: number; y: number; s?: number; href: string }[];
}

const NOSE_OF: Record<NoseStyle, Face['nose']> = { recta: 0, aguilena: 1, chata: 2, ancha: 3 };
const CHIN_OF: Record<FaceShape, Face['chin']> = { ovalada: 0, cuadrada: 1, alargada: 1, redonda: 2, corazon: 2 };
const EYE_LINES: Record<EyeShape, string> = {
  almendra: 'M 77.5 55.4 C 79.2 54.1, 82.2 54.3, 84 56 M 78.4 57.3 C 80.3 57.9, 82.4 57.5, 84 56',
  redondos: 'M 77.8 55.6 C 79.4 53.4, 82.6 53.6, 84 56 M 78 57.6 C 80 58.6, 82.6 58.2, 84 56',
  rasgados: 'M 77.4 55.8 C 79.4 54.9, 82 54.6, 84.4 55.2 M 78.2 57 C 80.2 57.4, 82.4 56.8, 84.4 55.2',
  caidos: 'M 77.6 55 C 79.4 54, 82.2 54.6, 84 56.8 M 78.4 57 C 80.3 57.8, 82.4 57.9, 84 56.8',
};
const BROW_PATH: Record<BrowStyle, string> = {
  rectas: 'M 76.6 50.4 C 79.6 50, 83.6 49.6, 86.9 49.9',
  arqueadas: 'M 76.6 51.2 C 79 48.4, 83.4 47.8, 86.9 49.9',
  pobladas: 'M 76.6 50.9 C 79.6 49.3, 83.6 48.9, 86.9 49.9',
  finas: 'M 76.6 50.9 C 79.6 49.3, 83.6 48.9, 86.9 49.9',
};
const MOUTH_LINE: Record<MouthStyle, string> = { neutra: 'M 87.6 73.4 L 85 73.9', carnosa: 'M 87.6 73.4 L 85 73.9', sonrisa: 'M 87.6 73.4 C 86.6 73.6, 85.6 73.4, 84.8 72.4', seria: 'M 87.6 73.4 L 84.4 73.5' };
const JAW = 'C 82 79.4, 76 79, 72 75.4 C 68.6 72.4, 66 69.4, 64 66 Z';
const BEARD_PATH: Record<Exclude<BeardStyle, 'ninguna'>, string> = {
  sombra: `M 64 68 C 66 76, 70 84, 74 88.6 C 78 90, 83 90, 86 88.6 C 88.4 87.2, 89.4 84.4, 89 80.4 C 88.2 78, 86.8 77, 86.4 76.8 ${JAW}`,
  corta: `M 64 68 C 66 76, 70 84, 74 88.6 C 78 90.6, 83 90.8, 86.4 89.4 C 89 88, 90 84.6, 89.6 80.4 C 88.6 77.6, 87 77, 86.4 76.8 ${JAW}`,
  larga: `M 64 68 C 66 78, 69 88, 71.5 96 C 74 104, 78 110, 84.5 111.5 C 88.5 104, 90.6 96, 90.2 88 C 90.2 84, 89.8 80.4, 89.4 80 C 88.4 77.8, 87 77, 86.4 76.8 ${JAW}`,
  perilla: 'M 84.6 78.6 C 86.6 78.4, 88.4 79.6, 88.9 82 C 89.4 85, 88.6 88.6, 86.4 90.4 C 84.4 89, 83.4 86, 83.6 82.4 C 83.7 80.8, 84 79.4, 84.6 78.6 Z',
};
const HATS: Partial<Record<HatStyle, { d: string; color: string; extra?: string }>> = {
  gorro: { d: 'M 31 44 C 30 26, 44 13, 60 12.5 C 75 12, 86 22, 87 35 L 86 41 C 72 35.6, 48 37, 32 48 Z', color: '#8c3b2e', extra: 'M 31.6 44.6 C 48 34.6, 72 32, 86.4 37.6' },
  sombrero: { d: 'M 35 34 C 36 20, 48 11, 62 11 C 76 11, 84 19, 85 31 C 92 30.6, 99 31.4, 101 33 C 96 37, 80 38, 60 39 C 44 40, 28 41, 20 37 C 22 35, 28 34, 35 34 Z', color: '#6b5238', extra: 'M 35 34 C 50 30.6, 70 29.4, 85 31' },
  panuelo: { d: 'M 31 40 C 46 30, 70 27, 86.5 34.6 L 87 40 C 70 32.6, 46 35.6, 32 46 Z M 32 42 L 22 48 L 25 52 L 33 46 Z M 32 44 L 24 56 L 28 58 L 34 47 Z', color: '#2f5d6b' },
  corona: { d: 'M 36 30 L 40 15 L 47 25 L 53 11 L 60 23 L 67 10 L 72 22 L 79 14 L 81 31 C 68 27, 50 27, 36 30 Z', color: '#c9a24b' },
  velo: { d: 'M 88 36 C 86 18, 72 8, 54 9 C 34 10, 22 26, 22 48 C 22 70, 26 96, 18 128 L 46 128 C 48 110, 50 94, 52 80 C 54 68, 58 58, 64 52 C 70 46, 80 40, 88 36 Z', color: '#2a2430' },
  yelmo: { d: 'M 29 50 C 27 28, 42 12, 60 11.5 C 78 11, 89 23, 89.5 38 L 89 46 L 84 46 C 83 38, 76 33, 66 33 C 50 33, 40 40, 37 52 Z M 86 38 L 90 38 L 89 56 L 87.4 56 Z', color: '#9aa0a6', extra: 'M 40 16 C 50 6, 68 4, 82 12' },
};

/** Marca en la mejilla del perfil: x e y de −10 a 10 sobre la cara de frente, llevadas a lo que se ve de lado. */
function cameoMark(m: { k: MarkKind; x: number; y: number; color: string }): string {
  const x = 72 + ((m.x + 10) / 20) * 14;
  const y = 47 + ((m.y + 10) / 20) * 36;
  const c = m.color;
  switch (m.k) {
    case 'cicatriz':
      return `<path d="M ${f(x - 2)} ${f(y - 3)} L ${f(x + 2)} ${f(y + 3)} M ${f(x - 1.4)} ${f(y - 0.4)} L ${f(x + 0.6)} ${f(y - 1.4)}" stroke="${c}" stroke-width="1.1" stroke-linecap="round"/>`;
    case 'pecas':
      return [[0, 0], [2.2, 0.8], [-2, 1.2], [1, 2.6], [-0.8, -1.8]].map(([dx, dy]) => `<circle cx="${f(x + dx)}" cy="${f(y + dy)}" r=".55" fill="${c}"/>`).join('');
    case 'lunar':
      return `<circle cx="${f(x)}" cy="${f(y)}" r="1" fill="${c}"/>`;
    case 'tatuaje':
      return `<path d="M ${f(x - 2)} ${f(y)} C ${f(x - 2)} ${f(y - 2.4)}, ${f(x + 2)} ${f(y - 2.4)}, ${f(x + 2)} ${f(y)} C ${f(x + 2)} ${f(y + 1.6)}, ${f(x - 0.6)} ${f(y + 1.6)}, ${f(x - 0.6)} ${f(y)}" fill="none" stroke="${c}" stroke-width="1"/>`;
    default: {
      const stripes = `<rect x="${f(x - 4)}" y="${f(y - 1.2)}" width="8" height="1.5" fill="${c}" opacity=".85"/><rect x="${f(x - 3.4)}" y="${f(y + 1.4)}" width="6.8" height="1.4" fill="${c}" opacity=".85"/>`;
      return m.k === 'sangre' ? `${stripes}<path d="M ${f(x + 1.2)} ${f(y + 2.8)} l 0 3.2" stroke="${c}" stroke-width="1" stroke-linecap="round"/>` : stripes;
    }
  }
}

/** Una pieza generada en el camafeo: solo imágenes `data:` PNG (el SVG va suelto y no carga nada de fuera). */
function cameoDecal(d: NonNullable<CameoLook['decals']>[number]): string {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(d.href)) return '';
  const k = d.s ?? 1;
  const [size, x, y, squash] =
    d.slot === 'marca'
      ? [13 * k, 72 + ((d.x + 10) / 20) * 14, 52 + ((d.y + 10) / 20) * 24, 1]
      : d.slot === 'emblema'
        ? [20 * k, 58 + d.x * 1.6, 120 + d.y * 1.2, 1]
        : d.slot === 'gafas'
          ? [24 * k, 76 + d.x * 0.8, 56 + d.y * 0.8, 0.8]
          : [34 * k, 60 + d.x * 1.2, 18 + d.y * 1.2, 1];
  const w = size * squash;
  return `<image href="${d.href}" x="${f(x - w / 2)}" y="${f(y - size / 2)}" width="${f(w)}" height="${f(size)}" preserveAspectRatio="none"/>`;
}

function cameoGlasses(kind: GlassesStyle, ink: string): string {
  switch (kind) {
    case 'redondas':
      return `<circle cx="81.4" cy="56" r="4.2" fill="none" stroke="${ink}" stroke-width="1.3"/><path d="M 77.2 55.4 L 64 56" stroke="${ink}" stroke-width="1.1"/>`;
    case 'cuadradas':
      return `<rect x="77.2" y="52.6" width="8.4" height="6.6" rx="1" fill="none" stroke="${ink}" stroke-width="1.3"/><path d="M 77.2 55.6 L 64 56" stroke="${ink}" stroke-width="1.1"/>`;
    case 'parche':
      return `<ellipse cx="81.2" cy="56" rx="4.4" ry="3.6" fill="#2a2420"/><path d="M 77 54 C 66 50, 50 46, 34 42" stroke="#2a2420" stroke-width="1.3" fill="none"/>`;
    case 'antifaz':
      return `<path d="M 75.5 52 C 80 51, 86 51.4, 88.4 52.8 C 88.6 56, 87.6 59, 85.6 60 C 82 60.4, 78 60, 75.5 59.2 Z" fill="#231d1f"/><path d="M 75.5 55.6 C 66 54.6, 56 54, 46 56" stroke="#231d1f" stroke-width="1.6" fill="none"/>`;
    case 'taller':
      return `<circle cx="81.4" cy="56" r="4.8" fill="rgba(160,200,190,.35)" stroke="#a07a3a" stroke-width="2.2"/><path d="M 76.6 56 C 66 55, 52 54, 36 52" stroke="#5a4028" stroke-width="2.6" fill="none"/>`;
    default:
      return '';
  }
}

function cameoJewel(kind: JewelStyle, gold: string, ink: string, ear: boolean, skin: string): string {
  const chain = `<path d="M 44 100 C 54 108, 70 110, 82 103" fill="none" stroke="${gold}" stroke-width="1.2" stroke-dasharray="1.6 1.4"/>`;
  switch (kind) {
    case 'collar':
      return chain;
    case 'pendientes':
      return ear ? `<circle cx="61.2" cy="71.4" r="2.1" fill="none" stroke="${gold}" stroke-width="1.2"/><circle cx="61.2" cy="75.2" r="1.5" fill="${gold}" stroke="${ink}" stroke-width=".9"/>` : '';
    case 'colmillos':
      return chain + [[54, 106.4], [62, 108.6], [70, 108.2]].map(([x, y]) => `<path d="M ${x - 1.6} ${y} L ${x + 1.6} ${y} L ${x} ${y + 5} Z" fill="#efe7da" stroke="${ink}" stroke-width=".7"/>`).join('');
    case 'medalla':
      return `<path d="M 58 103 L 62 113 L 66 103" fill="none" stroke="#8c3b2e" stroke-width="2.4"/><circle cx="62" cy="116.6" r="4.2" fill="${gold}" stroke="${ink}" stroke-width=".9"/>`;
    case 'insignia':
      return `<path d="M 46 108 L 49.5 111.5 L 46 115 L 42.5 111.5 Z" fill="${gold}" stroke="${ink}" stroke-width=".9"/>`;
    case 'brujula':
      return chain + `<circle cx="63" cy="114.6" r="4.6" fill="${skin}" stroke="${gold}" stroke-width="1.3"/><path d="M 63 111.4 L 64.2 114.6 L 63 117.8 L 61.8 114.6 Z" fill="#8c3b2e"/>`;
    default:
      return '';
  }
}

export function avatarSvg(seed: string, accent = '#e0662f', look?: CameoLook | null): string {
  const r = new Rng('camafeo:' + seed);
  const picked = r.pick(CAMEO_HAIR_STYLES);
  const style = look?.hairStyle ?? picked;
  const face: Face = {
    nose: r.int(0, 3) as Face['nose'],
    chin: r.int(0, 2) as Face['chin'],
    fullLips: r.chance(0.5),
    strongBrow: r.chance(0.4),
    thickNeck: r.chance(0.35),
  };
  // Lo elegido en el editor manda sobre lo tallado al azar (el azar se consume igual: lo demás no cambia).
  if (look?.nose) face.nose = NOSE_OF[look.nose];
  if (look?.face) {
    face.chin = CHIN_OF[look.face];
    face.thickNeck = look.face === 'cuadrada' || look.face === 'redonda';
  }
  if (look?.mouth) face.fullLips = look.mouth === 'carnosa';
  if (look?.brows) face.strongBrow = look.brows === 'pobladas';
  const tones = r.pick(HAIR_TONES);
  // Camafeo pintado: si el jugador eligió colores, el relieve los toma sin perder el aire de hueso tallado.
  const hairA = look?.hair ? mix(tones[0], look.hair, 0.62) : tones[0];
  const hairB = look?.hairShade ? mix(tones[1], look.hairShade, 0.62) : tones[1];
  const SKIN = [look?.skin ? mix('#f3ebdd', look.skin, 0.5) : '#f3ebdd', look?.skinShade ? mix('#d9ccb5', look.skinShade, 0.5) : '#d9ccb5'] as const;
  const CLOTH = [look?.outfit ? mix('#ddd0b9', look.outfit, 0.55) : '#ddd0b9', look?.outfit ? mix('#bfae91', look.outfit, 0.62) : '#bfae91'] as const;
  const extra = r.pick(['ninguno', 'ninguno', 'pendiente', 'cicatriz'] as const);
  const tilt = f(r.int(-40, 25) / 10);
  const hair = hairShape(style, r, look?.hairLen ?? 0.5);
  // 0.9.1: largo de la melena (se corta o cuelga más), volumen, flequillo, raya y mechas. Sin tocarlos, nada cambia.
  const len = look?.hairLen ?? 0.5;
  const longCut = style === 'melena' && len < 0.5 ? f(108 - 88 * (0.5 - len)) : null;
  const longMore = style === 'melena' && len > 0.5 ? f(96 + 64 * (len - 0.5)) : null;
  const vol = look?.hairVol ?? 0.5;
  const volT = vol !== 0.5 && style !== 'rapado' ? ` transform="translate(57 46) scale(${f(1 + (vol - 0.5) * 0.14)}) translate(-57 -46)"` : '';
  const streak = look?.streaks && look.streaks !== 'ninguna' ? mix(tones[0], look.streakColor ?? '#e2c27a', 0.7) : null;
  const tips = streak && look?.streaks === 'puntas';
  const hairFill = hair.hood ? 'k' : tips ? 'hp' : 'h';
  const head = headPath(face);

  const ground = mix(accent, SOOT, 0.5);
  const shadow = mix(ground, '#000000', 0.45);
  const p: string[] = [];

  p.push(
    '<defs>' +
      '<clipPath id="c"><circle cx="64" cy="64" r="64"/></clipPath>' +
      // Luz de arriba a la derecha: el relieve se oscurece hacia abajo a la izquierda.
      `<linearGradient id="s" x1="1" y1="0" x2="0" y2="1"><stop offset=".15" stop-color="${SKIN[0]}"/><stop offset="1" stop-color="${SKIN[1]}"/></linearGradient>` +
      `<linearGradient id="h" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hairA}"/><stop offset="1" stop-color="${hairB}"/></linearGradient>` +
      (tips ? `<linearGradient id="hp" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="${hairA}"/><stop offset=".72" stop-color="${hairB}"/><stop offset="1" stop-color="${streak}"/></linearGradient>` : '') +
      (longCut ? `<clipPath id="hl"><rect x="-20" y="-20" width="160" height="${f(Number(longCut) + 20)}"/></clipPath>` : '') +
      `<linearGradient id="w" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${CLOTH[0]}"/><stop offset="1" stop-color="${CLOTH[1]}"/></linearGradient>` +
      `<linearGradient id="k" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(CLOTH[1], '#000000', 0.12)}"/><stop offset="1" stop-color="${mix(CLOTH[1], '#000000', 0.32)}"/></linearGradient>` +
      '</defs>',
  );
  p.push('<g clip-path="url(#c)">');
  p.push(`<rect width="128" height="128" fill="${ground}"/>`);
  p.push(`<circle cx="64" cy="64" r="58.5" fill="none" stroke="${SKIN[0]}" stroke-opacity=".2" stroke-width="1.2"/>`);

  const bust = 'M -6 156 C 0 122, 14 104, 38 99 C 52 96, 70 97, 84 102 C 102 108, 116 124, 122 156 Z';
  const cloth = 'M -6 156 C 0 124, 14 108, 31 103 C 44 109, 60 113, 79 108.5 C 95 105.5, 112 118, 122 156 Z';
  const hairStroke = mix(hair.hood ? CLOTH[1] : hairB, '#000000', 0.3);
  const extraLen = longMore ? `<path d="M 26.5 92 C 27 ${longMore}, 30 ${f(Number(longMore) + 6)}, 38 ${f(Number(longMore) + 5)} C 46 ${f(Number(longMore) + 4)}, 51 ${longMore}, 51 92 Z" fill="url(#${hairFill})" stroke="${hairStroke}" stroke-width=".9"/>` : '';
  const hairPath = `<path d="${hair.fill}" fill="url(#${hairFill})" stroke="${hairStroke}" stroke-width=".9" stroke-linejoin="round"${longCut ? ' clip-path="url(#hl)"' : ''}/>`;
  const figure = `<path d="${bust}" fill="url(#s)"/><path d="${head}" fill="url(#s)"/><path d="${cloth}" fill="url(#w)"/>${outfitCut(look?.outfitStyle, CLOTH, look?.trim ? mix(CLOTH[0], look.trim, 0.6) : CLOTH[1])}${volT ? `<g${volT}>${extraLen}${hairPath}</g>` : extraLen + hairPath}` +
    (hair.hood ? `<path d="${hair.hood}" fill="none" stroke="${CLOTH[0]}" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>` : '');

  // La figura se talla a escala 0,84 con el centro en (60, 68): deja aire delante del perfil.
  const place = `rotate(${tilt} 60 68) translate(60 68) scale(.84) translate(-64 -64)`;
  // Sombra que el relieve proyecta sobre la concha.
  p.push(`<g transform="translate(-1.6 2.2) ${place}" fill="${shadow}" opacity=".75"><path d="${bust}"/><path d="${head}"/><path d="${hair.fill}"/></g>`);

  p.push(`<g transform="${place}">`);
  p.push(figure);
  // Talla: pliegues, mechones, oreja, ojo, ceja, aleta, boca y mandíbula.
  const lines: string[] = [
    'M 28 110 C 40 116, 56 120, 70 119.5',
    'M 60 124.5 C 72 121.5, 86 118.5, 98 121.5',
    EYE_LINES[look?.eyes ?? 'almendra'],
    'M 91.4 65.7 C 92.5 64.5, 94 64.6, 94.5 65.6',
    MOUTH_LINE[look?.mouth ?? 'neutra'],
  ];
  if ((look?.wrinkles ?? 0) >= 1) lines.push('M 85.6 54.6 l 2.2 -1 M 85.8 57.4 l 2.2 1', 'M 89.8 68.8 C 88.4 70.4, 87.6 72, 87.6 73.4');
  if ((look?.wrinkles ?? 0) >= 2) lines.push('M 80 41 C 82 40.4, 84 40.4, 85.6 41 M 79.4 44.4 C 81.6 43.8, 83.8 43.8, 85.8 44.6');
  if (hair.ear) {
    const k = look?.ears === 'pequenas' ? 0.82 : look?.ears === 'grandes' ? 1.22 : 1;
    const ear = k === 1 ? '' : ` transform="translate(63.4 61.5) scale(${k}) translate(-63.4 -61.5)"`;
    p.push(`<g${ear}><path d="M 61.5 54.5 C 66 53.5, 68.5 57.5, 67.4 61.6 C 66.6 64.6, 64.8 66.4, 62.6 68.4 C 61.4 69.4, 60 69.4, 59.4 68.2 C 59 64, 59.2 58, 61.5 54.5 Z" fill="${SKIN[1]}" opacity=".55"/><path d="M 61.5 54.5 C 66 53.5, 68.5 57.5, 67.4 61.6 C 66.6 64.6, 64.8 66.4, 62.6 68.4 C 61.4 69.4, 60 69.4, 59.4 68.2 M 63 58.2 C 65.2 58.4, 65.6 61.2, 63.9 62.8" fill="none" stroke="${LINE}" stroke-width="1.35" stroke-linecap="round"/></g>`);
  }
  if (hair.strands) p.push(`<path d="${hair.strands}" fill="none" stroke="${hair.hood ? mix(CLOTH[1], '#000000', 0.4) : hairB}" stroke-width="1.3" stroke-linecap="round" opacity=".9"${volT}${longCut ? ' clip-path="url(#hl)"' : ''}/>`);
  if (!hair.hood && style !== 'rapado') {
    if (streak && look?.streaks === 'mechones' && hair.strands) p.push(`<g${volT}><path d="${hair.strands}" transform="translate(1.4 1.1)" fill="none" stroke="${streak}" stroke-width="2.3" stroke-linecap="round" opacity=".9"/></g>`);
    if (look?.hairPart && look.hairPart !== 'ninguna') p.push(`<path d="${PART_PATH[look.hairPart]}" fill="none" stroke="${mix(hairB, '#000000', 0.35)}" stroke-width="1.5" stroke-linecap="round"${volT}/>`);
    if (look?.fringe && look.fringe !== 'ninguno' && style !== 'cresta') p.push(`<path d="${FRINGE_PATH[look.fringe]}" fill="url(#${tips ? 'h' : hairFill})" stroke="${hairStroke}" stroke-width=".9" stroke-linejoin="round"/><path d="M 70 28 C 75 31, 79 35, 81 40 M 76 27 C 81 30, 85 34, 86.6 39" fill="none" stroke="${hairB}" stroke-width="1.1" stroke-linecap="round" opacity=".8"/>`);
    if (streak && look?.streaks === 'frontal') p.push(`<path d="M 78.6 27 C 83.6 31, 86.8 36, 87.4 44.6" fill="none" stroke="${streak}" stroke-width="3.6" stroke-linecap="round"/>`);
  }
  // Barba y bigote, del color del pelo.
  const beard = look?.beard && look.beard !== 'ninguna' ? look.beard : null;
  if (beard) p.push(`<path d="${BEARD_PATH[beard]}" fill="url(#h)" opacity="${beard === 'sombra' ? 0.34 : 0.95}" stroke="${beard === 'sombra' ? 'none' : mix(hairB, '#000000', 0.3)}" stroke-width=".8"/>`);
  if (look?.moustache === 'fino') p.push(`<path d="M 85 70.4 C 86.8 69.6, 88.8 69.6, 90.4 70.2" fill="none" stroke="${hairB}" stroke-width="1.4" stroke-linecap="round"/>`);
  if (look?.moustache === 'poblado' || look?.moustache === 'herradura') {
    p.push(`<path d="M 84.2 71.2 C 85.4 68.8, 88.6 68.2, 91.2 69.6 C 90.6 71.2, 88.6 71.6, 86.6 71.4 C 85.6 71.4, 84.8 71.6, 84.2 71.2 Z" fill="url(#h)" stroke="${mix(hairB, '#000000', 0.3)}" stroke-width=".7"/>`);
    if (look.moustache === 'herradura') p.push(`<path d="M 84.6 71 C 84.2 74, 84.4 77.6, 85.4 80.4" fill="none" stroke="${hairB}" stroke-width="2.2" stroke-linecap="round"/>`);
  }
  p.push(`<path d="${lines.join(' ')}" fill="none" stroke="${LINE}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (look?.eyeColor) p.push(`<circle cx="81.3" cy="56.1" r="1.25" fill="${mix(LINE, look.eyeColor, 0.7)}"/>`);
  const brow = look?.brows ?? (face.strongBrow ? 'pobladas' : 'rectas');
  p.push(`<path d="${look?.brows ? BROW_PATH[brow] : 'M 76.6 50.9 C 79.6 49.3, 83.6 48.9, 86.9 49.9'}" fill="none" stroke="${hairB}" stroke-width="${brow === 'pobladas' ? (look?.brows ? 2.8 : 2.2) : brow === 'finas' ? 1.1 : 1.6}" stroke-linecap="round"/>`);
  for (const m of look?.marks ?? []) p.push(cameoMark(m));
  // 0.9.1: piezas generadas. Las marcas, en la mejilla que se ve (como las marcas del catálogo); los emblemas, en el
  // pecho del busto. 0.9.2: las gafas, sobre los ojos (algo estrechas: el busto está de 3/4).
  for (const d of look?.decals ?? []) if (d.slot !== 'tocado') p.push(cameoDecal(d));
  if (look?.glasses && look.glasses !== 'ninguna') p.push(cameoGlasses(look.glasses, mix(LINE, '#000000', 0.45)));
  const hat = look?.hat && look.hat !== 'ninguno' && !hair.hood ? HATS[look.hat] : undefined;
  if (hat) {
    const fill = look!.hat === 'velo' ? hat.color : mix(CLOTH[0], hat.color, 0.62);
    p.push(`<path d="${hat.d}" fill="${fill}" ${look!.hat === 'velo' ? 'opacity=".86"' : ''} stroke="${mix(fill, '#000000', 0.35)}" stroke-width=".9" stroke-linejoin="round"/>`);
    if (hat.extra) p.push(`<path d="${hat.extra}" fill="none" stroke="${look!.hat === 'yelmo' ? '#8c3b2e' : mix(fill, '#000000', 0.3)}" stroke-width="${look!.hat === 'yelmo' ? 3 : 1.2}" stroke-linecap="round"/>`);
  }
  // 0.9.2: el tocado generado, encima de todo lo de la cabeza.
  for (const d of look?.decals ?? []) if (d.slot === 'tocado') p.push(cameoDecal(d));
  if (look?.hat === 'laurel' && !hair.hood) {
    const leaves: string[] = [];
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const x = 33 + t * 53;
      const y = 41 - Math.sin(t * Math.PI) * 9 - t * 6;
      leaves.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="4.2" ry="1.7" transform="rotate(${i % 2 ? -32 : 28} ${f(x)} ${f(y)})"/>`);
    }
    p.push(`<g fill="${mix(CLOTH[0], '#7d8a3a', 0.7)}" stroke="${mix('#7d8a3a', '#000000', 0.4)}" stroke-width=".6">${leaves.join('')}</g>`);
  }
  const gold = mix(CLOTH[0], '#c9a24b', 0.7);
  if (look?.jewel && look.jewel !== 'ninguna') p.push(cameoJewel(look.jewel, gold, LINE, hair.ear, SKIN[0]));
  if (extra === 'pendiente' && hair.ear && look?.jewel === undefined) {
    p.push(`<circle cx="61.2" cy="71.4" r="2.1" fill="none" stroke="${LINE}" stroke-width="1.2"/><circle cx="61.2" cy="75.2" r="1.5" fill="${SKIN[1]}" stroke="${LINE}" stroke-width=".9"/>`);
  }
  // Complementos elegidos en el editor.
  const trim = look?.trim ? mix(CLOTH[0], look.trim, 0.6) : CLOTH[1];
  if (look?.accessory === 'bufanda') p.push(`<path d="M 40 99.5 C 50 106, 66 108, 80 100.5 L 82.5 110 C 66 117.5, 50 115.5, 38 109 Z" fill="${trim}" stroke="${LINE}" stroke-width="1.1"/><path d="M 44 108 L 41 124 L 49 125 L 50 110" fill="${trim}" stroke="${LINE}" stroke-width="1"/>`);
  if (look?.accessory === 'cinta' && !hair.hood) p.push(`<path d="M 31.5 47 C 44 34.5, 66 28.5, 85.5 36.5" fill="none" stroke="${trim}" stroke-width="4.2" stroke-linecap="round"/>`);
  if (look?.accessory === 'carcaj' || look?.accessory === 'mochila') p.push(`<path d="M 28 130 C 48 117, 70 108.5, 94 104.5" fill="none" stroke="#7a5a3c" stroke-width="4" stroke-linecap="round"/>`);
  if (extra === 'cicatriz' && !look?.marks?.length) p.push(`<path d="M 74.5 61.5 L 79.5 70.5" stroke="${LINE}" stroke-width="1.1" stroke-linecap="round" opacity=".8"/>`);
  p.push('</g></g>');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${p.join('')}</svg>`;
}

/** Detalle de los cortes de ropa nuevos de la 0.9.1 sobre el busto (los de antes no cambian el camafeo). */
function outfitCut(style: OutfitStyle | undefined, cloth: readonly [string, string], trim: string): string {
  switch (style) {
    case 'abrigo':
      return `<path d="M 30 103.5 C 36 96, 46 94, 54 97.5 L 58.6 111 C 50 107.6, 40 108, 31.4 112.6 Z M 79 108.5 C 86 103, 95 102, 101 106.6 L 98 117 C 92 113.6, 85.4 113, 80 115 Z" fill="${trim}" stroke="${LINE}" stroke-width="1"/><path d="M 60 114 L 61 128" stroke="${LINE}" stroke-width="1.2"/>`;
    case 'chaleco':
      return `<path d="M 50 110.6 L 61 128 L 72 111.4 C 65 113.2, 57 113, 50 110.6 Z" fill="${mix(cloth[0], '#f3ebdd', 0.7)}" stroke="${LINE}" stroke-width="1"/><circle cx="64.6" cy="121" r="1.3" fill="${LINE}"/>`;
    case 'poncho':
      return `<path d="M 4 136 C 30 118, 70 112, 118 122" fill="none" stroke="${trim}" stroke-width="5"/><path d="M 10 146 C 34 130, 72 124, 120 134" fill="none" stroke="${trim}" stroke-width="2.4"/>`;
    case 'cruzada':
      return `<path d="M 40 106 L 84 128" fill="none" stroke="${LINE}" stroke-width="1.3"/><g fill="${mix(cloth[0], '#c9a24b', 0.7)}" stroke="${LINE}" stroke-width=".7"><circle cx="70" cy="114" r="1.8"/><circle cx="76" cy="122" r="1.8"/><circle cx="84" cy="112" r="1.8"/><circle cx="90" cy="120" r="1.8"/></g>`;
    case 'harapos':
      return `<rect x="70" y="116" width="11" height="9" fill="${mix(cloth[1], '#000000', 0.18)}" stroke="${LINE}" stroke-width=".9" stroke-dasharray="1.6 1.2"/><path d="M 31 103 L 35 109 L 38 104 L 42 110 M 92 107 L 95 112 L 99 107" fill="none" stroke="${LINE}" stroke-width="1"/>`;
    default:
      return '';
  }
}

export function avatarDataUri(seed: string, accent?: string, look?: CameoLook | null): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSvg(seed, accent, look));
}
