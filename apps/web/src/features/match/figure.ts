import { type PieceSlotGen, darken, lighten, type Appearance, type TauntStyle } from '@ceniza/shared';
import type { Facing } from './facing';

export type { Facing } from './facing';

/**
 * Personaje animado del mapa (GDD §5.9): figura de proporciones de juego (cabeza grande, cuerpo corto)
 * dibujada por piezas sobre un esqueleto, así cualquier combinación de piel, peinado, ropa y complemento
 * sirve para todas las animaciones. Vista cenital en 3/4 con cinco vistas dibujadas: de frente (S), de 3/4
 * de frente (SE), de lado (E), de 3/4 de espaldas (NE) y de espaldas (N); el suroeste, el oeste y el
 * noroeste son su espejo. Sombreado a dos tonos con la luz del noroeste, como el resto del mapa, y un
 * contorno fino para que se lea sobre cualquier terreno.
 *
 * Se dibuja en un sistema de 100 unidades de alto con los pies en (0, 0).
 */
export interface Pose {
  facing: Facing;
  /** ms, para las animaciones. */
  t: number;
  moving: boolean;
  running: boolean;
  swimming: boolean;
  /** Agachado entre la maleza, quieto. */
  crouched: boolean;
  dead: boolean;
  celebrating: boolean;
  /** Trepando (montaña y cumbre): inclinado, con los brazos que se alternan hacia arriba. */
  climbing: boolean;
  /** Con `dead`: cuánto lleva de la caída (0 de pie, 1 caído). Sin él, caído del todo. */
  fall?: number;
  /** Peleando: fase del golpe (0–1, en bucle). El brazo de delante sube y descarga. */
  attack?: number;
  /** Fase 10: quieto en la presentación de los Elegidos, con su pose de presentación. */
  presenting?: boolean;
  /** 0.9.1: haciendo su gesto de burla, con lo que lleva de él (0–1). Solo se ve parado. */
  taunt?: number;
}

/** Ritmo de la zancada (radianes por ms) al trepar, correr y andar, y de la respiración y el parpadeo en reposo. */
export const STRIDE = { climb: 0.008, run: 0.019, walk: 0.011 } as const;
export const BREATH = 0.003;
export const BLINK_EVERY = 4300;
export const BLINK_MS = 120;

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/**
 * Piezas generadas (0.9.1): imágenes que se piden al servidor la primera vez que hacen falta. Mientras no llegan no se
 * dibujan; al llegar sube `decalVersion` para que las figuras guardadas como imagen se vuelvan a dibujar.
 */
const decalImgs = new Map<string, HTMLImageElement | 'cargando' | 'falta'>();
let decalVer = 0;
export const decalVersion = () => decalVer;
export function decalImage(id: string): HTMLImageElement | null {
  const got = decalImgs.get(id);
  if (got === undefined && typeof Image !== 'undefined') {
    decalImgs.set(id, 'cargando');
    const img = new Image();
    img.onload = () => {
      decalImgs.set(id, img);
      decalVer++;
    };
    img.onerror = () => decalImgs.set(id, 'falta');
    img.src = `/api/pieces/${id}.png`;
  }
  return got instanceof Object ? got : null;
}

/** Camisa de debajo del chaleco (0.9.1). */
const SHIRT = '#d9cfbb';

/**
 * Brazos y cuerpo de cada gesto de burla. `L` y `R` son los ángulos de los brazos de frente (el de la izquierda
 * de la pantalla y el de la derecha: positivo hacia fuera en L, negativo hacia fuera en R); `front` y `back`, los
 * de lado (negativo hacia delante). Entra y sale suave del reposo en el primer y el último 15 %.
 */
export interface TauntPose {
  L: number;
  R: number;
  front: number;
  back: number;
  lean: number;
  lift: number;
}

export function tauntPose(kind: TauntStyle, p: number, t: number): TauntPose {
  const env = easeInOut(clamp01(p / 0.15)) * easeInOut(clamp01((1 - p) / 0.15));
  const rest: TauntPose = { L: 0.12, R: -0.12, front: -0.06, back: 0.06, lean: 0, lift: 0 };
  let g: TauntPose;
  switch (kind) {
    case 'llamar': {
      // «Ven aquí»: una mano en la cadera y la otra en alto que llama con la muñeca.
      const w = Math.sin(t * 0.02) * 0.32;
      g = { L: 0.62, R: -1.95 + w, front: -1.55 + w, back: 0.3, lean: 0, lift: 0 };
      break;
    }
    case 'risa': {
      // Carcajada: las manos a la tripa, echado atrás y dando botes.
      g = { L: -0.6, R: 0.6, front: -0.5, back: -0.3, lean: -0.12, lift: Math.abs(Math.sin(t * 0.03)) * 2.6 };
      break;
    }
    case 'aplauso': {
      // Aplauso lento: las manos se juntan delante del pecho una y otra vez.
      const c = (1 - Math.cos(t * 0.011)) / 2;
      g = { L: -0.7 - 0.45 * c, R: 0.7 + 0.45 * c, front: -1.25 - 0.2 * c, back: -1.05 - 0.2 * c, lean: 0, lift: 0 };
      break;
    }
    case 'bostezo': {
      // Bostezo: se estira con los brazos arriba y los baja despacio.
      const s = Math.sin(Math.PI * clamp01(p / 0.8));
      g = { L: 2.6 * s, R: -2.6 * s, front: -2.6 * s, back: 2.5 * s, lean: -0.06 * s, lift: 2.5 * s };
      break;
    }
    case 'hombros': {
      // Encogerse de hombros: los brazos abiertos hacia abajo y un saltito.
      const pop = Math.sin(Math.PI * clamp01(p / 0.35));
      g = { L: 0.95, R: -0.95, front: -0.7, back: 0.55, lean: 0, lift: 1 + 2 * pop };
      break;
    }
    case 'senalar':
    default: {
      // Señalar y reír: el brazo estirado hacia delante y la otra mano a la tripa.
      g = { L: -0.5, R: -1.6, front: -1.57, back: 0.35, lean: 0, lift: Math.abs(Math.sin(t * 0.03)) * 1.8 };
      break;
    }
  }
  const mix = (a: number, b: number) => a + (b - a) * env;
  return { L: mix(rest.L, g.L), R: mix(rest.R, g.R), front: mix(rest.front, g.front), back: mix(rest.back, g.back), lean: mix(rest.lean, g.lean), lift: mix(rest.lift, g.lift) };
}

interface Palette {
  skin: string;
  skinD: string;
  hair: string;
  hairD: string;
  hairL: string;
  cloth: string;
  clothD: string;
  clothL: string;
  trim: string;
  trimD: string;
  pants: string;
  pantsD: string;
  boots: string;
  hand: string;
  handD: string;
  /** Brazalete en la muñeca del brazo de delante (logro «Fiel hasta el final»). */
  wrist: string | null;
}

const GLOVES: Record<string, [string, string]> = { cuero: ['#6b4a2e', '#4e3520'], vendas: ['#e6dcc6', '#c4b89e'] };
const GOLD = '#c9a24b';

/**
 * Vista dibujada. En las de 3/4 se ve el frente (o la espalda) girado hacia el este: el lado cercano queda a
 * un lado de la pantalla y el lejano se tapa en parte. De 3/4 de frente, el lado lejano es el este; de 3/4
 * de espaldas, el oeste.
 */
type View = 'front' | 'front34' | 'side' | 'back34' | 'back';
const VIEW_OF: Record<Facing, View> = { S: 'front', SE: 'front34', E: 'side', NE: 'back34', N: 'back', NW: 'back34', W: 'side', SW: 'front34' };
const MIRRORED: ReadonlySet<Facing> = new Set<Facing>(['SW', 'W', 'NW']);

const palettes = new WeakMap<Appearance, Palette>();
function palette(a: Appearance): Palette {
  let p = palettes.get(a);
  if (!p) {
    p = {
      skin: a.skin,
      skinD: a.skinShade,
      hair: a.hair,
      hairD: a.hairShade,
      hairL: lighten(a.hair, 0.22),
      cloth: a.outfit,
      clothD: darken(a.outfit, 0.3),
      clothL: lighten(a.outfit, 0.18),
      trim: a.trim,
      trimD: darken(a.trim, 0.3),
      pants: a.pants,
      pantsD: darken(a.pants, 0.3),
      boots: a.boots,
      hand: GLOVES[a.gloves]?.[0] ?? a.skin,
      handD: GLOVES[a.gloves]?.[1] ?? a.skinShade,
      wrist: a.jewel === 'brazalete' ? GOLD : null,
    };
    palettes.set(a, p);
  }
  return p;
}

/**
 * Gris de la figura que se está dibujando (0 en color; 0,85 caída del todo). Se aplica a cada color en vez de
 * con `filter` del lienzo: en Chrome sin GPU, el filtro costaba unos 30 ms por figura caída y fotograma.
 */
let gray = 0;
const grays = new Map<string, string>();
function tone(c: string): string {
  if (gray <= 0) return c;
  const key = `${c}|${gray}`;
  let out = grays.get(key);
  if (out === undefined) {
    out = toGray(c, gray);
    if (grays.size > 4096) grays.clear();
    grays.set(key, out);
  }
  return out;
}

/** Lo mismo que `grayscale(a)` de CSS sobre un color #rgb, #rrggbb(aa), rgb() o rgba(): la matriz de la especificación. */
function toGray(c: string, a: number): string {
  let r: number, gr: number, b: number, al = 1;
  if (c[0] === '#') {
    const h = c.length === 4 ? [...c.slice(1)].map((d) => d + d).join('') : c.slice(1, 7);
    const n = parseInt(h, 16);
    if (Number.isNaN(n)) return c;
    [r, gr, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    if (c.length === 9) al = parseInt(c.slice(7, 9), 16) / 255;
  } else {
    const m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (!m) return c;
    const p = m[1].split(',').map(Number);
    [r, gr, b] = p;
    if (p.length > 3) al = p[3];
  }
  const k = 1 - a;
  const q = (v: number) => Math.round(Math.min(255, Math.max(0, v)));
  const R = (0.2126 + 0.7874 * k) * r + (0.7152 - 0.7152 * k) * gr + (0.0722 - 0.0722 * k) * b;
  const G = (0.2126 - 0.2126 * k) * r + (0.7152 + 0.2848 * k) * gr + (0.0722 - 0.0722 * k) * b;
  const B = (0.2126 - 0.2126 * k) * r + (0.7152 - 0.7152 * k) * gr + (0.0722 + 0.9278 * k) * b;
  return `rgba(${q(R)},${q(G)},${q(B)},${al})`;
}

const INK = 'rgba(20,14,10,0.72)';
const LINE = 2.4;

function shape(g: CanvasRenderingContext2D, fill: string, build: () => void, outline = true) {
  g.beginPath();
  build();
  g.fillStyle = tone(fill);
  g.fill();
  if (outline) {
    g.strokeStyle = tone(INK);
    g.lineWidth = LINE;
    g.stroke();
  }
}

/** Pierna desde la cadera (x, y) con ángulo y largo; la bota al final. */
function leg(g: CanvasRenderingContext2D, P: Palette, x: number, y: number, len: number, angle: number, w: number, dark: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  shape(g, dark ? P.pantsD : P.pants, () => g.roundRect(-w / 2, 0, w, len - 7, 3));
  shape(g, P.boots, () => g.roundRect(-w / 2 - 0.5, len - 10, w + 1, 10, [2, 2, 3, 3]));
  g.restore();
}

/** Brazo desde el hombro: manga y mano. */
function arm(g: CanvasRenderingContext2D, P: Palette, x: number, y: number, len: number, angle: number, sleeve: string, dark: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  shape(g, dark ? darken(sleeve, 0.22) : sleeve, () => g.roundRect(-4.6, -1, 9.2, len - 5, 4.6));
  shape(g, dark ? P.handD : P.hand, () => g.arc(0, len - 3.5, 4.4, 0, Math.PI * 2));
  if (P.wrist && !dark) shape(g, P.wrist, () => g.roundRect(-5, len - 10.5, 10, 3.4, 1.5));
  g.restore();
}

/** Largo del pelo largo (melena, coleta, trenza): 1 con el largo del peinado tal cual (0,5). */
const lenK = (a: Appearance) => 0.55 + 0.9 * a.hairLen;
/** Volumen: el radio del pelo crece o mengua un 9 % arriba o abajo. */
const volK = (a: Appearance) => 1 + (a.hairVol - 0.5) * 0.18;

function hairBack(g: CanvasRenderingContext2D, a: Appearance, P: Palette, hy: number, r: number, view: View) {
  // Lo que queda detrás de la cabeza (melena, trenza, coleta, capucha).
  const s = a.hairStyle;
  if (s === 'melena' && view !== 'back' && view !== 'back34') {
    // De 3/4 de frente, la melena asoma más por el lado de la nuca (el oeste). 0.9.1: con su largo y su volumen.
    const L = lenK(a);
    const V = volK(a);
    const h = r * 1.55 * L;
    if (view === 'front34') shape(g, P.hairD, () => g.roundRect(-r * 1.14 * V, hy - r * 0.2, r * 1.9 * V, h, r * 0.5));
    else shape(g, P.hairD, () => g.roundRect(-r * (view === 'side' ? 1.05 : 1.08) * V, hy - r * 0.2, r * (view === 'side' ? 1.3 : 2.16) * V, h, r * 0.5));
    // Mechas en las puntas: la parte de abajo de la melena, del color de las mechas. De frente solo asoman por los
    // lados (lo del medio queda detrás del cuello); de 3/4, por el lado de la nuca.
    if (a.streaks === 'puntas') {
      g.save();
      g.globalAlpha = 0.85;
      const y0 = hy - r * 0.2 + h * 0.62;
      const tip = (x: number, wd: number) => shape(g, a.streakColor, () => g.roundRect(x, y0, wd, h * 0.38, r * 0.3), false);
      if (view === 'side') tip(-r * 1.05 * V, r * 0.75 * V);
      else if (view === 'front34') tip(-r * 1.14 * V, r * 0.4 * V);
      else {
        tip(-r * 1.08 * V, r * 0.42 * V);
        tip(r * 1.08 * V - r * 0.42 * V, r * 0.42 * V);
      }
      g.restore();
    }
  }
  if (s === 'capucha') shape(g, P.trimD, () => g.arc(view === 'side' ? -2 : view === 'front34' ? -1 : view === 'back34' ? 1 : 0, hy + 1, r * 1.28, 0, Math.PI * 2));
}

function hairFront(g: CanvasRenderingContext2D, a: Appearance, P: Palette, hy: number, r: number, drawn: View) {
  // De 3/4, el mismo pelo que de frente o de espaldas, corrido hacia donde gira la cara (o hacia la nuca).
  const view = drawn === 'front34' ? 'front' : drawn === 'back34' ? 'back' : drawn;
  // De 3/4 de espaldas, el pelo se corre hacia la nuca y deja ver el borde de la mejilla.
  const shift = drawn === 'front34' ? r * 0.16 : drawn === 'back34' ? -3.4 : 0;
  if (shift) {
    g.save();
    g.translate(shift, 0);
  }
  const s = a.hairStyle;
  // 0.9.1: el volumen agranda o encoge el casco del pelo (no el rapado: es piel).
  const rv = s === 'rapado' ? r : r * volK(a);
  const cap = (top: number, color: string, extra = 0) =>
    shape(g, color, () => {
      if (view === 'back') g.arc(0, hy, rv + 1 + extra, 0, Math.PI * 2);
      else if (view === 'side') {
        g.arc(-1.5, hy - 1, rv + 1 + extra, Math.PI * 0.62, Math.PI * 1.95);
        g.quadraticCurveTo(r * 0.6, hy - r * top, r * 0.2, hy - r * 0.15);
        g.closePath();
      } else {
        g.arc(0, hy - 1.5, rv + 1 + extra, Math.PI * 0.92, Math.PI * 2.08);
        g.quadraticCurveTo(r * 0.4, hy - r * top, 0, hy - r * 0.45);
        g.quadraticCurveTo(-r * 0.5, hy - r * top, -r - 1, hy - 1);
        g.closePath();
      }
    });
  switch (s) {
    case 'rapado':
      cap(0.55, P.skinD);
      break;
    case 'capucha':
      shape(g, P.trim, () => {
        if (view === 'back') g.arc(0, hy, r * 1.25, 0, Math.PI * 2);
        else {
          g.arc(view === 'side' ? -2 : 0, hy, r * 1.25, Math.PI * (view === 'side' ? 0.55 : 0.82), Math.PI * (view === 'side' ? 2.0 : 2.18));
          g.closePath();
        }
      });
      g.strokeStyle = tone(P.trimD);
      g.lineWidth = 2;
      g.beginPath();
      if (view !== 'back') g.arc(view === 'side' ? -2 : 0, hy + 1, r * 1.02, Math.PI * (view === 'side' ? 1.2 : 1.05), Math.PI * (view === 'side' ? 1.95 : 1.95));
      g.stroke();
      break;
    case 'rizos': {
      const n = view === 'back' ? 8 : 6;
      g.beginPath();
      for (let k = 0; k < n; k++) {
        const ang = view === 'back' ? (k / n) * Math.PI * 2 : Math.PI * (0.95 + (k * 1.1) / (n - 1));
        const cx = (view === 'side' ? -2 : 0) + Math.cos(ang) * rv * 0.9;
        const cy = hy - 1 + Math.sin(ang) * rv * 0.9;
        g.moveTo(cx + rv * 0.45, cy);
        g.arc(cx, cy, rv * 0.45, 0, Math.PI * 2);
      }
      g.fillStyle = tone(P.hair);
      g.fill();
      g.strokeStyle = tone(INK);
      g.lineWidth = LINE;
      g.stroke();
      if (view === 'back') cap(0.4, P.hair, -2);
      break;
    }
    case 'cresta':
      cap(0.5, P.skinD, -1);
      shape(g, P.hair, () => g.roundRect(view === 'side' ? -r * 0.4 : -3.2, hy - r - 7 * volK(a), view === 'side' ? r * 1.2 : 6.4, view === 'back' ? r * 2.2 : 10 * volK(a), 3));
      if (a.streaks !== 'ninguna') shape(g, a.streakColor, () => g.roundRect(view === 'side' ? -r * 0.4 : -3.2, hy - r - 7 * volK(a), view === 'side' ? r * 1.2 : 6.4, 3.2, 1.6), false);
      break;
    default:
      cap(s === 'corto' ? 0.7 : 0.55, P.hair);
  }
  // Brillo del pelo (luz del noroeste).
  if (s !== 'rapado' && s !== 'capucha') {
    g.strokeStyle = tone(P.hairL);
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(view === 'side' ? -3 : -2, hy - 2, r * 0.72, Math.PI * 1.15, Math.PI * 1.45);
    g.stroke();
  }
  // 0.9.1: raya, flequillo y mechas (no con el rapado ni la capucha).
  if (s !== 'rapado' && s !== 'capucha' && s !== 'cresta') hairDetails(g, a, P, hy, rv, view);
  // Piezas que asoman.
  if (s === 'mono') shape(g, P.hair, () => g.arc(view === 'side' ? -r * 0.9 : 0, hy - r * (view === 'side' ? 0.55 : 1.05), r * 0.42, 0, Math.PI * 2));
  if ((s === 'coleta' || s === 'trenza') && view !== 'front') {
    const x0 = view === 'side' ? -r * 1.05 : 0;
    const tail = (s === 'trenza' ? r * 2 : r * 1.5) * lenK(a);
    shape(g, P.hairD, () => g.roundRect(x0 - 3, hy - 2, 6, tail, 3));
    if (a.streaks === 'puntas') shape(g, a.streakColor, () => g.roundRect(x0 - 3, hy - 2 + tail * 0.65, 6, tail * 0.35, 3), false);
    if (s === 'trenza') {
      g.strokeStyle = tone(INK);
      g.lineWidth = 1.2;
      g.beginPath();
      for (let k = 1; k < Math.max(2, Math.round(4 * lenK(a))); k++) {
        g.moveTo(x0 - 3, hy - 2 + k * r * 0.45);
        g.lineTo(x0 + 3, hy - 2 + k * r * 0.45 + 2);
      }
      g.stroke();
    }
  }
  if (a.accessory === 'cinta' && s !== 'capucha') {
    g.strokeStyle = tone(P.trim);
    g.lineWidth = 3;
    g.beginPath();
    if (view === 'side') g.arc(-1.5, hy - 1, r + 0.5, Math.PI * 1.02, Math.PI * 1.9);
    else g.arc(0, hy - 1, r + 0.5, Math.PI * 1.05, Math.PI * 1.95);
    g.stroke();
  }
  if (shift) g.restore();
}

/**
 * Raya, flequillo y mechas sobre el casco del pelo (0.9.1). `view` ya viene sin los 3/4 (el pelo de 3/4 es el de
 * frente o el de espaldas, corrido).
 */
function hairDetails(g: CanvasRenderingContext2D, a: Appearance, P: Palette, hy: number, r: number, view: 'front' | 'side' | 'back') {
  // Raya: una línea del color oscuro del pelo, en medio o a un lado.
  if (a.hairPart !== 'ninguna' && view !== 'side') {
    const px = a.hairPart === 'centro' ? 0 : view === 'back' ? r * 0.38 : -r * 0.38;
    g.strokeStyle = tone(P.hairD);
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(px, hy - r - 0.5);
    g.quadraticCurveTo(px * 1.05, hy - r * 0.8, px * 1.15, hy - r * (view === 'back' ? 0.2 : 0.55));
    g.stroke();
  } else if (a.hairPart !== 'ninguna' && view === 'side') {
    g.strokeStyle = tone(P.hairD);
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(-1.5, hy - 1, r * 0.92, Math.PI * 1.3, Math.PI * 1.72);
    g.stroke();
  }
  // Flequillo: sobre la frente (de frente) o asomando delante (de lado).
  if (a.fringe !== 'ninguno' && view !== 'back') {
    const deep = a.fringe === 'largo' ? 0.2 : a.fringe === 'lado' ? 0.38 : 0.45;
    shape(g, P.hair, () => {
      if (view === 'side') {
        g.moveTo(r * 0.05, hy - r * 0.95);
        g.quadraticCurveTo(r * 0.85, hy - r * 0.85, r * 0.95, hy - r * deep);
        g.quadraticCurveTo(r * 0.55, hy - r * (deep + 0.12), r * 0.2, hy - r * 0.55);
        g.closePath();
      } else if (a.fringe === 'recto') {
        g.moveTo(-r * 0.78, hy - r * 0.62);
        g.quadraticCurveTo(0, hy - r * 1.1, r * 0.78, hy - r * 0.62);
        g.lineTo(r * 0.74, hy - r * deep);
        g.lineTo(-r * 0.74, hy - r * deep);
        g.closePath();
      } else {
        // De lado o largo: cae en diagonal hacia un ojo.
        g.moveTo(-r * 0.8, hy - r * 0.6);
        g.quadraticCurveTo(0, hy - r * 1.12, r * 0.82, hy - r * 0.55);
        g.quadraticCurveTo(r * 0.2, hy - r * 0.5, -r * 0.55, hy - r * deep);
        g.closePath();
      }
    });
  }
  // Mechas: mechones sobre el casco, un mechón delante o las puntas (las de la melena y la coleta van detrás).
  if (a.streaks === 'mechones') {
    g.strokeStyle = tone(a.streakColor);
    g.lineWidth = 2.2;
    g.beginPath();
    const cx = view === 'side' ? -1.5 : 0;
    for (const [k, a0, a1] of [[0.86, 1.12, 1.3], [0.7, 1.42, 1.62], [0.84, 1.7, 1.86]] as const) {
      g.moveTo(cx + Math.cos(Math.PI * a0) * r * k, hy - 1 + Math.sin(Math.PI * a0) * r * k);
      g.arc(cx, hy - 1, r * k, Math.PI * a0, Math.PI * a1);
    }
    g.stroke();
  } else if (a.streaks === 'frontal' && view !== 'back') {
    g.strokeStyle = tone(a.streakColor);
    g.lineWidth = 3;
    g.beginPath();
    const x = view === 'side' ? r * 0.55 : -r * 0.55;
    g.moveTo(x * 0.6, hy - r * 0.95);
    g.quadraticCurveTo(x * 1.15, hy - r * 0.55, x * 1.2, hy - r * 0.05);
    g.stroke();
  } else if (a.streaks === 'puntas' && a.hairStyle !== 'melena') {
    // Pelo corto: las puntas son el borde del casco.
    g.strokeStyle = tone(a.streakColor);
    g.lineWidth = 2;
    g.beginPath();
    if (view === 'back') g.arc(0, hy, r + 0.2, Math.PI * 0.05, Math.PI * 0.95);
    else if (view === 'side') g.arc(-1.5, hy - 1, r + 0.2, Math.PI * 0.62, Math.PI * 1.0);
    else {
      g.arc(0, hy - 1.5, r + 0.2, Math.PI * 0.92, Math.PI * 1.08);
      g.moveTo(Math.cos(Math.PI * 1.92) * (r + 0.2), hy - 1.5 + Math.sin(Math.PI * 1.92) * (r + 0.2));
      g.arc(0, hy - 1.5, r + 0.2, Math.PI * 1.92, Math.PI * 2.08);
    }
    g.stroke();
  }
}

/** Calcomanías de una ranura: centradas en (cx, cy), movidas en décimas de `reach` y de lado `size` (por su escala). */
function drawDecals(g: CanvasRenderingContext2D, look: Appearance, slot: PieceSlotGen, cx: number, cy: number, reach: number, size: number, squash: number) {
  for (const d of look.decals) {
    if (d.slot !== slot) continue;
    const img = decalImage(d.id);
    if (!img) continue;
    const s = size * d.s;
    const prev = g.globalAlpha;
    if (gray > 0) g.globalAlpha = prev * (1 - gray * 0.6);
    g.drawImage(img, cx + (d.x / 10) * reach - (s * squash) / 2, cy + (d.y / 10) * reach - s / 2, s * squash, s);
    g.globalAlpha = prev;
  }
}

function face(g: CanvasRenderingContext2D, P: Palette, hy: number, r: number, view: 'front' | 'front34' | 'side', blink: boolean, dead: boolean) {
  g.fillStyle = tone('rgba(28,18,14,0.92)');
  g.strokeStyle = tone('rgba(28,18,14,0.92)');
  g.lineWidth = 1.6;
  /** Ojo en x; `k` < 1 lo estrecha (el ojo lejano de 3/4, que se ve de canto). */
  const eye = (x: number, k = 1) => {
    if (dead) {
      g.beginPath();
      g.moveTo(x - 2 * k, hy - 1);
      g.lineTo(x + 2 * k, hy + 3);
      g.moveTo(x + 2 * k, hy - 1);
      g.lineTo(x - 2 * k, hy + 3);
      g.stroke();
    } else if (blink) {
      g.beginPath();
      g.moveTo(x - 2.2 * k, hy + 1.5);
      g.lineTo(x + 2.2 * k, hy + 1.5);
      g.stroke();
    } else {
      g.beginPath();
      g.ellipse(x, hy + 1.2, 1.9 * k, 2.6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = tone('rgba(255,255,255,0.85)');
      g.beginPath();
      g.arc(x - 0.6, hy + 0.2, 0.7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = tone('rgba(28,18,14,0.92)');
    }
  };
  if (view === 'front') {
    eye(-r * 0.36);
    eye(r * 0.36);
    // Mejillas.
    g.fillStyle = tone('rgba(200,90,70,0.18)');
    g.beginPath();
    g.ellipse(-r * 0.55, hy + r * 0.38, 2.6, 1.5, 0, 0, Math.PI * 2);
    g.ellipse(r * 0.55, hy + r * 0.38, 2.6, 1.5, 0, 0, Math.PI * 2);
    g.fill();
  } else if (view === 'front34') {
    // La cara gira hacia el este: el ojo cercano cerca del centro y el lejano, estrecho, junto al borde.
    eye(r * 0.04);
    eye(r * 0.68, 0.62);
    g.fillStyle = tone('rgba(200,90,70,0.18)');
    g.beginPath();
    g.ellipse(-r * 0.22, hy + r * 0.38, 2.6, 1.5, 0, 0, Math.PI * 2);
    g.ellipse(r * 0.82, hy + r * 0.38, 1.4, 1.4, 0, 0, Math.PI * 2);
    g.fill();
    // La nariz apunta hacia donde mira.
    g.strokeStyle = tone(P.skinD);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(r * 0.4, hy + 2.3);
    g.lineTo(r * 0.56, hy + 4.6);
    g.lineTo(r * 0.38, hy + 5.5);
    g.stroke();
  } else {
    eye(r * 0.5);
    g.strokeStyle = tone(P.skinD);
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(r * 0.95, hy + 2);
    g.lineTo(r * 1.08, hy + 4);
    g.lineTo(r * 0.92, hy + 5);
    g.stroke();
  }
}

/** Torso con la prenda elegida; devuelve el color de las mangas. */
function torso(g: CanvasRenderingContext2D, a: Appearance, P: Palette, top: number, hip: number, w: number, view: View): string {
  const style = a.outfitStyle;
  const hw = w / 2;
  // 0.9.1: los hombros pueden ser más anchos o más estrechos que la cadera.
  const hs = hw * a.shoulders;
  const front = view === 'front' || view === 'front34';
  // De 3/4 de frente, la línea del pecho (botones, escote, hebilla) se corre hacia el este.
  const cx = view === 'front34' ? hw * 0.3 : 0;
  const hem = style === 'tunica' ? hip + 9 : style === 'vestido' ? hip + 15 : style === 'abrigo' ? hip + 14 : style === 'poncho' ? hip + 5 : style === 'harapos' ? hip + 8 : style === 'cruzada' ? hip + 4 : hip + 2;
  const flare = style === 'vestido' ? 6 : style === 'tunica' ? 2 : style === 'abrigo' ? 3 : style === 'harapos' ? 3 : 0;
  shape(g, P.cloth, () => {
    g.moveTo(-hs + 2, top);
    g.quadraticCurveTo(-hs - 1, top + 2, -hs, top + 8);
    if (style === 'harapos') {
      // Bajo deshilachado: dientes irregulares.
      g.lineTo(-hw - flare, hem - 2);
      const n = 6;
      for (let i = 1; i <= n; i++) g.lineTo(-hw - flare + ((2 * (hw + flare)) / n) * (i - 0.5), hem + (i % 2 ? 3 : -1));
      g.lineTo(hw + flare, hem - 2);
    } else if (style === 'poncho') {
      // Poncho: cae en pico desde los hombros.
      g.lineTo(-hs - 5, top + 15);
      g.lineTo(0, hem + 4);
      g.lineTo(hs + 5, top + 15);
    } else {
      g.lineTo(-hw - flare, hem);
      g.lineTo(hw + flare, hem);
    }
    g.lineTo(hs, top + 8);
    g.quadraticCurveTo(hs + 1, top + 2, hs - 2, top);
    g.closePath();
  });
  // Lado en sombra (este).
  g.fillStyle = tone(P.clothD);
  g.globalAlpha = 0.55;
  g.beginPath();
  g.moveTo(hs * 0.35, top + 1);
  g.lineTo(hs - 1, top + 4);
  g.lineTo(hw + flare - 1, hem - 1);
  g.lineTo(hw * 0.35 + flare * 0.4, hem - 1);
  g.closePath();
  g.fill();
  g.globalAlpha = 1;
  // Detalles de cada prenda.
  if (style === 'chaqueta' && front) {
    shape(g, lighten(a.trim, 0.35), () => {
      g.moveTo(cx - 3.5, top);
      g.lineTo(cx + 3.5, top);
      g.lineTo(cx + 2, hem);
      g.lineTo(cx - 2, hem);
      g.closePath();
    }, false);
    g.strokeStyle = tone(P.clothD);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - 3.5, top);
    g.lineTo(cx - 6, top + 9);
    g.moveTo(cx + 3.5, top);
    g.lineTo(cx + 6, top + 9);
    g.stroke();
  }
  if (style === 'peto') {
    g.strokeStyle = tone('rgba(255,240,210,0.35)');
    g.lineWidth = 1.1;
    g.setLineDash([2, 2]);
    g.beginPath();
    g.roundRect(-hw + 4, top + 5, w - 8, hip - top - 6, 3);
    g.stroke();
    g.setLineDash([]);
    if (view !== 'side') {
      // De 3/4, la hombrera lejana se ve más pequeña.
      const farW = view === 'back34' ? 5 : 6.5;
      const farE = view === 'front34' ? 5 : 6.5;
      shape(g, P.trim, () => g.ellipse(-hs + 1, top + 3, farW, farW === 5 ? 4 : 4.5, 0, 0, Math.PI * 2));
      shape(g, P.trim, () => g.ellipse(hs - 1, top + 3, farE, farE === 5 ? 4 : 4.5, 0, 0, Math.PI * 2));
    } else shape(g, P.trim, () => g.ellipse(1, top + 3, 6.5, 4.5, 0, 0, Math.PI * 2));
  }
  if (style === 'tunica' && front) {
    shape(g, P.trim, () => {
      g.moveTo(cx - 5, top);
      g.lineTo(cx, top + 8);
      g.lineTo(cx + 5, top);
      g.closePath();
    }, false);
  }
  // 0.9.1: abrigo largo abierto (se ve la camisa), chaleco (mangas de camisa), poncho a franjas, chaqueta cruzada
  // con dos filas de botones y harapos con un remiendo.
  if (style === 'abrigo' && front) {
    shape(g, lighten(a.pants, 0.3), () => {
      g.moveTo(cx - 3, top + 1);
      g.lineTo(cx + 3, top + 1);
      g.lineTo(cx + 3.5, hem);
      g.lineTo(cx - 3.5, hem);
      g.closePath();
    }, false);
    shape(g, P.trim, () => {
      g.moveTo(cx - 3, top);
      g.lineTo(cx - 8, top + 7);
      g.lineTo(cx - 3, top + 14);
      g.closePath();
      g.moveTo(cx + 3, top);
      g.lineTo(cx + 8, top + 7);
      g.lineTo(cx + 3, top + 14);
      g.closePath();
    }, false);
  }
  if (style === 'chaleco' && front) {
    shape(g, SHIRT, () => {
      g.moveTo(cx - 5, top);
      g.lineTo(cx, top + 12);
      g.lineTo(cx + 5, top);
      g.closePath();
    }, false);
    g.fillStyle = tone(P.trimD);
    for (const y of [top + 14, top + 19, top + 24]) {
      g.beginPath();
      g.arc(cx + 1.5, y, 1.1, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (style === 'poncho') {
    // Dos franjas del color del ribete, recortadas a la silueta del poncho.
    g.save();
    g.beginPath();
    g.moveTo(-hs + 2, top);
    g.lineTo(-hs - 5, top + 15);
    g.lineTo(0, hem + 4);
    g.lineTo(hs + 5, top + 15);
    g.lineTo(hs - 2, top);
    g.closePath();
    g.clip();
    g.strokeStyle = tone(P.trim);
    g.lineWidth = 2.4;
    g.beginPath();
    for (const y of [top + 10, top + 16]) {
      g.moveTo(-hs - 8, y);
      g.lineTo(hs + 8, y);
    }
    g.stroke();
    g.restore();
  }
  if (style === 'cruzada' && front) {
    g.strokeStyle = tone(P.clothD);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - hs * 0.5, top + 1);
    g.lineTo(cx + hw * 0.45, hip - 4);
    g.stroke();
    g.fillStyle = tone('#d8b45a');
    for (const [bx, by] of [[cx + 2, top + 9], [cx + 2, top + 16], [cx + 8, top + 9], [cx + 8, top + 16]] as const) {
      g.beginPath();
      g.arc(bx, by, 1.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (style === 'harapos' && view !== 'side') {
    shape(g, darken(a.pants, -0.15), () => g.roundRect(view === 'back' || view === 'back34' ? -hw + 4 : hw * 0.15, top + 11, 7, 6, 1), false);
    g.strokeStyle = tone(P.clothD);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-hw * 0.6, top + 5);
    g.lineTo(-hw * 0.3, top + 9);
    g.moveTo(hw * 0.5, hem - 7);
    g.lineTo(hw * 0.2, hem - 4);
    g.stroke();
  }
  // Cinturón o fajín (ni con capa de frente, ni con poncho, abrigo o chaqueta cruzada; con harapos, una cuerda).
  if ((style !== 'capa' || view === 'side') && style !== 'poncho' && style !== 'abrigo' && style !== 'cruzada') {
    if (style === 'harapos') shape(g, '#8a7350', () => g.rect(-hw, hip - 2.5, w, 2.4), false);
    else {
      shape(g, style === 'vestido' ? P.trim : darken(P.boots, -0.2), () => g.rect(-hw - (style === 'vestido' ? 1 : 0), hip - 3, w + (style === 'vestido' ? 2 : 0), 4.5), false);
      if (front && style !== 'vestido') shape(g, '#d8b45a', () => g.rect(cx - 2.2, hip - 3.5, 4.4, 5.5), false);
    }
  }
  return style === 'peto' ? lighten(a.pants, 0.25) : style === 'chaqueta' ? P.cloth : style === 'capa' ? lighten(a.trim, 0.3) : style === 'chaleco' ? SHIRT : P.cloth;
}

/** Dibuja la figura con los pies en (x, y) y una altura de `h` píxeles. */
// ------------------------------------------------------------------ fase 10: cara, vello, tocado y joyas
/** Dónde cae en la vista un punto de la cara de frente (x de −1 a 1): de 3/4 se comprime hacia el este; de lado, a la mejilla. */
function faceX(view: View, x: number, r: number): number {
  return view === 'front34' ? r * (0.3 + x * 0.55) : view === 'side' ? r * (0.55 + x * 0.25) : x * r;
}

function faceExtras(g: CanvasRenderingContext2D, a: Appearance, P: Palette, hy: number, r: number, view: View) {
  if (a.jewel === 'pendientes') {
    g.fillStyle = tone(GOLD);
    for (const x of view === 'front' ? [-r * 0.98, r * 0.98] : view === 'front34' ? [-r * 0.8] : [-3]) {
      g.beginPath();
      g.arc(x, hy + 6.5, 1.6, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Marcas (posición libre): pintura y tatuajes en su color; cicatrices, pecas y lunares, de la piel.
  for (const m of a.marks) {
    const x = faceX(view, m.x / 10, r * 0.8);
    const y = hy + (m.y / 10) * r * 0.75;
    g.fillStyle = tone(m.color);
    g.strokeStyle = tone(m.color);
    g.lineWidth = 1.3;
    if (m.k === 'pintura' || m.k === 'sangre') {
      g.globalAlpha = 0.85;
      g.fillRect(x - 4.5, y - 1.2, 9, 2.2);
      g.fillRect(x - 3.8, y + 2, 7.6, 1.8);
      g.globalAlpha = 1;
    } else if (m.k === 'cicatriz' || m.k === 'tatuaje') {
      g.beginPath();
      g.moveTo(x - 2.2, y - 3);
      g.lineTo(x + 2.2, y + 3);
      if (m.k === 'tatuaje') g.arc(x, y, 2.2, 0, Math.PI * 1.4);
      g.stroke();
    } else {
      for (const [dx, dy] of m.k === 'pecas' ? [[0, 0], [2.4, 0.9], [-2.2, 1.2], [1, 2.6]] : [[0, 0]]) {
        g.beginPath();
        g.arc(x + dx, y + dy, m.k === 'lunar' ? 1.1 : 0.65, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // Barba y bigote, del color del pelo (de lado, solo la mitad que se ve).
  const cx = faceX(view, 0, r);
  const half = view === 'side' ? r * 0.45 : view === 'front34' ? r * 0.7 : r * 0.78;
  if (a.beard !== 'ninguna') {
    g.globalAlpha = a.beard === 'sombra' ? 0.32 : 1;
    shape(g, a.beard === 'sombra' ? P.hair : P.hairD, () => {
      if (a.beard === 'perilla') g.roundRect(cx - 3.2, hy + r * 0.62, 6.4, r * 0.5, 3);
      else {
        const drop = a.beard === 'larga' ? r * 0.75 : a.beard === 'corta' ? r * 0.18 : 0;
        g.moveTo(cx - half, hy + r * 0.15);
        g.quadraticCurveTo(cx - half, hy + r * 0.95 + drop * 0.5, cx, hy + r + drop);
        g.quadraticCurveTo(cx + half, hy + r * 0.95 + drop * 0.5, cx + half, hy + r * 0.15);
        g.quadraticCurveTo(cx + half * 0.6, hy + r * 0.62, cx, hy + r * 0.62);
        g.quadraticCurveTo(cx - half * 0.6, hy + r * 0.62, cx - half, hy + r * 0.15);
      }
    }, a.beard !== 'sombra');
    g.globalAlpha = 1;
  }
  if (a.moustache !== 'ninguno') {
    const mw = view === 'side' ? 3.2 : 5.2;
    shape(g, P.hairD, () => {
      g.roundRect(cx - mw, hy + r * 0.42, mw * 2, a.moustache === 'fino' ? 1.6 : 2.8, 1.4);
      if (a.moustache === 'herradura') {
        g.rect(cx - mw, hy + r * 0.42, 1.8, r * 0.45);
        if (view !== 'side') g.rect(cx + mw - 1.8, hy + r * 0.42, 1.8, r * 0.45);
      }
    }, false);
  }
  // Gafas, parche y antifaz sobre los ojos.
  if (a.glasses === 'ninguna') return;
  const eyes = view === 'front' ? [-r * 0.36, r * 0.36] : view === 'front34' ? [r * 0.04, r * 0.68] : [r * 0.5];
  const ey = hy + 1.2;
  g.lineWidth = a.glasses === 'taller' ? 2.2 : 1.4;
  g.strokeStyle = tone(a.glasses === 'taller' ? '#a07a3a' : 'rgba(28,18,14,0.95)');
  if (a.glasses === 'antifaz') {
    shape(g, '#231d1f', () => g.roundRect(eyes[0] - 5, ey - 3.6, eyes[eyes.length - 1] - eyes[0] + 10, 7.2, 3.6), false);
    return;
  }
  if (a.glasses === 'parche') {
    const x = eyes[eyes.length - 1];
    shape(g, '#2a2420', () => g.ellipse(x, ey, 3.6, 3.2, 0, 0, Math.PI * 2), false);
    g.beginPath();
    g.moveTo(x - 3, ey - 2.4);
    g.lineTo(-r * 0.9, hy - r * 0.45);
    g.stroke();
    return;
  }
  g.beginPath();
  for (const x of eyes) {
    if (a.glasses === 'cuadradas') g.rect(x - 3.6, ey - 3, 7.2, 6);
    else {
      g.moveTo(x + 3.8, ey);
      g.arc(x, ey, 3.8, 0, Math.PI * 2);
    }
  }
  if (eyes.length === 2) {
    g.moveTo(eyes[0] + 3.6, ey);
    g.lineTo(eyes[1] - 3.6, ey);
  }
  g.stroke();
}

/** Tocado sobre el pelo, en las cinco vistas (la capucha ya cubre la cabeza: no lleva). */
function headwear(g: CanvasRenderingContext2D, a: Appearance, P: Palette, hy: number, r: number, view: View) {
  if (a.hat === 'ninguno' || a.hairStyle === 'capucha') return;
  const sx = view === 'side' ? 1 : view === 'front34' ? 0.5 : view === 'back34' ? -0.5 : 0;
  const top = hy - r;
  switch (a.hat) {
    case 'gorro':
      shape(g, P.trim, () => g.ellipse(sx, hy - r * 0.42, r * 1.02, r * 0.66, 0, Math.PI, Math.PI * 2));
      shape(g, P.trimD, () => g.roundRect(sx - r * 1.04, hy - r * 0.5, r * 2.08, 5, 2.5));
      break;
    case 'sombrero':
      shape(g, '#5e4630', () => g.ellipse(sx, hy - r * 0.42, r * 1.55, 3.6, 0, 0, Math.PI * 2));
      shape(g, '#6b5238', () => g.roundRect(sx - r * 0.72, top - 6, r * 1.44, r * 0.62 + 6, [5, 5, 1, 1]));
      break;
    case 'panuelo':
      shape(g, P.trim, () => g.roundRect(sx - r * 1.0, hy - r * 0.66, r * 2.0, 6, 3));
      if (view !== 'front') shape(g, P.trimD, () => g.roundRect(view === 'back34' ? sx + r * 0.6 : sx - r * 1.05, hy - r * 0.6, 4, 10, 2));
      break;
    case 'corona':
      shape(g, GOLD, () => {
        const y0 = hy - r * 0.68;
        g.moveTo(sx - r * 0.8, y0);
        for (let i = 0; i <= 4; i++) g.lineTo(sx - r * 0.8 + (i * r * 1.6) / 4, i % 2 ? y0 - 9 : y0 - 3);
        g.lineTo(sx + r * 0.8, y0);
        g.closePath();
      });
      break;
    case 'laurel':
      g.fillStyle = tone('#8a8f3a');
      for (let i = -3; i <= 3; i++) {
        g.beginPath();
        g.ellipse(sx + i * r * 0.26, hy - r * 0.62 - Math.cos(i * 0.4) * 3, 3, 1.5, i * 0.5, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'yelmo':
      shape(g, '#9aa0a6', () => g.ellipse(sx, hy - r * 0.18, r * 1.05, r * 0.92, 0, Math.PI, Math.PI * 2));
      if (view === 'front' || view === 'front34') shape(g, '#7d838a', () => g.rect(faceX(view, 0, r) - 1.6, hy - r * 0.2, 3.2, r * 0.55), false);
      g.strokeStyle = tone('#8c3b2e');
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(sx - (view === 'side' ? r * 0.7 : 0), top - 2);
      g.lineTo(sx + (view === 'side' ? r * 0.5 : 0), top - 6);
      g.stroke();
      break;
    case 'velo':
      g.globalAlpha = 0.85;
      shape(g, '#2a2430', () => {
        g.moveTo(sx - r * 1.1, hy + r * 1.2);
        g.quadraticCurveTo(sx - r * 1.25, top - 4, sx, top - 3);
        g.quadraticCurveTo(sx + r * 1.25, top - 4, sx + r * 1.1, hy + r * 1.2);
        g.quadraticCurveTo(sx + r * 0.9, hy - r * 0.2, sx, hy - r * 0.55);
        g.quadraticCurveTo(sx - r * 0.9, hy - r * 0.2, sx - r * 1.1, hy + r * 1.2);
      }, false);
      g.globalAlpha = 1;
      break;
  }
}

/** Joyas del cuello y el pecho (de frente y de 3/4); el brazalete va en la muñeca. */
function jewel(g: CanvasRenderingContext2D, a: Appearance, top: number, w: number, view: View) {
  if (a.jewel === 'ninguna' || a.jewel === 'brazalete') return;
  const cx = view === 'front34' ? 2 : 0;
  if (a.jewel === 'pendientes') return;
  g.strokeStyle = tone(GOLD);
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(cx - w * 0.22, top + 1);
  g.quadraticCurveTo(cx, top + 8, cx + w * 0.22, top + 1);
  g.stroke();
  if (a.jewel === 'colmillos') {
    g.fillStyle = tone('#efe7da');
    for (const dx of [-4, 0, 4]) {
      g.beginPath();
      g.moveTo(cx + dx - 1.5, top + 5.5);
      g.lineTo(cx + dx + 1.5, top + 5.5);
      g.lineTo(cx + dx, top + 10);
      g.fill();
    }
  } else if (a.jewel === 'medalla' || a.jewel === 'brujula' || a.jewel === 'insignia') {
    shape(g, a.jewel === 'brujula' ? '#e6dcc6' : GOLD, () => (a.jewel === 'insignia' ? g.roundRect(cx - w * 0.28, top + 8, 5, 5, 1) : g.arc(cx, top + 9.5, 3.4, 0, Math.PI * 2)));
  }
}

export function drawFigure(g: CanvasRenderingContext2D, look: Appearance, x: number, y: number, h: number, pose: Pose) {
  const P = palette(look);
  const view = VIEW_OF[pose.facing];
  /** Vista de 3/4: el lado lejano (este de frente, oeste de espaldas) queda detrás y en parte tapado. */
  const q = view === 'front34' || view === 'back34';
  const climbing = pose.climbing && pose.moving && !pose.swimming;
  const speed = climbing ? STRIDE.climb : pose.running ? STRIDE.run : STRIDE.walk;
  const ph = pose.moving ? pose.t * speed : 0;
  // Trepando, zancada corta y los brazos que se alternan hacia arriba (`reach`).
  const swing = pose.moving ? Math.sin(ph) * (climbing ? 0.6 : 1) : 0;
  const reach = climbing ? Math.sin(ph) : 0;
  // Caer: de 0 (de pie) a 1 (tumbado y apagado), con las rodillas que ceden a mitad.
  const down = pose.dead ? (pose.fall === undefined ? 1 : Math.min(1, Math.max(0, pose.fall))) : 0;
  const e = easeInOut(down);
  const sink = e > 0 && e < 1 ? Math.sin(Math.PI * e) * 7 : 0;
  const bob = pose.moving ? Math.abs(Math.sin(ph)) * 2.6 : Math.sin(pose.t * BREATH) * 0.7;
  const blink = !pose.moving && pose.t % BLINK_EVERY < BLINK_MS;
  const bw = look.build;

  gray = e > 0 ? 0.85 * e : 0;
  g.save();
  g.translate(x, y);
  const k = (h / 100) * look.height;
  g.scale(k, k);
  if (e > 0) {
    g.translate(0, -8 * e);
    g.rotate((Math.PI / 2) * e);
    g.globalAlpha *= 1 - 0.25 * e;
  }
  if (MIRRORED.has(pose.facing)) g.scale(-1, 1);
  // Fase 10: pose de victoria (puños, un brazo o reverencia) y de presentación (firme, brazos cruzados o en jarras).
  const cel = pose.celebrating ? look.victory : null;
  const pres = pose.presenting && !pose.moving && !pose.dead ? look.pose : null;
  // 0.9.1: gesto de burla (solo parado y si no está celebrando).
  const tz = pose.taunt !== undefined && !pose.moving && !pose.dead && !cel && !pose.swimming ? tauntPose(look.taunt, pose.taunt, pose.t) : null;
  if (tz?.lift) g.translate(0, -tz.lift);
  if (cel && cel !== 'reverencia') g.translate(0, -Math.abs(Math.sin(pose.t * 0.008)) * 12);
  if (cel === 'reverencia' && view !== 'side') {
    g.translate(0, 2);
    g.scale(1, 0.93);
  }
  if (pose.crouched) g.scale(1, 0.78);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // Al caer, las rodillas ceden: baja la cadera y las piernas se acortan lo mismo, así los pies no se levantan.
  // 0.9.1: piernas más largas o más cortas suben o bajan todo lo de encima.
  const legUp = 31 * (look.legs - 1);
  const hip = -33 - legUp - bob + sink;
  const top = -60 - legUp - bob + sink;
  // De 3/4 el torso se ve algo más estrecho: está girado. Los brazos salen de los hombros (0.9.1: su anchura).
  const w = 28 * bw * (q ? 0.84 : 1);
  const ws = w * look.shoulders;
  const headR = 16.5;
  const hy = top - headR + 1;
  const lean = climbing ? (view === 'side' ? 0.16 : q ? 0.09 : 0) : pose.running ? (view === 'side' ? 0.1 : q ? 0.06 : 0) : cel === 'reverencia' ? (view === 'side' ? 0.34 : q ? 0.16 : 0) : tz ? (view === 'side' ? tz.lean : q ? tz.lean * 0.5 : 0) : 0;
  const legLen = 31 * look.legs - sink;
  const capeColor = look.outfitStyle === 'capa' ? P.cloth : null;

  // Capa por detrás (de frente se ve por los lados; de lado ondea; de 3/4 asoma por el lado lejano).
  if (capeColor && view !== 'back' && view !== 'back34') {
    const flap = pose.moving ? Math.sin(ph * 0.5) * 3 + (pose.running ? 6 : 3) : 0;
    shape(g, P.clothD, () => {
      if (view === 'side') {
        g.moveTo(-4, top + 1);
        g.quadraticCurveTo(-14 - flap, top + 18, -10 - flap * 1.4, -12);
        g.lineTo(2, -14);
        g.closePath();
      } else if (view === 'front34') {
        g.moveTo(-w / 2 + 1, top + 2);
        g.lineTo(-w / 2 - 2, -14);
        g.lineTo(w / 2 + 9 + flap * 0.4, -14);
        g.lineTo(w / 2 + 2, top + 2);
        g.closePath();
      } else {
        g.moveTo(-w / 2 - 1, top + 2);
        g.lineTo(-w / 2 - 6, -14);
        g.lineTo(w / 2 + 6, -14);
        g.lineTo(w / 2 + 1, top + 2);
        g.closePath();
      }
    });
  }
  // Mochila o carcaj de lado: detrás del cuerpo. De 3/4 de frente asoman por el lado lejano.
  if (view === 'side' && look.accessory === 'mochila') shape(g, '#6d5236', () => g.roundRect(-w / 2 - 6, top + 4, 9, 20, 3));
  if (view === 'side' && look.accessory === 'carcaj') shape(g, '#5a4028', () => g.roundRect(-w / 2 - 4, top - 6, 6, 28, 2));
  if (view === 'front34' && look.accessory === 'mochila') shape(g, '#6d5236', () => g.roundRect(w / 2 - 5, top + 4, 9, 19, 3));
  if (view === 'front34' && look.accessory === 'carcaj') shape(g, '#5a4028', () => g.roundRect(w / 2 - 3, top - 6, 6, 28, 2));

  g.save();
  g.rotate(lean);
  if (!pose.swimming) {
    if (view === 'side') {
      const a = swing * (pose.running ? 0.75 : 0.5);
      leg(g, P, 1, hip, legLen, -a, 10.5, true);
      leg(g, P, -1, hip, legLen, a, 10.5, false);
    } else {
      const sw = look.outfitStyle === 'mono' ? P.cloth : null;
      if (sw) {
        P.pants = sw;
        P.pantsD = darken(sw, 0.3);
      }
      if (q) {
        // De 3/4, piernas más juntas y una zancada entre la de frente y la de lado; la lejana, detrás.
        const a = swing * (pose.running ? 0.55 : 0.38);
        const farX = view === 'front34' ? 4 * bw : -4 * bw;
        // La lejana, algo más alta: queda detrás en el suelo.
        leg(g, P, farX, hip, legLen - 1.5 - Math.max(0, -swing) * 2.5, a, 10.5, true);
        leg(g, P, -farX, hip, legLen - Math.max(0, swing) * 2.5, -a, 10.5, view === 'back34');
      } else {
        const lift = 5;
        const L1 = legLen - Math.max(0, swing) * lift;
        const L2 = legLen - Math.max(0, -swing) * lift;
        leg(g, P, -6.5 * bw, hip, L1, 0.03, 10.5, false);
        leg(g, P, 6.5 * bw, hip, L2, -0.03, 10.5, true);
      }
      if (sw) {
        P.pants = look.pants;
        P.pantsD = darken(look.pants, 0.3);
      }
    }
  }
  const armLen = 25;
  // Golpe: sube rápido y descarga (curva asimétrica); 0 sin pelear.
  const strike = pose.attack === undefined ? 0 : Math.sin(Math.min(1, Math.max(0, pose.attack)) ** 0.7 * Math.PI) * 2.3;
  const armA = tz ? tz.back : cel === 'punos' ? 2.7 : cel === 'reverencia' ? -0.5 : cel === 'brazo' ? 0.06 : pose.moving ? swing * (pose.running ? 0.9 : 0.6) : 0.06;
  // El brazo de delante (de lado) es el que se alza con «un brazo».
  const frontA = cel === 'brazo' ? 2.7 : armA;
  const sleeveGuess = look.outfitStyle === 'peto' ? lighten(look.pants, 0.25) : look.outfitStyle === 'capa' ? lighten(look.trim, 0.3) : look.outfit;
  // De 3/4, los brazos se balancean en sentidos opuestos; el lejano, medio tapado por el torso.
  const qA = cel === 'punos' ? 2.7 : cel === 'reverencia' ? -0.45 : cel === 'brazo' ? 0.08 : pose.moving ? swing * (pose.running ? 0.8 : 0.5) : 0.08 + Math.sin(pose.t * BREATH) * 0.03;
  // Brazo de atrás (de lado) o el lejano (de 3/4).
  if (view === 'side') arm(g, P, 2, top + 3, armLen, climbing ? -2.2 + 0.5 * reach : armA, sleeveGuess, true);
  const farA = climbing ? 2.4 - 0.4 * reach : tz ? (view === 'front34' ? -tz.R : tz.L) : qA;
  if (q) arm(g, P, view === 'front34' ? ws / 2 - 2.5 : -ws / 2 + 2.5, top + 3, armLen - 1, view === 'front34' ? -farA : farA, sleeveGuess, true);
  const sleeve = torso(g, look, P, top, hip, w, view);
  if (view === 'front' || view === 'front34') drawDecals(g, look, 'emblema', view === 'front34' ? (w / 2) * 0.3 : 0, top + 13, w * 0.3, w * 0.46, view === 'front34' ? 0.84 : 1);
  // Espalda: capa, mochila o carcaj por encima del torso. De 3/4, la espalda queda corrida hacia el oeste.
  if (view === 'back' || view === 'back34') {
    const o = view === 'back34' ? -2 : 0;
    if (capeColor) shape(g, P.cloth, () => {
      g.moveTo(o - w / 2 - 1, top + 1);
      g.lineTo(o - w / 2 - 5, -13);
      g.lineTo(o + w / 2 + 5, -13);
      g.lineTo(o + w / 2 + 1, top + 1);
      g.closePath();
    });
    if (look.accessory === 'mochila') shape(g, '#6d5236', () => g.roundRect(o - 9, top + 5, 18, 20, 4));
    if (look.accessory === 'carcaj') {
      g.save();
      g.translate(o, 0);
      g.rotate(-0.4);
      shape(g, '#5a4028', () => g.roundRect(-3, top - 4, 7, 30, 2));
      g.restore();
    }
  }
  if (q) {
    const nearA = climbing ? 2.4 + 0.4 * reach : cel === 'brazo' ? 2.7 : tz ? (view === 'front34' ? tz.L : -tz.R) : qA + strike;
    arm(g, P, view === 'front34' ? -ws / 2 - 1.5 : ws / 2 + 1.5, top + 3, armLen, view === 'front34' ? nearA : -nearA, sleeve, view === 'back34');
    if (view === 'front34' && (look.accessory === 'mochila' || look.accessory === 'carcaj')) {
      g.strokeStyle = tone('#4a3624');
      g.lineWidth = 2.6;
      g.beginPath();
      if (look.accessory === 'mochila') {
        g.moveTo(-w / 2 + 6, top + 1);
        g.lineTo(-w / 2 + 7, top + 18);
        g.moveTo(w / 2 - 3, top + 1);
        g.lineTo(w / 2 - 4, top + 18);
      } else {
        g.moveTo(w / 2 - 1, top + 1);
        g.lineTo(-w / 2 + 5, hip - 4);
      }
      g.stroke();
    }
  }
  if (view === 'front' || view === 'back') {
    const s1 = tz ? tz.L : cel === 'punos' || cel === 'brazo' ? 2.7 : cel === 'reverencia' ? -0.5 : pres === 'brazos' ? -1.25 : climbing ? 2.5 + 0.4 * reach : 0.12 + strike + (pose.moving ? swing * 0.35 : Math.sin(pose.t * BREATH) * 0.03);
    const s2 = tz ? tz.R : cel === 'punos' ? -2.7 : cel === 'brazo' ? -0.12 : cel === 'reverencia' ? 0.5 : pres === 'brazos' ? 1.25 : pres === 'cadera' ? -0.62 : climbing ? -(2.5 - 0.4 * reach) : -0.12 + (pose.moving ? swing * 0.35 : -Math.sin(pose.t * BREATH) * 0.03);
    arm(g, P, -ws / 2 - 1.5, top + 3, armLen, s1, sleeve, false);
    arm(g, P, ws / 2 + 1.5, top + 3, armLen, s2, sleeve, true);
    if (view === 'front' && (look.accessory === 'mochila' || look.accessory === 'carcaj')) {
      g.strokeStyle = tone('#4a3624');
      g.lineWidth = 2.6;
      g.beginPath();
      if (look.accessory === 'mochila') {
        g.moveTo(-w / 2 + 5, top + 1);
        g.lineTo(-w / 2 + 6, top + 18);
        g.moveTo(w / 2 - 5, top + 1);
        g.lineTo(w / 2 - 6, top + 18);
      } else {
        g.moveTo(w / 2 - 3, top + 1);
        g.lineTo(-w / 2 + 3, hip - 4);
      }
      g.stroke();
    }
  }
  // Cabeza.
  const hx = view === 'side' ? 1 : view === 'front34' ? 0.5 : view === 'back34' ? -0.5 : 0;
  g.save();
  g.translate(hx, 0);
  hairBack(g, look, P, hy, headR, view);
  shape(g, P.skin, () => g.arc(0, hy, headR, 0, Math.PI * 2));
  if (view !== 'back' && view !== 'back34') {
    // Sombra de la cara hacia el este y orejas.
    g.fillStyle = tone(P.skinD);
    g.globalAlpha = 0.6;
    g.beginPath();
    g.arc(0, hy, headR - 1.2, -Math.PI * 0.35, Math.PI * 0.55);
    g.quadraticCurveTo(headR * 0.25, hy + 2, headR * 0.6, hy - headR * 0.8);
    g.fill();
    g.globalAlpha = 1;
    if (view === 'side') shape(g, P.skinD, () => g.ellipse(-3, hy + 2, 3, 4, 0, 0, Math.PI * 2));
    // De 3/4 de frente se ve la oreja cercana, la del oeste.
    if (view === 'front34') shape(g, P.skinD, () => g.ellipse(-headR * 0.8, hy + 2, 2.6, 3.8, 0, 0, Math.PI * 2));
    face(g, P, hy, headR, view === 'side' ? 'side' : view === 'front34' ? 'front34' : 'front', blink, pose.dead && e >= 1);
    faceExtras(g, look, P, hy, headR, view);
    if (view !== 'side') drawDecals(g, look, 'marca', view === 'front34' ? headR * 0.16 : 0, hy, headR * 0.85, headR * 0.95, view === 'front34' ? 0.85 : 1);
    // 0.9.2: gafas generadas, sobre los ojos; de lado, estrechas y hacia donde mira.
    drawDecals(g, look, 'gafas', view === 'front34' ? headR * 0.2 : view === 'side' ? headR * 0.35 : 0, hy + 1.2, headR * 0.5, headR * 2.1, view === 'front34' ? 0.82 : view === 'side' ? 0.4 : 1);
  }
  hairFront(g, look, P, hy, headR, view);
  headwear(g, look, P, hy, headR, view);
  // 0.9.2: tocado generado, encima del pelo y del gorro, en todas las vistas.
  drawDecals(g, look, 'tocado', view === 'side' ? headR * 0.15 : 0, hy - headR * 0.95, headR * 0.8, headR * 2.2, view === 'side' ? 0.7 : view === 'front34' || view === 'back34' ? 0.88 : 1);
  // De 3/4 de espaldas asoma la oreja cercana (la del este) por el borde del pelo.
  if (view === 'back34') shape(g, P.skinD, () => g.ellipse(headR * 0.9, hy + 2.5, 2.4, 3.6, 0, 0, Math.PI * 2));
  if (look.accessory === 'carcaj' && view === 'front') {
    // Plumas de las flechas asomando por el hombro.
    g.fillStyle = tone('#e8dcc0');
    for (const dx of [0, 3.5, 7]) {
      g.beginPath();
      g.moveTo(-headR - 2 + dx, top - 3);
      g.lineTo(-headR + dx, top - 11);
      g.lineTo(-headR + 2 + dx, top - 3);
      g.fill();
    }
  }
  g.restore();
  if (view !== 'back' && view !== 'back34') jewel(g, look, top, w, view);
  if (look.accessory === 'bufanda') {
    shape(g, P.trim, () => g.roundRect(-w / 2 + 3, top - 3, w - 6, 7, 3.5));
    if (view !== 'back' && view !== 'back34') shape(g, P.trimD, () => g.roundRect(view === 'side' ? -6 - (pose.moving ? 4 : 0) : view === 'front34' ? 6 : 4, top + 2, 5, 13, 2));
  }
  // Brazo de delante (de lado).
  if (view === 'side') arm(g, P, -1, top + 3, armLen, climbing ? -2.2 - 0.5 * reach : tz ? tz.front : -frontA - strike, sleeve, false);
  g.restore();
  g.restore();
  gray = 0;
}
