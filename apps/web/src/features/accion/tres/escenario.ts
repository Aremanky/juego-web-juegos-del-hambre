import * as THREE from 'three';
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import type { Arena, Capsula } from '@ceniza/accion';
import { copia, type Kit } from './kit';
import { materialToon } from './toon';

/**
 * La arena en 3D: meseta de hierba con el lago (y su cascada por el borde), el abismo con su puente, el borde de
 * roca, el Obelisco, las plataformas, los cofres, rocas, árboles y decorado. Lo repetido va instanciado para que
 * el móvil no sufra. Coordenadas: x del juego → X, y del juego → Z, arriba → Y.
 */

const AGUA_Y = -0.32;
const HONDO = 7;

// ------------------------------------------------------------------ geometría plana

function azar(semilla: number): () => number {
  let s = (semilla ^ 0x2c1b3c6d) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function circulo(r: number, n = 120, cx = 0, cy = 0): Ring {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number];
  });
}

function capsula(c: Capsula, extra = 0, n = 20): Ring {
  const r = c.r + extra;
  const ang = Math.atan2(c.by - c.ay, c.bx - c.ax);
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = ang - Math.PI / 2 + (i / n) * Math.PI;
    pts.push([c.bx + Math.cos(a) * r, c.by + Math.sin(a) * r]);
  }
  for (let i = 0; i <= n; i++) {
    const a = ang + Math.PI / 2 + (i / n) * Math.PI;
    pts.push([c.ax + Math.cos(a) * r, c.ay + Math.sin(a) * r]);
  }
  return pts;
}

function aEje(c: Capsula, x: number, y: number): { d: number; t: number } {
  const dx = c.bx - c.ax;
  const dy = c.by - c.ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (y - c.ay) * dy) / l2));
  return { d: Math.hypot(x - c.ax - dx * t, y - c.ay - dy * t), t };
}

function aFormas(mp: MultiPolygon): THREE.Shape[] {
  return mp.map((poly: Polygon) => {
    const [fuera, ...huecos] = poly;
    const s = new THREE.Shape(fuera.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of huecos) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    return s;
  });
}

/** Extruye hacia abajo desde y = arriba (la forma del plano del juego pasa al suelo XZ). */
function extruir(formas: THREE.Shape[], hondo: number, arriba: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(formas, { depth: hondo, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, arriba, 0);
  return g;
}

// ------------------------------------------------------------------ texturas pintadas

function textura(lienzo: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(lienzo);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Suelo pintado: hierba con manchas, explanada del Obelisco, arena en la orilla, roca junto al abismo y sombras. */
function pintarSuelo(a: Arena, R: number, T: number, semilla: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const ctx = c.getContext('2d')!;
  const k = T / (2 * R);
  const P = (x: number) => (x + R) * k;
  const rnd = azar(semilla);
  ctx.fillStyle = '#5f8f46';
  ctx.fillRect(0, 0, T, T);
  const mancha = (x: number, y: number, r: number, color: string, alfa: number) => {
    const g = ctx.createRadialGradient(P(x), P(y), 0, P(x), P(y), r * k);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alfa;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(P(x), P(y), r * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  // Manchas grandes de hierba clara y oscura.
  for (let i = 0; i < 90; i++) mancha((rnd() * 2 - 1) * R, (rnd() * 2 - 1) * R, 1.5 + rnd() * 4, rnd() < 0.5 ? '#78a852' : '#4c7a3b', 0.35 + rnd() * 0.3);
  for (let i = 0; i < 260; i++) mancha((rnd() * 2 - 1) * R, (rnd() * 2 - 1) * R, 0.3 + rnd() * 0.8, rnd() < 0.5 ? '#86b45c' : '#466f37', 0.35);
  // Anillo de tierra bajo las plataformas y explanada del Obelisco.
  const rp = a.plataformas.length ? Math.hypot(a.plataformas[0].x, a.plataformas[0].y) : 7;
  ctx.lineWidth = 2.2 * k;
  ctx.strokeStyle = 'rgba(150,126,92,0.55)';
  ctx.beginPath();
  ctx.arc(P(0), P(0), rp * k, 0, Math.PI * 2);
  ctx.stroke();
  mancha(0, 0, 5.6, '#a8926c', 0.95);
  mancha(0, 0, 4.4, '#b39d77', 0.9);
  // Losas de la explanada.
  ctx.strokeStyle = 'rgba(90,74,54,0.35)';
  ctx.lineWidth = 0.05 * k;
  for (let r = 2.2; r < 4.6; r += 0.8) {
    ctx.beginPath();
    ctx.arc(P(0), P(0), r * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const an = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(P(Math.cos(an) * 2.2), P(Math.sin(an) * 2.2));
    ctx.lineTo(P(Math.cos(an) * 4.4), P(Math.sin(an) * 4.4));
    ctx.stroke();
  }
  // Caminos de tierra del anillo hacia fuera.
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const an = rnd() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(150,126,92,0.45)';
    ctx.lineWidth = (0.9 + rnd() * 0.5) * k;
    ctx.beginPath();
    ctx.moveTo(P(Math.cos(an) * 4.4), P(Math.sin(an) * 4.4));
    const m = an + (rnd() - 0.5) * 0.8;
    ctx.quadraticCurveTo(P(Math.cos(m) * R * 0.55), P(Math.sin(m) * R * 0.55), P(Math.cos(an + (rnd() - 0.5) * 0.5) * R), P(Math.sin(an + (rnd() - 0.5) * 0.5) * R));
    ctx.stroke();
  }
  // Orilla de arena alrededor del lago y roca alrededor del abismo.
  const orilla = (cap: Capsula, ancho: number, color: string, alfa: number) => {
    ctx.save();
    ctx.globalAlpha = alfa;
    ctx.strokeStyle = color;
    ctx.lineWidth = (cap.r + ancho) * 2 * k;
    ctx.beginPath();
    ctx.moveTo(P(cap.ax), P(cap.ay));
    ctx.lineTo(P(cap.bx), P(cap.by));
    ctx.stroke();
    ctx.restore();
  };
  orilla(a.lago, 1.0, '#cdb67c', 0.8);
  orilla(a.lago, 0.45, '#d8c48c', 0.9);
  orilla(a.abismo, 0.9, '#6f6455', 0.75);
  // Sombras suaves (la luz viene de arriba a la izquierda).
  const sombra = (x: number, y: number, r: number, alfa: number) => mancha(x + 0.35 * r, y + 0.45 * r, r, 'rgba(20,28,16,1)', alfa);
  for (const t of a.arboles) sombra(t.x, t.y, 1.9, 0.38);
  for (const r of a.rocas) sombra(r.x, r.y, r.r * 1.25, 0.35);
  for (const p of a.plataformas) sombra(p.x, p.y, 1.0, 0.25);
  sombra(0, 0, 2.9, 0.4);
  // Florecillas.
  for (let i = 0; i < 500; i++) {
    const x = (rnd() * 2 - 1) * R;
    const y = (rnd() * 2 - 1) * R;
    ctx.fillStyle = ['#efe7da', '#f2d45a', '#e86a8a', '#8fb6ff'][Math.floor(rnd() * 4)];
    ctx.globalAlpha = 0.7;
    ctx.fillRect(P(x), P(y), 0.07 * k, 0.07 * k);
  }
  ctx.globalAlpha = 1;
  return c;
}

// ------------------------------------------------------------------ materiales especiales

function materialAgua(lago: Capsula): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uT: { value: 0 },
      uA: { value: new THREE.Vector2(lago.ax, lago.ay) },
      uB: { value: new THREE.Vector2(lago.bx, lago.by) },
      uR: { value: lago.r },
      uFondo: { value: new THREE.Color('#1d5a6e') },
      uClaro: { value: new THREE.Color('#3f9cae') },
      uEspuma: { value: new THREE.Color('#e9f6f2') },
    },
    // La forma se gira para tumbarla y su cara queda hacia abajo: a dos caras para que se vea desde arriba.
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float uT; uniform vec2 uA; uniform vec2 uB; uniform float uR; uniform vec3 uFondo; uniform vec3 uClaro; uniform vec3 uEspuma;
      varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec2 ab = uB - uA; float l2 = max(dot(ab,ab), 1e-4);
        float t = clamp(dot(vP - uA, ab) / l2, 0.0, 1.0);
        float d = length(vP - uA - ab * t);
        vec2 dir = normalize(ab);
        float hondo = clamp(1.0 - d / uR, 0.0, 1.0);
        vec3 col = mix(uClaro, uFondo, smoothstep(0.0, 0.7, hondo));
        // Corriente: rayas que bajan hacia la cascada, más rápidas cerca de ella.
        vec2 q = vec2(dot(vP, dir), dot(vP, vec2(-dir.y, dir.x)));
        float vel = 0.5 + 2.2 * pow(t, 1.5);
        float n = ruido(vec2(q.x * 0.9 - uT * vel, q.y * 2.2));
        float raya = smoothstep(0.72, 0.9, n);
        col = mix(col, uClaro * 1.25, raya * 0.45);
        // Espuma en la orilla.
        float orilla = smoothstep(uR - 0.35, uR - 0.05, d + 0.12 * sin(q.x * 3.0 + uT * 2.0));
        col = mix(col, uEspuma, orilla * 0.85);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

function materialCascada(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 } },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uT; varying vec2 vUv;
      float h(float x){ return fract(sin(x * 91.3) * 43758.5); }
      void main(){
        float col = floor(vUv.x * 40.0);
        float v = fract(vUv.y * 3.0 + uT * (1.6 + h(col) * 0.8) + h(col) * 7.0);
        vec3 c = mix(vec3(0.23,0.6,0.68), vec3(0.85,0.95,0.97), smoothstep(0.6, 1.0, v));
        c = mix(c, vec3(0.95), smoothstep(0.85, 1.0, vUv.y));
        float a = mix(0.85, 0.0, smoothstep(0.0, 0.85, 1.0 - vUv.y));
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
}

/** Rampa de color para las paredes de roca: clara arriba, negra en lo hondo. */
function colorearParedes(g: THREE.BufferGeometry, arriba: number): void {
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const claro = new THREE.Color('#8a7f70');
  const medio = new THREE.Color('#4d443b');
  const negro = new THREE.Color('#0d0a08');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.min(1, Math.max(0, (arriba - y) / HONDO));
    if (t < 0.25) c.copy(claro).lerp(medio, t / 0.25);
    else c.copy(medio).lerp(negro, (t - 0.25) / 0.75);
    // Vetas horizontales de estrato.
    const veta = Math.sin(y * 5.3 + pos.getX(i) * 0.7) > 0.7 ? 0.85 : 1;
    col.set([c.r * veta, c.g * veta, c.b * veta], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

// ------------------------------------------------------------------ instancias

class Instancias {
  readonly grupo = new THREE.Group();
  private readonly mallas: { im: THREE.InstancedMesh; local: THREE.Matrix4 }[] = [];
  private readonly m = new THREE.Matrix4();

  /** `bajar(o)` decide si se entra en un hijo (para dejar fuera la tapa de un cofre o la copa de un árbol). */
  constructor(origen: THREE.Object3D, n: number, bajar: (o: THREE.Object3D) => boolean = () => true) {
    origen.updateMatrixWorld(true);
    const inv = origen.matrixWorld.clone().invert();
    const recorrer = (o: THREE.Object3D) => {
      const malla = o as THREE.Mesh;
      if (malla.isMesh) {
        const im = new THREE.InstancedMesh(malla.geometry, malla.material, n);
        im.name = malla.name;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mallas.push({ im, local: inv.clone().multiply(malla.matrixWorld) });
        this.grupo.add(im);
      }
      for (const h of o.children) if (h === origen || bajar(h)) recorrer(h);
    };
    recorrer(origen);
  }

  poner(i: number, m: THREE.Matrix4): void {
    for (const { im, local } of this.mallas) im.setMatrixAt(i, this.m.multiplyMatrices(m, local));
  }

  listo(): void {
    for (const { im } of this.mallas) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }
}

const sinHijos = (sufijo: string) => (o: THREE.Object3D) => !o.name.endsWith(sufijo);

function matriz(x: number, y: number, z: number, giro = 0, esc: number | THREE.Vector3 = 1): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), giro);
  const s = typeof esc === 'number' ? new THREE.Vector3(esc, esc, esc) : esc;
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, s);
}

// ------------------------------------------------------------------ escenario

export interface Copa {
  x: number;
  y: number;
  malla: THREE.Object3D;
  mats: THREE.Material[];
  /** Gemelos de contorno: se ocultan al aclarar (si no, su cara trasera negra se vería a través). */
  contornos: THREE.Object3D[];
  opacidad: number;
}

export class Escenario {
  readonly grupo = new THREE.Group();
  readonly copas: Copa[] = [];
  private readonly tapas: Instancias[] = [];
  private readonly tapaIdx: { inst: Instancias; i: number; x: number; y: number; giro: number; esc: number; ang: number }[] = [];
  private readonly agua: THREE.ShaderMaterial;
  private readonly cascada: THREE.ShaderMaterial;
  private readonly suelo: THREE.MeshToonMaterial;
  private readonly uMuro = { value: 999 };
  private readonly obelisco: THREE.Object3D;
  private readonly obeliscoMats: THREE.Material[] = [];
  private readonly obeliscoContornos: THREE.Object3D[] = [];
  private obeliscoOpacidad = 1;
  private readonly texturas: THREE.Texture[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly matsValle: THREE.Material[] = [];

  constructor(kit: Kit, readonly arena: Arena, semilla: number, calidad: 'alta' | 'baja') {
    const a = arena;
    const R = a.r + 2.5;
    const rnd = azar(semilla);

    // Meseta: el círculo menos el lago y el abismo; las paredes bajan a lo hondo.
    const tierra = polygonClipping.difference([circulo(a.r)], [capsula(a.lago)], [capsula(a.abismo)]);
    const gSuelo = extruir(aFormas(tierra), HONDO, 0);
    colorearParedes(gSuelo, 0);
    const uv = gSuelo.attributes.uv as THREE.BufferAttribute;
    const pos = gSuelo.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + R) / (2 * R), (pos.getZ(i) + R) / (2 * R));
    const tex = textura(pintarSuelo(a, R, calidad === 'alta' ? 2048 : 1024, semilla));
    tex.flipY = false;
    this.texturas.push(tex);
    this.suelo = materialToon({ map: tex, borde: 0 });
    // Fuera del muro, el suelo se tiñe de rojo ceniza.
    this.suelo.onBeforeCompile = (s) => {
      s.uniforms.uMuro = this.uMuro;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMundo;').replace('#include <project_vertex>', '#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uMuro;\nvarying vec2 vMundo;')
        .replace('#include <opaque_fragment>', 'float fuera = smoothstep(uMuro - 0.15, uMuro + 0.35, length(vMundo));\noutgoingLight = mix(outgoingLight, outgoingLight * vec3(1.05, 0.5, 0.4), fuera * 0.75);\n#include <opaque_fragment>');
    };
    this.suelo.customProgramCacheKey = () => 'suelo-muro';
    const paredes = materialToon({ vertexColors: true, borde: 0 });
    const meseta = new THREE.Mesh(gSuelo, [this.suelo, paredes]);
    meseta.name = 'meseta';
    this.grupo.add(meseta);
    this.geos.push(gSuelo);

    // Borde de roca, con su boca abierta en el lago y en el abismo.
    const anillo = polygonClipping.difference([circulo(a.r + 1.4), circulo(a.r)], [capsula(a.lago, 0.3)], [capsula(a.abismo, 0.3)]);
    const gBorde = extruir(aFormas(anillo), HONDO + 0.9, 0.9);
    colorearParedes(gBorde, 0.9);
    const borde = new THREE.Mesh(gBorde, paredes);
    borde.name = 'borde';
    this.grupo.add(borde);
    this.geos.push(gBorde);
    // Rocas sobre el borde: silueta irregular (instanciadas).
    const piedras: [number, number, number, number][] = [];
    const vuelta = 2 * Math.PI * (a.r + 0.7);
    const nP = Math.floor(vuelta / 1.25);
    for (let i = 0; i < nP; i++) {
      const an = (i / nP) * Math.PI * 2 + rnd() * 0.05;
      const x = Math.cos(an) * (a.r + 0.75);
      const y = Math.sin(an) * (a.r + 0.75);
      if (aEje(a.lago, x, y).d < a.lago.r + 0.6 || aEje(a.abismo, x, y).d < a.abismo.r + 0.6) continue;
      piedras.push([x, y, 0.55 + rnd() * 0.45, rnd() * Math.PI * 2]);
    }

    // Agua del lago y cascada por la boca.
    const formaAgua = aFormas(polygonClipping.intersection([capsula(a.lago)], [circulo(a.r + 0.02)]));
    const gAgua = new THREE.ShapeGeometry(formaAgua);
    gAgua.rotateX(Math.PI / 2);
    gAgua.translate(0, AGUA_Y, 0);
    this.agua = materialAgua(a.lago);
    const agua = new THREE.Mesh(gAgua, this.agua);
    agua.name = 'agua';
    this.grupo.add(agua);
    this.geos.push(gAgua);
    const aL = Math.atan2(a.lago.by - a.lago.ay, a.lago.bx - a.lago.ax);
    const media = Math.asin(Math.min(0.95, a.lago.r / a.r));
    const gCas = new THREE.CylinderGeometry(a.r + 0.03, a.r + 0.6, HONDO, 24, 1, true, Math.PI / 2 - aL - media, media * 2);
    gCas.translate(0, AGUA_Y - HONDO / 2, 0);
    this.cascada = materialCascada();
    const cascada = new THREE.Mesh(gCas, this.cascada);
    cascada.name = 'cascada';
    this.grupo.add(cascada);
    this.geos.push(gCas);

    // Alrededor, el valle: bosque y río bajo la cascada; bajo el abismo, un pozo negro.
    this.valle(kit, a, rnd, calidad, aL);

    // Puente: tablones con una pizca de comba, postes y cuerdas.
    const p = a.puente;
    const largo = Math.hypot(p.bx - p.ax, p.by - p.ay);
    const nT = Math.max(2, Math.floor(largo / 0.38));
    const giroP = Math.atan2(p.bx - p.ax, p.by - p.ay);
    const tablas = new Instancias(copia(kit, 'puente_tabla'), nT);
    for (let i = 0; i < nT; i++) {
      const t = (i + 0.5) / nT;
      const comba = -0.1 * Math.sin(Math.PI * t);
      tablas.poner(i, matriz(p.ax + (p.bx - p.ax) * t, -0.03 + comba, p.ay + (p.by - p.ay) * t, giroP + Math.PI / 2 + (rnd() - 0.5) * 0.06, new THREE.Vector3(1, 1, (p.r * 2.1) / 2)));
    }
    tablas.listo();
    this.grupo.add(tablas.grupo);
    const nPost = Math.max(2, Math.round(largo / 1.3) + 1);
    const postes = new Instancias(copia(kit, 'puente_poste'), nPost * 2);
    const nx = Math.cos(giroP) * (p.r + 0.05);
    const nz = -Math.sin(giroP) * (p.r + 0.05);
    const cuerdas: THREE.Vector3[][] = [[], []];
    for (let i = 0; i < nPost; i++) {
      const t = i / (nPost - 1);
      const cx = p.ax + (p.bx - p.ax) * t;
      const cz = p.ay + (p.by - p.ay) * t;
      const comba = -0.1 * Math.sin(Math.PI * t);
      for (const [k, s] of [[0, 1], [1, -1]] as const) {
        postes.poner(i * 2 + k, matriz(cx + nx * s, comba - 0.15, cz + nz * s));
        cuerdas[k].push(new THREE.Vector3(cx + nx * s, comba + 0.5, cz + nz * s));
      }
    }
    postes.listo();
    this.grupo.add(postes.grupo);
    const matCuerda = materialToon({ color: '#c9b08a', borde: 0 });
    for (const linea of cuerdas) {
      const curva = new THREE.CatmullRomCurve3(linea);
      const g = new THREE.TubeGeometry(curva, linea.length * 6, 0.03, 4, false);
      this.grupo.add(new THREE.Mesh(g, matCuerda));
      this.geos.push(g);
    }

    // Obelisco (propio: se aclara cuando tapa a tu tributo).
    this.obelisco = copia(kit, 'obelisco');
    this.obelisco.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.userData.contorno) {
        this.obeliscoContornos.push(m);
        return;
      }
      const cambiar = (x: THREE.Material) => {
        const c = x.clone();
        this.obeliscoMats.push(c);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(cambiar) : cambiar(m.material);
    });
    this.obelisco.position.set(a.obelisco.x, 0, a.obelisco.y);
    this.grupo.add(this.obelisco);

    // Plataformas (instanciadas).
    const plat = new Instancias(copia(kit, 'plataforma'), a.plataformas.length);
    a.plataformas.forEach((q, i) => plat.poner(i, matriz(q.x, 0, q.y, rnd() * 6)));
    plat.listo();
    this.grupo.add(plat.grupo);

    // Cofres: cuerpo y tapa instanciados (la tapa se abre por separado).
    for (const [nombre, bueno] of [['cofre', false], ['cofre_bueno', true]] as const) {
      const lista = a.cofres.map((c, i) => ({ ...c, i })).filter((c) => c.bueno === bueno);
      if (!lista.length) continue;
      const proto = copia(kit, nombre);
      const cuerpo = new Instancias(proto, lista.length, sinHijos('_tapa'));
      const tapa = proto.getObjectByName(nombre + '_tapa');
      const tapas = tapa ? new Instancias(tapa, lista.length) : null;
      const bisagra = new THREE.Vector3();
      const L = new THREE.Matrix4();
      if (tapa) {
        const g = (tapa as THREE.Mesh).geometry;
        g.computeBoundingBox();
        bisagra.set(0, g.boundingBox!.min.y, g.boundingBox!.min.z);
        L.compose(tapa.position, tapa.quaternion, tapa.scale);
      }
      lista.forEach((c, k) => {
        // Miran hacia el Obelisco (o hacia fuera, los buenos).
        const giro = Math.atan2(-c.x, -c.y) + (bueno ? Math.PI : 0);
        const esc = 1;
        cuerpo.poner(k, matriz(c.x, 0, c.y, giro, esc));
        if (tapas) {
          this.tapaIdx[c.i] = { inst: tapas, i: k, x: c.x, y: c.y, giro, esc, ang: 0 };
          tapas.poner(k, this.matrizTapa(c.x, c.y, giro, esc, L, bisagra, 0));
        }
      });
      cuerpo.listo();
      this.grupo.add(cuerpo.grupo);
      if (tapas) {
        tapas.listo();
        tapas.grupo.userData.bisagra = bisagra;
        tapas.grupo.userData.L = L;
        this.tapas.push(tapas);
        this.grupo.add(tapas.grupo);
      }
    }

    // Rocas (las del juego y las del borde), instanciadas por modelo.
    const porModelo: [number, number, number, number, number][][] = [[], [], []];
    a.rocas.forEach((r, i) => porModelo[i % 3].push([r.x, r.y, r.r, rnd() * Math.PI * 2, 0]));
    piedras.forEach(([x, y, s, g], i) => porModelo[(i * 7) % 3].push([x, y, s, g, 0.55]));
    porModelo.forEach((lista, k) => {
      if (!lista.length) return;
      const inst = new Instancias(copia(kit, `roca_${k}`), lista.length);
      lista.forEach(([x, y, r, g, alto], i) => inst.poner(i, matriz(x, alto - 0.12, y, g, new THREE.Vector3(r, r * (alto ? 0.8 : 1), r))));
      inst.listo();
      this.grupo.add(inst.grupo);
    });

    // Árboles: troncos instanciados; copas sueltas para poder aclararlas.
    const troncos: [number, number, number, number][][] = [[], [], []];
    a.arboles.forEach((t, i) => {
      const k = (i * 5 + Math.floor(rnd() * 3)) % 3;
      const giro = rnd() * Math.PI * 2;
      const esc = 0.62 + rnd() * 0.2;
      troncos[k].push([t.x, t.y, giro, esc]);
      const copa = copia(kit, `arbol_${k}`).getObjectByName(`arbol_${k}_copa`);
      if (!copa) return;
      const mats: THREE.Material[] = [];
      const contornos: THREE.Object3D[] = [];
      copa.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.userData.contorno) {
          contornos.push(m);
          return;
        }
        const c = (m.material as THREE.Material).clone();
        m.material = c;
        mats.push(c);
      });
      copa.position.set(t.x, 0, t.y);
      copa.rotation.y = giro;
      copa.scale.setScalar(esc);
      this.grupo.add(copa);
      this.copas.push({ x: t.x, y: t.y, malla: copa, mats, contornos, opacidad: 1 });
    });
    troncos.forEach((lista, k) => {
      if (!lista.length) return;
      const inst = new Instancias(copia(kit, `arbol_${k}`), lista.length, sinHijos('_copa'));
      lista.forEach(([x, y, g, e], i) => inst.poner(i, matriz(x, 0, y, g, e)));
      inst.listo();
      this.grupo.add(inst.grupo);
    });

    // Decorado: hierba, flores y arbustos donde no estorban.
    const libre = (x: number, y: number, m: number) => {
      const d = Math.hypot(x, y);
      if (d > a.r - 0.4 || d < 4.8) return false;
      if (aEje(a.lago, x, y).d < a.lago.r + m || aEje(a.abismo, x, y).d < a.abismo.r + m) return false;
      if (a.plataformas.some((q) => Math.hypot(q.x - x, q.y - y) < 1.2)) return false;
      if (a.rocas.some((r) => Math.hypot(r.x - x, r.y - y) < r.r + 0.2)) return false;
      if (a.arboles.some((t) => Math.hypot(t.x - x, t.y - y) < 0.5)) return false;
      return !a.cofres.some((c) => Math.hypot(c.x - x, c.y - y) < 0.9);
    };
    const sembrar = (nombre: string, n: number, esc: [number, number], margen: number, dosCaras: boolean) => {
      const pts: THREE.Matrix4[] = [];
      for (let i = 0; i < n * 6 && pts.length < n; i++) {
        const x = (rnd() * 2 - 1) * a.r;
        const y = (rnd() * 2 - 1) * a.r;
        if (!libre(x, y, margen)) continue;
        pts.push(matriz(x, 0, y, rnd() * Math.PI * 2, esc[0] + rnd() * (esc[1] - esc[0])));
      }
      if (!pts.length) return;
      const proto = copia(kit, nombre);
      // Las briznas tienen una sola cara: material propio a dos caras (sin tocar el compartido).
      if (dosCaras)
        proto.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || m.userData.contorno) return;
          const c = (m.material as THREE.Material).clone();
          c.side = THREE.DoubleSide;
          m.material = c;
        });
      const inst = new Instancias(proto, pts.length);
      pts.forEach((m, i) => inst.poner(i, m));
      inst.listo();
      this.grupo.add(inst.grupo);
    };
    const area = Math.PI * a.r * a.r;
    // Con topes: desde el ajuste de la fase 1 la arena de 24 mide 80 casillas de radio y no hace falta más hierba.
    sembrar('hierba', Math.min(calidad === 'alta' ? 9000 : 4000, Math.floor(area * (calidad === 'alta' ? 0.7 : 0.35))), [0.75, 1.25], 0.6, true);
    sembrar('flor', Math.min(calidad === 'alta' ? 1500 : 500, Math.floor(area * (calidad === 'alta' ? 0.05 : 0.02))), [0.9, 1.3], 0.8, true);
    sembrar('arbusto', Math.floor(a.r * 0.6), [0.55, 0.9], 1.2, false);
  }

  /**
   * El valle que se ve más allá del borde, siete unidades más abajo: suelo de bosque con manchas, árboles
   * instanciados (más densos cerca de la meseta), el río que nace de la cascada y un pozo negro bajo el abismo.
   * La niebla del render lo funde con el cielo, así que lo lejano no cuesta detalle.
   */
  private valle(kit: Kit, a: Arena, rnd: () => number, calidad: 'alta' | 'baja', aL: number): void {
    const Y = -HONDO;
    const RV = a.r + 80;
    const gV = new THREE.RingGeometry(0.01, RV, 64, 12);
    gV.rotateX(-Math.PI / 2);
    gV.translate(0, Y, 0);
    const pos = gV.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const claro = new THREE.Color('#4a6b34');
    const medio = new THREE.Color('#3a5a2e');
    const sombra = new THREE.Color('#263f25');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const n = 0.5 * Math.sin(x * 0.11 + 2 * Math.cos(z * 0.07)) + 0.5 * Math.sin(z * 0.13 - x * 0.05);
      c.copy(medio).lerp(n > 0 ? claro : sombra, Math.min(1, Math.abs(n) * 1.3));
      col.set([c.r, c.g, c.b], i * 3);
    }
    gV.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const suelo = new THREE.Mesh(gV, materialToon({ vertexColors: true, borde: 0 }));
    suelo.name = 'valle';
    this.grupo.add(suelo);
    this.geos.push(gV);

    // El río: cinta que serpentea desde el pie de la cascada hacia fuera.
    const dir = new THREE.Vector2(Math.cos(aL), Math.sin(aL));
    const perp = new THREE.Vector2(-dir.y, dir.x);
    const L = RV - a.r;
    const N = 40;
    const eje: THREE.Vector2[] = [];
    for (let k = 0; k <= N; k++) {
      const t = k / N;
      const lado = Math.sin(t * 7.5 + 0.6) * (0.5 + t * 6);
      eje.push(dir.clone().multiplyScalar(a.r + 0.4 + t * L).addScaledVector(perp, lado));
    }
    const ancho = (k: number) => a.lago.r * (1.5 + (k / N) * 1.6);
    const vRio: number[] = [];
    const iRio: number[] = [];
    eje.forEach((p, k) => {
      const w = ancho(k);
      vRio.push(p.x + perp.x * w, Y + 0.06, p.y + perp.y * w, p.x - perp.x * w, Y + 0.06, p.y - perp.y * w);
      if (k < N) iRio.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
    });
    const gRio = new THREE.BufferGeometry();
    gRio.setAttribute('position', new THREE.Float32BufferAttribute(vRio, 3));
    gRio.setIndex(iRio);
    gRio.computeVertexNormals();
    const rio = new THREE.Mesh(gRio, materialToon({ color: '#3f7f99', borde: 0 }));
    rio.name = 'rio';
    this.grupo.add(rio);
    this.geos.push(gRio);
    // Espuma al pie de la cascada.
    const gEsp = new THREE.CircleGeometry(a.lago.r * 1.5, 24);
    gEsp.rotateX(-Math.PI / 2);
    gEsp.translate(eje[0].x, Y + 0.08, eje[0].y);
    const espuma = new THREE.Mesh(gEsp, materialToon({ color: '#a9cbd2', borde: 0 }));
    this.grupo.add(espuma);
    this.geos.push(gEsp);

    // Pozo negro bajo el abismo (sin niebla: tiene que verse hondo).
    const formaPozo = aFormas(polygonClipping.intersection([capsula(a.abismo, 0.4)], [circulo(a.r + 1.4)]));
    const gPozo = new THREE.ShapeGeometry(formaPozo);
    gPozo.rotateX(Math.PI / 2);
    gPozo.translate(0, Y + 0.12, 0);
    const pozo = new THREE.Mesh(gPozo, new THREE.MeshBasicMaterial({ color: '#070605', fog: false, side: THREE.DoubleSide }));
    pozo.name = 'pozo';
    this.grupo.add(pozo);
    this.geos.push(gPozo);

    // Bosque: más denso junto a la meseta, nunca en el río ni en la boca del abismo.
    const enRio = (x: number, y: number) => eje.some((p, k) => Math.hypot(p.x - x, p.y - y) < ancho(k) + 1.2);
    const ab = a.abismo;
    const enPozo = (x: number, y: number) => aEje(ab, x, y).d < ab.r + 1.5;
    const total = calidad === 'alta' ? 300 : 130;
    const porModelo: THREE.Matrix4[][] = [[], [], []];
    for (let i = 0, puestos = 0; i < total * 4 && puestos < total; i++) {
      const r = a.r + 4.5 + 42 * Math.pow(rnd(), 1.5);
      const an = rnd() * Math.PI * 2;
      const x = Math.cos(an) * r;
      const y = Math.sin(an) * r;
      if (enRio(x, y) || enPozo(x, y)) continue;
      porModelo[i % 3].push(matriz(x, Y, y, rnd() * Math.PI * 2, 0.9 + rnd() * 0.6));
      puestos++;
    }
    // Perspectiva aérea: el bosque de abajo, más oscuro y azulado y sin contorno, para que no compita con la arena.
    const lejos = new THREE.Color('#7d8c95');
    porModelo.forEach((lista, k) => {
      if (!lista.length) return;
      const proto = copia(kit, `arbol_${k}`);
      proto.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m.name.endsWith('_contorno')) return;
        const mat = (m.material as THREE.MeshToonMaterial).clone();
        mat.color.multiply(lejos);
        m.material = mat;
        this.matsValle.push(mat);
      });
      const inst = new Instancias(proto, lista.length, sinHijos('_contorno'));
      lista.forEach((m, i) => inst.poner(i, m));
      inst.listo();
      inst.grupo.name = 'bosque';
      this.grupo.add(inst.grupo);
    });
  }

  /** Cuerpo del cofre · tapa respecto al cuerpo · giro alrededor de la bisagra (borde trasero de la tapa). */
  private matrizTapa(x: number, y: number, giro: number, esc: number, L: THREE.Matrix4, bisagra: THREE.Vector3, ang: number): THREE.Matrix4 {
    const giroBisagra = new THREE.Matrix4()
      .makeTranslation(bisagra.x, bisagra.y, bisagra.z)
      .multiply(new THREE.Matrix4().makeRotationX(-ang))
      .multiply(new THREE.Matrix4().makeTranslation(-bisagra.x, -bisagra.y, -bisagra.z));
    return matriz(x, 0, y, giro, esc).multiply(L).multiply(giroBisagra);
  }

  /** Cada fotograma: agua, cascada, muro, tapas de los cofres, copas y Obelisco que se aclaran sobre ti. */
  actualizar(t: number, dt: number, muro: number, cofres: number[], yo: { x: number; y: number } | null): void {
    this.agua.uniforms.uT.value = t;
    this.cascada.uniforms.uT.value = t;
    this.uMuro.value = muro;
    const tocadas = new Set<Instancias>();
    this.tapaIdx.forEach((c, i) => {
      if (!c) return;
      const objetivo = cofres[i] === 2 ? 1.9 : cofres[i] === 1 ? 0.9 : 0;
      if (Math.abs(objetivo - c.ang) < 0.001) return;
      c.ang += (objetivo - c.ang) * Math.min(1, dt * 10);
      if (Math.abs(objetivo - c.ang) < 0.01) c.ang = objetivo;
      const ud = c.inst.grupo.userData;
      c.inst.poner(c.i, this.matrizTapa(c.x, c.y, c.giro, c.esc, ud.L as THREE.Matrix4, ud.bisagra as THREE.Vector3, c.ang));
      tocadas.add(c.inst);
    });
    for (const inst of tocadas) inst.listo();
    // Copas y Obelisco: transparentes si tapan a tu tributo (la cámara mira hacia −Z).
    for (const c of this.copas) {
      // Con la cámara a 45°, la copa tapa el suelo que queda al norte del árbol (hasta unas 3,5 unidades).
      const tapa = !!yo && Math.abs(yo.x - c.x) < 1.9 && yo.y < c.y + 0.6 && yo.y > c.y - 3.8;
      this.fundir(c.mats, c, tapa ? 0.3 : 1, dt, c.contornos);
    }
    const o = this.arena.obelisco;
    const detras = !!yo && Math.abs(yo.x - o.x) < o.w / 2 + 1.2 && yo.y < o.y - o.h / 2 + 0.3 && yo.y > o.y - o.h / 2 - 7;
    const est = { opacidad: this.obeliscoOpacidad };
    this.fundir(this.obeliscoMats, est, detras ? 0.35 : 1, dt, this.obeliscoContornos);
    this.obeliscoOpacidad = est.opacidad;
  }

  private fundir(mats: THREE.Material[], estado: { opacidad: number }, objetivo: number, dt: number, contornos: THREE.Object3D[] = []): void {
    if (Math.abs(estado.opacidad - objetivo) < 0.005) return;
    estado.opacidad += (objetivo - estado.opacidad) * Math.min(1, dt * 8);
    if (Math.abs(estado.opacidad - objetivo) < 0.01) estado.opacidad = objetivo;
    for (const m of mats) {
      m.transparent = estado.opacidad < 0.999;
      m.opacity = estado.opacidad;
      m.depthWrite = estado.opacidad > 0.9;
    }
    for (const c of contornos) c.visible = estado.opacidad > 0.97;
  }

  destruir(): void {
    for (const t of this.texturas) t.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.obeliscoMats) m.dispose();
    for (const m of this.matsValle) m.dispose();
    for (const c of this.copas) for (const m of c.mats) m.dispose();
    this.agua.dispose();
    this.cascada.dispose();
    this.suelo.dispose();
    this.grupo.removeFromParent();
  }
}
