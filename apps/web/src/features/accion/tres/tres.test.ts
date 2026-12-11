import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ACCESSORIES,
  appearanceOf,
  BEARD_STYLES,
  GLASSES_STYLES,
  JEWEL_STYLES,
  MOUSTACHE_STYLES,
  BROW_STYLES,
  CAMEO_HAIR_STYLES,
  HAT_STYLES,
  NOSE_STYLES,
  OUTFIT_STYLES,
  rasgosDe,
  type Appearance,
} from '@ceniza/shared';
import type { TipoProyectil, TipoSuelo } from '@ceniza/accion';
import * as THREE from 'three';
import { piezaVisible, retocarCara } from './tributo';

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

  it('cada tocado, gafas, barba, bigote, joya y complemento del editor tiene su pieza (y «ninguno» no pone nada)', () => {
    const casos: [string, string, readonly string[]][] = [
      ['hat', 'sombrero', HAT_STYLES],
      ['glasses', 'gafas', GLASSES_STYLES],
      ['beard', 'barba', BEARD_STYLES],
      ['moustache', 'bigote', MOUSTACHE_STYLES],
      ['jewel', 'joya', JEWEL_STYLES],
      ['accessory', 'accesorio', ACCESSORIES],
    ];
    for (const [campo, hueco, opciones] of casos)
      for (const opcion of opciones) {
        const nada = opcion === 'ninguno' || opcion === 'ninguna';
        expect(vistas(aspecto({ [campo]: opcion }), hueco), `${campo}=${opcion}`).toHaveLength(nada ? 0 : 1);
      }
  });

  it('cada peinado tiene su propia pieza (ya no se reutiliza otro)', () => {
    const vistos = new Set<string>();
    for (const hairStyle of CAMEO_HAIR_STYLES) {
      const pelo = vistas(aspecto({ hairStyle }), 'pelo');
      if (hairStyle === 'rapado') expect(pelo).toHaveLength(0);
      else {
        expect(pelo.map((p) => p.variante), hairStyle).toEqual([hairStyle]);
        vistos.add(pelo[0].variante);
      }
    }
    expect(vistos.size).toBe(CAMEO_HAIR_STYLES.length - 1);
  });
});

describe('rasgos continuos en el tributo', () => {
  const caja = (x: number, y: number, z: number, t: number) => new THREE.BoxGeometry(t, t, t).translate(x, y, z);
  const piezas = () => [
    { hueco: 'cabeza', cabeza: true, g: caja(0, 1.68, 0, 0.9), gc: null },
    { hueco: 'ojo', cabeza: true, g: caja(0.2, 1.61, 0.44, 0.1), gc: null },
    { hueco: 'ojo', cabeza: true, g: caja(-0.2, 1.61, 0.44, 0.1), gc: null },
    { hueco: 'cuerpo', cabeza: false, g: caja(0, 0.8, 0, 0.8), gc: null },
  ];
  const centroX = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute).getCenter(new THREE.Vector3()).x;
  const ancho = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute).getSize(new THREE.Vector3()).x;

  it('con todo a 0 no toca nada', () => {
    const p = piezas();
    retocarCara(p, rasgosDe(null));
    expect(centroX(p[1].g)).toBeCloseTo(0.2);
    expect(ancho(p[0].g)).toBeCloseTo(0.9);
  });

  it('separa los ojos, ensancha la cabeza y deja el cuerpo como estaba', () => {
    const p = piezas();
    retocarCara(p, rasgosDe({ ojosSep: 1, caraAncho: 1 }));
    expect(centroX(p[1].g) - centroX(p[2].g)).toBeGreaterThan(0.4 + 0.06);
    expect(ancho(p[0].g)).toBeGreaterThan(0.9 * 1.05);
    expect(ancho(p[3].g)).toBeCloseTo(0.8);
  });
});
