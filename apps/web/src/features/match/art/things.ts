/**
 * Lo que la gente monta o los Arquitectos sueltan en la arena (fases 8 y 9 completas): fuegos con su humo,
 * trampas, refugios, nubes de humo, bengalas, explosivos con su mecha, drones de mecenas, bestias, minas
 * descubiertas, cuevas nuevas, las cajas del espejismo y la misión propia. Todo con la luz al sureste del mapa
 * ilustrado, en vectorial y a cualquier zoom; con «reducir movimiento», sin parpadeos ni balanceos.
 */
import type { EventDTO, PropDTO } from '@ceniza/shared';
import type { View } from './arena';

const TAU = Math.PI * 2;
const at = (v: View, s: number, x: number, y: number) => ({ x: v.ox + (x + 0.5) * s, y: v.oy + (y + 0.5) * s });
const off = (v: View, x: number, y: number, m = 80) => x < -m || y < -m || x > v.w + m || y > v.h + m;
/** Ruido fijo por objeto (para que cada fuego, roca o bestia tenga su forma). */
const hash = (n: number) => {
  let h = n * 374761393;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function shadow(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.3): void {
  g.fillStyle = `rgba(0,0,0,${a})`;
  g.beginPath();
  g.ellipse(x + rx * 0.15, y, rx, ry, 0, 0, TAU);
  g.fill();
}

function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, s: number, color = '#efe7da'): void {
  g.font = `600 ${Math.max(10, Math.round(s * 0.38))}px "Archivo Variable", Archivo, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(10,12,13,0.9)';
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

// ------------------------------------------------------------------ fuego de campamento
function campfire(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, id: number, reduced: boolean): void {
  const k = s * 0.42;
  shadow(g, x, y + k * 0.35, k * 0.75, k * 0.22, 0.35);
  // Piedras del hogar.
  g.fillStyle = '#6c665c';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    g.beginPath();
    g.ellipse(x + Math.cos(a) * k * 0.62, y + k * 0.2 + Math.sin(a) * k * 0.24, k * 0.16, k * 0.1, 0, 0, TAU);
    g.fill();
  }
  // Leña cruzada.
  g.strokeStyle = '#3b2617';
  g.lineCap = 'round';
  g.lineWidth = Math.max(2, k * 0.18);
  g.beginPath();
  g.moveTo(x - k * 0.45, y + k * 0.3);
  g.lineTo(x + k * 0.4, y + k * 0.05);
  g.moveTo(x + k * 0.45, y + k * 0.3);
  g.lineTo(x - k * 0.4, y + k * 0.05);
  g.stroke();
  // Llamas: tres lenguas que bailan (quietas con «reducir movimiento»).
  const f = reduced ? 0.85 : 0.8 + Math.sin(now / 95 + id) * 0.1 + Math.sin(now / 41 + id * 3) * 0.08;
  const tongue = (dx: number, h: number, w: number, color: string) => {
    const sway = reduced ? 0 : Math.sin(now / 130 + dx * 9 + id) * w * 0.35;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x + dx - w, y + k * 0.15);
    g.quadraticCurveTo(x + dx - w * 0.9 + sway * 0.5, y - h * 0.4, x + dx + sway, y - h * f);
    g.quadraticCurveTo(x + dx + w * 0.9 + sway * 0.5, y - h * 0.4, x + dx + w, y + k * 0.15);
    g.closePath();
    g.fill();
  };
  tongue(0, k * 1.15, k * 0.32, '#d9541e');
  tongue(-k * 0.2, k * 0.8, k * 0.2, '#e8742a');
  tongue(k * 0.22, k * 0.85, k * 0.2, '#e8742a');
  tongue(0, k * 0.65, k * 0.17, '#ffc45c');
  // Humo: unas bocanadas que suben y se apagan (lo que delata el fuego a 25 casillas).
  if (!reduced) {
    for (let i = 0; i < 4; i++) {
      const p = ((now / 2600 + i / 4 + hash(id) ) % 1);
      const r = k * (0.25 + p * 0.7);
      g.fillStyle = `rgba(120,116,110,${(0.32 * (1 - p)).toFixed(3)})`;
      g.beginPath();
      g.arc(x + Math.sin(p * 5 + id) * k * 0.4 + p * k * 0.6, y - k * 1.1 - p * s * 1.8, r, 0, TAU);
      g.fill();
    }
  }
}

// ------------------------------------------------------------------ trampas, refugio, minas y cuevas
function trap(g: CanvasRenderingContext2D, x: number, y: number, s: number, sub: string | undefined): void {
  const k = s * 0.32;
  g.save();
  g.globalAlpha = 0.85;
  if (sub === 'lazo') {
    g.strokeStyle = '#c9a76a';
    g.lineWidth = Math.max(1.5, k * 0.16);
    g.beginPath();
    g.ellipse(x, y, k * 0.9, k * 0.5, 0, 0, TAU);
    g.stroke();
    g.beginPath();
    g.moveTo(x + k * 0.85, y);
    g.quadraticCurveTo(x + k * 1.4, y - k * 0.6, x + k * 1.2, y - k * 1.1);
    g.stroke();
    g.fillStyle = '#5a4630';
    g.fillRect(x + k * 1.1, y - k * 1.5, k * 0.22, k * 0.6);
  } else {
    g.fillStyle = '#4c4038';
    g.beginPath();
    g.ellipse(x, y + k * 0.2, k * 1.05, k * 0.45, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#b9b1a3';
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(x + i * k * 0.38 - k * 0.14, y + k * 0.25);
      g.lineTo(x + i * k * 0.38, y - k * 0.55);
      g.lineTo(x + i * k * 0.38 + k * 0.14, y + k * 0.25);
      g.fill();
    }
  }
  // Señal de que es tuya o de tu alianza: un anillo discontinuo.
  g.setLineDash([3, 3]);
  g.strokeStyle = 'rgba(230,201,126,0.8)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(x, y, k * 1.45, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

function shelterTent(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const k = s * 0.55;
  shadow(g, x + k * 0.1, y + k * 0.42, k * 0.95, k * 0.25, 0.35);
  g.fillStyle = '#5f6a47';
  g.beginPath();
  g.moveTo(x - k, y + k * 0.45);
  g.lineTo(x, y - k * 0.75);
  g.lineTo(x + k, y + k * 0.45);
  g.closePath();
  g.fill();
  // Cara en sombra (luz del noroeste).
  g.fillStyle = '#48523a';
  g.beginPath();
  g.moveTo(x, y - k * 0.75);
  g.lineTo(x + k, y + k * 0.45);
  g.lineTo(x + k * 0.1, y + k * 0.45);
  g.closePath();
  g.fill();
  g.fillStyle = '#232a1d';
  g.beginPath();
  g.moveTo(x - k * 0.22, y + k * 0.45);
  g.lineTo(x, y - k * 0.1);
  g.lineTo(x + k * 0.22, y + k * 0.45);
  g.closePath();
  g.fill();
  g.strokeStyle = '#2a2219';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x, y - k * 0.75);
  g.lineTo(x, y - k * 0.98);
  g.stroke();
}

function mine(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, reduced: boolean): void {
  const k = s * 0.26;
  g.fillStyle = '#3d3a36';
  g.beginPath();
  g.arc(x, y, k, 0, TAU);
  g.fill();
  g.strokeStyle = '#6c6760';
  g.lineWidth = Math.max(1, k * 0.25);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
    g.lineTo(x + Math.cos(a) * k * 1.45, y + Math.sin(a) * k * 1.45);
    g.stroke();
  }
  const on = reduced || Math.floor(now / 420) % 2 === 0;
  g.fillStyle = on ? '#ff5a4a' : '#7a2a24';
  g.beginPath();
  g.arc(x, y, k * 0.32, 0, TAU);
  g.fill();
}

function caveMouth(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, reduced: boolean): void {
  const k = s * 0.7;
  g.fillStyle = '#6f685c';
  g.beginPath();
  g.ellipse(x, y + k * 0.1, k * 1.05, k * 0.75, 0, Math.PI, 0);
  g.lineTo(x + k * 1.05, y + k * 0.3);
  g.lineTo(x - k * 1.05, y + k * 0.3);
  g.closePath();
  g.fill();
  g.fillStyle = '#16120e';
  g.beginPath();
  g.ellipse(x, y + k * 0.3, k * 0.55, k * 0.6, 0, Math.PI, 0);
  g.closePath();
  g.fill();
  // Un destello dorado: aún queda botín.
  const p = reduced ? 0.6 : (Math.sin(now / 300) + 1) / 2;
  g.fillStyle = `rgba(230,201,126,${(0.5 + p * 0.4).toFixed(3)})`;
  g.beginPath();
  g.arc(x + k * 0.1, y + k * 0.05, k * 0.09, 0, TAU);
  g.fill();
}

function mirageBox(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, fake: boolean, reduced: boolean): void {
  const p = reduced ? 0.5 : (Math.sin(now / 260 + x) + 1) / 2;
  const d = s * 0.42;
  g.save();
  g.globalAlpha = fake ? 0.55 : 1;
  g.fillStyle = `rgba(201,162,75,${(0.16 + p * 0.18).toFixed(3)})`;
  g.beginPath();
  g.arc(x, y, s * 1.2, 0, TAU);
  g.fill();
  g.fillStyle = '#c9a24b';
  g.strokeStyle = 'rgba(20,14,8,0.9)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, y - d);
  g.lineTo(x + d, y);
  g.lineTo(x, y + d);
  g.lineTo(x - d, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  if (fake) {
    // Con Instinto 7 se nota: la caja tiembla como el aire caliente y lleva una interrogación.
    g.strokeStyle = 'rgba(239,231,218,0.85)';
    g.lineWidth = 1.3;
    g.setLineDash([2, 3]);
    g.beginPath();
    g.arc(x, y, d * 1.25, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    label(g, '?', x, y + d * 0.35, s * 1.2);
  }
}

function missionFlag(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, reduced: boolean): void {
  const p = reduced ? 0.4 : (now / 1400) % 1;
  g.strokeStyle = `rgba(230,201,126,${(0.85 * (1 - p)).toFixed(3)})`;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, s * (0.5 + p * 1.2), 0, TAU);
  g.stroke();
  g.strokeStyle = '#2a2219';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, y + s * 0.3);
  g.lineTo(x, y - s * 0.75);
  g.stroke();
  g.fillStyle = '#e6c97e';
  g.beginPath();
  g.moveTo(x, y - s * 0.75);
  g.lineTo(x + s * 0.55, y - s * 0.58);
  g.lineTo(x, y - s * 0.4);
  g.closePath();
  g.fill();
  label(g, 'Misión', x, y - s * 0.9, s, '#f2dfa6');
}

function bomb(g: CanvasRenderingContext2D, x: number, y: number, s: number, left: number, now: number, reduced: boolean): void {
  // Aviso del radio: el anillo se cierra con la mecha.
  const k = Math.max(0, Math.min(1, left / 2000));
  g.strokeStyle = `rgba(255,120,80,${(0.55 + (reduced ? 0.2 : Math.sin(now / 60) * 0.2)).toFixed(3)})`;
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  g.beginPath();
  g.arc(x, y, s * 2.2, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = 'rgba(255,110,60,0.12)';
  g.beginPath();
  g.arc(x, y, s * 2.2 * (0.35 + 0.65 * (1 - k)), 0, TAU);
  g.fill();
  g.fillStyle = '#2b2622';
  g.beginPath();
  g.arc(x, y, s * 0.3, 0, TAU);
  g.fill();
  g.strokeStyle = '#8a6a3c';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x + s * 0.18, y - s * 0.22);
  g.quadraticCurveTo(x + s * 0.4, y - s * 0.55, x + s * 0.3, y - s * 0.62);
  g.stroke();
  if (!reduced || k > 0) {
    g.fillStyle = Math.floor(now / 80) % 2 ? '#ffe08a' : '#ff8a3a';
    g.beginPath();
    g.arc(x + s * 0.3, y - s * 0.64, s * 0.09, 0, TAU);
    g.fill();
  }
}

function drone(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, reduced: boolean): void {
  const lift = s * 1.4;
  shadow(g, x + s * 0.3, y + s * 0.2, s * 0.45, s * 0.14, 0.25);
  const cy = y - lift + (reduced ? 0 : Math.sin(now / 260) * s * 0.06);
  g.strokeStyle = '#2b2f31';
  g.lineWidth = Math.max(1.5, s * 0.08);
  g.beginPath();
  g.moveTo(x - s * 0.42, cy - s * 0.2);
  g.lineTo(x + s * 0.42, cy + s * 0.2);
  g.moveTo(x + s * 0.42, cy - s * 0.2);
  g.lineTo(x - s * 0.42, cy + s * 0.2);
  g.stroke();
  for (const [dx, dy] of [[-0.42, -0.2], [0.42, 0.2], [0.42, -0.2], [-0.42, 0.2]]) {
    g.fillStyle = 'rgba(180,190,192,0.35)';
    g.beginPath();
    g.ellipse(x + dx * s, cy + dy * s, s * 0.22, s * 0.08, reduced ? 0 : now / 30, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#c9a24b';
  g.fillRect(x - s * 0.18, cy - s * 0.1, s * 0.36, s * 0.22);
  g.fillStyle = '#3a3f41';
  g.fillRect(x - s * 0.12, cy + s * 0.12, s * 0.24, s * 0.16);
  if (reduced || Math.floor(now / 500) % 2 === 0) {
    g.fillStyle = '#7dffb0';
    g.beginPath();
    g.arc(x, cy - s * 0.12, s * 0.05, 0, TAU);
    g.fill();
  }
}

/** Bestia de los Arquitectos: un cuadrúpedo oscuro con ojos rojos; las patas se mueven si está quieta o no. */
function beast(g: CanvasRenderingContext2D, x: number, y: number, s: number, now: number, id: number, hp: number | undefined, reduced: boolean): void {
  const k = s * 0.55;
  const face = hash(id) > 0.5 ? 1 : -1;
  const step = reduced ? 0 : Math.sin(now / 110 + id) * k * 0.18;
  shadow(g, x, y + k * 0.48, k * 0.85, k * 0.2, 0.35);
  g.strokeStyle = '#1c1715';
  g.lineCap = 'round';
  g.lineWidth = Math.max(2, k * 0.16);
  g.beginPath();
  for (const [dx, ph] of [[-0.45, 1], [-0.25, -1], [0.3, 1], [0.5, -1]]) {
    g.moveTo(x + dx * k * face, y + k * 0.05);
    g.lineTo(x + dx * k * face + step * ph, y + k * 0.48);
  }
  g.stroke();
  g.fillStyle = '#2d2420';
  g.beginPath();
  g.ellipse(x, y - k * 0.05, k * 0.72, k * 0.32, 0, 0, TAU);
  g.fill();
  // Lomo erizado.
  g.fillStyle = '#3b2f29';
  g.beginPath();
  g.moveTo(x - k * 0.5 * face, y - k * 0.25);
  for (let i = 0; i <= 5; i++) g.lineTo(x + (-0.5 + i * 0.2) * k * face, y - k * (0.42 + (i % 2) * 0.1));
  g.lineTo(x + k * 0.5 * face, y - k * 0.25);
  g.closePath();
  g.fill();
  // Cabeza con orejas y hocico.
  const hx = x + k * 0.78 * face;
  const hy = y - k * 0.22;
  g.fillStyle = '#2d2420';
  g.beginPath();
  g.ellipse(hx, hy, k * 0.3, k * 0.24, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(hx - k * 0.1 * face, hy - k * 0.18);
  g.lineTo(hx - k * 0.02 * face, hy - k * 0.48);
  g.lineTo(hx + k * 0.12 * face, hy - k * 0.18);
  g.fill();
  g.beginPath();
  g.ellipse(hx + k * 0.28 * face, hy + k * 0.06, k * 0.17, k * 0.1, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#ff4a3a';
  g.beginPath();
  g.arc(hx + k * 0.08 * face, hy - k * 0.04, Math.max(1.2, k * 0.06), 0, TAU);
  g.fill();
  // Cola.
  g.strokeStyle = '#2d2420';
  g.lineWidth = Math.max(2, k * 0.12);
  g.beginPath();
  g.moveTo(x - k * 0.7 * face, y - k * 0.1);
  g.quadraticCurveTo(x - k * 1.05 * face, y - k * 0.2 + step, x - k * 1.0 * face, y - k * 0.5);
  g.stroke();
  if (hp !== undefined && hp < 1) {
    g.fillStyle = 'rgba(10,12,13,0.8)';
    g.fillRect(x - k * 0.6, y - k * 0.85, k * 1.2, 4);
    g.fillStyle = '#d65a4a';
    g.fillRect(x - k * 0.6, y - k * 0.85, k * 1.2 * Math.max(0, hp), 4);
  }
}

// ------------------------------------------------------------------ pasadas de dibujo
/** Lo que va en el suelo, por debajo de las figuras: trampas, refugios, fuegos, minas, cuevas, cajas y la misión. */
export function drawGroundProps(g: CanvasRenderingContext2D, v: View, s: number, props: PropDTO[], t: number, now: number, reduced: boolean): void {
  for (const p of props) {
    const { x, y } = at(v, s, p.x, p.y);
    if (off(v, x, y)) continue;
    switch (p.kind) {
      case 'trampa':
        trap(g, x, y + s * 0.15, s, p.sub);
        break;
      case 'refugio':
        shelterTent(g, x, y, s);
        break;
      case 'fuego':
        campfire(g, x, y, s, now, p.id, reduced);
        break;
      case 'mina':
        mine(g, x, y, s, now, reduced);
        break;
      case 'cueva':
        caveMouth(g, x, y, s, now, reduced);
        break;
      case 'espejismo':
        mirageBox(g, x, y, s, now, !!p.fake, reduced);
        break;
      case 'mision':
        missionFlag(g, x, y, s, now, reduced);
        break;
      case 'explosivo':
        bomb(g, x, y, s, (p.at ?? t) - t, now, reduced);
        break;
      case 'bestia':
        beast(g, x, y, s, now, p.id, p.hp, reduced);
        break;
      default:
        break;
    }
  }
}

/** Por encima de las figuras: nubes de humo, bengalas y drones. */
export function drawAirProps(g: CanvasRenderingContext2D, v: View, s: number, props: PropDTO[], now: number, reduced: boolean): void {
  for (const p of props) {
    const { x, y } = at(v, s, p.x, p.y);
    if (off(v, x, y, 200)) continue;
    if (p.kind === 'humo') {
      const r = (p.r ?? 2.5) * s;
      for (let i = 0; i < 9; i++) {
        const a = hash(p.id * 13 + i) * TAU + (reduced ? 0 : now / 4000);
        const d = hash(p.id * 7 + i) * r * 0.7;
        const rr = r * (0.45 + hash(p.id * 3 + i) * 0.35);
        const gr = g.createRadialGradient(x + Math.cos(a) * d, y + Math.sin(a) * d, 0, x + Math.cos(a) * d, y + Math.sin(a) * d, rr);
        gr.addColorStop(0, 'rgba(176,172,166,0.55)');
        gr.addColorStop(1, 'rgba(176,172,166,0)');
        g.fillStyle = gr;
        g.fillRect(x + Math.cos(a) * d - rr, y + Math.sin(a) * d - rr, rr * 2, rr * 2);
      }
    } else if (p.kind === 'bengala') {
      const r = (p.r ?? 7) * s;
      g.strokeStyle = 'rgba(255,120,90,0.45)';
      g.lineWidth = 1.5;
      g.setLineDash([8, 6]);
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.stroke();
      g.setLineDash([]);
      const flick = reduced ? 1 : 0.85 + Math.sin(now / 50) * 0.15;
      g.fillStyle = '#ffd2b0';
      g.beginPath();
      g.arc(x, y - s * 2.2, s * 0.22 * flick, 0, TAU);
      g.fill();
    } else if (p.kind === 'dron') {
      drone(g, x, y, s, now, reduced);
    }
  }
}

/** Luces de la noche que se mueven o se encienden en la partida: fuegos, antorchas, bengalas y explosiones. */
export function drawDynamicLights(
  g: CanvasRenderingContext2D,
  v: View,
  s: number,
  props: PropDTO[],
  torches: { x: number; y: number }[],
  blasts: { x: number; y: number; at: number }[],
  dark: number,
  now: number,
  realNow: number,
  reduced: boolean,
): void {
  if (dark <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const glow = (x: number, y: number, r: number, rgb: string, a: number) => {
    if (off(v, x, y, r)) return;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${(a * dark).toFixed(3)})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (const p of props) {
    const { x, y } = at(v, s, p.x, p.y);
    const flick = reduced ? 1 : 0.88 + Math.sin(now / 120 + p.id) * 0.08;
    if (p.kind === 'fuego') glow(x, y, s * 3 * flick, '255,150,70', 0.6);
    else if (p.kind === 'bengala') glow(x, y, (p.r ?? 7) * s, '255,110,90', 0.42 * flick);
  }
  for (const t of torches) {
    const { x, y } = at(v, s, t.x, t.y);
    glow(x, y - s * 0.6, s * 2.6, '255,170,90', 0.5);
  }
  for (const b of blasts) {
    const k = (realNow - b.at) / 700;
    if (k < 0 || k > 1) continue;
    const { x, y } = at(v, s, b.x, b.y);
    glow(x, y, s * (2 + k * 3), '255,190,120', 0.9 * (1 - k));
  }
  g.restore();
}

/** Explosiones recientes: destello y onda (sin onda con «reducir movimiento»). */
export function drawBlasts(g: CanvasRenderingContext2D, v: View, s: number, blasts: { x: number; y: number; at: number }[], realNow: number, reduced: boolean): void {
  for (const b of blasts) {
    const k = (realNow - b.at) / 700;
    if (k < 0 || k > 1) continue;
    const { x, y } = at(v, s, b.x, b.y);
    const gr = g.createRadialGradient(x, y, 0, x, y, s * 2.4);
    gr.addColorStop(0, `rgba(255,236,190,${(0.85 * (1 - k)).toFixed(3)})`);
    gr.addColorStop(0.5, `rgba(255,140,60,${(0.5 * (1 - k)).toFixed(3)})`);
    gr.addColorStop(1, 'rgba(255,120,40,0)');
    g.fillStyle = gr;
    g.fillRect(x - s * 2.4, y - s * 2.4, s * 4.8, s * 4.8);
    if (!reduced) {
      g.strokeStyle = `rgba(255,220,170,${(0.8 * (1 - k)).toFixed(3)})`;
      g.lineWidth = 3 * (1 - k) + 1;
      g.beginPath();
      g.arc(x, y, s * (0.6 + k * 2.6), 0, TAU);
      g.stroke();
    }
  }
}

/** Zonas de los eventos que se marcan en el mapa: minas, sector sellado, guarida, agua que sube y derrumbes por venir. */
export function drawEventAreas(g: CanvasRenderingContext2D, v: View, s: number, events: EventDTO[], now: number, reduced: boolean): void {
  for (const e of events) {
    if (e.key === 'sellado' && e.rect) {
      const [x0, y0, x1, y1] = e.rect;
      const px = v.ox + x0 * s;
      const py = v.oy + y0 * s;
      const w = (x1 - x0 + 1) * s;
      const h = (y1 - y0 + 1) * s;
      if (px > v.w || py > v.h || px + w < 0 || py + h < 0) continue;
      g.save();
      g.beginPath();
      g.rect(px, py, w, h);
      g.clip();
      g.fillStyle = e.phase === 'activo' ? 'rgba(122,18,30,0.22)' : 'rgba(122,18,30,0.1)';
      g.fillRect(px, py, w, h);
      g.strokeStyle = 'rgba(255,96,96,0.35)';
      g.lineWidth = 2;
      const step = Math.max(10, s * 0.9);
      const shift = reduced ? 0 : (now / 80) % step;
      g.beginPath();
      for (let d = -h; d < w + h; d += step) {
        g.moveTo(px + d + shift, py);
        g.lineTo(px + d + shift - h, py + h);
      }
      g.stroke();
      g.restore();
      g.strokeStyle = 'rgba(255,96,96,0.85)';
      g.lineWidth = 2;
      g.strokeRect(px, py, w, h);
      label(g, e.phase === 'activo' ? 'Sector sellado' : 'Se sellará', px + w / 2, py + Math.max(14, s * 0.6), s, '#ffb59e');
      continue;
    }
    if (e.x === undefined || e.y === undefined || !e.r) continue;
    const { x, y } = at(v, s, e.x, e.y);
    const r = e.r * s;
    if (off(v, x, y, r + 40)) continue;
    let color: string | null = null;
    let text = '';
    if (e.key === 'minas') {
      color = '255,96,96';
      text = e.phase === 'activo' ? 'Campo de minas' : 'Minas';
    } else if (e.key === 'bestias' && e.phase === 'aviso') {
      color = '220,120,90';
      text = 'Guarida';
    } else if ((e.key === 'inundacion' || e.key === 'marea') && e.phase === 'aviso') {
      color = '120,180,230';
      text = 'Agua';
    } else if (e.key === 'derrumbe' && e.phase === 'aviso') {
      color = '214,170,120';
      text = 'Derrumbe';
    } else if (e.key === 'mercado') {
      color = '230,201,126';
      text = '';
    }
    if (!color) continue;
    g.setLineDash([7, 5]);
    g.strokeStyle = `rgba(${color},0.8)`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = `rgba(${color},${e.phase === 'activo' ? 0.1 : 0.06})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    if (text) label(g, text, x, y - r - 6, s, `rgb(${color})`);
  }
}

/** Lluvia de ceniza: copos grises que caen por toda la pantalla (quietos con «reducir movimiento»). */
export function drawAshFall(g: CanvasRenderingContext2D, v: View, now: number, reduced: boolean): void {
  g.fillStyle = 'rgba(70,66,62,0.16)';
  g.fillRect(0, 0, v.w, v.h);
  g.fillStyle = 'rgba(205,200,192,0.55)';
  const n = Math.round((v.w * v.h) / 9000);
  for (let i = 0; i < n; i++) {
    const fx = hash(i * 3 + 1) * v.w;
    const speed = 18 + hash(i * 5 + 2) * 30;
    const fy = reduced ? hash(i * 7 + 3) * v.h : (hash(i * 7 + 3) * v.h + (now / 1000) * speed) % v.h;
    const drift = reduced ? 0 : Math.sin(now / 900 + i) * 6;
    g.fillRect(fx + drift, fy, 2, 2);
  }
}
