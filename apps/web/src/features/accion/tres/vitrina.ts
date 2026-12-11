import * as THREE from 'three';
import type { Appearance } from '@ceniza/shared';
import { cargarKit, type Kit } from './kit';
import { Tributo, type PoseTributo } from './tributo';

/**
 * Vitrina del editor de apariencia: un solo tributo en 3D sobre un trozo de hierba, con la misma luz y el mismo
 * sombreado que en la partida. Andando da vueltas despacio; en presentación mira de frente; en victoria celebra;
 * en burla llama con la mano. Cada cambio del editor reconstruye el tributo (es barato: una sola malla).
 */
export type ModoVitrina = 'andar' | 'presentar' | 'celebrar' | 'burla';

const POSE: PoseTributo = {
  vx: 0, vy: 0, mira: Math.PI / 2, arma: 'punos', carga: 0, nada: false, plataforma: false, rodar: 0, rx: 0, ry: 0, aturdido: 0,
  vuela: 0, clavar: false, agarra: -1, agarradoPor: -1, abriendo: 0, comiendo: 0, bloqueo: 0, lanzadoPor: -1, celebra: false,
};

export class Vitrina {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly escena = new THREE.Scene();
  private readonly camara = new THREE.PerspectiveCamera(28, 0.8, 0.3, 40);
  private tributo: Tributo | null = null;
  private firma = '';
  private modo: ModoVitrina = 'andar';
  private raf = 0;
  private antes = 0;
  private giro = 0;
  private readonly quieto: boolean;

  constructor(
    readonly lienzo: HTMLCanvasElement,
    private readonly kit: Kit,
    ancho: number,
    alto: number,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(ancho, alto, false);
    this.camara.aspect = ancho / alto;
    this.camara.position.set(0, 1.55, 4.9);
    this.camara.lookAt(0, 0.85, 0);
    this.camara.updateProjectionMatrix();
    this.escena.add(new THREE.AmbientLight('#ffffff', 2.0));
    const sol = new THREE.DirectionalLight('#fff1dc', 1.3);
    sol.position.set(-6, 14, 8);
    this.escena.add(sol);
    // Trozo de hierba con su sombra, como el 2D.
    const suelo = new THREE.Mesh(new THREE.CircleGeometry(1.25, 40), new THREE.MeshBasicMaterial({ color: '#5c683a', transparent: true, opacity: 0.55 }));
    suelo.rotation.x = -Math.PI / 2;
    this.escena.add(suelo);
    const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false }));
    sombra.rotation.x = -Math.PI / 2;
    sombra.position.y = 0.005;
    sombra.scale.set(1, 0.6, 1);
    this.escena.add(sombra);
    this.quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.raf = requestAnimationFrame(this.bucle);
  }

  ponerAspecto(a: Appearance): void {
    const firma = JSON.stringify(a);
    if (firma === this.firma) return;
    this.firma = firma;
    this.tributo?.destruir();
    this.tributo = new Tributo(this.kit, a);
    this.tributo.rumbo = this.giro;
    this.escena.add(this.tributo.raiz);
  }

  ponerModo(m: ModoVitrina): void {
    this.modo = m;
  }

  private readonly bucle = (ahora: number): void => {
    this.raf = requestAnimationFrame(this.bucle);
    const dt = Math.min(0.05, this.antes ? (ahora - this.antes) / 1000 : 0.016);
    this.antes = ahora;
    const t = this.tributo;
    if (!t) return;
    const andar = this.modo === 'andar' && !this.quieto;
    // Andando, el rumbo da la vuelta entera en unos diez segundos; si no, mira a cámara.
    this.giro = andar ? this.giro + dt * 0.6 : 0;
    const mira = Math.PI / 2 - this.giro;
    const pose: PoseTributo = {
      ...POSE,
      mira,
      vx: andar ? Math.cos(mira) * 1.6 : 0,
      vy: andar ? Math.sin(mira) * 1.6 : 0,
      celebra: this.modo === 'celebrar',
      abriendo: this.modo === 'burla' ? 1 : 0,
    };
    t.actualizar(pose, dt);
    t.colocar(0, 0, 0, [1, 1], 0, false);
    this.renderer.render(this.escena, this.camara);
  };

  destruir(): void {
    cancelAnimationFrame(this.raf);
    this.tributo?.destruir();
    this.tributo = null;
    this.escena.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

export async function crearVitrina(lienzo: HTMLCanvasElement, ancho: number, alto: number): Promise<Vitrina> {
  const kit = await cargarKit();
  return new Vitrina(lienzo, kit, ancho, alto);
}
