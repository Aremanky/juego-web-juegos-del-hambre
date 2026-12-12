import { z } from 'zod';
import { DISTRICT_COUNT, GENDERS } from '../game/districts.js';
import { FRAME_KEYS, PLAYER_COLORS } from '../game/cosmetics.js';
import {
  ACCESSORIES,
  BEARD_STYLES,
  BROW_STYLES,
  BUILDS,
  EAR_STYLES,
  EYE_COLORS,
  EYE_SHAPES,
  FACE_SHAPES,
  GLASSES_STYLES,
  GLOVE_STYLES,
  HAIR_COLORS,
  HAT_STYLES,
  JEWEL_STYLES,
  MARK_COLORS,
  MARK_KINDS,
  MAX_MARKS,
  MOUSTACHE_STYLES,
  MOUTH_STYLES,
  NOSE_STYLES,
  OUTFIT_STYLES,
  PANTS_COLORS,
  POSES,
  SKIN_TONES,
  VICTORY_POSES,
  TAUNTS,
  HAIR_PARTS,
  FRINGES,
  STREAKS,
  STREAK_COLORS,
} from '../game/appearance.js';
import { CAMEO_HAIR_STYLES } from '../game/avatar.js';

export const PortraitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('photo'), photoId: z.uuid(), v: z.number().int().min(0).max(1_000_000) }),
  z.object({ kind: z.literal('generated'), seed: z.string().min(1).max(64) }),
]);
export type Portrait = z.infer<typeof PortraitSchema>;

/** Quita caracteres de control y colapsa espacios. */
export const cleanText = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();

const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** Una marca en la cara: posición en décimas del radio de la cabeza desde su centro (x a la derecha, y abajo). */
export const MarkSchema = z.object({
  k: z.enum(MARK_KINDS),
  x: z.number().int().min(-10).max(10),
  y: z.number().int().min(-10).max(10),
  c: z.number().int().min(0).max(MARK_COLORS.length - 1).optional(),
});
export type Mark = z.infer<typeof MarkSchema>;

/** Apariencia elegida en el editor; lo que falte se deriva del retrato (ver appearanceOf). */
export const LookSchema = z.object({
  skin: z.number().int().min(0).max(SKIN_TONES.length - 1).optional(),
  hairStyle: z.enum(CAMEO_HAIR_STYLES).optional(),
  hairColor: z.number().int().min(0).max(HAIR_COLORS.length - 1).optional(),
  outfitStyle: z.enum(OUTFIT_STYLES).optional(),
  outfit: HEX.optional(),
  trim: HEX.optional(),
  pants: z.number().int().min(0).max(PANTS_COLORS.length - 1).optional(),
  accessory: z.enum(ACCESSORIES).optional(),
  build: z.enum(BUILDS).optional(),
  // 0.9.1: estatura continua (antes, de −2 a 2 en pasos de 1: siguen valiendo).
  height: z.number().min(-2).max(2).optional(),
  // 0.9.1: piel, complexión y proporciones continuas, y peinado paramétrico.
  skinTone: z.number().min(0).max(1).optional(),
  skinWarm: z.number().min(-1).max(1).optional(),
  buildW: z.number().min(-1).max(1).optional(),
  shoulders: z.number().min(-1).max(1).optional(),
  legs: z.number().min(-1).max(1).optional(),
  /** 0.11: rasgos continuos de la cara (−1 a 1; 0 es lo normal). Los saca la foto y se retocan a mano; el 3D los usa. */
  rasgos: z
    .object({
      ojosSep: z.number().min(-1).max(1).optional(),
      ojosTam: z.number().min(-1).max(1).optional(),
      ojosAlto: z.number().min(-1).max(1).optional(),
      cejasAlto: z.number().min(-1).max(1).optional(),
      narizAncho: z.number().min(-1).max(1).optional(),
      narizLargo: z.number().min(-1).max(1).optional(),
      bocaAncho: z.number().min(-1).max(1).optional(),
      bocaAlto: z.number().min(-1).max(1).optional(),
      caraAncho: z.number().min(-1).max(1).optional(),
      caraLargo: z.number().min(-1).max(1).optional(),
      menton: z.number().min(-1).max(1).optional(),
    })
    .optional(),
  hairLen: z.number().min(0).max(1).optional(),
  hairVol: z.number().min(0).max(1).optional(),
  hairPart: z.enum(HAIR_PARTS).optional(),
  fringe: z.enum(FRINGES).optional(),
  streaks: z.enum(STREAKS).optional(),
  streakColor: z.number().int().min(0).max(STREAK_COLORS.length - 1).optional(),
  // Fase 10 (Look v2): cara, vello, marcas, complementos y poses.
  face: z.enum(FACE_SHAPES).optional(),
  eyes: z.enum(EYE_SHAPES).optional(),
  eyeColor: z.number().int().min(0).max(EYE_COLORS.length - 1).optional(),
  brows: z.enum(BROW_STYLES).optional(),
  nose: z.enum(NOSE_STYLES).optional(),
  mouth: z.enum(MOUTH_STYLES).optional(),
  ears: z.enum(EAR_STYLES).optional(),
  wrinkles: z.number().int().min(0).max(2).optional(),
  beard: z.enum(BEARD_STYLES).optional(),
  moustache: z.enum(MOUSTACHE_STYLES).optional(),
  marks: z.array(MarkSchema).max(MAX_MARKS).optional(),
  hat: z.enum(HAT_STYLES).optional(),
  glasses: z.enum(GLASSES_STYLES).optional(),
  gloves: z.enum(GLOVE_STYLES).optional(),
  jewel: z.enum(JEWEL_STYLES).optional(),
  pose: z.enum(POSES).optional(),
  victory: z.enum(VICTORY_POSES).optional(),
  taunt: z.enum(TAUNTS).optional(),
});
export type Look = z.infer<typeof LookSchema>;

export const CharacterSchema = z.object({
  name: z.string().transform(cleanText).pipe(z.string().min(2, 'El nombre necesita al menos 2 caracteres').max(24)),
  gender: z.enum(GENDERS),
  /** Distrito preferido (en plantillas) o asignado (en sala). */
  district: z.number().int().min(1).max(DISTRICT_COUNT).nullable(),
  epithet: z.string().transform(cleanText).pipe(z.string().max(32)),
  bio: z.string().transform(cleanText).pipe(z.string().max(240)),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  frame: z.enum(FRAME_KEYS),
  portrait: PortraitSchema,
  look: LookSchema.nullable().optional(),
  victoryPhoto: PortraitSchema.nullable(),
});
export type Character = z.infer<typeof CharacterSchema>;

export function defaultCharacter(opts: { name?: string; gender?: 'M' | 'F'; seed?: string; color?: string } = {}): Character {
  return {
    name: opts.name && opts.name.length >= 2 ? opts.name.slice(0, 24) : 'Elegido',
    gender: opts.gender ?? 'M',
    district: null,
    epithet: '',
    bio: '',
    color: opts.color ?? PLAYER_COLORS[0],
    frame: 'laurel',
    portrait: { kind: 'generated', seed: opts.seed ?? 'ceniza' },
    victoryPhoto: null,
  };
}

/** Datos públicos que ven los demás de un participante (sin la foto de victoria). */
export type PublicCharacter = Pick<Character, 'name' | 'gender' | 'district' | 'epithet' | 'bio' | 'color' | 'frame' | 'portrait' | 'look'>;

export function toPublicCharacter(c: Character): PublicCharacter {
  return { name: c.name, gender: c.gender, district: c.district, epithet: c.epithet, bio: c.bio, color: c.color, frame: c.frame, portrait: c.portrait, look: c.look ?? null };
}

/** Plantilla guardada (API REST). */
export const TemplateUpsertSchema = z.object({ data: CharacterSchema });
export interface TemplateDTO {
  id: string;
  name: string;
  data: Character;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

