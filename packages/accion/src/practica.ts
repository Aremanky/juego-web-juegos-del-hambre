import { enAbismo, enLago, solidoEn } from './arena';
import { ARCO, BOMBA, VIDA, seg } from './config';
import { anadirJugador, azar, crearPartida, paso, ponerEnSuelo, reaparecer } from './sim';
import type { Entrada, Estado, Jugador, JugadorInicial } from './tipos';


/**
 * La sala de espera: el patio (moverse, pegarse y probar armas, sin final; quien cae vuelve a los 2 s) y la galería de
 * tiro (30 s contra muñecos de paja que caminan; los puntos dan la nota de los jueces, de 1 a 12).
 */
export const PRACTICA = {
  /** Semilla fija: el patio es siempre el mismo sitio. */
  semillaPatio: 0x9a710,
  semillaGaleria: 0x6a1e,
  /** El patio se construye como una arena para 8, algo más pequeña. */
  tributosPatio: 8,
  escalaPatio: 0.75,
  escalaGaleria: 0.6,
  vuelve: seg(2),
  /** Los cofres del patio se cierran (y se rellenan) a los 10 s de abrirse. */
  cofreVuelve: seg(10),
  galeriaDur: seg(30),
  galeriaCuenta: seg(3),
  munecos: 4,
  /** El muñeco derribado sale de nuevo en otro sitio. */
  munecoVuelve: seg(1),
  velMuneco: 0.45,
  /** Puntos: cada medio corazón quitado, cada derribo y cada derribo con el escenario (que se suma al derribo). */
  puntosGolpe: 1,
  puntosDerribo: 3,
  puntosEscenario: 4,
} as const;

/** Nota de los jueces (1–12) según los puntos de la galería. Ajustada con 240 galerías de bots: el bot normal saca un 6 (15 puntos) y el experto un 7 (20); para el 12 hacen falta 50. */
export const NOTA_TRAMOS = [3, 6, 9, 12, 15, 19, 23, 28, 34, 41, 50] as const;

export function notaDeLosJueces(puntos: number): number {
  let n = 1;
  for (const t of NOTA_TRAMOS) if (puntos >= t) n++;
  return n;
}

/** Un sitio libre al azar (ni roca, ni agua, ni abismo) a cierta distancia del centro. */
function sitioLibre(est: Estado, rMin: number, rMax: number): { x: number; y: number } {
  const a = est.arena;
  for (let i = 0; i < 60; i++) {
    const ang = azar(est) * Math.PI * 2;
    const r = rMin + azar(est) * (rMax - rMin);
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    if (!solidoEn(a, x, y) && !enLago(a, x, y) && !enAbismo(a, x, y) && (Math.abs(x - a.obelisco.x) > a.obelisco.w / 2 + 1 || Math.abs(y - a.obelisco.y) > a.obelisco.h / 2 + 1)) return { x, y };
  }
  const p = a.plataformas[Math.floor(azar(est) * a.plataformas.length)];
  return { x: p.x, y: p.y };
}

// ------------------------------------------------------------------ patio

/** El patio vacío (sin nadie): se entra con `entrarPatio`. */
export function crearPatio(): Estado {
  const est = crearPartida(PRACTICA.semillaPatio, Array.from({ length: PRACTICA.tributosPatio }, (_, i) => ({ id: `x${i}`, nombre: '', bot: true })), 0, {
    escalaArena: PRACTICA.escalaPatio,
    ritmoMuro: Infinity,
  });
  est.jugadores = [];
  est.modo = 'patio';
  est.fase = 'juego';
  return est;
}

/** Alguien entra al patio (o vuelve): devuelve su índice. Quien ya estuvo recupera su sitio en la lista. */
export function entrarPatio(est: Estado, p: JugadorInicial): number {
  const pos = sitioLibre(est, est.arena.r * 0.3, est.arena.r * 0.75);
  const antes = est.jugadores.find((j) => j.id === p.id);
  if (antes) {
    reaparecer(est, antes.idx, pos.x, pos.y);
    return antes.idx;
  }
  return anadirJugador(est, p, pos.x, pos.y).idx;
}

/** Se va del patio: cae en el sitio sin dejar tumba y no vuelve hasta que entre otra vez. */
export function salirPatio(est: Estado, idx: number): void {
  const j = est.jugadores[idx];
  if (!j) return;
  j.vivo = false;
  j.fuera = true;
  j.vuelve = 0;
  if (j.agarra >= 0) est.jugadores[j.agarra].agarradoPor = -1;
  if (j.agarradoPor >= 0) est.jugadores[j.agarradoPor].agarra = -1;
  j.agarra = -1;
  j.agarradoPor = -1;
}

// ------------------------------------------------------------------ galería

/** La galería de tiro de un tributo: él en el centro con arco, lanza y bombas, y los muñecos alrededor. */
export function crearGaleria(tirador: JugadorInicial, duracion: number = PRACTICA.galeriaDur): Estado {
  const est = crearPartida(PRACTICA.semillaGaleria, [tirador], PRACTICA.galeriaCuenta, { escalaArena: PRACTICA.escalaGaleria, ritmoMuro: Infinity });
  est.modo = 'galeria';
  const t = est.jugadores[0];
  t.armas = ['arco', 'lanza'];
  t.activa = 0;
  t.flechas = ARCO.flechasMax;
  t.bombas = BOMBA.max;
  est.galeria = { tirador: 0, hasta: PRACTICA.galeriaCuenta + duracion, puntos: 0, golpes: 0, derribos: 0, escenario: 0 };
  for (let i = 0; i < PRACTICA.munecos; i++) {
    const pos = sitioLibre(est, est.arena.r * 0.35, est.arena.r * 0.8);
    anadirJugador(est, { id: `muneco-${i}`, nombre: 'Muñeco', bot: true, muneco: true }, pos.x, pos.y);
  }
  // Flechas de repuesto alrededor de la plataforma.
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    ponerEnSuelo(est, 'flechas', t.x + Math.cos(ang) * 2.5, t.y + Math.sin(ang) * 2.5, 3);
  }
  return est;
}

/** Los muñecos pasean despacio hacia un punto y cambian de rumbo de vez en cuando. */
function entradaMuneco(est: Estado, j: Jugador): Entrada {
  const p = j.paseo;
  if (!p || est.tick >= p.hasta || Math.hypot(p.x - j.x, p.y - j.y) < 0.6) {
    const q = sitioLibre(est, est.arena.r * 0.3, est.arena.r * 0.8);
    j.paseo = { x: q.x, y: q.y, hasta: est.tick + seg(3 + azar(est) * 3) };
  }
  const mm = j.paseo!;
  const dx = mm.x - j.x;
  const dy = mm.y - j.y;
  const d = Math.hypot(dx, dy) || 1;
  return { s: 0, mx: (dx / d) * PRACTICA.velMuneco, my: (dy / d) * PRACTICA.velMuneco, ax: dx / d, ay: dy / d, b: 0 };
}

const ESCENARIO = new Set(['abismo', 'cascada', 'lanzado', 'mina']);

/**
 * Un paso del patio o de la galería: el paso normal, los muñecos, la vuelta de quien cae, los cofres que se rellenan y
 * los puntos. Las entradas de los muñecos las pone esta función.
 */
export function pasoPractica(est: Estado, entradas: (Entrada | undefined)[]): void {
  if (est.fase === 'fin') return;
  const es = [...entradas];
  for (const j of est.jugadores) if (j.muneco && j.vivo && est.fase === 'juego') es[j.idx] = entradaMuneco(est, j);
  paso(est, es);
  const g = est.galeria;
  if (g) {
    for (const e of est.eventos) {
      const v = e.b != null ? est.jugadores[e.b] : undefined;
      if (!v?.muneco || e.a !== g.tirador) continue;
      if (e.k === 'golpe') {
        g.golpes++;
        g.puntos += (e.v ?? 1) * PRACTICA.puntosGolpe;
      } else if (e.k === 'muerte') {
        g.derribos++;
        g.puntos += PRACTICA.puntosDerribo;
        if (ESCENARIO.has(e.s ?? '')) {
          g.escenario++;
          g.puntos += PRACTICA.puntosEscenario;
        }
      }
    }
  }
  // Quien cae vuelve; los que se fueron del patio, no.
  for (const j of est.jugadores) {
    if (j.vivo || j.fuera) continue;
    if (!j.vuelve) j.vuelve = est.tick + (j.muneco ? PRACTICA.munecoVuelve : PRACTICA.vuelve);
    else if (est.tick >= j.vuelve) {
      const pos = j.muneco ? sitioLibre(est, est.arena.r * 0.35, est.arena.r * 0.8) : sitioLibre(est, est.arena.r * 0.3, est.arena.r * 0.75);
      reaparecer(est, j.idx, pos.x, pos.y);
      // En la galería el tirador vuelve con su equipo.
      if (g && j.idx === g.tirador) {
        const t = est.jugadores[j.idx];
        t.armas = ['arco', 'lanza'];
        t.flechas = ARCO.flechasMax;
        t.bombas = BOMBA.max;
      }
    }
  }
  if (est.modo === 'patio') {
    for (const c of est.cofres) if (c.estado === 2 && c.abiertoT != null && est.tick - c.abiertoT >= PRACTICA.cofreVuelve) c.estado = 0;
    // Lo que se acumula por el suelo del patio se va limpiando (los más viejos primero).
    if (est.suelo.length > 40) est.suelo.splice(0, est.suelo.length - 40);
  }
  if (g && est.tick >= g.hasta) {
    est.fase = 'fin';
    est.finTick = est.tick;
    est.ganador = -1;
    est.eventos.push({ k: 'fin', x: 0, y: 0, a: -1, v: g.puntos });
  }
}

/** Lo que queda de galería, en pasos (0 si no es una galería). */
export const restanteGaleria = (est: Estado): number => (est.galeria ? Math.max(0, est.galeria.hasta - est.tick) : 0);

/** Vida de un muñeco recién puesto (para las pruebas). */
export const VIDA_MUNECO = VIDA;
