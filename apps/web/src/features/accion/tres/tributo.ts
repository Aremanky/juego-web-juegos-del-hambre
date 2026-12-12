import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Appearance } from '@ceniza/shared';
import { copia, type Kit } from './kit';
import { materialContorno, materialToon } from './toon';

/**
 * Tributo 3D: las piezas de KayKit (CC0) que pide su apariencia, fundidas en una sola malla con esqueleto (una
 * llamada de dibujo y otra para el contorno), con su paleta de colores y sus animaciones.
 */

/** Escala del personaje de KayKit en unidades del juego (el radio del tributo es 0,45). */
export const ESCALA = 0.8;

// ------------------------------------------------------------------ colores

const CELDA = 32;
const hexARgb = (h: string): number[] => {
  const n = parseInt(h.replace('#', '').slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export function mezclar(a: string, b: string, t: number): string {
  const x = hexARgb(a);
  const y = hexARgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const aclarar = (h: string, t: number) => mezclar(h, '#ffffff', t);
const oscurecer = (h: string, t: number) => mezclar(h, '#000000', t);

const PERFIL = { piel: [0.04, 0.1], tela: [0.1, 0.32], pelo: [0.12, 0.45], metal: [0.22, 0.35], plano: [0, 0.15] } as const;

const SOLIDOS: Record<string, string> = {
  cuero: '#8a5a3c', cuero2: '#5e3d28', metal: '#a7b0b4', metal2: '#5d6569', oro: '#d9a441', tela: '#ece4d2',
  madera: '#8a6136', cuerda: '#c9b08a', calzado: '#4a3428', cristal: '#bfe9f2', joya: '#d9a441', pintura: '#c2263a',
  tinta: '#2b2b2b', gema: '#5fe3d0', negro: '#15110f', blanco: '#f4f1ea',
};

/** Colores de cada rol de la paleta a partir de la apariencia resuelta. */
export function coloresDe(a: Appearance): Record<string, string> {
  const piel = a.skin;
  const pelo = a.hair;
  const ropa = a.outfit;
  const ribete = a.trim;
  const guantes = a.gloves === 'cuero' ? '#6b4a32' : a.gloves === 'vendas' ? '#e8e2d4' : piel;
  return {
    ...SOLIDOS,
    piel,
    pelo,
    // La barba de tres días es una sombra: piel con un toque del pelo.
    barba: a.beard === 'sombra' ? mezclar(piel, pelo, 0.45) : pelo,
    mechas: a.streaks !== 'ninguna' ? a.streakColor : aclarar(pelo, 0.3),
    ojos: mezclar(a.eyeColor, '#0b0908', 0.72),
    boca: oscurecer(piel, 0.55),
    labios: mezclar(piel, '#b8464a', a.mouth === 'carnosa' ? 0.45 : 0.32),
    ropa,
    ropa2: oscurecer(ropa, 0.18),
    ribete,
    pantalon: a.pants,
    manos: guantes,
    calzado: a.boots || SOLIDOS.calzado,
    sombrero: oscurecer(ribete, 0.2),
    sombrero2: oscurecer(ribete, 0.45),
    capa: oscurecer(ropa, 0.08),
    capa2: oscurecer(ropa, 0.35),
  };
}

function perfilDe(rol: string): readonly number[] {
  if (rol === 'piel' || rol === 'labios' || rol === 'boca' || rol === 'manos') return PERFIL.piel;
  if (rol === 'ojos') return PERFIL.plano;
  if (rol === 'pelo' || rol === 'barba' || rol === 'mechas') return PERFIL.pelo;
  if (rol.startsWith('metal') || rol === 'oro') return PERFIL.metal;
  return PERFIL.tela;
}

/** Paleta de 8×4 celdas con degradados como los de KayKit (más claro arriba, más oscuro abajo). */
export function crearPaleta(roles: Record<string, [number, number]>, cols: Record<string, string>): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = CELDA * 8;
  c.height = CELDA * 4;
  const ctx = c.getContext('2d')!;
  for (const [rol, [cx, cy]] of Object.entries(roles)) {
    const base = cols[rol] ?? '#ff00ff';
    const [arriba, abajo] = perfilDe(rol);
    const g = ctx.createLinearGradient(0, (3 - cy) * CELDA, 0, (4 - cy) * CELDA);
    g.addColorStop(0, aclarar(base, arriba));
    g.addColorStop(0.5, base);
    g.addColorStop(1, oscurecer(base, abajo));
    ctx.fillStyle = g;
    ctx.fillRect(cx * CELDA, (3 - cy) * CELDA, CELDA, CELDA);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// ------------------------------------------------------------------ piezas

const PELO: Record<string, string> = { corto: 'corto', melena: 'melena', mono: 'mono', capucha: 'capucha', trenza: 'trenza', rizos: 'rizos', cresta: 'cresta', rapado: '', coleta: 'coleta' };
const TRAJE: Record<string, string> = { tunica: 'tunica', chaqueta: 'tunica', capa: 'tunica', peto: 'peto', vestido: 'vestido', mono: 'tunica', abrigo: 'vestido', chaleco: 'tunica', poncho: 'cruzada', cruzada: 'cruzada', harapos: 'cruzada' };
const SOMBRERO: Record<string, string> = { yelmo: 'yelmo', gorro: 'gorro', sombrero: 'sombrero', panuelo: 'panuelo', corona: 'corona', velo: 'velo', laurel: 'laurel' };
const CON_CONTORNO = new Set(['cabeza', 'orejas', 'pelo', 'barba', 'cuerpo', 'brazo_i', 'brazo_d', 'pierna_i', 'pierna_d', 'capa', 'sombrero', 'accesorio']);

/** ¿Se ve esta pieza (hueco y variante del kit) con esta apariencia? Exportada para las pruebas. */
export function piezaVisible(a: Appearance, hueco: string, variante: string): boolean {
  const sombrero = SOMBRERO[a.hat] ?? '';
  switch (hueco) {
    case 'cabeza':
    case 'orejas':
    case 'ojo':
    case 'labio':
    case 'brillo':
      return true;
    case 'ceja':
      return a.brows !== 'pobladas';
    case 'cejas':
      return a.brows === 'pobladas';
    case 'nariz':
      return variante === (a.nose === 'ancha' ? 'ancha' : 'recta');
    case 'barba':
      return variante === a.beard;
    case 'bigote':
      return variante === a.moustache;
    case 'gafas':
      return variante === a.glasses;
    case 'joya':
      return variante === a.jewel;
    case 'accesorio':
      return variante === a.accessory;
    case 'pelo':
      return variante === PELO[a.hairStyle] && sombrero !== 'yelmo';
    case 'cuerpo':
    case 'brazo_i':
    case 'brazo_d':
    case 'pierna_i':
    case 'pierna_d':
      return variante === (TRAJE[a.outfitStyle] ?? 'tunica');
    case 'capa':
      return a.outfitStyle === 'capa' && variante === 'peto';
    case 'sombrero':
      return variante === sombrero;
  }
  return false;
}

/** Rasgos con valores continuos según las formas elegidas (más adelante, también los de la foto). */
function aplicarCara(piezas: Map<string, THREE.Object3D>, a: Appearance): void {
  const ojoT = a.eyes === 'redondos' ? 1.12 : 1;
  const ojoAlto = a.eyes === 'rasgados' ? 0.72 : a.eyes === 'redondos' ? 1.08 : 1;
  const ojoGiro = a.eyes === 'rasgados' ? 0.12 : a.eyes === 'caidos' ? -0.15 : 0;
  for (const [k, lado] of [['ojo:izquierdo', 1], ['ojo:derecho', -1]] as const) {
    const o = piezas.get(k);
    if (!o) continue;
    o.scale.multiply(new THREE.Vector3(ojoT, ojoT * ojoAlto, ojoT));
    o.rotation.z += lado * ojoGiro;
  }
  const cejaGrosor = a.brows === 'finas' ? 0.6 : 1;
  const cejaGiro = a.brows === 'arqueadas' ? 0.14 : 0;
  for (const [k, lado] of [['ceja:izquierda', 1], ['ceja:derecha', -1]] as const) {
    const o = piezas.get(k);
    if (!o) continue;
    o.scale.multiply(new THREE.Vector3(1, cejaGrosor, 1));
    o.rotation.z += lado * cejaGiro;
  }
  const nariz = piezas.get('nariz:recta') ?? piezas.get('nariz:ancha');
  if (nariz) {
    if (a.nose === 'chata') nariz.scale.multiply(new THREE.Vector3(1.05, 0.8, 0.75));
    if (a.nose === 'aguilena') nariz.scale.multiply(new THREE.Vector3(0.95, 1.12, 1.25));
  }
  const orejas = piezas.get('orejas:normales');
  if (orejas) orejas.scale.multiplyScalar(a.ears === 'pequenas' ? 0.82 : a.ears === 'grandes' ? 1.25 : 1);
  const labio = piezas.get('labio:base');
  if (labio) {
    if (a.mouth === 'carnosa') labio.scale.multiply(new THREE.Vector3(1.08, 1.35, 1.1));
    if (a.mouth === 'seria') labio.scale.multiply(new THREE.Vector3(1.05, 0.75, 1));
    if (a.mouth === 'sonrisa') labio.scale.multiply(new THREE.Vector3(1.18, 0.9, 1));
  }
}

// ------------------------------------------------------------------ rasgos continuos

interface Horneada {
  hueco: string;
  cabeza: boolean;
  g: THREE.BufferGeometry | null;
  gc: THREE.BufferGeometry | null;
}

const _caja = new THREE.Box3();

/** Mueve y escala (en el espacio del modelo, ya en reposo) una pieza: p' = pivote + (p − pivote)·esc + mover. */
function moverPieza(h: Horneada, pivote: THREE.Vector3, esc: THREE.Vector3, mover: THREE.Vector3): void {
  for (const g of [h.g, h.gc]) {
    if (!g) continue;
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++)
      p.setXYZ(i, pivote.x + (p.getX(i) - pivote.x) * esc.x + mover.x, pivote.y + (p.getY(i) - pivote.y) * esc.y + mover.y, pivote.z + (p.getZ(i) - pivote.z) * esc.z + mover.z);
    p.needsUpdate = true;
  }
}

function centro(h: Horneada): THREE.Vector3 {
  return _caja.setFromBufferAttribute(h.g!.attributes.position as THREE.BufferAttribute).getCenter(new THREE.Vector3());
}

/**
 * Rasgos de −1 a 1 (0 = como el kit). Unidades del modelo de KayKit: la cabeza mide unos 0,9 de ancho.
 * - Ojos (y su brillo): separación, altura y tamaño. Cejas: altura (siguen a los ojos). Nariz: ancho y largo.
 *   Boca (y bigote): ancho y altura.
 * - Toda la cabeza (pelo y tocados incluidos, para que sigan encajando): ancho, largo y mentón (estrecho o ancho).
 */
export function retocarCara(piezas: Horneada[], r: Appearance['rasgos'] | undefined): void {
  if (!r || Object.values(r).every((v) => !v)) return;
  const cab = piezas.find((h) => h.hueco === 'cabeza' && h.g);
  if (!cab) return;
  const cc = centro(cab);
  const uno = new THREE.Vector3(1, 1, 1);
  // Centro de cada ojo, para que el brillo escale con su ojo.
  const ojos = new Map<number, THREE.Vector3>();
  for (const h of piezas) if (h.hueco === 'ojo' && h.g) ojos.set(Math.sign(centro(h).x - cc.x), centro(h));
  const sOjo = 1 + 0.2 * r.ojosTam;
  for (const h of piezas) {
    if (!h.g) continue;
    const c = centro(h);
    const lado = Math.sign(c.x - cc.x);
    switch (h.hueco) {
      case 'ojo':
      case 'brillo': {
        const pivote = ojos.get(lado) ?? c;
        moverPieza(h, pivote, new THREE.Vector3(sOjo, sOjo, sOjo), new THREE.Vector3(lado * 0.035 * r.ojosSep, 0.03 * r.ojosAlto, 0));
        break;
      }
      case 'ceja':
        moverPieza(h, c, uno, new THREE.Vector3(lado * 0.035 * r.ojosSep, 0.03 * r.ojosAlto + 0.035 * r.cejasAlto + 0.012 * r.ojosTam, 0));
        break;
      case 'cejas':
        moverPieza(h, c, new THREE.Vector3(1 + 0.15 * r.ojosSep, 1, 1), new THREE.Vector3(0, 0.03 * r.ojosAlto + 0.035 * r.cejasAlto + 0.012 * r.ojosTam, 0));
        break;
      case 'nariz': {
        // Crece hacia abajo desde el puente.
        _caja.setFromBufferAttribute(h.g.attributes.position as THREE.BufferAttribute);
        moverPieza(h, new THREE.Vector3(c.x, _caja.max.y, c.z), new THREE.Vector3(1 + 0.3 * r.narizAncho, 1 + 0.25 * r.narizLargo, 1 + 0.1 * r.narizLargo), new THREE.Vector3());
        break;
      }
      case 'labio':
        moverPieza(h, c, new THREE.Vector3(1 + 0.3 * r.bocaAncho, 1, 1), new THREE.Vector3(0, 0.03 * r.bocaAlto, 0));
        break;
      case 'bigote':
        moverPieza(h, c, new THREE.Vector3(1 + 0.2 * r.bocaAncho, 1, 1), new THREE.Vector3(0, 0.025 * r.bocaAlto, 0));
        break;
    }
  }
  // Forma de la cabeza: ancho y largo alrededor de su centro; el mentón ensancha o afina lo que queda bajo la boca.
  const kx = 1 + 0.07 * r.caraAncho;
  const ky = 1 + 0.05 * r.caraLargo;
  for (const h of piezas) {
    if (!h.cabeza) continue;
    for (const g of [h.g, h.gc]) {
      if (!g) continue;
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const bajo = THREE.MathUtils.smoothstep(cc.y - 0.05 - y, 0, 0.4);
        const kMenton = 1 + 0.16 * r.menton * bajo;
        p.setXYZ(i, cc.x + (p.getX(i) - cc.x) * kx * kMenton, cc.y + (y - cc.y) * ky, p.getZ(i));
      }
      p.needsUpdate = true;
    }
  }
}

/** La forma de cara del editor (ovalada, redonda…) como punto de partida de los rasgos; lo de la foto o los deslizadores se suma. */
const FORMA: Record<string, Partial<Record<keyof Appearance['rasgos'], number>>> = {
  redonda: { caraAncho: 0.6, caraLargo: -0.4, menton: 0.3 },
  cuadrada: { caraAncho: 0.3, menton: 0.8 },
  alargada: { caraAncho: -0.4, caraLargo: 0.8 },
  corazon: { menton: -0.8, caraAncho: 0.2 },
};
export function conForma(r: Appearance['rasgos'] | undefined, forma: string): Appearance['rasgos'] | undefined {
  const base = FORMA[forma];
  if (!base) return r;
  const out = { ...(r ?? {}) } as Appearance['rasgos'];
  for (const [k, v] of Object.entries(base) as [keyof Appearance['rasgos'], number][]) out[k] = Math.max(-1, Math.min(1, (out[k] ?? 0) + v));
  return out;
}

// ------------------------------------------------------------------ fusión

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

/** Hueso más cercano hacia arriba (las piezas de la cabeza cuelgan del hueso «head»). */
function huesoDe(o: THREE.Object3D): THREE.Bone | null {
  let p: THREE.Object3D | null = o.parent;
  while (p && !(p as THREE.Bone).isBone) p = p.parent;
  return (p as THREE.Bone) ?? null;
}

/**
 * Pasa una pieza a geometría con esqueleto en el espacio de reposo del tributo: la pieza rígida (cabeza, pelo,
 * rasgos) queda pegada a su hueso con peso 1; la que ya llevaba esqueleto conserva sus pesos.
 */
function aReposo(pieza: THREE.Mesh, indice: Map<THREE.Bone, number>, conUv: boolean): THREE.BufferGeometry | null {
  const g = pieza.geometry;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  if (!pos || !nor) return null;
  const n = pos.count;
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const SI = new Uint16Array(n * 4);
  const SW = new Float32Array(n * 4);
  const sk = pieza as THREE.SkinnedMesh;
  _m3.getNormalMatrix(pieza.matrixWorld);
  if (sk.isSkinnedMesh) {
    const si = g.attributes.skinIndex;
    const sw = g.attributes.skinWeight;
    const huesos = sk.skeleton.bones;
    for (let i = 0; i < n; i++) {
      sk.getVertexPosition(i, _v).applyMatrix4(pieza.matrixWorld);
      P.set([_v.x, _v.y, _v.z], i * 3);
      // En reposo la piel coincide con la pose de unión: la normal solo gira con la malla.
      _n.fromBufferAttribute(nor, i).applyMatrix3(_m3).normalize();
      N.set([_n.x, _n.y, _n.z], i * 3);
      for (let k = 0; k < 4; k++) {
        const b = huesos[si.getComponent(i, k)];
        SI[i * 4 + k] = (b && indice.get(b)) ?? 0;
        SW[i * 4 + k] = sw.getComponent(i, k);
      }
    }
  } else {
    const hueso = huesoDe(pieza);
    const h = (hueso && indice.get(hueso)) ?? 0;
    // La forma «bajo_pelo» de la cabeza (si se usa) se hornea aquí.
    const morph = g.morphAttributes.position?.[0];
    const inf = pieza.morphTargetInfluences?.[0] ?? 0;
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pos, i);
      if (morph && inf) _v.addScaledVector(_n.fromBufferAttribute(morph, i), g.morphTargetsRelative ? inf : 0);
      _v.applyMatrix4(pieza.matrixWorld);
      P.set([_v.x, _v.y, _v.z], i * 3);
      _n.fromBufferAttribute(nor, i).applyMatrix3(_m3).normalize();
      N.set([_n.x, _n.y, _n.z], i * 3);
      SI[i * 4] = h;
      SW[i * 4] = 1;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  if (conUv) out.setAttribute('uv', g.attributes.uv ? g.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  out.setIndex(g.index ? g.index.clone() : Array.from({ length: n }, (_, i) => i));
  return out;
}

// ------------------------------------------------------------------ tributo

export type ArmaTributo = 'punos' | 'sarten' | 'arco' | 'lanza';

/** Lo que el tributo necesita saber en cada fotograma para elegir su animación. */
export interface PoseTributo {
  vx: number;
  vy: number;
  /** Hacia dónde mira (radianes, en el plano del juego). */
  mira: number;
  arma: ArmaTributo;
  carga: number;
  nada: boolean;
  plataforma: boolean;
  rodar: number;
  rx: number;
  ry: number;
  aturdido: number;
  vuela: number;
  clavar: boolean;
  agarra: number;
  agarradoPor: number;
  abriendo: number;
  comiendo: number;
  bloqueo: number;
  lanzadoPor: number;
  celebra: boolean;
}

const VEL = 5;

export class Tributo {
  /** Nodo que el juego coloca en el mundo. */
  readonly raiz = new THREE.Group();
  readonly modelo: THREE.Object3D;
  readonly material: THREE.MeshToonMaterial;
  readonly mixer: THREE.AnimationMixer;
  readonly cabeza: THREE.Object3D | null;
  private readonly kit: Kit;
  private readonly paleta: THREE.CanvasTexture;
  private readonly acciones = new Map<string, THREE.AnimationAction>();
  private base: THREE.AnimationAction | null = null;
  private baseNombre = '';
  private encima: THREE.AnimationAction | null = null;
  private encimaNombre = '';
  private encimaUna = false;
  private readonly armas: Partial<Record<ArmaTributo, THREE.Object3D>> = {};
  private armaPuesta: ArmaTributo = 'punos';
  private readonly manoD: THREE.Object3D | null;
  private readonly manoI: THREE.Object3D | null;
  private combo = 0;
  private ultimoGolpe = -10;
  private reloj = 0;
  private rodando = false;
  private escala: THREE.Vector3;
  /** Rumbo suavizado (radianes, eje Y de Three). */
  rumbo = 0;
  /** Giro extra (volar) y bamboleo (aturdido). */
  private giro = 0;
  muerto = false;
  muerteT = 0;

  constructor(kit: Kit, a: Appearance) {
    this.kit = kit;
    const clon = SkeletonUtils.clone(kit.personaje);
    this.paleta = crearPaleta(kit.def.roles, coloresDe(a));
    this.material = materialToon({ map: this.paleta });
    const porNombre = new Map(kit.def.piezas.map((p) => [p.malla, p]));
    const piezas = new Map<string, THREE.Object3D>();
    const elegidas: THREE.Mesh[] = [];
    const quitar: THREE.Object3D[] = [];
    clon.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const def = porNombre.get(m.name) ?? (m.userData.hueco ? { hueco: m.userData.hueco as string, variante: m.userData.variante as string } : null);
      if (def && piezaVisible(a, def.hueco, def.variante)) {
        elegidas.push(m);
        piezas.set(`${def.hueco}:${def.variante}`, m);
        m.userData.hueco = def.hueco;
        m.userData.variante = def.variante;
      } else quitar.push(m);
    });
    // El cuero cabelludo se mete bajo el pelo, la capucha o el gorro para que no asome.
    const cab = piezas.get('cabeza:base') as THREE.Mesh | undefined;
    if (cab?.morphTargetDictionary && 'bajo_pelo' in cab.morphTargetDictionary && cab.morphTargetInfluences) {
      // Con cresta se ve el cuero cabelludo (rapado a los lados); con cualquier otro pelo o tocado, se mete debajo.
      const cubierta = (a.hairStyle !== 'rapado' && a.hairStyle !== 'cresta') || a.hat !== 'ninguno';
      cab.morphTargetInfluences[cab.morphTargetDictionary.bajo_pelo] = cubierta ? 1 : 0;
    }
    aplicarCara(piezas, a);
    clon.updateMatrixWorld(true);

    const huesos: THREE.Bone[] = [];
    clon.traverse((o) => {
      if ((o as THREE.Bone).isBone) huesos.push(o as THREE.Bone);
    });
    const indice = new Map(huesos.map((b, i) => [b, i]));
    const geos: THREE.BufferGeometry[] = [];
    const geosContorno: THREE.BufferGeometry[] = [];
    const horneadas = elegidas.map((m) => ({
      hueco: m.userData.hueco as string,
      cabeza: huesoDe(m)?.name === 'head',
      g: aReposo(m, indice, true),
      gc: CON_CONTORNO.has(m.userData.hueco as string) ? aReposo(m, indice, false) : null,
    }));
    // Rasgos continuos (de la foto o retocados): mueven y escalan los de la cara y dan forma a la cabeza.
    retocarCara(horneadas, conForma(a.rasgos, a.face));
    for (const h of horneadas) {
      if (h.g) geos.push(h.g);
      if (h.gc) geosContorno.push(h.gc);
    }
    for (const o of [...quitar, ...elegidas]) o.parent?.remove(o);

    const esqueleto = new THREE.Skeleton(huesos);
    const geo = mergeGeometries(geos, false);
    const cuerpo = new THREE.SkinnedMesh(geo ?? new THREE.BufferGeometry(), this.material);
    cuerpo.name = 'tributo';
    cuerpo.bind(esqueleto, new THREE.Matrix4());
    // Esfera fija alrededor del tributo: los huesos se mueven, la malla no.
    cuerpo.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2.4);
    clon.add(cuerpo);
    const geoC = mergeGeometries(geosContorno, false);
    if (geoC) {
      const contorno = new THREE.SkinnedMesh(geoC, materialContorno(0.024));
      contorno.bind(esqueleto, new THREE.Matrix4());
      contorno.geometry.boundingSphere = cuerpo.geometry.boundingSphere;
      clon.add(contorno);
    }
    for (const g of [...geos, ...geosContorno]) g.dispose();

    this.modelo = clon;
    this.escala = new THREE.Vector3(ESCALA * a.build, ESCALA * a.height, ESCALA * a.build);
    clon.scale.copy(this.escala);
    this.raiz.add(clon);
    this.mixer = new THREE.AnimationMixer(clon);
    this.cabeza = clon.getObjectByName('head') ?? null;
    this.manoD = clon.getObjectByName('handslotr') ?? null;
    this.manoI = clon.getObjectByName('handslotl') ?? null;
    for (const arma of ['sarten', 'arco', 'lanza'] as const) {
      const o = copia(kit, arma);
      o.visible = false;
      (arma === 'arco' ? this.manoI : this.manoD)?.add(o);
      this.armas[arma] = o;
    }
    this.ponerBase('Idle');
  }

  destruir(): void {
    this.mixer.stopAllAction();
    this.paleta.dispose();
    this.material.dispose();
    this.raiz.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.geometry.dispose();
        if (m.material !== this.material) (m.material as THREE.Material).dispose();
      }
    });
    this.raiz.removeFromParent();
  }

  // ---------------------------------------------------------------- animaciones

  private accion(nombre: string, superior = false): THREE.AnimationAction | null {
    const clave = superior ? nombre + '#sup' : nombre;
    let a = this.acciones.get(clave);
    if (!a) {
      const clip = superior ? this.kit.clipSuperior(nombre) : this.kit.clip(nombre);
      if (!clip) return null;
      a = this.mixer.clipAction(clip);
      this.acciones.set(clave, a);
    }
    return a;
  }

  private ponerBase(nombre: string, velocidad = 1, bucle = true, fundido = 0.15): void {
    if (this.baseNombre === nombre && this.base) {
      this.base.timeScale = velocidad;
      return;
    }
    const a = this.accion(nombre);
    if (!a) return;
    a.reset();
    a.setLoop(bucle ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !bucle;
    a.timeScale = velocidad;
    a.setEffectiveWeight(1);
    a.play();
    if (this.base && this.base !== a) a.crossFadeFrom(this.base, fundido, false);
    this.base = a;
    this.baseNombre = nombre;
  }

  /** Animación del tren superior encima de la base (las piernas siguen andando). */
  private ponerEncima(nombre: string | null, opts: { una?: boolean; velocidad?: number; reiniciar?: boolean; congelar?: number } = {}): void {
    if (nombre === this.encimaNombre && !opts.reiniciar) return;
    if (this.encima) this.encima.fadeOut(0.12);
    this.encima = null;
    this.encimaNombre = '';
    if (!nombre) return;
    const a = this.accion(nombre, true);
    if (!a) return;
    a.reset();
    a.setLoop(opts.una ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = true;
    a.timeScale = opts.velocidad ?? 1;
    // Peso alto: domina sobre la base en los huesos que toca.
    a.setEffectiveWeight(20);
    a.fadeIn(0.06);
    if (opts.congelar !== undefined) {
      a.time = opts.congelar;
      a.paused = true;
    }
    a.play();
    this.encima = a;
    this.encimaNombre = nombre;
    this.encimaUna = !!opts.una;
  }

  /** Golpe cuerpo a cuerpo: combo de puños (A, B y patada), sartenazo o estocada. */
  golpear(arma: ArmaTributo): void {
    if (arma === 'punos') {
      this.combo = this.reloj - this.ultimoGolpe < 0.95 ? (this.combo + 1) % 3 : 0;
      this.ultimoGolpe = this.reloj;
      const n = ['Unarmed_Melee_Attack_Punch_A', 'Unarmed_Melee_Attack_Punch_B', 'Unarmed_Melee_Attack_Kick'][this.combo];
      // La patada es de cuerpo entero: se ve mejor completa.
      if (this.combo === 2) this.ponerEncima(n, { una: true, velocidad: 1.6, reiniciar: true });
      else this.ponerEncima(n, { una: true, velocidad: 1.7, reiniciar: true });
    } else if (arma === 'sarten') {
      this.combo = (this.combo + 1) % 2;
      this.ponerEncima(this.combo ? '1H_Melee_Attack_Chop' : '1H_Melee_Attack_Slice_Horizontal', { una: true, velocidad: 1.8, reiniciar: true });
    } else if (arma === 'lanza') this.ponerEncima('2H_Melee_Attack_Stab', { una: true, velocidad: 1.7, reiniciar: true });
  }

  disparar(): void {
    this.ponerEncima('1H_Ranged_Shoot', { una: true, velocidad: 1.6, reiniciar: true });
  }

  lanzar(): void {
    this.ponerEncima('Throw', { una: true, velocidad: 1.6, reiniciar: true });
  }

  recibirGolpe(): void {
    if (this.encimaNombre && this.encimaUna && this.encimaNombre !== 'Hit_A') return;
    this.ponerEncima(Math.random() < 0.5 ? 'Hit_A' : 'Hit_B', { una: true, velocidad: 1.6, reiniciar: true });
  }

  coger(): void {
    if (!this.encimaNombre) this.ponerEncima('Interact', { una: true, velocidad: 2, reiniciar: true });
  }

  /** Patio y galería: vuelve a estar de pie (tras caer). */
  revivir(): void {
    this.muerto = false;
    this.muerteT = 0;
    this.raiz.visible = true;
    this.raiz.rotation.set(0, 0, 0);
    this.ponerEncima(null);
    this.ponerBase('Idle', 1, true, 0.1);
  }

  morir(): void {
    this.muerto = true;
    this.muerteT = 0;
    this.ponerEncima(null);
    this.ponerBase(Math.random() < 0.5 ? 'Death_A' : 'Death_B', 1, false, 0.08);
  }

  ponerArma(arma: ArmaTributo, bloqueando: boolean): void {
    if (arma !== this.armaPuesta) {
      for (const [k, o] of Object.entries(this.armas)) if (o) o.visible = k === arma;
      this.armaPuesta = arma;
    }
    // Para tapar, la sartén pasa a la mano izquierda (la animación de bloqueo es con escudo).
    const sarten = this.armas.sarten;
    if (sarten && arma === 'sarten') {
      const mano = bloqueando ? this.manoI : this.manoD;
      if (mano && sarten.parent !== mano) mano.add(sarten);
    }
  }

  /** Elige la animación según el estado del tributo. */
  actualizar(p: PoseTributo, dt: number): void {
    this.reloj += dt;
    if (this.encima && this.encimaUna) {
      const clip = this.encima.getClip();
      if (this.encima.time >= clip.duration - 0.02) this.ponerEncima(null);
    }
    if (this.muerto) {
      this.muerteT += dt;
      this.mixer.update(dt);
      return;
    }
    this.ponerArma(p.arma, p.bloqueo > 0);
    const vel = Math.hypot(p.vx, p.vy);
    // Rumbo: hacia la mira; al rodar, hacia donde rueda.
    let objetivo = Math.atan2(Math.cos(p.mira), Math.sin(p.mira));
    if (p.rodar > 0 && (p.rx || p.ry)) objetivo = Math.atan2(p.rx, p.ry);
    let d = objetivo - this.rumbo;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.rumbo += d * Math.min(1, dt * (p.rodar > 0 ? 30 : 16));

    this.giro = 0;
    if (p.agarradoPor >= 0) {
      this.ponerBase('Lie_Idle', 1.4);
      this.ponerEncima(null);
    } else if (p.vuela > 0 || p.lanzadoPor >= 0) {
      this.ponerBase('Jump_Idle', 1.5, true, 0.06);
      this.giro = this.reloj * 14;
    } else if (p.clavar) {
      this.ponerBase('Hit_B', 0.0001, false, 0.05);
    } else if (p.aturdido > 0) {
      this.ponerBase('Hit_B', 0.5, false, 0.08);
      this.giro = Math.sin(this.reloj * 9) * 0.35;
    } else if (p.rodar > 0) {
      if (!this.rodando) {
        this.baseNombre = '';
        this.ponerBase('Dodge_Forward', 2.2, false, 0.04);
      }
    } else if (p.abriendo > 0) {
      this.ponerBase('Interact', 1.3);
    } else if (p.comiendo > 0) {
      this.ponerBase('Use_Item', 1.2);
    } else if (p.celebra) {
      this.ponerBase('Cheer');
    } else if (p.nada) {
      this.ponerBase('Running_B', 0.55 + Math.min(1, vel / VEL) * 0.4);
    } else {
      this.locomocion(p, vel);
    }
    this.rodando = p.rodar > 0;

    // Tren superior continuo: apuntar el arco, cargar la lanza, tapar con la sartén, llevar a alguien.
    if (!this.encimaUna) {
      if (p.agarra >= 0) this.ponerEncima('Cheer', { congelar: 0.42 });
      else if (p.bloqueo > 0) this.ponerEncima('Blocking');
      else if (p.arma === 'arco' && p.carga > 0) this.ponerEncima('1H_Ranged_Aiming');
      else if (p.arma === 'lanza' && p.carga > 0) this.ponerEncima('Throw', { congelar: 0.18 });
      else if (this.encimaNombre) this.ponerEncima(null);
    }
    this.mixer.update(dt);
  }

  private locomocion(p: PoseTributo, vel: number): void {
    const reposo = p.arma === 'punos' ? 'Unarmed_Idle' : p.arma === 'lanza' ? '2H_Melee_Idle' : 'Idle';
    if (vel < 0.35 || p.plataforma) {
      this.ponerBase(reposo);
      return;
    }
    // Hacia dónde anda respecto a donde mira: delante, detrás o de lado.
    const rumboMov = Math.atan2(p.vx, p.vy);
    let rel = rumboMov - this.rumbo;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const k = Math.min(1.6, vel / VEL);
    if (Math.abs(rel) < 0.8) this.ponerBase(vel < 2.4 ? 'Walking_A' : 'Running_A', vel < 2.4 ? 0.8 + k : 0.6 + k * 0.6);
    else if (Math.abs(rel) > 2.35) this.ponerBase('Walking_Backwards', 0.9 + k * 0.8);
    else this.ponerBase(rel > 0 ? 'Running_Strafe_Left' : 'Running_Strafe_Right', 0.6 + k * 0.6);
  }

  /** Coloca el tributo (unidades del juego: x a la derecha, y hacia abajo) y aplica giro, estirón y destello. */
  colocar(x: number, y: number, altura: number, estiron: [number, number], destello: number, chamuscado: boolean): void {
    this.raiz.position.set(x, altura, y);
    this.raiz.rotation.set(0, this.rumbo + (this.giro && Math.abs(this.giro) > 1 ? this.giro : 0), Math.abs(this.giro) <= 1 ? this.giro : 0);
    const [sx, sy] = estiron;
    this.modelo.scale.set(this.escala.x * sx, this.escala.y * sy, this.escala.z * sx);
    this.material.emissive.setScalar(Math.min(1, destello * 9));
    this.material.color.setScalar(chamuscado ? 0.5 : 1);
  }
}
