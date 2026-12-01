/**
 * Capa de la arena de la fase 9: zona segura, fuego y ceniza, marcas de los Arquitectos (cajas, desafíos,
 * rayos a punto de caer y posiciones reveladas) y el tinte de los eventos que cambian la luz.
 */
import { PARTIAL, zoneCircleAt, type EventDTO, type MarkDTO, type ZoneDTO } from '@ceniza/shared';

export interface View {
  ox: number;
  oy: number;
  w: number;
  h: number;
}

/** Fuera de la zona, un velo rojizo; el borde, en rojo; el siguiente círculo (ya anunciado), punteado. */
export function drawZone(g: CanvasRenderingContext2D, v: View, s: number, z: ZoneDTO, t: number): void {
  const c = zoneCircleAt(z, t);
  const cx = v.ox + (c.x + 0.5) * s;
  const cy = v.oy + (c.y + 0.5) * s;
  const r = Math.max(0, c.r * s);
  g.save();
  g.beginPath();
  g.rect(0, 0, v.w, v.h);
  g.arc(cx, cy, r, 0, Math.PI * 2, true);
  g.fillStyle = z.damage > 0 ? 'rgba(122,18,30,0.3)' : 'rgba(40,10,14,0.16)';
  g.fill('evenodd');
  g.strokeStyle = 'rgba(255,96,96,0.85)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
  const next = z.to;
  if (t >= z.warnAt && (next.x !== c.x || next.y !== c.y || next.r !== c.r) && t < z.doneAt) {
    g.setLineDash([7, 6]);
    g.strokeStyle = 'rgba(239,231,218,0.85)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(v.ox + (next.x + 0.5) * s, v.oy + (next.y + 0.5) * s, next.r * s, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }
  g.restore();
}

/**
 * Capas del suelo que cambian en la partida, con bordes orgánicos: la ceniza y el agua de las inundaciones se
 * pintan en una máscara de un píxel por casilla que se amplía con suavizado (así no se ven cuadros); las rocas
 * de un derrumbe son peñascos con su sombra, y el fuego, lenguas que parpadean sobre un resplandor.
 */
export interface GroundLayers {
  fire: number[];
  ash: number[];
  flood: number[];
  rubble: number[];
}

const mask: { side: number; ash: number[] | null; flood: number[] | null; canvas: HTMLCanvasElement | null } = { side: 0, ash: null, flood: null, canvas: null };

function groundMask(side: number, ash: number[], flood: number[]): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (mask.canvas && mask.side === side && mask.ash === ash && mask.flood === flood) return mask.canvas;
  const c = mask.canvas && mask.side === side ? mask.canvas : document.createElement('canvas');
  c.width = side;
  c.height = side;
  const g = c.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, side, side);
  const img = g.createImageData(side, side);
  const put = (i: number, r: number, gg: number, b: number, a: number) => {
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = gg;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = a;
  };
  for (const i of ash) put(i, 50, 46, 44, 168);
  for (const i of flood) put(i, 44, 84, 98, 205);
  g.putImageData(img, 0, 0);
  Object.assign(mask, { side, ash, flood, canvas: c });
  return c;
}

const hash = (n: number) => {
  let h = n * 2246822519;
  h = (h ^ (h >>> 15)) * 3266489917;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function drawGround(g: CanvasRenderingContext2D, v: View, s: number, side: number, layers: GroundLayers, now: number, reduced: boolean): void {
  const { fire, ash, flood, rubble } = layers;
  if (!fire.length && !ash.length && !flood.length && !rubble.length) return;
  g.save();
  if (ash.length || flood.length) {
    const c = groundMask(side, ash, flood);
    if (c) {
      // Solo la parte visible, ampliada con suavizado: bordes redondeados en lugar de escalones.
      const x0 = Math.max(0, Math.floor(-v.ox / s) - 1);
      const y0 = Math.max(0, Math.floor(-v.oy / s) - 1);
      const x1 = Math.min(side, Math.ceil((v.w - v.ox) / s) + 1);
      const y1 = Math.min(side, Math.ceil((v.h - v.oy) / s) + 1);
      if (x1 > x0 && y1 > y0) {
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(c, x0, y0, x1 - x0, y1 - y0, v.ox + x0 * s, v.oy + y0 * s, (x1 - x0) * s, (y1 - y0) * s);
      }
    }
    if (flood.length && !reduced) {
      // Brillos del agua desbordada.
      g.strokeStyle = 'rgba(190,222,226,0.28)';
      g.lineWidth = 1;
      for (const i of flood) {
        if (hash(i) > 0.18) continue;
        const x = v.ox + ((i % side) + 0.5) * s;
        const y = v.oy + (Math.floor(i / side) + 0.5) * s;
        if (x < -s || y < -s || x > v.w + s || y > v.h + s) continue;
        const k = (now / 1600 + hash(i * 7)) % 1;
        g.beginPath();
        g.ellipse(x, y, s * (0.15 + k * 0.4), s * (0.05 + k * 0.12), 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
  }
  // Peñascos del derrumbe.
  for (const i of rubble) {
    const cx = v.ox + ((i % side) + 0.5) * s;
    const cy = v.oy + (Math.floor(i / side) + 0.5) * s;
    if (cx < -s || cy < -s || cx > v.w + s || cy > v.h + s) continue;
    for (let k = 0; k < 3; k++) {
      const rx = s * (0.22 + hash(i * 5 + k) * 0.22);
      const ry = rx * (0.7 + hash(i * 3 + k) * 0.25);
      const x = cx + (hash(i * 11 + k) - 0.5) * s * 0.6;
      const y = cy + (hash(i * 13 + k) - 0.5) * s * 0.6;
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.beginPath();
      g.ellipse(x + rx * 0.25, y + ry * 0.45, rx, ry * 0.6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#7d7466';
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#9a9081';
      g.beginPath();
      g.ellipse(x - rx * 0.3, y - ry * 0.3, rx * 0.5, ry * 0.45, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Fuego: un resplandor por casilla (se funden entre sí) y una lengua que baila.
  for (const i of fire) {
    const cx = i % side;
    const cy = Math.floor(i / side);
    const x = v.ox + (cx + 0.5) * s;
    const y = v.oy + (cy + 0.5) * s;
    if (x < -s * 2 || y < -s * 2 || x > v.w + s * 2 || y > v.h + s * 2) continue;
    const f = reduced ? 0.8 : 0.7 + Math.sin(now / 90 + cx * 1.7 + cy) * 0.15 + Math.sin(now / 37 + cy * 2.1) * 0.1;
    const gr = g.createRadialGradient(x, y, 0, x, y, s * 0.95);
    gr.addColorStop(0, `rgba(255,170,70,${(0.55 * f).toFixed(3)})`);
    gr.addColorStop(0.6, `rgba(214,82,28,${(0.35 * f).toFixed(3)})`);
    gr.addColorStop(1, 'rgba(214,82,28,0)');
    g.fillStyle = gr;
    g.fillRect(x - s, y - s, s * 2, s * 2);
    g.fillStyle = `rgba(255,206,110,${(0.7 * f).toFixed(3)})`;
    g.beginPath();
    g.moveTo(x - s * 0.22, y + s * 0.25);
    g.quadraticCurveTo(x + (reduced ? 0 : Math.sin(now / 120 + cx) * s * 0.1), y - s * (0.2 + (1 - f) * 0.4), x + s * 0.22, y + s * 0.25);
    g.fill();
  }
  g.restore();
}

/** Marcas públicas: caja anunciada, desafío, rayo que va a caer y posición revelada (con su nombre). */
export function drawMarks(g: CanvasRenderingContext2D, v: View, s: number, marks: MarkDTO[], t: number, now: number, nameOf: (id: string) => string, reduced: boolean): void {
  for (const m of marks) {
    const x = v.ox + (m.x + 0.5) * s;
    const y = v.oy + (m.y + 0.5) * s;
    if (x < -60 || y < -60 || x > v.w + 60 || y > v.h + 60) continue;
    const pulse = reduced ? 0.5 : (Math.sin(now / 220) + 1) / 2;
    if (m.kind === 'ruido') {
      // Rastro de ruido (información parcial, 0.9.3): ondas que se abren desde algo que ha sonado, cada vez más
      // tenues. Sin nombre: se sabe que ahí pasa algo, no quién.
      const age = Math.min(1, Math.max(0, (t - (m.at ?? t)) / PARTIAL.noiseMs));
      const fade = 1 - age;
      const phase = reduced ? 0.5 : (now / 900) % 1;
      g.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const f = (phase + k / 3) % 1;
        g.strokeStyle = `rgba(255,214,160,${(fade * (1 - f) * 0.85).toFixed(3)})`;
        g.beginPath();
        g.arc(x, y, s * (0.5 + f * 1.8), -Math.PI * 0.85, -Math.PI * 0.15);
        g.stroke();
        g.beginPath();
        g.arc(x, y, s * (0.5 + f * 1.8), Math.PI * 0.15, Math.PI * 0.85);
        g.stroke();
      }
      g.fillStyle = `rgba(255,214,160,${(0.5 + 0.4 * fade).toFixed(3)})`;
      g.beginPath();
      g.arc(x, y, Math.max(2, s * 0.18), 0, Math.PI * 2);
      g.fill();
      continue;
    }
    if (m.kind === 'rayo') {
      const left = (m.at ?? t) - t;
      if (left > 0) {
        // Aviso de 3 s: círculo que se estrecha hasta el impacto.
        const k = Math.min(1, left / 3000);
        g.strokeStyle = `rgba(190,220,255,${(0.5 + 0.4 * pulse).toFixed(3)})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, s * (0.8 + 1.2 * k), 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = 'rgba(190,220,255,0.12)';
        g.beginPath();
        g.arc(x, y, s * 1.3, 0, Math.PI * 2);
        g.fill();
      } else if (left > -450) {
        g.strokeStyle = 'rgba(240,248,255,0.95)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x - s * 0.3, y - s * 6);
        g.lineTo(x + s * 0.25, y - s * 3);
        g.lineTo(x - s * 0.15, y - s * 2.4);
        g.lineTo(x, y);
        g.stroke();
      }
      continue;
    }
    if (m.kind === 'posicion') {
      const r = s * (0.8 + pulse * 0.9);
      g.strokeStyle = `rgba(255,120,90,${(0.9 - pulse * 0.5).toFixed(3)})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.stroke();
      if (m.actorId) {
        g.font = `600 ${Math.max(10, Math.round(s * 0.42))}px "Archivo Variable", Archivo, sans-serif`;
        g.textAlign = 'center';
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(10,12,13,0.9)';
        g.strokeText(nameOf(m.actorId), x, y - r - 4);
        g.fillStyle = '#ffb59e';
        g.fillText(nameOf(m.actorId), x, y - r - 4);
      }
      continue;
    }
    if (m.kind === 'mercado') {
      // Puesto del mercado negro: un toldo a rayas con una moneda.
      const k = s * 0.6;
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath();
      g.ellipse(x + k * 0.1, y + k * 0.55, k, k * 0.25, 0, 0, Math.PI * 2);
      g.fill();
      for (let i = 0; i < 4; i++) {
        g.fillStyle = i % 2 ? '#2b2a2e' : '#8a2f3a';
        g.beginPath();
        g.moveTo(x - k + (i * k) / 2, y - k * 0.2);
        g.lineTo(x - k + ((i + 1) * k) / 2, y - k * 0.2);
        g.lineTo(x - k + ((i + 1) * k) / 2, y - k * 0.55);
        g.lineTo(x - k + (i * k) / 2, y - k * 0.55);
        g.fill();
      }
      g.fillStyle = '#4a3a2a';
      g.fillRect(x - k * 0.85, y - k * 0.2, k * 1.7, k * 0.65);
      g.fillStyle = `rgba(230,201,126,${(0.75 + pulse * 0.25).toFixed(3)})`;
      g.beginPath();
      g.arc(x, y + k * 0.1, k * 0.22, 0, Math.PI * 2);
      g.fill();
      g.font = `600 ${Math.max(10, Math.round(s * 0.38))}px "Archivo Variable", Archivo, sans-serif`;
      g.textAlign = 'center';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(10,12,13,0.9)';
      g.strokeText('Mercado negro', x, y - k * 0.8);
      g.fillStyle = '#f2dfa6';
      g.fillText('Mercado negro', x, y - k * 0.8);
      continue;
    }
    if (m.kind === 'jaula') {
      // Barrotes alrededor de quien está atrapado en el dilema.
      const k = s * 0.75;
      g.strokeStyle = 'rgba(200,196,188,0.9)';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(x, y - k * 0.95, k * 0.7, k * 0.22, 0, 0, Math.PI * 2);
      g.ellipse(x, y + k * 0.35, k * 0.7, k * 0.22, 0, 0, Math.PI * 2);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI;
        g.moveTo(x + Math.cos(a) * k * 0.7, y - k * 0.95 + Math.sin(a) * k * 0.22);
        g.lineTo(x + Math.cos(a) * k * 0.7, y + k * 0.35 + Math.sin(a) * k * 0.22);
      }
      g.stroke();
      continue;
    }
    // Caja o desafío: un rombo dorado con halo que late.
    const big = m.kind === 'desafio';
    g.fillStyle = `rgba(201,162,75,${(0.18 + pulse * 0.2).toFixed(3)})`;
    g.beginPath();
    g.arc(x, y, s * (big ? 1.6 : 1.2), 0, Math.PI * 2);
    g.fill();
    const d = s * (big ? 0.55 : 0.42);
    g.fillStyle = big ? '#e6c97e' : '#c9a24b';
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
  }
}

/** Tinte de los eventos que cambian la luz: eclipse, tormenta, ola de calor y lluvia. */
export function drawEventTint(g: CanvasRenderingContext2D, v: View, s: number, events: EventDTO[]): void {
  for (const e of events) {
    if (e.phase !== 'activo') continue;
    let color: string | null = null;
    if (e.key === 'eclipse') color = 'rgba(6,8,14,0.45)';
    else if (e.key === 'calor') color = 'rgba(255,140,40,0.07)';
    else if (e.key === 'lluvia') color = 'rgba(40,70,110,0.14)';
    else if (e.key === 'niebla') color = 'rgba(190,196,200,0.12)';
    if (color) {
      g.fillStyle = color;
      g.fillRect(0, 0, v.w, v.h);
    }
    if (e.key === 'tormenta' && e.x !== undefined && e.r) {
      g.fillStyle = 'rgba(20,30,60,0.22)';
      g.beginPath();
      g.arc(v.ox + (e.x + 0.5) * s, v.oy + (e.y! + 0.5) * s, e.r * s, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Con niebla espesa o eclipse hay niebla de guerra aunque la sala sea visible. */
export const eventFog = (events: EventDTO[]) => events.some((e) => e.phase === 'activo' && (e.key === 'niebla' || e.key === 'eclipse'));

/** Noche eterna: oscuridad de noche cerrada mientras dura (sea la hora que sea). */
export const eternalNight = (events: EventDTO[]) => events.some((e) => e.phase === 'activo' && e.key === 'noche');
