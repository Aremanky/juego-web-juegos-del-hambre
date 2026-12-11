import * as THREE from 'three';

/**
 * Sombreado de dibujos animados de la partida en 3D: tres tonos (sombra, medio y luz), un filo claro en el borde
 * y un contorno negro de casco invertido solo en la silueta.
 */

let escalones: THREE.DataTexture | null = null;

/** Rampa de la luz: sombra, medio y luz, con un paso suave. */
export function mapaEscalones(): THREE.DataTexture {
  if (escalones) return escalones;
  const d = new Uint8Array([0, 0, 0, 255, 90, 90, 90, 255, 230, 230, 230, 255, 255, 255, 255, 255]);
  escalones = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  escalones.minFilter = THREE.LinearFilter;
  escalones.magFilter = THREE.LinearFilter;
  escalones.needsUpdate = true;
  return escalones;
}

export interface OpcionesToon {
  map?: THREE.Texture | null;
  color?: THREE.ColorRepresentation;
  vertexColors?: boolean;
  /** Intensidad del filo claro (0 = sin él). */
  borde?: number;
  transparent?: boolean;
  side?: THREE.Side;
}

const BORDE_GLSL = (k: number) => `float borde = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 3.0);
  outgoingLight += vec3(1.0, 0.94, 0.86) * borde * ${k.toFixed(3)};
  #include <opaque_fragment>`;

/** Material de dibujo. `emissive` sirve de destello blanco y `color` de tinte (chamuscado). */
export function materialToon(o: OpcionesToon = {}): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({
    map: o.map ?? null,
    color: o.color ?? 0xffffff,
    vertexColors: !!o.vertexColors,
    gradientMap: mapaEscalones(),
    transparent: !!o.transparent,
    side: o.side ?? THREE.FrontSide,
  });
  const k = o.borde ?? 0.1;
  if (k > 0) {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', BORDE_GLSL(k));
    };
    m.customProgramCacheKey = () => `toon-borde-${k}`;
  }
  return m;
}

/** Contorno de casco invertido; vale para mallas normales y con esqueleto. */
export function materialContorno(grosor = 0.022, color: THREE.ColorRepresentation = '#1c1410'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uGrosor: { value: grosor }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform float uGrosor;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        transformed += normalize(objectNormal) * uGrosor;
        #include <project_vertex>
      }`,
    fragmentShader: `uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
  });
}

let contornoComun: THREE.ShaderMaterial | null = null;
/** Contorno compartido por el escenario y los objetos (el de los tributos va aparte por su grosor). */
export function contornoEscenario(): THREE.ShaderMaterial {
  return (contornoComun ??= materialContorno(0.03));
}

/** Gemelo de contorno de una malla (comparte la geometría); va de hijo, así viaja con ella al copiarla. */
export function conContorno(malla: THREE.Mesh, mat: THREE.Material = contornoEscenario()): THREE.Mesh {
  const gemelo = new THREE.Mesh(malla.geometry, mat);
  gemelo.name = malla.name + '_contorno';
  gemelo.userData.contorno = true;
  gemelo.frustumCulled = malla.frustumCulled;
  malla.add(gemelo);
  malla.userData.gemelo = gemelo;
  return gemelo;
}

/**
 * Pasa los materiales de un modelo cargado al sombreado de dibujos: los de «luz_» brillan sin luz, los que llevan
 * colores por vértice o textura (KayKit) pasan a toon. Devuelve los materiales nuevos por nombre.
 */
export function aToon(raiz: THREE.Object3D, cache = new Map<string, THREE.Material>()): Map<string, THREE.Material> {
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const conVc = !!m.geometry.attributes.color;
    const cambiar = (x: THREE.Material): THREE.Material => {
      const st = x as THREE.MeshStandardMaterial;
      const clave = `${x.name}|${conVc}|${st.map?.uuid ?? ''}`;
      const hecho = cache.get(clave);
      if (hecho) return hecho;
      let nuevo: THREE.Material;
      if (x.name.startsWith('luz_')) {
        const c = st.emissive && st.emissive.getHex() ? st.emissive : st.color;
        nuevo = new THREE.MeshBasicMaterial({ color: c, name: x.name });
      } else {
        nuevo = materialToon({ map: st.map ?? null, color: st.map ? 0xffffff : st.color, vertexColors: conVc, borde: 0.06 });
        nuevo.name = x.name;
      }
      cache.set(clave, nuevo);
      return nuevo;
    };
    m.material = Array.isArray(m.material) ? m.material.map(cambiar) : cambiar(m.material);
  });
  return cache;
}
