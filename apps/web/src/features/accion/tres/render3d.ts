import * as THREE from 'three';
import { RADIO, type Evento, type InicioRed, type ProyectilVista, type SueloVista } from '@ceniza/accion';
import { rasgosDe, type Appearance } from '@ceniza/shared';
import type { Efectos, Particula } from '../efectos';
import type { Camara, Escena, JugadorDibujo } from '../dibujo';
import { Escenario } from './escenario';
import { copia, type Kit } from './kit';
import { ESCALA, Tributo, type ArmaTributo } from './tributo';

export type Calidad = 'alta' | 'baja';

const FOV = 38;
const INCLINACION = (45 * Math.PI) / 180;
const AGUA_Y = -0.32;
const MAX_SOMBRAS = 96;
const MAX_PART = 480;
/** Color del cielo y de la bruma. */
const NIEBLA = '#56636a';

/** Apariencia mínima para quien llega sin ella (salas antiguas). */
function aspectoBasico(color: string): Appearance {
  return {
    skin: '#e0ac69', skinShade: '#b9834b', hair: '#3b2a1e', hairShade: '#241810', hairStyle: 'corto', outfit: color, trim: '#c49a3a',
    outfitStyle: 'tunica', accessory: 'ninguno', pants: '#3b342c', boots: '#4a3428', build: 1, height: 1, shoulders: 1, legs: 1,
    hairLen: 0.5, hairVol: 0.5, hairPart: 'ninguna', fringe: 'ninguno', streaks: 'ninguna', streakColor: '#e2c27a', decals: [],
    face: 'ovalada', eyes: 'almendra', eyeColor: '#3b2618', brows: 'rectas', nose: 'recta', mouth: 'neutra', ears: 'normales',
    wrinkles: 0, beard: 'ninguna', moustache: 'ninguno', marks: [], hat: 'ninguno', glasses: 'ninguna', gloves: 'ninguno',
    jewel: 'ninguna', pose: 'firme', victory: 'punos', taunt: 'llamar', rasgos: rasgosDe(null),
  } as Appearance;
}

/** Textura redonda difuminada (sombras de suelo). */
function texturaSombra(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.3)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ------------------------------------------------------------------ partículas

const FORMA: Record<Particula['forma'], number> = { punto: 0, chispa: 1, humo: 2, estrella: 3, anillo: 4 };

class Particulas3D {
  readonly malla: THREE.Mesh;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly off: THREE.InstancedBufferAttribute;
  private readonly dat: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  private readonly c = new THREE.Color();

  constructor() {
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.off = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PART * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.dat = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PART * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PART * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aOff', this.off);
    this.geo.setAttribute('aDat', this.dat);
    this.geo.setAttribute('aCol', this.col);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 aOff; attribute vec3 aDat; attribute vec3 aCol;
        varying vec2 vQ; varying vec3 vCol; varying float vAlfa; varying float vForma;
        void main(){
          vQ = position.xy; vCol = aCol; vAlfa = aDat.y; vForma = aDat.z;
          if (aDat.z > 3.5) {
            // Anillo: plano en el suelo.
            vec4 w = modelMatrix * vec4(aOff + vec3(position.x, 0.0, position.y) * aDat.x, 1.0);
            gl_Position = projectionMatrix * viewMatrix * w;
          } else {
            vec4 mv = viewMatrix * modelMatrix * vec4(aOff, 1.0);
            mv.xy += position.xy * aDat.x;
            gl_Position = projectionMatrix * mv;
          }
        }`,
      fragmentShader: `
        varying vec2 vQ; varying vec3 vCol; varying float vAlfa; varying float vForma;
        void main(){
          float r = length(vQ);
          float a;
          if (vForma < 0.5) a = 1.0 - smoothstep(0.55, 1.0, r);
          else if (vForma < 1.5) a = 1.0 - smoothstep(0.0, 1.0, abs(vQ.x) + abs(vQ.y));
          else if (vForma < 2.5) a = (1.0 - smoothstep(0.2, 1.0, r)) * 0.7;
          else if (vForma < 3.5) { float s = min(abs(vQ.x) * 4.0 + abs(vQ.y), abs(vQ.y) * 4.0 + abs(vQ.x)); a = 1.0 - smoothstep(0.7, 1.0, s); }
          else a = smoothstep(0.7, 0.82, r) * (1.0 - smoothstep(0.88, 1.0, r));
          a *= vAlfa;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol, a);
          #include <colorspace_fragment>
        }`,
    });
    this.malla = new THREE.Mesh(this.geo, mat);
    this.malla.frustumCulled = false;
    this.malla.renderOrder = 5;
  }

  actualizar(ps: Particula[]): void {
    const n = Math.min(MAX_PART, ps.length);
    for (let i = 0; i < n; i++) {
      const p = ps[i];
      const vida = Math.max(0, p.vida / p.max);
      const forma = FORMA[p.forma] ?? 0;
      let alto = 0.9;
      if (forma === 2) alto = 0.45 + (1 - vida) * 1.3;
      else if (forma === 4) alto = 0.05;
      else alto = 0.9 + (1 - vida) * 0.4;
      this.off.setXYZ(i, p.x, alto, p.y);
      const tam = forma === 4 ? p.tam * (1.4 - vida * 0.4) : p.tam * (forma === 2 ? 1 + (1 - vida) * 0.8 : 1);
      this.dat.setXYZ(i, tam, Math.min(1, vida * 1.6), forma);
      this.c.set(p.color);
      this.col.setXYZ(i, this.c.r, this.c.g, this.c.b);
    }
    this.geo.instanceCount = n;
    this.off.needsUpdate = true;
    this.dat.needsUpdate = true;
    this.col.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ render

interface Caida {
  t: number;
  x: number;
  y: number;
}

export class Render3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly escena = new THREE.Scene();
  readonly camara = new THREE.PerspectiveCamera(FOV, 1, 0.5, 220);
  private escenario: Escenario | null = null;
  private readonly tributos = new Map<number, Tributo>();
  private readonly vivos = new Map<number, boolean>();
  private readonly caidas = new Map<number, Caida>();
  private readonly objetos = new Map<number, THREE.Object3D>();
  private readonly proyectiles = new Map<number, { o: THREE.Object3D; giro: number }>();
  private readonly tumbas: THREE.Object3D[] = [];
  private readonly particulas = new Particulas3D();
  private readonly sombras: THREE.InstancedMesh;
  private readonly muro: THREE.Mesh;
  private readonly muroMat: THREE.ShaderMaterial;
  private readonly mira: THREE.Mesh;
  private readonly rayo = new THREE.Raycaster();
  private readonly plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.8);
  private readonly v = new THREE.Vector3();
  private readonly m = new THREE.Matrix4();
  private episodio = -1;
  private ganador = -1;
  private w = 1;
  private h = 1;
  private t = 0;

  constructor(
    readonly lienzo: HTMLCanvasElement,
    private readonly kit: Kit,
    readonly calidad: Calidad,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: calidad === 'alta', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Bruma de valle: el bosque de abajo se funde con el cielo.
    this.renderer.setClearColor(NIEBLA);
    this.escena.background = new THREE.Color(NIEBLA);
    this.escena.fog = new THREE.Fog(NIEBLA, 30, 62);
    this.escena.add(new THREE.AmbientLight('#ffffff', 2.0));
    const sol = new THREE.DirectionalLight('#fff1dc', 1.3);
    sol.position.set(-6, 14, 8);
    this.escena.add(sol);
    this.escena.add(this.particulas.malla);

    const sombraMat = new THREE.MeshBasicMaterial({ map: texturaSombra(), transparent: true, depthWrite: false });
    const sombraGeo = new THREE.PlaneGeometry(1, 1);
    sombraGeo.rotateX(-Math.PI / 2);
    this.sombras = new THREE.InstancedMesh(sombraGeo, sombraMat, MAX_SOMBRAS);
    this.sombras.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sombras.frustumCulled = false;
    this.sombras.renderOrder = 1;
    this.escena.add(this.sombras);

    this.muroMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color('#f26a2e') } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uT; uniform vec3 uColor; varying vec2 vUv; varying vec3 vP;
        void main(){
          float x = vUv.x * 160.0; float y = vUv.y * 9.0;
          vec2 hx = vec2(x, y + mod(floor(x), 2.0) * 0.5);
          vec2 f = abs(fract(hx) - 0.5);
          float celda = smoothstep(0.42, 0.5, max(f.x, f.y));
          float barrido = smoothstep(0.0, 0.1, fract(vUv.y - uT * 0.35)) * (1.0 - smoothstep(0.1, 0.25, fract(vUv.y - uT * 0.35)));
          float base = 1.0 - vUv.y;
          float a = 0.12 + celda * 0.35 + barrido * 0.3 + pow(base, 6.0) * 0.6;
          a *= 1.0 - smoothstep(0.75, 1.0, vUv.y);
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.9, 0.6), celda * 0.5 + pow(base, 8.0)), a);
          #include <colorspace_fragment>
        }`,
    });
    const gMuro = new THREE.CylinderGeometry(1, 1, 5, 96, 1, true);
    gMuro.translate(0, 2.5, 0);
    this.muro = new THREE.Mesh(gMuro, this.muroMat);
    this.muro.renderOrder = 4;
    this.muro.frustumCulled = false;
    this.escena.add(this.muro);

    // Mira: raya discontinua en el suelo, hacia donde apuntas.
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 8;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = 'rgba(230,201,126,0.85)';
      ctx.fillRect(i * 16, 1, 9, 6);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    const gMira = new THREE.PlaneGeometry(1, 0.09);
    gMira.rotateX(-Math.PI / 2);
    gMira.translate(0.5, 0, 0);
    this.mira = new THREE.Mesh(gMira, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    this.mira.renderOrder = 2;
    this.escena.add(this.mira);
  }

  /** Un episodio nuevo: arena y tributos. */
  iniciar(i: InicioRed): void {
    if (i.episodio === this.episodio && this.escenario) return;
    this.episodio = i.episodio;
    this.limpiarEpisodio();
    this.escenario = new Escenario(this.kit, i.arena, i.semilla, this.calidad);
    this.escena.add(this.escenario.grupo);
    i.jugadores.forEach((meta, idx) => {
      const a = (meta.aspecto as Appearance | undefined) ?? aspectoBasico(meta.color);
      const t = new Tributo(this.kit, a);
      this.escena.add(t.raiz);
      this.tributos.set(idx, t);
      this.vivos.set(idx, true);
    });
  }

  private limpiarEpisodio(): void {
    this.escenario?.destruir();
    this.escenario = null;
    for (const t of this.tributos.values()) t.destruir();
    this.tributos.clear();
    this.vivos.clear();
    this.caidas.clear();
    for (const o of this.objetos.values()) o.removeFromParent();
    this.objetos.clear();
    for (const p of this.proyectiles.values()) p.o.removeFromParent();
    this.proyectiles.clear();
    for (const t of this.tumbas) t.removeFromParent();
    this.tumbas.length = 0;
    this.ganador = -1;
  }

  destruir(): void {
    this.limpiarEpisodio();
    this.renderer.dispose();
  }

  /** Lo que el juego avisa: golpes, disparos, lanzamientos y caídas (para las animaciones). */
  evento(e: Evento, columpio?: ArmaTributo): void {
    const a = e.a !== undefined ? this.tributos.get(e.a) : undefined;
    const b = e.b !== undefined ? this.tributos.get(e.b) : undefined;
    switch (e.k) {
      case 'golpe':
        b?.recibirGolpe();
        break;
      case 'disparo':
        a?.disparar();
        break;
      case 'lanzar':
        a?.lanzar();
        break;
      case 'coger':
        a?.coger();
        break;
      case 'muerte':
        if (e.b !== undefined && (e.s === 'abismo' || e.s === 'cascada')) this.caidas.set(e.b, { t: 0, x: e.x, y: e.y });
        break;
      case 'fin':
        this.ganador = e.a ?? -1;
        break;
      case 'ataque':
        if (columpio) a?.golpear(columpio);
        break;
    }
  }

  /** Golpe propio anticipado (sin esperar al servidor). */
  golpePropio(idx: number, arma: ArmaTributo): void {
    this.tributos.get(idx)?.golpear(arma);
  }

  private ajustar(cam: Camara): void {
    const w = cam.w;
    const h = cam.h;
    if (w !== this.w || h !== this.h || this.renderer.getPixelRatio() !== this.ratio(cam)) {
      this.w = w;
      this.h = h;
      this.renderer.setPixelRatio(this.ratio(cam));
      this.renderer.setSize(w, h, false);
      this.camara.aspect = w / Math.max(1, h);
      this.camara.updateProjectionMatrix();
    }
  }

  private ratio(cam: Camara): number {
    return this.calidad === 'alta' ? Math.min(2, cam.dpr) : Math.min(1.25, cam.dpr);
  }

  /** Cámara diagonal sobre el punto que sigue el juego, con su temblor y su zoom. */
  private colocarCamara(cam: Camara): void {
    const corto = Math.min(cam.w, cam.h);
    const unidades = corto / Math.max(1e-3, cam.esc);
    const tan = Math.tan(((FOV / 2) * Math.PI) / 180);
    const aspecto = cam.w / Math.max(1, cam.h);
    // Algo más cerca que el 2D: en perspectiva lo de arriba de la pantalla ya queda lejos.
    const d = 0.88 * (aspecto >= 1 ? (unidades * Math.sin(INCLINACION)) / (2 * tan) : unidades / (2 * tan * aspecto));
    const cx = cam.x;
    const cz = cam.y;
    this.camara.position.set(cx, Math.sin(INCLINACION) * d, cz + Math.cos(INCLINACION) * d);
    this.camara.up.set(0, 1, 0);
    this.camara.lookAt(cx, 0, cz);
    if (cam.rot) this.camara.rotateZ(-cam.rot);
    this.camara.near = Math.max(0.5, d * 0.25);
    this.camara.far = d * 4;
    this.camara.updateProjectionMatrix();
    const f = this.escena.fog as THREE.Fog;
    f.near = d * 1.25;
    f.far = d * 2.9;
  }

  /** Pantalla (px CSS) → punto del suelo a media altura del tributo. */
  sueloBajo(sx: number, sy: number): [number, number] | null {
    this.rayo.setFromCamera(new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1), this.camara);
    const p = this.rayo.ray.intersectPlane(this.plano, this.v);
    return p ? [p.x, p.z] : null;
  }

  /** Punto sobre la cabeza de un tributo vivo (para su nombre). */
  cabeza(idx: number): [number, number, number] | null {
    const t = this.tributos.get(idx);
    if (!t || !t.raiz.visible) return null;
    const p = t.raiz.position;
    return [p.x, p.y + 1.95, p.z];
  }

  /** Mundo (x, altura, y) → pantalla (px CSS). */
  proyectar(x: number, alto: number, y: number): [number, number] {
    this.v.set(x, alto, y).project(this.camara);
    return [((this.v.x + 1) / 2) * this.w, ((1 - this.v.y) / 2) * this.h];
  }

  dibujar(esc: Escena, cam: Camara, fx: Efectos, dt: number): void {
    this.ajustar(cam);
    this.colocarCamara(cam);
    this.t += dt;
    let nSombras = 0;
    const sombra = (x: number, y: number, r: number, alto = 0.03) => {
      if (nSombras >= MAX_SOMBRAS) return;
      this.m.makeScale(r * 2, 1, r * 2).setPosition(x, alto, y);
      this.sombras.setMatrixAt(nSombras++, this.m);
    };
    const yo = esc.jugadores.find((j) => j.idx === esc.tu && j.vivo) ?? null;
    this.escenario?.actualizar(this.t, dt, esc.muro, esc.cofres, yo ? { x: yo.x, y: yo.y } : null);

    // Tributos.
    const porIdx = new Map(esc.jugadores.map((j) => [j.idx, j]));
    for (const [idx, t] of this.tributos) {
      const j = porIdx.get(idx);
      if (!j) continue;
      const antes = this.vivos.get(idx) ?? true;
      if (antes && !j.vivo) {
        if (!this.caidas.has(idx)) t.morir();
      } else if (!antes && j.vivo) {
        // Patio y galería: quien cae vuelve.
        this.caidas.delete(idx);
        t.revivir();
      }
      this.vivos.set(idx, j.vivo);
      if (!j.vivo) this.dibujarCaido(t, idx, j, dt);
      else this.dibujarVivo(t, j, esc, fx, dt, porIdx, sombra);
    }

    this.dibujarObjetos(esc.suelo, sombra);
    this.dibujarProyectiles(esc.proyectiles, fx, dt, sombra);
    this.dibujarTumbas(esc.tumbas);

    // Muro que cierra.
    const r = this.escenario?.arena.r ?? 99;
    this.muro.visible = esc.muro < r - 0.05;
    this.muro.scale.set(esc.muro, 1, esc.muro);
    this.muroMat.uniforms.uT.value = this.t;

    // Mira del tuyo.
    this.mira.visible = false;
    if (yo && esc.mira && esc.fase !== 'fin') {
      const [ax, ay] = esc.mira;
      const largo = yo.arma === 'arco' ? 3.2 : yo.arma === 'lanza' ? 2.4 : 1.4;
      this.mira.visible = true;
      this.mira.position.set(yo.x + ax * 0.7, yo.nada ? AGUA_Y + 0.04 : 0.05, yo.y + ay * 0.7);
      this.mira.rotation.y = -Math.atan2(ay, ax);
      this.mira.scale.set(largo, 1, 1);
      ((this.mira.material as THREE.MeshBasicMaterial).map as THREE.Texture).repeat.set(largo / 1.2, 1);
    }

    this.particulas.actualizar(fx.particulas);
    this.sombras.count = nSombras;
    this.sombras.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.escena, this.camara);
  }

  private dibujarVivo(t: Tributo, j: JugadorDibujo, esc: Escena, fx: Efectos, dt: number, porIdx: Map<number, JugadorDibujo>, sombra: (x: number, y: number, r: number, alto?: number) => void): void {
    t.raiz.visible = true;
    const fin = esc.fase === 'fin';
    t.actualizar(
      {
        vx: j.vx, vy: j.vy, mira: j.mira, arma: j.arma, carga: j.carga, nada: j.nada, plataforma: j.plataforma, rodar: j.rodar,
        rx: j.rx, ry: j.ry, aturdido: j.aturdido, vuela: j.vuela, clavar: j.clavar, agarra: j.agarra, agarradoPor: j.agarradoPor,
        abriendo: j.abriendo, comiendo: j.comiendo, bloqueo: j.bloqueo, lanzadoPor: j.lanzadoPor,
        celebra: fin && (this.ganador === j.idx || esc.jugadores.filter((q) => q.vivo).length === 1),
      },
      dt,
    );
    let x = j.x;
    let y = j.y;
    let alto = 0;
    if (j.plataforma) alto = 0.25;
    if (j.nada) alto = AGUA_Y - 0.7 * ESCALA;
    // En vuelo, una parábola corta (el juego es plano: la altura es solo para verlo).
    if (j.vuela > 0 || j.lanzadoPor >= 0) alto = Math.max(alto, 0.35 + Math.min(0.9, j.vuela / 12));
    // Si te lleva alguien, vas por encima de su cabeza.
    if (j.agarradoPor >= 0) {
      const p = porIdx.get(j.agarradoPor);
      if (p) {
        x = p.x;
        y = p.y;
        alto = 1.35;
      }
    }
    const [sx, sy] = fx.escalaDe(j.idx);
    t.colocar(x, y, alto, [sx, sy], fx.brillo.get(j.idx) ?? 0, j.chamuscado);
    if (!j.nada) sombra(x, y, RADIO * 1.15 * (1 - Math.min(0.5, alto * 0.25)));
  }

  private dibujarCaido(t: Tributo, idx: number, j: JugadorDibujo, dt: number): void {
    const c = this.caidas.get(idx);
    if (c) {
      // Caída por el abismo o la cascada: se hunde girando.
      c.t += dt;
      t.raiz.visible = c.t < 1.6;
      t.raiz.position.set(c.x, -c.t * c.t * 6, c.y);
      t.raiz.rotation.z = c.t * 4;
      t.actualizar({ ...POSE_QUIETA, vuela: 1 }, dt);
      return;
    }
    if (!t.muerto) {
      t.raiz.visible = false;
      return;
    }
    t.actualizar(POSE_QUIETA, dt);
    // Tras la animación, se hunde y deja su lápida.
    const hundir = Math.max(0, t.muerteT - 1.4);
    t.raiz.visible = hundir < 0.8;
    t.raiz.position.y = -hundir * 1.2;
    void j;
  }

  private dibujarObjetos(lista: SueloVista[], sombra: (x: number, y: number, r: number) => void): void {
    const vistos = new Set<number>();
    for (const s of lista) {
      vistos.add(s.id);
      let o = this.objetos.get(s.id);
      if (!o) {
        o = this.crearObjeto(s);
        this.objetos.set(s.id, o);
        this.escena.add(o);
      }
      const fase = s.id * 1.7;
      o.position.set(s.x, 0.28 + Math.sin(this.t * 2.6 + fase) * 0.08, s.y);
      o.rotation.y = this.t * 1.2 + fase;
      sombra(s.x, s.y, 0.32);
    }
    for (const [id, o] of this.objetos)
      if (!vistos.has(id)) {
        o.removeFromParent();
        this.objetos.delete(id);
      }
  }

  private crearObjeto(s: SueloVista): THREE.Object3D {
    const nombre = s.tipo === 'flechas' ? 'flechas' : s.tipo;
    const o = copia(this.kit, nombre);
    const g = new THREE.Group();
    // Las armas se tumban un poco y se ven algo más grandes que en la mano.
    if (s.tipo === 'sarten' || s.tipo === 'arco' || s.tipo === 'lanza') {
      o.scale.setScalar(ESCALA * 1.1);
      o.rotation.z = Math.PI / 2.6;
      o.position.y = 0.1;
    } else if (s.tipo === 'flechas') o.scale.setScalar(0.9);
    else if (s.tipo === 'bomba') o.scale.setScalar(1.15);
    else if (s.tipo === 'pan') o.scale.setScalar(1.1);
    else if (s.tipo === 'botiquin') o.scale.setScalar(1.1);
    g.add(o);
    return g;
  }

  private dibujarProyectiles(lista: ProyectilVista[], fx: Efectos, dt: number, sombra: (x: number, y: number, r: number) => void): void {
    const vistos = new Set<number>();
    for (const p of lista) {
      vistos.add(p.id);
      let e = this.proyectiles.get(p.id);
      if (!e) {
        const o = copia(this.kit, p.tipo === 'flecha' ? 'flecha' : p.tipo === 'lanza' ? 'lanza' : 'bomba');
        const g = new THREE.Group();
        g.add(o);
        if (p.tipo === 'lanza') o.scale.setScalar(ESCALA * 1.15);
        if (p.tipo === 'flecha') o.scale.setScalar(1.25);
        e = { o: g, giro: 0 };
        this.proyectiles.set(p.id, e);
        this.escena.add(g);
      }
      const v = Math.hypot(p.vx, p.vy);
      const dir = this.v.set(p.vx / (v || 1), 0, p.vy / (v || 1));
      const hijo = e.o.children[0];
      if (p.tipo === 'bomba') {
        e.giro += (v * dt) / 0.25;
        e.o.position.set(p.x, 0.25, p.y);
        e.o.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
        hijo.rotation.set(e.giro, 0, 0);
        // Chispas de la mecha, cada vez más seguidas.
        if (Math.random() < 0.35 + (1 - Math.min(1, p.mecha / 60)) * 0.6) fx.particula({ x: p.x + (Math.random() - 0.5) * 0.15, y: p.y - 0.1, vx: (Math.random() - 0.5) * 2, vy: -1 - Math.random(), vida: 0.25, color: '#ffd25a', tam: 0.07, roce: 2, forma: 'chispa' });
      } else {
        e.o.position.set(p.x, p.tipo === 'lanza' ? 0.95 : 0.9, p.y);
        if (v > 0.01) e.o.quaternion.setFromUnitVectors(p.tipo === 'flecha' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 1, 0), dir);
      }
      sombra(p.x, p.y, p.tipo === 'bomba' ? 0.28 : 0.2);
    }
    for (const [id, e] of this.proyectiles)
      if (!vistos.has(id)) {
        e.o.removeFromParent();
        this.proyectiles.delete(id);
      }
  }

  private dibujarTumbas(tumbas: Escena['tumbas']): void {
    while (this.tumbas.length < tumbas.length) {
      const tb = tumbas[this.tumbas.length];
      const o = copia(this.kit, 'lapida');
      o.position.set(tb.x, 0, tb.y);
      o.rotation.y = (Math.random() - 0.5) * 0.5;
      o.userData.t0 = this.t;
      this.escena.add(o);
      this.tumbas.push(o);
    }
    for (const o of this.tumbas) {
      // Asoma con un rebote cuando el tributo ya se ha hundido.
      const k = Math.max(0, this.t - (o.userData.t0 as number) - 1.6);
      const s = k <= 0 ? 0.001 : k < 0.25 ? (k / 0.25) * 1.15 : 1 + 0.15 * Math.max(0, 1 - (k - 0.25) / 0.2);
      o.scale.setScalar(Math.max(0.001, s));
    }
  }
}

const POSE_QUIETA = {
  vx: 0, vy: 0, mira: 0, arma: 'punos' as ArmaTributo, carga: 0, nada: false, plataforma: false, rodar: 0, rx: 0, ry: 0,
  aturdido: 0, vuela: 0, clavar: false, agarra: -1, agarradoPor: -1, abriendo: 0, comiendo: 0, bloqueo: 0, lanzadoPor: -1, celebra: false,
};

/** ¿Hay WebGL? (sin él, el juego sigue en 2D). */
export function hayWebgl(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}
