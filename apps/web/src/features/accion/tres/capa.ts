import { VIDA } from '@ceniza/accion';
import type { Efectos } from '../efectos';
import { PALETA, type Camara, type Escena } from '../dibujo';

type Proyectar = (x: number, alto: number, y: number) => [number, number];

/**
 * Capa 2D encima del 3D: nombres con su vida, textos flotantes y destello de pantalla. Va en el lienzo de
 * siempre (el que recibe el ratón y los dedos), que se limpia en cada fotograma.
 */
export function dibujarCapa(ctx: CanvasRenderingContext2D, esc: Escena, cam: Camara, fx: Efectos, cabeza: (idx: number) => [number, number, number] | null, proyectar: Proyectar): void {
  const { w, h, dpr } = cam;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const tam = Math.max(10, Math.min(14, cam.esc * 0.24));
  ctx.font = `600 ${tam}px 'Archivo Variable', system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const j of esc.jugadores) {
    if (!j.vivo) continue;
    const c = cabeza(j.idx);
    if (!c) continue;
    const [x, y] = proyectar(c[0], c[1], c[2]);
    if (x < -60 || y < -40 || x > w + 60 || y > h + 40) continue;
    const nombre = esc.meta[j.idx]?.nombre ?? '?';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10,8,6,0.85)';
    ctx.strokeText(nombre, x, y - 6);
    ctx.fillStyle = j.idx === esc.tu ? PALETA.oro2 : PALETA.hueso;
    ctx.fillText(nombre, x, y - 6);
    const ancho = 4;
    const total = VIDA * (ancho + 1);
    for (let i = 0; i < VIDA; i++) {
      ctx.fillStyle = i < j.hp ? (j.hp <= 3 ? PALETA.sangre : '#7fd17a') : 'rgba(10,8,6,0.7)';
      ctx.fillRect(x - total / 2 + i * (ancho + 1), y - 4, ancho, 3);
    }
  }

  ctx.textBaseline = 'middle';
  for (const t of fx.textos) {
    // Los textos se crean un poco al norte del golpe (en 2D era «encima»): aquí se suben en altura.
    const [x, y] = proyectar(t.x, 1.55, t.y + 0.8);
    const p = 1 - t.vida / t.max;
    const k = p < 0.15 ? 0.6 + (p / 0.15) * 0.55 : 1.15 - Math.min(0.15, (p - 0.15) * 0.5);
    const tt = Math.max(12, cam.esc * t.tam) * k;
    ctx.globalAlpha = Math.min(1, t.vida / (t.max * 0.35));
    ctx.font = `800 ${tt}px 'Archivo Variable', system-ui, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,8,6,0.9)';
    ctx.strokeText(t.texto, x, y - p * 18);
    ctx.fillStyle = t.color;
    ctx.fillText(t.texto, x, y - p * 18);
  }
  ctx.globalAlpha = 1;
  if (fx.destello > 0.01) {
    ctx.globalAlpha = Math.min(0.85, fx.destello);
    ctx.fillStyle = fx.destelloColor;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
}
