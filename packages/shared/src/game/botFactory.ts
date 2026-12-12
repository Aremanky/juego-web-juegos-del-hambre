import { Rng } from '../util/rng.js';
import { FRAME_KEYS, PLAYER_COLORS } from './cosmetics.js';
import { BOT_NAMES, EPITHETS } from './names.js';
import { botLook } from './appearance.js';
import type { Gender } from './districts.js';
import type { Character } from '../schemas/character.js';

export function pickBotName(rng: Rng, gender: Gender, taken: ReadonlySet<string>): string {
  const free = BOT_NAMES[gender].filter((n) => !taken.has(n.toLowerCase()));
  if (free.length > 0) return rng.pick(free);
  const base = rng.pick(BOT_NAMES[gender]);
  for (let i = 2; i < 100; i++) {
    const n = `${base} ${i}`;
    if (!taken.has(n.toLowerCase())) return n;
  }
  return `${base} ${rng.int(100, 999)}`;
}

export interface CreateBotOptions {
  rng: Rng;
  gender: Gender;
  district: number | null;
  takenNames: ReadonlySet<string>;
}

/** Bot nuevo: nombre, color, marco y aspecto al azar (en el juego de acción todos los bots juegan igual). */
export function createBot(o: CreateBotOptions): Character {
  const { rng } = o;
  const name = pickBotName(rng, o.gender, o.takenNames);
  const epithet = rng.chance(0.6) ? rng.pick(EPITHETS)[o.gender] : '';
  const portraitSeed = `${name}-${rng.int(0, 1e9)}`;
  return {
    name,
    gender: o.gender,
    district: o.district,
    epithet,
    bio: '',
    color: rng.pick(PLAYER_COLORS),
    frame: rng.pick(FRAME_KEYS),
    portrait: { kind: 'generated', seed: portraitSeed },
    look: botLook(portraitSeed, o.gender),
    victoryPhoto: null,
  };
}
