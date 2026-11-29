/**
 * Capa de la arena de la fase 9: zona segura, fuego y ceniza, marcas de los Arquitectos (cajas, desafíos,
 * rayos a punto de caer y posiciones reveladas) y el tinte de los eventos que cambian la luz.
 */
import { zoneCircleAt, type EventDTO, type MarkDTO, type ZoneDTO } from '@ceniza/shared';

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

/** Casillas ardiendo (llamas que parpadean) y ceniza (gris apagado, sin cobertura ni botín). */
export function drawFire(g: CanvasRenderingContext2D, v: View, s: number, side: number, fire: number[], ash: number[], now: number, reduced: boolean): void {
  if (!fire.length && !ash.length) return;
  g.save();
  g.fillStyle = 'rgba(46,42,40,0.62)';
  for (const i of ash) {
    const x = v.ox + (i % side) * s;
    const y = v.oy + Math.floor(i / side) * s;
    if (x < -s || y < -s || x > v.w || y > v.h) continue;
    g.fillRect(x, y, s + 0.5, s + 0.5);
  }
  for (const i of fire) {
    const cx = i % side;
    const cy = Math.floor(i / side);
    const x = v.ox + cx * s;
    const y = v.oy + cy * s;
    if (x < -s || y < -s || x > v.w || y > v.h) continue;
    const f = reduced ? 0.8 : 0.7 + Math.sin(now / 90 + cx * 1.7 + cy) * 0.15 + Math.sin(now / 37 + cy * 2.1) * 0.1;
    g.fillStyle = `rgba(214,82,28,${(0.55 * f).toFixed(3)})`;
    g.fillRect(x, y, s + 0.5, s + 0.5);
    g.fillStyle = `rgba(255,196,92,${(0.65 * f).toFixed(3)})`;
    g.beginPath();
    g.moveTo(x + s * 0.2, y + s * 0.85);
    g.quadraticCurveTo(x + s * 0.5, y + s * (0.15 + (1 - f) * 0.3), x + s * 0.8, y + s * 0.85);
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
