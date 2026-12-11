import type { PieceSlotGen } from './pieces.js';
/**
 * Apariencia del personaje animado del mapa (GDD §5.9). En el mapa nunca va la foto: va una figura con
 * piel, pelo, ropa y complementos. Lo que el jugador no elige en el editor de apariencia se deriva de
 * forma determinista de su retrato: el peinado coincide con el de su camafeo, la ropa lleva su color de
 * jugador y el ribete el de su distrito.
 */
import { Rng } from '../util/rng.js';
import { CAMEO_HAIR_STYLES, darken, type HairStyle } from './avatar.js';
import { districtById, type Gender } from './districts.js';
import type { Look, Mark, Portrait } from '../schemas/character.js';

/** Cortes de ropa: los seis de la 0.6.1 y, desde la 0.9.1, abrigo, chaleco, poncho, chaqueta cruzada y harapos. */
export const OUTFIT_STYLES = ['tunica', 'chaqueta', 'capa', 'peto', 'vestido', 'mono', 'abrigo', 'chaleco', 'poncho', 'cruzada', 'harapos'] as const;
export type OutfitStyle = (typeof OUTFIT_STYLES)[number];
export const ACCESSORIES = ['ninguno', 'bufanda', 'mochila', 'carcaj', 'cinta'] as const;
export type Accessory = (typeof ACCESSORIES)[number];
export const BUILDS = ['delgada', 'media', 'robusta'] as const;
export type Build = (typeof BUILDS)[number];

export const OUTFIT_LABEL: Record<OutfitStyle, string> = { tunica: 'Túnica', chaqueta: 'Chaqueta', capa: 'Capa', peto: 'Peto de cuero', vestido: 'Vestido', mono: 'Mono de faena', abrigo: 'Abrigo largo', chaleco: 'Chaleco', poncho: 'Poncho', cruzada: 'Chaqueta cruzada', harapos: 'Harapos' };
export const ACCESSORY_LABEL: Record<Accessory, string> = { ninguno: 'Ninguno', bufanda: 'Bufanda', mochila: 'Mochila', carcaj: 'Carcaj', cinta: 'Cinta' };
export const BUILD_LABEL: Record<Build, string> = { delgada: 'Delgada', media: 'Media', robusta: 'Robusta' };
export const HAIR_LABEL: Record<HairStyle, string> = { corto: 'Corto', melena: 'Melena', mono: 'Moño', trenza: 'Trenza', rizos: 'Rizos', cresta: 'Cresta', rapado: 'Rapado', capucha: 'Capucha', coleta: 'Coleta' };

// ---- 0.9.1: peinados paramétricos (largo, volumen, raya, flequillo y mechas), cuerpo y piel continuos.
export const HAIR_PARTS = ['ninguna', 'lado', 'centro'] as const;
export type HairPart = (typeof HAIR_PARTS)[number];
export const FRINGES = ['ninguno', 'recto', 'lado', 'largo'] as const;
export type Fringe = (typeof FRINGES)[number];
export const STREAKS = ['ninguna', 'mechones', 'puntas', 'frontal'] as const;
export type Streaks = (typeof STREAKS)[number];
/** Rubio claro, platino, cobre, rojo, azul y violeta. */
export const STREAK_COLORS = ['#e2c27a', '#e8e4da', '#b8642e', '#a8282e', '#3f6fae', '#7a4fa0'] as const;
export const HAIR_PART_LABEL: Record<HairPart, string> = { ninguna: 'Sin raya', lado: 'A un lado', centro: 'En medio' };
export const FRINGE_LABEL: Record<Fringe, string> = { ninguno: 'Sin flequillo', recto: 'Recto', lado: 'De lado', largo: 'Largo' };
export const STREAKS_LABEL: Record<Streaks, string> = { ninguna: 'Sin mechas', mechones: 'Mechones', puntas: 'Puntas', frontal: 'Mechón delante' };
export const STREAK_COLOR_LABEL = ['Rubio claro', 'Platino', 'Cobre', 'Rojo', 'Azul', 'Violeta'] as const;

// ---- Fase 10: cara, vello, marcas, complementos y poses (Look v2). Todo opcional y compatible con el de la 0.6.1.
export const FACE_SHAPES = ['ovalada', 'redonda', 'cuadrada', 'alargada', 'corazon'] as const;
export type FaceShape = (typeof FACE_SHAPES)[number];
export const EYE_SHAPES = ['almendra', 'redondos', 'rasgados', 'caidos'] as const;
export type EyeShape = (typeof EYE_SHAPES)[number];
/** Marrón oscuro, marrón, avellana, verde, azul y gris. */
export const EYE_COLORS = ['#3b2618', '#6b4423', '#8a6a2f', '#4f7a3a', '#3f6d9c', '#6f7a80'] as const;
export const BROW_STYLES = ['rectas', 'arqueadas', 'pobladas', 'finas'] as const;
export type BrowStyle = (typeof BROW_STYLES)[number];
export const NOSE_STYLES = ['recta', 'chata', 'aguilena', 'ancha'] as const;
export type NoseStyle = (typeof NOSE_STYLES)[number];
export const MOUTH_STYLES = ['neutra', 'sonrisa', 'seria', 'carnosa'] as const;
export type MouthStyle = (typeof MOUTH_STYLES)[number];
export const EAR_STYLES = ['normales', 'pequenas', 'grandes'] as const;
export type EarStyle = (typeof EAR_STYLES)[number];
export const BEARD_STYLES = ['ninguna', 'sombra', 'perilla', 'corta', 'larga'] as const;
export type BeardStyle = (typeof BEARD_STYLES)[number];
export const MOUSTACHE_STYLES = ['ninguno', 'fino', 'poblado', 'herradura'] as const;
export type MoustacheStyle = (typeof MOUSTACHE_STYLES)[number];
/** La pintura de sangre la da el logro «Primera sangre». */
export const MARK_KINDS = ['cicatriz', 'pecas', 'lunar', 'tatuaje', 'pintura', 'sangre'] as const;
export type MarkKind = (typeof MARK_KINDS)[number];
/** Tinta, ocre rojo, azul, blanco y oro (tatuajes y pintura). */
export const MARK_COLORS = ['#2b2b2b', '#8c3b2e', '#2f5d6b', '#e8e2d4', '#c49a3a'] as const;
export const MAX_MARKS = 4;
/** Corona, velo, laurel y yelmo, por logros. */
export const HAT_STYLES = ['ninguno', 'gorro', 'sombrero', 'panuelo', 'corona', 'velo', 'laurel', 'yelmo'] as const;
export type HatStyle = (typeof HAT_STYLES)[number];
/** Antifaz y gafas de taller, por logros. */
export const GLASSES_STYLES = ['ninguna', 'redondas', 'cuadradas', 'parche', 'antifaz', 'taller'] as const;
export type GlassesStyle = (typeof GLASSES_STYLES)[number];
export const GLOVE_STYLES = ['ninguno', 'cuero', 'vendas'] as const;
export type GloveStyle = (typeof GLOVE_STYLES)[number];
/** Brazalete, brújula, colmillos, insignia y medalla, por logros. */
export const JEWEL_STYLES = ['ninguna', 'collar', 'pendientes', 'brazalete', 'brujula', 'colmillos', 'insignia', 'medalla'] as const;
export type JewelStyle = (typeof JEWEL_STYLES)[number];
export const POSES = ['firme', 'brazos', 'cadera'] as const;
export type PresentPose = (typeof POSES)[number];
export const VICTORY_POSES = ['punos', 'brazo', 'reverencia'] as const;
export type VictoryPose = (typeof VICTORY_POSES)[number];
/** Gesto de burla en la partida (0.9.1): lo ven quienes te ven y no cambia nada del juego. */
export const TAUNTS = ['llamar', 'risa', 'aplauso', 'bostezo', 'hombros', 'senalar'] as const;
export type TauntStyle = (typeof TAUNTS)[number];
/** Lo que dura el gesto y la espera hasta poder repetirlo (ms de reloj de partida). */
export const TAUNT_MS = 1800;
export const TAUNT_COOLDOWN_MS = 8000;

export const FACE_LABEL: Record<FaceShape, string> = { ovalada: 'Ovalada', redonda: 'Redonda', cuadrada: 'Cuadrada', alargada: 'Alargada', corazon: 'De corazón' };
export const EYE_LABEL: Record<EyeShape, string> = { almendra: 'Almendrados', redondos: 'Redondos', rasgados: 'Rasgados', caidos: 'Caídos' };
export const EYE_COLOR_LABEL = ['Marrón oscuro', 'Marrón', 'Avellana', 'Verde', 'Azul', 'Gris'] as const;
export const BROW_LABEL: Record<BrowStyle, string> = { rectas: 'Rectas', arqueadas: 'Arqueadas', pobladas: 'Pobladas', finas: 'Finas' };
export const NOSE_LABEL: Record<NoseStyle, string> = { recta: 'Recta', chata: 'Chata', aguilena: 'Aguileña', ancha: 'Ancha' };
export const MOUTH_LABEL: Record<MouthStyle, string> = { neutra: 'Neutra', sonrisa: 'Sonrisa', seria: 'Seria', carnosa: 'Carnosa' };
export const EAR_LABEL: Record<EarStyle, string> = { normales: 'Normales', pequenas: 'Pequeñas', grandes: 'Grandes' };
export const BEARD_LABEL: Record<BeardStyle, string> = { ninguna: 'Sin barba', sombra: 'Sombra', perilla: 'Perilla', corta: 'Corta', larga: 'Larga' };
export const MOUSTACHE_LABEL: Record<MoustacheStyle, string> = { ninguno: 'Sin bigote', fino: 'Fino', poblado: 'Poblado', herradura: 'Herradura' };
export const MARK_LABEL: Record<MarkKind, string> = { cicatriz: 'Cicatriz', pecas: 'Pecas', lunar: 'Lunar', tatuaje: 'Tatuaje', pintura: 'Pintura de guerra', sangre: 'Pintura de sangre' };
export const MARK_COLOR_LABEL = ['Tinta', 'Ocre', 'Azul', 'Blanco', 'Oro'] as const;
export const HAT_LABEL: Record<HatStyle, string> = { ninguno: 'Nada', gorro: 'Gorro', sombrero: 'Sombrero', panuelo: 'Pañuelo', corona: 'Corona de ceniza', velo: 'Velo de sombra', laurel: 'Laurel', yelmo: 'Yelmo' };
export const GLASSES_LABEL: Record<GlassesStyle, string> = { ninguna: 'Nada', redondas: 'Gafas redondas', cuadradas: 'Gafas cuadradas', parche: 'Parche', antifaz: 'Antifaz', taller: 'Gafas de taller' };
export const GLOVE_LABEL: Record<GloveStyle, string> = { ninguno: 'Sin guantes', cuero: 'De cuero', vendas: 'Vendas' };
export const JEWEL_LABEL: Record<JewelStyle, string> = { ninguna: 'Nada', collar: 'Collar', pendientes: 'Pendientes', brazalete: 'Brazalete de la alianza', brujula: 'Brújula', colmillos: 'Collar de colmillos', insignia: 'Insignia', medalla: 'Medalla' };
export const POSE_LABEL: Record<PresentPose, string> = { firme: 'Firme', brazos: 'Brazos cruzados', cadera: 'Mano en la cadera' };
export const VICTORY_LABEL: Record<VictoryPose, string> = { punos: 'Puños arriba', brazo: 'Brazo alzado', reverencia: 'Reverencia' };
export const TAUNT_LABEL: Record<TauntStyle, string> = { llamar: 'Ven aquí', risa: 'Carcajada', aplauso: 'Aplauso lento', bostezo: 'Bostezo', hombros: 'Encogerse de hombros', senalar: 'Señalar y reír' };

/** Tonos de piel: [base, sombra]. */
export const SKIN_TONES = [
  ['#f4dcc4', '#d9b99d'],
  ['#f1d3b8', '#d6b296'],
  ['#e3b48e', '#c49470'],
  ['#d5a077', '#b5805a'],
  ['#c98f63', '#a8734b'],
  ['#a86e47', '#8a5635'],
  ['#7d4f33', '#623b25'],
  ['#5a3824', '#45291a'],
] as const;

export const HAIR_COLORS = [
  ['#1f1a17', '#110e0c'],
  ['#3b2a1e', '#271b12'],
  ['#5e3f26', '#432c19'],
  ['#8a5a32', '#6a4325'],
  ['#b88a4e', '#946c39'],
  ['#d8c49a', '#b8a276'],
  ['#e8e2d4', '#c4bcab'],
  ['#8c8c88', '#6d6d69'],
  ['#7a2e1f', '#5a2116'],
  ['#3e5a6e', '#2b4050'],
] as const;

export const OUTFIT_COLORS = ['#8c3b2e', '#b5652e', '#c49a3a', '#6b7a3a', '#3f6b4f', '#2f5d6b', '#3b4f7a', '#5a3f6b', '#7a3a55', '#5e574c', '#3a3633', '#c8bfae'] as const;
export const PANTS_COLORS = ['#3b342c', '#2e3238', '#4a3b2a', '#55503f', '#2b2b2b', '#5a4a3a'] as const;
const BOOTS = ['#2a1f17', '#3b2a1e', '#1c1a18'] as const;

const hexRgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbHex = ([r, g, b]: number[]) => '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const lerpHex = (a: string, b: string, t: number) => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return rgbHex(x.map((v, i) => v + (y[i] - v) * t));
};
/** Subtono: cálido (dorado) o frío (rosado). */
const WARM = '#d99a52';
const COOL = '#c98a96';

/**
 * Piel continua (0.9.1): `tone` de 0 (la más clara del muestrario) a 1 (la más oscura), entre los tonos del muestrario;
 * `warm` de −1 (frío, rosado) a 1 (cálido, dorado). En los tonos del muestrario y sin subtono da exactamente esos.
 */
export function skinOf(tone: number, warm = 0): [string, string] {
  const t = Math.min(1, Math.max(0, tone)) * (SKIN_TONES.length - 1);
  const i = Math.min(SKIN_TONES.length - 2, Math.floor(t));
  const f = t - i;
  let base: string = f === 0 ? SKIN_TONES[i][0] : lerpHex(SKIN_TONES[i][0], SKIN_TONES[i + 1][0], f);
  let shade: string = f === 0 ? SKIN_TONES[i][1] : lerpHex(SKIN_TONES[i][1], SKIN_TONES[i + 1][1], f);
  if (i === SKIN_TONES.length - 2 && f === 1) [base, shade] = [SKIN_TONES[i + 1][0], SKIN_TONES[i + 1][1]];
  const w = Math.min(1, Math.max(-1, warm));
  if (w) {
    const k = Math.abs(w) * 0.14;
    const to = w > 0 ? WARM : COOL;
    base = lerpHex(base, to, k);
    shade = lerpHex(shade, darken(to, 0.2), k);
  }
  return [base, shade];
}

export interface Appearance {
  skin: string;
  skinShade: string;
  hair: string;
  hairShade: string;
  hairStyle: HairStyle;
  /** Color principal de la ropa (por defecto, el del jugador). */
  outfit: string;
  /** Ribete, cinturón y detalles (por defecto, el color del distrito). */
  trim: string;
  outfitStyle: OutfitStyle;
  accessory: Accessory;
  pants: string;
  boots: string;
  /** Anchura del cuerpo: ~0,9 delgada, 1 media, ~1,1 robusta. */
  build: number;
  /** Estatura relativa: 0,94–1,06. */
  height: number;
  /** 0.9.1: proporciones. Anchura de hombros y largo de piernas (0,9–1,1; 1 es lo normal). */
  shoulders: number;
  legs: number;
  /** 0.11: rasgos continuos de la cara (−1 a 1, 0 lo normal), de la foto o retocados; los usa el 3D. */
  rasgos: Rasgos;
  /** 0.9.1: peinado paramétrico. Largo y volumen de 0 a 1 (0,5 es el del peinado tal cual). */
  hairLen: number;
  hairVol: number;
  hairPart: HairPart;
  fringe: Fringe;
  streaks: Streaks;
  streakColor: string;
  /** 0.9.1: piezas generadas (calcomanías de la cara o del pecho). */
  decals: { id: string; slot: PieceSlotGen; x: number; y: number; s: number }[];
  // Fase 10 (Look v2).
  face: FaceShape;
  eyes: EyeShape;
  eyeColor: string;
  brows: BrowStyle;
  nose: NoseStyle;
  mouth: MouthStyle;
  ears: EarStyle;
  wrinkles: number;
  beard: BeardStyle;
  moustache: MoustacheStyle;
  marks: AppearanceMark[];
  hat: HatStyle;
  glasses: GlassesStyle;
  gloves: GloveStyle;
  jewel: JewelStyle;
  pose: PresentPose;
  victory: VictoryPose;
  taunt: TauntStyle;
}

/** Marca con su color ya resuelto (las de la piel toman un tono más oscuro de la piel). */
/** Rasgos continuos de la cara: −1 a 1, 0 es lo normal. */
export const RASGOS = ['ojosSep', 'ojosTam', 'ojosAlto', 'cejasAlto', 'narizAncho', 'narizLargo', 'bocaAncho', 'bocaAlto', 'caraAncho', 'caraLargo', 'menton'] as const;
export type Rasgo = (typeof RASGOS)[number];
export type Rasgos = Record<Rasgo, number>;

/** Completa los rasgos que falten con 0 y recorta al margen −1..1. */
export function rasgosDe(r: Partial<Record<Rasgo, number>> | undefined | null): Rasgos {
  const out = {} as Rasgos;
  for (const k of RASGOS) {
    const v = r?.[k];
    out[k] = typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  }
  return out;
}

export interface AppearanceMark {
  k: MarkKind;
  x: number;
  y: number;
  color: string;
}

const BLOOD = '#8c1f1f';

export function resolveMarks(marks: readonly Mark[] | undefined, skinShade: string): AppearanceMark[] {
  return (marks ?? []).map((m) => ({
    k: m.k,
    x: m.x,
    y: m.y,
    color: m.k === 'sangre' ? BLOOD : m.k === 'tatuaje' || m.k === 'pintura' ? MARK_COLORS[m.c ?? (m.k === 'tatuaje' ? 0 : 1)] : darken(skinShade, m.k === 'cicatriz' ? 0.12 : 0.3),
  }));
}

/**
 * Complementos de un bot nuevo, coherentes con su semilla (GDD §5.9): barba, gafas, sombrero, guantes, joya o
 * una marca de vez en cuando. Nunca piezas de logros. Su propio azar: no cambia nada más del bot.
 */
export function botLook(seed: string, gender: Gender): Look {
  const r = new Rng('aspecto:' + seed);
  const look: Look = {};
  if (gender === 'M' && r.chance(0.35)) look.beard = r.pick(['sombra', 'perilla', 'corta', 'larga'] as const);
  if (gender === 'M' && r.chance(0.25)) look.moustache = r.pick(['fino', 'poblado', 'herradura'] as const);
  if (r.chance(0.12)) look.hat = r.pick(['gorro', 'sombrero', 'panuelo'] as const);
  if (r.chance(0.08)) look.glasses = r.pick(['redondas', 'cuadradas', 'parche'] as const);
  if (r.chance(0.15)) look.gloves = r.pick(['cuero', 'vendas'] as const);
  if (r.chance(0.15)) look.jewel = r.pick(gender === 'F' ? (['collar', 'pendientes'] as const) : (['collar'] as const));
  if (r.chance(0.2)) look.marks = [{ k: r.pick(['pecas', 'cicatriz', 'lunar', 'pintura'] as const), x: r.int(-6, 6), y: r.int(-2, 6) }];
  // 0.9.1 (al final, para no cambiar lo de antes): pelo con su largo, su volumen y a veces flequillo o mechas.
  look.hairLen = r.int(20, 85) / 100;
  look.hairVol = r.int(30, 70) / 100;
  if (r.chance(0.25)) look.fringe = r.pick(['recto', 'lado', 'largo'] as const);
  if (r.chance(0.08)) {
    look.streaks = r.pick(['mechones', 'puntas', 'frontal'] as const);
    look.streakColor = r.int(0, STREAK_COLORS.length - 1);
  }
  return look;
}

export interface AppearanceInput {
  portrait: Portrait;
  color: string;
  district: number;
  gender: Gender;
  name: string;
  look?: Look | null;
}

export function appearanceOf(a: AppearanceInput): Appearance {
  const seed = a.portrait.kind === 'generated' ? a.portrait.seed : `${a.name}:${a.portrait.photoId}`;
  // Mismo primer sorteo que el camafeo: el peinado del mapa es el de su retrato.
  const style = new Rng('camafeo:' + seed).pick(CAMEO_HAIR_STYLES);
  const r = new Rng('figura:' + seed);
  const skinIdx = r.int(1, SKIN_TONES.length - 1);
  const hairIdx = r.int(0, 8);
  const outfitStyle = r.pick(a.gender === 'F' ? (['tunica', 'vestido', 'capa', 'chaqueta', 'peto'] as const) : (['tunica', 'chaqueta', 'capa', 'peto', 'mono'] as const));
  const accessory = r.chance(0.55) ? 'ninguno' : r.pick(['bufanda', 'mochila', 'carcaj', 'cinta'] as const);
  const pants = r.pick(PANTS_COLORS);
  const boots = r.pick(BOOTS);
  const buildBase = (a.gender === 'F' ? 0.93 : 1.04) + r.int(-4, 4) / 100;
  const L = a.look ?? {};
  // 0.9.1: tono continuo y subtono; sin ellos, el del muestrario tal cual.
  const [skin, skinShade] = L.skinTone !== undefined || L.skinWarm ? skinOf(L.skinTone ?? (L.skin ?? skinIdx) / (SKIN_TONES.length - 1), L.skinWarm ?? 0) : (SKIN_TONES[L.skin ?? skinIdx] ?? SKIN_TONES[skinIdx]);
  const [hair, hairShade] = HAIR_COLORS[L.hairColor ?? hairIdx] ?? HAIR_COLORS[hairIdx];
  // 0.9.1: complexión continua (de −1, delgada, a 1, robusta); sin ella, la de los tres pasos.
  const build = L.buildW !== undefined ? buildBase + (L.buildW < 0 ? 0.08 : 0.1) * L.buildW : L.build === 'delgada' ? buildBase - 0.08 : L.build === 'robusta' ? buildBase + 0.1 : buildBase;
  // Fase 10: la cara se deriva de la semilla (su propio azar: lo de antes no cambia); los complementos, si no
  // se han elegido, no se llevan.
  const fr = new Rng('rostro:' + seed);
  const face = fr.pick(FACE_SHAPES);
  const eyes = fr.pick(EYE_SHAPES);
  const eyeIdx = fr.int(0, EYE_COLORS.length - 1);
  const brows = fr.pick(BROW_STYLES);
  const nose = fr.pick(NOSE_STYLES);
  const mouth = fr.chance(0.6) ? 'neutra' : fr.pick(MOUTH_STYLES);
  const pose = fr.pick(POSES);
  const victory = fr.pick(VICTORY_POSES);
  return {
    face: L.face ?? face,
    eyes: L.eyes ?? eyes,
    eyeColor: EYE_COLORS[L.eyeColor ?? eyeIdx] ?? EYE_COLORS[eyeIdx],
    brows: L.brows ?? brows,
    nose: L.nose ?? nose,
    mouth: L.mouth ?? mouth,
    ears: L.ears ?? 'normales',
    wrinkles: L.wrinkles ?? 0,
    beard: L.beard ?? 'ninguna',
    moustache: L.moustache ?? 'ninguno',
    marks: resolveMarks(L.marks, skinShade),
    hat: L.hat ?? 'ninguno',
    glasses: L.glasses ?? 'ninguna',
    gloves: L.gloves ?? 'ninguno',
    jewel: L.jewel ?? 'ninguna',
    pose: L.pose ?? pose,
    victory: L.victory ?? victory,
    // Su propio azar: añadirlo no cambia nada de lo que ya salía de la semilla.
    taunt: L.taunt ?? new Rng('burla:' + seed).pick(TAUNTS),
    skin,
    skinShade,
    hair,
    hairShade,
    hairStyle: L.hairStyle ?? style,
    outfit: L.outfit ?? a.color,
    trim: L.trim ?? districtById(a.district)?.color ?? '#8f877b',
    outfitStyle: L.outfitStyle ?? outfitStyle,
    accessory: L.accessory ?? accessory,
    pants: PANTS_COLORS[L.pants ?? -1] ?? pants,
    boots,
    build,
    height: 1 + (L.height ?? 0) * 0.03,
    shoulders: 1 + (L.shoulders ?? 0) * 0.1,
    legs: 1 + (L.legs ?? 0) * 0.1,
    rasgos: rasgosDe(L.rasgos),
    hairLen: L.hairLen ?? 0.5,
    hairVol: L.hairVol ?? 0.5,
    hairPart: L.hairPart ?? 'ninguna',
    fringe: L.fringe ?? 'ninguno',
    streaks: L.streaks ?? 'ninguna',
    streakColor: STREAK_COLORS[L.streakColor ?? 0] ?? STREAK_COLORS[0],
    decals: (L.decals ?? []).map((d) => ({ id: d.id, slot: d.slot, x: d.x, y: d.y, s: d.s ?? 1 })),
  };
}
