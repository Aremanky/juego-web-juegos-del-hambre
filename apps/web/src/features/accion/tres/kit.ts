import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { aToon, conContorno, contornoEscenario } from './toon';

/** Lo que trae piezas.json: la celda de cada rol de color y qué pieza es cada malla. */
export interface DefPiezas {
  roles: Record<string, [number, number]>;
  piezas: { malla: string; hueco: string; variante: string }[];
}

export interface Kit {
  /** Esqueleto con todas las piezas (sin animaciones). */
  personaje: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  def: DefPiezas;
  /** Objetos del juego por nombre (armas, cofres, escenario), ya con sombreado de dibujos. */
  objetos: Map<string, THREE.Object3D>;
  /** Huesos del tren superior (de la columna hacia arriba), para golpes que no paran las piernas. */
  superior: Set<string>;
  clip(nombre: string): THREE.AnimationClip | null;
  clipSuperior(nombre: string): THREE.AnimationClip | null;
}

/** Objetos grandes que llevan contorno (en los pequeños el contorno los ensucia). */
const CON_CONTORNO = /^(cofre|cofre_bueno|obelisco|roca_\d|arbol_\d|arbol_\d_copa|plataforma|lapida|barril|arbusto|sarten|bomba|botiquin|pan|arco|lanza)$/;

let promesa: Promise<Kit> | null = null;

export function cargarKit(base = '/modelos/'): Promise<Kit> {
  promesa ??= cargar(base).catch((e) => {
    promesa = null;
    throw e;
  });
  return promesa;
}

async function cargar(base: string): Promise<Kit> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [pj, an, obj, def] = await Promise.all([
    loader.loadAsync(base + 'personaje.glb'),
    loader.loadAsync(base + 'animaciones.glb'),
    loader.loadAsync(base + 'objetos.glb'),
    fetch(base + 'piezas.json').then((r) => {
      if (!r.ok) throw new Error('piezas.json: ' + r.status);
      return r.json() as Promise<DefPiezas>;
    }),
  ]);
  const clips = new Map(an.animations.map((c) => [c.name, c]));
  const superior = new Set<string>();
  const espina = pj.scene.getObjectByName('spine');
  espina?.traverse((o) => superior.add(o.name));
  const supCache = new Map<string, THREE.AnimationClip | null>();

  const objetos = new Map<string, THREE.Object3D>();
  const mats = new Map<string, THREE.Material>();
  for (const o of [...obj.scene.children]) {
    aToon(o, mats);
    o.traverse((m) => {
      const malla = m as THREE.Mesh;
      if (malla.isMesh && !malla.userData.contorno && CON_CONTORNO.test(malla.name)) conContorno(malla, contornoEscenario());
    });
    objetos.set(o.name, o);
  }

  return {
    personaje: pj.scene,
    clips,
    def,
    objetos,
    superior,
    clip: (n) => clips.get(n) ?? null,
    clipSuperior(n) {
      if (supCache.has(n)) return supCache.get(n)!;
      const c = clips.get(n);
      const sup = c ? new THREE.AnimationClip(n + '#sup', c.duration, c.tracks.filter((t) => superior.has(t.name.slice(0, t.name.lastIndexOf('.'))))) : null;
      supCache.set(n, sup);
      return sup;
    },
  };
}

/** Copia de un objeto del kit (comparte geometría y materiales). */
export function copia(kit: Kit, nombre: string): THREE.Object3D {
  const o = kit.objetos.get(nombre);
  if (!o) return new THREE.Group();
  return o.clone(true);
}
