import { describe, expect, it } from 'vitest';
import { appearanceOf, HAIR_COLORS, SKIN_TONES, STREAK_COLORS, skinOf } from './appearance.js';
import { avatarSvg } from './avatar.js';
import { LookSchema } from '../schemas/character.js';

const base = { portrait: { kind: 'generated' as const, seed: 'semilla' }, color: '#3b4f7a', district: 7, gender: 'F' as const, name: 'Iria' };

describe('apariencia del personaje', () => {
  it('sin elegir nada se deriva del retrato y es siempre la misma', () => {
    expect(appearanceOf(base)).toEqual(appearanceOf(base));
    expect(appearanceOf(base).outfit).toBe('#3b4f7a');
  });

  it('lo elegido en el editor manda sobre lo derivado', () => {
    const a = appearanceOf({ ...base, look: { skin: 0, hairColor: 9, hairStyle: 'trenza', outfitStyle: 'capa', accessory: 'carcaj', outfit: '#8c3b2e', build: 'robusta', height: 2 } });
    expect(a.skin).toBe(SKIN_TONES[0][0]);
    expect(a.hair).toBe(HAIR_COLORS[9][0]);
    expect(a.hairStyle).toBe('trenza');
    expect(a.outfitStyle).toBe('capa');
    expect(a.accessory).toBe('carcaj');
    expect(a.outfit).toBe('#8c3b2e');
    expect(a.build).toBeGreaterThan(appearanceOf(base).build);
    expect(a.height).toBeCloseTo(1.06);
  });

  it('el esquema rechaza valores fuera de las listas', () => {
    expect(LookSchema.safeParse({ skin: 3, hairStyle: 'rizos' }).success).toBe(true);
    expect(LookSchema.safeParse({ skin: 99 }).success).toBe(false);
    expect(LookSchema.safeParse({ outfit: 'rojo' }).success).toBe(false);
    expect(LookSchema.safeParse({ accessory: 'corona' }).success).toBe(false);
  });

  it('el camafeo toma peinado, colores y complementos sin cambiar el resto del retrato', () => {
    const plain = avatarSvg('semilla', '#3b4f7a');
    expect(avatarSvg('semilla', '#3b4f7a', null)).toBe(plain);
    const painted = avatarSvg('semilla', '#3b4f7a', { hairStyle: 'melena', hair: HAIR_COLORS[8][0], hairShade: HAIR_COLORS[8][1], accessory: 'bufanda', trim: '#c49a3a' });
    expect(painted).not.toBe(plain);
    expect(painted).toBe(avatarSvg('semilla', '#3b4f7a', { hairStyle: 'melena', hair: HAIR_COLORS[8][0], hairShade: HAIR_COLORS[8][1], accessory: 'bufanda', trim: '#c49a3a' }));
  });

  it('piel continua: en los tonos del muestrario da esos mismos, entre ellos se mezclan y el subtono calienta o enfría', () => {
    const n = SKIN_TONES.length - 1;
    for (let i = 0; i <= n; i++) expect(skinOf(i / n)).toEqual([...SKIN_TONES[i]]);
    const lum = (h: string) => parseInt(h.slice(1, 3), 16) * 0.3 + parseInt(h.slice(3, 5), 16) * 0.59 + parseInt(h.slice(5, 7), 16) * 0.11;
    let prev = Infinity;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const [b] = skinOf(t);
      expect(lum(b)).toBeLessThanOrEqual(prev + 0.5);
      prev = lum(b);
    }
    const rb = (h: string) => parseInt(h.slice(1, 3), 16) - parseInt(h.slice(5, 7), 16);
    const g = (h: string) => parseInt(h.slice(3, 5), 16);
    expect(rb(skinOf(0.4, 1)[0]) - rb(skinOf(0.4, -1)[0])).toBeGreaterThan(8);
    expect(g(skinOf(0.4, 1)[0])).toBeGreaterThan(g(skinOf(0.4, -1)[0]));
  });

  it('cuerpo, piel y peinado continuos: sin tocarlos, todo queda como antes', () => {
    const before = appearanceOf(base);
    expect(before).toMatchObject({ shoulders: 1, legs: 1, hairLen: 0.5, hairVol: 0.5, hairPart: 'ninguna', fringe: 'ninguno', streaks: 'ninguna' });
    const a = appearanceOf({ ...base, look: { skinTone: 0.5, skinWarm: 0.5, buildW: 1, height: 1.5, shoulders: -1, legs: 0.5, hairLen: 0.9, hairVol: 0.2, hairPart: 'centro', fringe: 'lado', streaks: 'puntas', streakColor: 4 } });
    expect(a.skin).toBe(skinOf(0.5, 0.5)[0]);
    expect(a.build).toBeCloseTo(before.build + 0.1, 5);
    expect(a.height).toBeCloseTo(1.045, 5);
    expect(a).toMatchObject({ shoulders: 0.9, legs: 1.05, hairLen: 0.9, hairVol: 0.2, hairPart: 'centro', fringe: 'lado', streaks: 'puntas', streakColor: STREAK_COLORS[4] });
    // La complexión de tres pasos sigue valiendo, y la continua manda.
    expect(appearanceOf({ ...base, look: { build: 'robusta', buildW: -1 } }).build).toBeCloseTo(before.build - 0.08, 5);
    // Solo el subtono, sobre su tono del muestrario.
    expect(appearanceOf({ ...base, look: { skin: 2, skinWarm: 1 } }).skin).toBe(skinOf(2 / (SKIN_TONES.length - 1), 1)[0]);
  });

  it('el esquema acepta los deslizadores continuos y los nuevos cortes, y rechaza lo que se sale', () => {
    expect(LookSchema.safeParse({ height: 1.37, skinTone: 0.42, skinWarm: -0.3, buildW: 0.25, shoulders: 1, legs: -1, hairLen: 0, hairVol: 1, outfitStyle: 'poncho', fringe: 'recto', streaks: 'mechones', streakColor: 5 }).success).toBe(true);
    for (const bad of [{ skinTone: 1.2 }, { buildW: -1.5 }, { hairVol: -0.1 }, { streakColor: 6 }, { streakColor: 1.5 }, { fringe: 'tupe' }, { outfitStyle: 'armadura' }, { height: 3 }]) expect(LookSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
