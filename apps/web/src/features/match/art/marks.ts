/**
 * Marcas de la fase 8 sobre el mapa: objetos en el suelo, el alijo del Obelisco, el destello de un golpe, la
 * barra de salud de quien se ve y lo que está haciendo alguien (buscar, beber, fabricar…). Formas sencillas
 * con la misma luz del noroeste que el resto del mapa; nada de emojis.
 */

/** Hatillo en el suelo: un bulto de tela atado, con el número de cosas si hay más de una. */
export function drawDrop(g: CanvasRenderingContext2D, x: number, y: number, s: number, count: number, weapon: boolean): void {
  const r = Math.max(3, s * 0.2);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath();
  g.ellipse(x + r * 0.25, y + r * 0.55, r * 1.1, r * 0.4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = weapon ? '#7d3a2c' : '#8a6a43';
  g.strokeStyle = 'rgba(20,14,8,0.85)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x - r, y + r * 0.4);
  g.quadraticCurveTo(x - r * 1.1, y - r * 0.5, x, y - r * 0.7);
  g.quadraticCurveTo(x + r * 1.1, y - r * 0.5, x + r, y + r * 0.4);
  g.closePath();
  g.fill();
  g.stroke();
  // El nudo, con un toque de luz del noroeste.
  g.fillStyle = '#c9a24b';
  g.beginPath();
  g.arc(x, y - r * 0.72, r * 0.22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,240,210,0.25)';
  g.beginPath();
  g.ellipse(x - r * 0.35, y - r * 0.15, r * 0.35, r * 0.18, -0.5, 0, Math.PI * 2);
  g.fill();
  if (count > 1 && s >= 14) {
    g.font = `600 ${Math.max(9, Math.round(s * 0.3))}px "Archivo Variable", Archivo, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(10,12,13,0.85)';
    g.strokeText(String(count), x + r, y - r);
    g.fillStyle = '#efe7da';
    g.fillText(String(count), x + r, y - r);
  }
}

/** Cajas del alijo al pie del Obelisco: hasta seis, menos cuanto más se ha saqueado. */
export function drawCache(g: CanvasRenderingContext2D, ox: number, oy: number, s: number, left: number, total: number): void {
  if (left <= 0) return;
  const n = Math.max(1, Math.min(6, Math.ceil((left / Math.max(1, total)) * 6)));
  const spots = [
    [-1.6, 0.9],
    [1.6, 0.9],
    [-1.1, 1.5],
    [1.2, 1.5],
    [-2.0, 0.2],
    [2.0, 0.2],
  ];
  const w = Math.max(5, s * 0.5);
  for (let i = 0; i < n; i++) {
    const [dx, dy] = spots[i];
    const x = ox + dx * s;
    const y = oy + dy * s;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(x - w / 2 + w * 0.15, y + w * 0.1, w, w * 0.35);
    g.fillStyle = '#5d4630';
    g.fillRect(x - w / 2, y - w * 0.6, w, w * 0.7);
    g.fillStyle = '#7a5d3e';
    g.fillRect(x - w / 2, y - w * 0.8, w, w * 0.24);
    g.strokeStyle = 'rgba(201,162,75,0.85)';
    g.lineWidth = 1;
    g.strokeRect(x - w / 2 + 0.5, y - w * 0.8 + 0.5, w - 1, w * 0.9 - 1);
    g.beginPath();
    g.moveTo(x, y - w * 0.8);
    g.lineTo(x, y + w * 0.1);
    g.stroke();
  }
}

/** Destello de un golpe: rayos cortos que se abren y se apagan (age en ms, hasta 600). */
export function drawClash(g: CanvasRenderingContext2D, x: number, y: number, s: number, age: number): void {
  const k = age / 600;
  if (k >= 1) return;
  const r0 = s * (0.15 + k * 0.35);
  const r1 = s * (0.35 + k * 0.55);
  g.strokeStyle = `rgba(255,214,150,${(1 - k).toFixed(3)})`;
  g.lineWidth = Math.max(1, 2 * (1 - k));
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
  }
  g.stroke();
}

/** Barra de salud bajo el nombre (solo de quien se ve). */
export function drawHpBar(g: CanvasRenderingContext2D, x: number, y: number, w: number, frac: number, tone: 'self' | 'ally' | 'foe'): void {
  const h = 3;
  g.fillStyle = 'rgba(10,12,13,0.8)';
  g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
  g.fillStyle = tone === 'foe' ? '#d4693a' : tone === 'ally' ? '#6fbf8f' : '#b8323f';
  g.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), h);
}

/** Lo que está haciendo, sobre la cabeza: un arco que gira (buscar, fabricar…) o unas zetas (descansar). */
export function drawBusyMark(g: CanvasRenderingContext2D, x: number, y: number, r: number, now: number, kind: string, reduced: boolean): void {
  if (kind === 'descansar') {
    g.font = `600 ${Math.max(9, Math.round(r * 0.9))}px "Archivo Variable", Archivo, sans-serif`;
    g.textAlign = 'center';
    g.fillStyle = 'rgba(239,231,218,0.8)';
    const bob = reduced ? 0 : Math.sin(now / 500) * 2;
    g.fillText('z', x + r * 0.6, y - r * 0.4 + bob);
    g.fillText('z', x + r * 1.1, y - r * 1.0 + bob);
    return;
  }
  if (kind === 'vigilar' || kind === 'esconder' || kind === 'combate') return;
  const a = reduced ? 0 : (now / 260) % (Math.PI * 2);
  g.strokeStyle = kind === 'curarse' ? 'rgba(160,230,180,0.9)' : kind === 'beber' ? 'rgba(120,200,220,0.9)' : 'rgba(230,201,126,0.9)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y - r * 0.6, r * 0.42, a, a + Math.PI * 1.3);
  g.stroke();
}
