import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  appearanceOf,
  BEARD_STYLES,
  BROW_STYLES,
  CAMEO_HAIR_STYLES,
  HAT_STYLES,
  NOSE_STYLES,
  OUTFIT_STYLES,
  type Appearance,
} from '@ceniza/shared';
import type { TipoProyectil, TipoSuelo } from '@ceniza/accion';
import { piezaVisible } from './tributo';

/** El 3D falla en silencio si falta un clip, un modelo o una pieza: estas pruebas lo cazan antes de jugar. */
const modelos = (f: string) => fileURLToPath(new URL(`../../../../public/modelos/${f}`, import.meta.url));

/** JSON de un .glb (cabecera de 12 bytes y primer trozo, que siempre es el JSON). */
function jsonDeGlb(f: string): { animations?: { name: string }[]; nodes: { name?: string }[]; scenes: { nodes: number[] }[] } {
  const b = readFileSync(modelos(f));
  const largo = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + largo).toString('utf8'));
}

describe('modelos del 3D', () => {
  it('cada animación que pide el tributo está en animaciones.glb', () => {
    const clips = new Set((jsonDeGlb('animaciones.glb').animations ?? []).map((a) => a.name));
    const fuente = readFileSync(fileURLToPath(new URL('./tributo.ts', import.meta.url)), 'utf8');
    const usados = [...new Set([...fuente.matchAll(/'((?:[12]H_|[A-Z])[A-Za-z0-9_]+)'/g)].map((m) => m[1]))];
    expect(usados.length).toBeGreaterThan(20);
    expect(usados.filter((c) => !clips.has(c))).toEqual([]);
  });

  it('los huesos que se buscan por nombre existen tal como los deja el cargador de three', () => {
    // GLTFLoader limpia los nombres (PropertyBinding.sanitizeNodeName): «handslot.r» pasa a «handslotr».
    const limpio = (n: string) => n.replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');
    const nombres = new Set(jsonDeGlb('personaje.glb').nodes.map((n) => limpio(n.name ?? '')));
    const fuentes = ['./tributo.ts', './kit.ts', './render3d.ts'].map((f) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8')).join('\n');
    // En cada cadena «getObjectByName('a') ?? getObjectByName('b')», al menos uno tiene que existir.
    const cadenas = [...fuentes.matchAll(/(?:\.getObjectByName\('[^']+'\)(?:\s*\?\?\s*)?)+/g)].map((m) => [...m[0].matchAll(/'([^']+)'/g)].map((x) => x[1]));
    const huesos = cadenas.filter((c) => !c.some((n) => n.includes('${') || n.endsWith('_copa') || n.endsWith('_tapa')));
    expect(huesos.length).toBeGreaterThan(2);
    expect(huesos.filter((c) => !c.some((n) => nombres.has(n)))).toEqual([]);
  });

  it('cada objeto que pide el juego está en objetos.glb', () => {
    const g = jsonDeGlb('objetos.glb');
    const raices = new Set(g.scenes[0].nodes.map((i) => g.nodes[i].name));
    const todos = new Set(g.nodes.map((n) => n.name));
    const suelo: TipoSuelo[] = ['sarten', 'arco', 'lanza', 'flechas', 'bomba', 'pan', 'botiquin'];
    const proyectiles: TipoProyectil[] = ['flecha', 'lanza', 'bomba'];
    const escenario = ['obelisco', 'plataforma', 'puente_poste', 'puente_tabla', 'hierba', 'flor', 'arbusto', 'cofre', 'cofre_bueno', 'lapida'];
    const variantes = [0, 1, 2].flatMap((k) => [`roca_${k}`, `arbol_${k}`]);
    expect([...suelo, ...proyectiles, ...escenario, ...variantes].filter((n) => !raices.has(n))).toEqual([]);
    // Las partes que se mueven aparte: copas que se aclaran y tapas que se abren.
    expect(['arbol_0_copa', 'arbol_1_copa', 'arbol_2_copa', 'cofre_tapa', 'cofre_bueno_tapa'].filter((n) => !todos.has(n))).toEqual([]);
  });
});

describe('piezas del tributo', () => {
  const kit = JSON.parse(readFileSync(modelos('piezas.json'), 'utf8')) as { piezas: { hueco: string; variante: string }[] };
  const aspecto = (look: Record<string, string>): Appearance =>
    appearanceOf({ portrait: { kind: 'generated', seed: 'prueba' }, color: '#3f88c5', district: 3, gender: 'F', name: 'Prueba', look });
  const vistas = (a: Appearance, hueco: string) => kit.piezas.filter((p) => p.hueco === hueco && piezaVisible(a, p.hueco, p.variante));

  it('con cualquier traje se ve un cuerpo entero (torso, dos brazos y dos piernas)', () => {
    for (const outfitStyle of OUTFIT_STYLES) {
      const a = aspecto({ outfitStyle });
      for (const hueco of ['cuerpo', 'brazo_i', 'brazo_d', 'pierna_i', 'pierna_d']) expect(vistas(a, hueco), `${outfitStyle}/${hueco}`).toHaveLength(1);
    }
  });

  it('con cualquier peinado y tocado hay como mucho un pelo, y solo falta si es rapado o lleva yelmo', () => {
    for (const hairStyle of CAMEO_HAIR_STYLES)
      for (const hat of HAT_STYLES) {
        const a = aspecto({ hairStyle, hat });
        const pelo = vistas(a, 'pelo');
        expect(pelo.length, `${hairStyle}/${hat}`).toBeLessThanOrEqual(1);
        if (hairStyle !== 'rapado' && hat !== 'yelmo') expect(pelo, `${hairStyle}/${hat}`).toHaveLength(1);
        expect(vistas(a, 'sombrero').length).toBeLessThanOrEqual(1);
      }
  });

  it('la cara siempre está completa: cabeza, dos ojos con brillo, boca, nariz y cejas', () => {
    for (const nose of NOSE_STYLES)
      for (const brows of BROW_STYLES)
        for (const beard of BEARD_STYLES) {
          const a = aspecto({ nose, brows, beard });
          const k = `${nose}/${brows}/${beard}`;
          expect(vistas(a, 'cabeza'), k).toHaveLength(1);
          expect(vistas(a, 'ojo'), k).toHaveLength(2);
          expect(vistas(a, 'brillo'), k).toHaveLength(2);
          expect(vistas(a, 'labio'), k).toHaveLength(1);
          expect(vistas(a, 'nariz'), k).toHaveLength(1);
          expect(vistas(a, 'ceja').length + vistas(a, 'cejas').length * 2, k).toBe(2);
          expect(vistas(a, 'barba').length, k).toBeLessThanOrEqual(1);
        }
  });
});
