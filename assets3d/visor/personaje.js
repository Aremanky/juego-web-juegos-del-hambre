// Personaje 3D de la Ceniza: piezas KayKit (CC0) retocadas, paleta por personaje, sombreado de dibujos y contorno.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export async function cargarKit(base = './') {
  const loader = new GLTFLoader();
  const [pj, an, def] = await Promise.all([
    loader.loadAsync(base + 'personaje.glb'),
    loader.loadAsync(base + 'animaciones.glb'),
    fetch(base + 'piezas.json').then((r) => r.json()),
  ]);
  return { escena: pj.scene, clips: an.animations, def };
}

// ------------------------------------------------------------------ paleta

const CELDA = 32;

function hexARgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mezclar(a, b, t) {
  const x = hexARgb(a), y = hexARgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const aclarar = (h, t) => mezclar(h, '#ffffff', t);
const oscurecer = (h, t) => mezclar(h, '#000000', t);

// Degradados como los de KayKit: arriba más claro y abajo más oscuro, más marcado en la tela que en la piel.
const PERFIL = { piel: [0.04, 0.1], tela: [0.1, 0.32], pelo: [0.12, 0.45], metal: [0.22, 0.35], plano: [0, 0.15] };

export const SOLIDOS = {
  cuero: '#8a5a3c', cuero2: '#5e3d28', metal: '#a7b0b4', metal2: '#5d6569', oro: '#d9a441', tela: '#ece4d2',
  madera: '#8a6136', cuerda: '#c9b08a', calzado: '#4a3428', cristal: '#bfe9f2', joya: '#d9a441', pintura: '#c2263a',
  tinta: '#2b2b2b', gema: '#5fe3d0', negro: '#15110f', blanco: '#f4f1ea',
};

export function colores(look) {
  const piel = look.piel ?? '#f1c6a2';
  const pelo = look.pelo ?? '#3b2a1e';
  const ropa = look.ropa ?? '#2f5d6b';
  const ribete = look.ribete ?? '#c49a3a';
  const guantes = { ninguno: piel, cuero: '#6b4a32', vendas: '#e8e2d4' }[look.guantes ?? 'ninguno'] ?? piel;
  return {
    ...SOLIDOS,
    piel, pelo, barba: pelo, mechas: look.mechasColor ?? aclarar(pelo, 0.45),
    ojos: mezclar(look.ojos ?? '#3b2618', '#0b0908', 0.72), boca: oscurecer(piel, 0.55), labios: mezclar(piel, '#b8464a', 0.35),
    ropa, ropa2: oscurecer(ropa, 0.18), ribete, pantalon: look.pantalon ?? '#3b342c', manos: guantes,
    sombrero: look.sombreroColor ?? oscurecer(ribete, 0.2), sombrero2: oscurecer(look.sombreroColor ?? ribete, 0.45),
    capa: look.capa ?? oscurecer(ropa, 0.08), capa2: oscurecer(ropa, 0.35),
  };
}

function perfilDe(rol) {
  if (rol === 'piel' || rol === 'labios' || rol === 'boca' || rol === 'manos') return PERFIL.piel;
  if (rol === 'ojos') return PERFIL.plano;
  if (rol === 'pelo' || rol === 'barba' || rol === 'mechas') return PERFIL.pelo;
  if (rol.startsWith('metal') || rol === 'oro') return PERFIL.metal;
  return PERFIL.tela;
}

export function crearPaleta(roles, cols, lienzo) {
  const c = lienzo ?? document.createElement('canvas');
  c.width = CELDA * 8;
  c.height = CELDA * 4;
  const ctx = c.getContext('2d');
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
  tex.flipY = false; // UV de glTF: origen arriba a la izquierda
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// ------------------------------------------------------------------ materiales

let escalones = null;
function mapaEscalones() {
  if (escalones) return escalones;
  // Tres tonos con un paso suave: sombra, medio y luz.
  const d = new Uint8Array([0, 0, 0, 255, 90, 90, 90, 255, 230, 230, 230, 255, 255, 255, 255, 255]);
  escalones = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  escalones.minFilter = THREE.LinearFilter;
  escalones.magFilter = THREE.LinearFilter;
  escalones.needsUpdate = true;
  return escalones;
}

export function materialToon(paleta) {
  if (globalThis.SIN_LUZ) return new THREE.MeshBasicMaterial({ map: paleta });
  const m = new THREE.MeshToonMaterial({ map: paleta, gradientMap: mapaEscalones() });
  // Luz de borde: un filo claro en el contorno que despega al personaje del suelo.
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float borde = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 3.0);
       outgoingLight += vec3(1.0, 0.94, 0.86) * borde * 0.10;
       #include <opaque_fragment>`,
    );
  };
  return m;
}

const contornoMat = new THREE.ShaderMaterial({
  uniforms: { uGrosor: { value: 0.022 }, uColor: { value: new THREE.Color('#1c1410') } },
  vertexShader: `
    #include <common>
    #include <morphtarget_pars_vertex>
    #include <skinning_pars_vertex>
    uniform float uGrosor;
    void main() {
      #include <beginnormal_vertex>
      #include <morphnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <morphtarget_vertex>
      #include <skinning_vertex>
      transformed += normalize(objectNormal) * uGrosor;
      #include <project_vertex>
    }`,
  fragmentShader: `uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  side: THREE.BackSide,
});

function conContorno(malla) {
  let gemelo;
  if (malla.isSkinnedMesh) {
    gemelo = new THREE.SkinnedMesh(malla.geometry, contornoMat);
    gemelo.bind(malla.skeleton, malla.bindMatrix);
    gemelo.bindMode = malla.bindMode;
  } else {
    gemelo = new THREE.Mesh(malla.geometry, contornoMat);
  }
  gemelo.name = malla.name + '_contorno';
  gemelo.position.copy(malla.position);
  gemelo.quaternion.copy(malla.quaternion);
  gemelo.scale.copy(malla.scale);
  gemelo.castShadow = false;
  gemelo.userData.contorno = true;
  malla.parent.add(gemelo);
  malla.userData.gemelo = gemelo;
}

// ------------------------------------------------------------------ montaje

const CON_CONTORNO = new Set(['cabeza', 'orejas', 'pelo', 'barba', 'cuerpo', 'brazo_i', 'brazo_d', 'pierna_i', 'pierna_d', 'capa', 'sombrero']);

const PELO = { corto: 'corto', melena: 'melena', mono: 'mono', capucha: 'capucha', trenza: 'melena', rizos: 'corto', cresta: 'corto', rapado: 'corto', coleta: 'mono' };
const TRAJE = { tunica: 'tunica', chaqueta: 'tunica', capa: 'tunica', peto: 'peto', vestido: 'vestido', mono: 'tunica', abrigo: 'vestido', chaleco: 'tunica', poncho: 'cruzada', cruzada: 'cruzada', harapos: 'cruzada' };

/** Crea un personaje a partir de un «look» (en el juego vendrá del Look del editor). */
export function crearPersonaje(kit, look) {
  const raiz = SkeletonUtils.clone(kit.escena);
  const paleta = crearPaleta(kit.def.roles, colores(look));
  const mat = materialToon(paleta);
  const pelo = PELO[look.peinado ?? 'corto'] ?? 'corto';
  const traje = TRAJE[look.traje ?? 'tunica'] ?? 'tunica';
  const visibles = [];
  const piezas = {};
  const porNombre = Object.fromEntries(kit.def.piezas.map((p) => [p.malla, p]));
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    const { hueco, variante } = o.userData.hueco ? o.userData : (porNombre[o.name] ?? {});
    let ver = false;
    switch (hueco) {
      case 'cabeza': case 'orejas': case 'ojo': case 'labio': case 'brillo': ver = true; break;
      case 'ceja': ver = look.cejas !== 'pobladas'; break;
      case 'cejas': ver = look.cejas === 'pobladas'; break;
      case 'nariz': ver = variante === (look.nariz === 'ancha' ? 'ancha' : 'recta'); break;
      case 'barba': ver = look.barba === variante; break;
      case 'pelo': ver = variante === pelo && look.sombrero !== 'yelmo'; break;
      case 'cuerpo': case 'brazo_i': case 'brazo_d': case 'pierna_i': case 'pierna_d': ver = variante === traje; break;
      case 'capa': ver = look.traje === 'capa' && variante === 'peto'; break;
      case 'sombrero': ver = look.sombrero === variante; break;
    }
    o.visible = ver;
    if (ver) {
      o.material = mat;
      o.castShadow = true;
      visibles.push(o);
      piezas[`${hueco}:${variante}`] = o;
    }
  });
  // Contorno solo en la silueta: en los rasgos pequeños (ojos, cejas, nariz, boca) el contorno los convierte en manchas.
  for (const o of visibles) if (CON_CONTORNO.has(o.userData.hueco ?? porNombre[o.name]?.hueco)) conContorno(o);
  // El cuero cabelludo se mete bajo el pelo, la capucha o el gorro para que no asome.
  const cabeza = piezas['cabeza:base'];
  if (cabeza?.morphTargetDictionary && 'bajo_pelo' in cabeza.morphTargetDictionary) {
    const cubierta = look.peinado !== 'rapado' || !!look.sombrero;
    cabeza.morphTargetInfluences[cabeza.morphTargetDictionary.bajo_pelo] = cubierta ? 1 : 0;
  }
  // Quita lo que no se ve (y su contorno no existe): menos nodos que recorrer.
  const fuera = [];
  raiz.traverse((o) => { if (o.isMesh && !o.visible) fuera.push(o); });
  for (const o of fuera) o.parent.remove(o);
  aplicarCara(piezas, look);
  const mixer = new THREE.AnimationMixer(raiz);
  return { raiz, mixer, paleta, piezas };
}

/** Rasgos con valores continuos (los que en el futuro saldrán de la foto). */
export function aplicarCara(piezas, look) {
  const c = look.cara ?? {};
  const ojoT = c.ojoTam ?? 1, ojoSep = c.ojoSep ?? 0, ojoGiro = c.ojoGiro ?? 0, ojoAlto = c.ojoAlto ?? 1;
  for (const [k, lado] of [['ojo:izquierdo', 1], ['ojo:derecho', -1]]) {
    const o = piezas[k];
    if (!o) continue;
    o.scale.set(ojoT, ojoT * ojoAlto, ojoT);
    o.position.x += lado * ojoSep;
    o.rotation.z += lado * ojoGiro;
  }
  for (const [k, lado] of [['ceja:izquierda', 1], ['ceja:derecha', -1]]) {
    const o = piezas[k];
    if (!o) continue;
    o.scale.set(c.cejaAncho ?? 1, c.cejaGrosor ?? 1, 1);
    o.position.y += c.cejaAlto ?? 0;
    o.rotation.z += lado * (c.cejaGiro ?? 0);
  }
  const nariz = piezas['nariz:recta'] ?? piezas['nariz:ancha'];
  if (nariz) nariz.scale.set(c.narizAncho ?? 1, c.narizLargo ?? 1, c.narizSaliente ?? 1);
  const orejas = piezas['orejas:normales'];
  if (orejas) orejas.scale.setScalar(c.orejas ?? 1);
}
