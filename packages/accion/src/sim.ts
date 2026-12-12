import { corriente, crearArena, enAbismo, enCascada, enLago, resolverSolidos, solidoEn, type CuerpoFisico } from './arena';
import { AJ, ARCO, ARMAS, BOMBA, COMBO, DT, HZ, LANZA, PARADA, RADIO, VEL, VIDA, radioMuro, seg } from './config';
import { difAngulo, siguiente } from './geo';
import { B, type Arena, type Arma, type Causa, type Entrada, type Estado, type Evento, type Fase, type Jugador, type JugadorInicial, type Proyectil, type Suelo, type TipoEvento, type TipoSuelo } from './tipos';

/** Número pseudoaleatorio del estado (determinista: misma semilla y mismas entradas, misma partida). */
export function azar(est: Estado): number {
  const [v, s] = siguiente(est.azar);
  est.azar = s;
  return v;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

function ev(est: Estado, k: TipoEvento, x: number, y: number, a?: number, b?: number, v?: number, s?: string): void {
  const e: Evento = { k, x: r2(x), y: r2(y) };
  if (a !== undefined) e.a = a;
  if (b !== undefined) e.b = b;
  if (v !== undefined) e.v = r2(v);
  if (s !== undefined) e.s = s;
  est.eventos.push(e);
}

function nuevoJugador(p: JugadorInicial, idx: number): Jugador {
  const j: Jugador = {
    idx,
    id: p.id,
    nombre: p.nombre,
    bot: p.bot,
    dificultad: p.dificultad ?? 1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    mira: 0,
    hp: VIDA,
    vivo: true,
    rodar: 0,
    rodarCd: 0,
    inmune: 0,
    rx: 0,
    ry: 0,
    aturdido: 0,
    vuela: 0,
    lanzadoPor: -1,
    clavar: false,
    cd: 0,
    combo: 0,
    comboHasta: 0,
    carga: 0,
    bloqueo: 0,
    abriendo: 0,
    cofre: -1,
    comiendo: 0,
    agarra: -1,
    agarradoPor: -1,
    escape: 0,
    agarreT: 0,
    plataforma: -1,
    mina: false,
    chamuscado: 0,
    muroCd: 0,
    muroToque: false,
    armas: [null, null],
    activa: 0,
    flechas: 0,
    bombas: 0,
    consumible: null,
    nConsumible: 0,
    atacante: -1,
    atacanteT: 0,
    bajas: 0,
    puesto: 0,
    causa: null,
    muerteT: 0,
    asesino: -1,
    prevB: 0,
    ack: 0,
    mem: null,
  };
  if (p.muneco) j.muneco = true;
  return j;
}

/** Patio y galería: alguien nuevo entra en la arena ya empezada (va al final de la lista). */
export function anadirJugador(est: Estado, p: JugadorInicial, x: number, y: number): Jugador {
  const j = nuevoJugador(p, est.jugadores.length);
  j.x = x;
  j.y = y;
  j.mira = Math.atan2(-y, -x);
  est.jugadores.push(j);
  return j;
}

/** Patio y galería: el tributo vuelve como nuevo (sin nada) en otro sitio; conserva sus bajas. */
export function reaparecer(est: Estado, idx: number, x: number, y: number): void {
  const o = est.jugadores[idx];
  const j = nuevoJugador({ id: o.id, nombre: o.nombre, bot: o.bot, dificultad: o.dificultad, muneco: o.muneco }, idx);
  j.bajas = o.bajas;
  j.x = x;
  j.y = y;
  j.mira = Math.atan2(-y, -x);
  est.jugadores[idx] = j;
}

/** Deja un objeto en el suelo (la galería reparte flechas). */
export function ponerEnSuelo(est: Estado, tipo: TipoSuelo, x: number, y: number, n: number): void {
  soltarObjeto(est, tipo, x, y, n);
}

/** Crea un episodio: arena, tributos en sus plataformas y cuenta atrás. */
/** `plataformas`: pasos de cuenta atrás en las plataformas (por defecto 10 s; las pruebas la acortan). */
/** Opciones de la sala que cambian la partida: tamaño de la arena y ritmo del muro. */
export interface OpcionesPartida {
  escalaArena?: number;
  ritmoMuro?: number;
}

export function crearPartida(semilla: number, iniciales: JugadorInicial[], plataformas: number = AJ.plataformas, opciones: OpcionesPartida = {}): Estado {
  const arena = crearArena(semilla, iniciales.length, opciones.escalaArena ?? 1);
  const est: Estado = {
    semilla,
    tick: 0,
    fase: 'plataformas',
    faseHasta: plataformas,
    tGong: 0,
    arena,
    jugadores: [],
    proyectiles: [],
    suelo: [],
    cofres: arena.cofres.map((c) => ({ ...c, estado: 0 })),
    muro: arena.r + 1,
    ritmoMuro: opciones.ritmoMuro ?? 1,
    sigId: 1,
    eventos: [],
    ganador: -1,
    finTick: 0,
    azar: (semilla ^ 0x51ed270b) >>> 0,
  };
  const orden = arena.plataformas.map((_, i) => i);
  for (let i = orden.length - 1; i > 0; i--) {
    const k = Math.floor(azar(est) * (i + 1));
    [orden[i], orden[k]] = [orden[k], orden[i]];
  }
  est.jugadores = iniciales.map((p, idx) => {
    const j = nuevoJugador(p, idx);
    const pl = arena.plataformas[orden[idx]];
    j.x = pl.x;
    j.y = pl.y;
    j.plataforma = orden[idx];
    j.mira = Math.atan2(-pl.y, -pl.x);
    return j;
  });
  return est;
}

/** Lo que necesita `moverCuerpo` (el cliente lo usa para predecir su propio movimiento). */
export interface CuerpoJugador extends CuerpoFisico {
  mira: number;
  rodar: number;
  rodarCd: number;
  inmune: number;
  rx: number;
  ry: number;
  aturdido: number;
  vuela: number;
  lanzadoPor: number;
  clavar: boolean;
  carga: number;
  bloqueo: number;
  agarra: number;
  agarradoPor: number;
  abriendo: number;
  comiendo: number;
  prevB: number;
  muroToque: boolean;
}

/**
 * Movimiento de un tributo durante un tick: rodar, vuelo por empujones, control, corriente, choques y el muro.
 * Devuelve la velocidad del choque contra algo sólido. Es la misma función en el servidor y en el cliente.
 */
export function moverCuerpo(a: Arena, j: CuerpoJugador, e: Entrada, fase: Fase, muro: number): number {
  const pulsa = e.b & ~j.prevB;
  let mx = e.mx;
  let my = e.my;
  const ml = Math.hypot(mx, my);
  if (ml > 1) {
    mx /= ml;
    my /= ml;
  }
  if (j.rodarCd > 0) j.rodarCd--;
  if (j.inmune > 0) j.inmune--;
  if (j.aturdido > 0) j.aturdido--;
  const atado = j.aturdido > 0 || j.agarradoPor >= 0 || j.abriendo > 0 || j.comiendo > 0 || fase === 'fin';
  if (j.rodar > 0) j.rodar--;
  else if (pulsa & B.RODAR && j.rodarCd === 0 && fase === 'juego' && !atado && j.vuela === 0 && j.agarra < 0) {
    let dx = mx;
    let dy = my;
    if (Math.hypot(dx, dy) < 0.2) {
      dx = Math.cos(j.mira);
      dy = Math.sin(j.mira);
    }
    const l = Math.hypot(dx, dy) || 1;
    j.rx = dx / l;
    j.ry = dy / l;
    j.rodar = AJ.rodarDur;
    j.rodarCd = AJ.rodarCd;
    j.inmune = AJ.rodarInmune;
    j.carga = 0;
    j.bloqueo = 0;
  }
  const agua = enLago(a, j.x, j.y);
  if (j.rodar > 0) {
    const f = agua ? 0.6 : 1;
    j.vx = j.rx * AJ.rodarVel * f;
    j.vy = j.ry * AJ.rodarVel * f;
  } else if (j.vuela > 0) {
    const lanzado = j.lanzadoPor >= 0;
    const f = lanzado ? 0.94 : 0.9;
    j.vx *= f;
    j.vy *= f;
    j.vuela--;
    if (j.vuela <= 0 || Math.hypot(j.vx, j.vy) < (lanzado ? 3 : 3.5)) {
      j.vuela = 0;
      j.lanzadoPor = -1;
      j.clavar = false;
    }
  } else {
    let v = VEL;
    if (fase === 'plataformas') v *= AJ.velPlataforma;
    if (agua) v *= AJ.nadar;
    if (j.carga > 0) v *= AJ.cargando;
    if (j.bloqueo > 0) v *= AJ.bloqueando;
    if (j.agarra >= 0) v *= AJ.llevando;
    const qx = atado ? 0 : mx * v;
    const qy = atado ? 0 : my * v;
    j.vx += (qx - j.vx) * AJ.aceleracion;
    j.vy += (qy - j.vy) * AJ.aceleracion;
  }
  const [cx, cy] = agua ? corriente(a, j.x, j.y) : [0, 0];
  j.x += (j.vx + cx) * DT;
  j.y += (j.vy + cy) * DT;
  const impacto = resolverSolidos(a, j, RADIO);
  if (fase === 'juego') {
    const d = Math.hypot(j.x, j.y);
    if (d > muro - RADIO && d > 0.01) {
      const nx = -j.x / d;
      const ny = -j.y / d;
      j.x = -nx * (muro - RADIO);
      j.y = -ny * (muro - RADIO);
      j.vx = nx * AJ.muroEmpuje;
      j.vy = ny * AJ.muroEmpuje;
      j.vuela = seg(0.25);
      j.rodar = 0;
      j.muroToque = true;
    }
  }
  return impacto;
}

const QUIETO: Entrada = { s: 0, mx: 0, my: 0, ax: 0, ay: 0, b: 0 };

/** Avanza un tick. `entradas[i]` es la entrada del jugador i (sin entrada, se queda quieto con los botones de antes). */
export function paso(est: Estado, entradas: (Entrada | undefined)[]): void {
  est.tick++;
  if (est.fase === 'fin') return;
  if (est.fase === 'plataformas' && est.tick >= est.faseHasta) {
    est.fase = 'juego';
    est.tGong = est.tick;
    for (const j of est.jugadores) j.plataforma = -1;
    ev(est, 'gong', 0, 0);
  }
  if (est.fase === 'juego') est.muro = radioMuro(est.tick - est.tGong, est.jugadores.length, est.arena.r, est.ritmoMuro);
  const es = est.jugadores.map((j) => entradas[j.idx] ?? { ...QUIETO, b: j.prevB });
  for (const j of est.jugadores) if (j.vivo && !j.muneco) actuar(est, j, es[j.idx]);
  for (const j of est.jugadores) {
    if (!j.vivo) continue;
    const e = es[j.idx];
    if (j.agarradoPor < 0) trasMover(est, j, moverCuerpo(est.arena, j, e, est.fase, est.muro));
    j.prevB = e.b;
    if (e.s) j.ack = e.s;
  }
  for (const j of est.jugadores) if (j.vivo && j.agarra >= 0) llevar(est, j);
  separar(est);
  est.proyectiles = est.proyectiles.filter((p) => moverProyectil(est, p));
  moverSuelo(est);
  peligros(est);
  comprobarFin(est);
}

function actuar(est: Estado, j: Jugador, e: Entrada): void {
  const pulsa = e.b & ~j.prevB;
  const suelta = j.prevB & ~e.b;
  if (j.cd > 0) j.cd--;
  if (j.muroCd > 0) j.muroCd--;
  if (j.chamuscado > 0) j.chamuscado--;
  if (Math.abs(e.ax) + Math.abs(e.ay) > 0.01 && j.aturdido === 0 && j.agarradoPor < 0) j.mira = Math.atan2(e.ay, e.ax);
  if (j.agarradoPor >= 0) {
    const quien = est.jugadores[j.agarradoPor];
    j.agarreT++;
    if (pulsa) j.escape++;
    if (j.escape >= AJ.escape || j.agarreT >= AJ.agarreMax) {
      soltar(quien, j);
      quien.aturdido = Math.max(quien.aturdido, seg(0.4));
      ev(est, 'escapa', j.x, j.y, j.idx, quien.idx);
    }
    return;
  }
  if (est.fase !== 'juego') return;
  if (j.aturdido > 0 || j.vuela > 0 || j.rodar > 0) {
    j.carga = 0;
    j.bloqueo = 0;
    return;
  }
  if (j.agarra >= 0) {
    if (pulsa & (B.ATACAR | B.ACCION)) lanzarPersona(est, j);
    return;
  }
  const moviendo = Math.hypot(e.mx, e.my) > 0.3;
  if (j.abriendo > 0) {
    if (pulsa & (B.ATACAR | B.RODAR) || moviendo) cancelarCofre(est, j);
    else if (--j.abriendo === 0) abrirCofre(est, j);
    return;
  }
  if (j.comiendo > 0) {
    if (pulsa & (B.ATACAR | B.RODAR) || moviendo) j.comiendo = 0;
    else if (--j.comiendo === 0) {
      j.hp = Math.min(VIDA, j.hp + 5);
      gastarConsumible(j);
      ev(est, 'comer', j.x, j.y, j.idx, undefined, 5, 'botiquin');
    }
    return;
  }
  // Rodar lo resuelve `moverCuerpo`, igual que en el cliente.
  if (pulsa & B.RODAR && j.rodarCd === 0) return;
  if (pulsa & B.CAMBIAR) {
    j.activa = 1 - j.activa;
    j.carga = 0;
    j.bloqueo = 0;
  }
  if (pulsa & B.OBJETO) usarConsumible(est, j);
  if (pulsa & B.BOMBA) lanzarBomba(est, j);
  if (pulsa & B.ACCION) {
    accion(est, j);
    if (j.abriendo > 0 || j.agarra >= 0) return;
  }
  const arma: Arma = j.armas[j.activa] ?? 'punos';
  j.bloqueo = arma === 'sarten' && e.b & B.BLOQUEAR ? Math.min(j.bloqueo + 1, 999) : 0;
  if (j.bloqueo > 0) return;
  if (arma === 'punos' || arma === 'sarten') {
    if (pulsa & B.ATACAR && j.cd === 0) golpe(est, j, arma);
    return;
  }
  if (arma === 'lanza') {
    if (e.b & B.ATACAR) j.carga++;
    else if (suelta & B.ATACAR) {
      if (j.carga >= LANZA.cargaLanzar) lanzarLanza(est, j);
      else if (j.cd === 0) golpe(est, j, 'lanza');
      j.carga = 0;
    }
    return;
  }
  if (e.b & B.ATACAR) {
    if (j.flechas > 0 && j.cd === 0) j.carga = Math.min(j.carga + 1, ARCO.cargaMax);
  } else if (suelta & B.ATACAR) {
    if (j.carga > 0 && j.flechas > 0) disparar(est, j);
    j.carga = 0;
  }
}

interface Golpe {
  dano: number;
  empuje: number;
  nx: number;
  ny: number;
  aturde: number;
  causa: Causa;
  arma?: string;
  cuerpo?: boolean;
  clavar?: boolean;
}

function golpe(est: Estado, j: Jugador, arma: 'punos' | 'sarten' | 'lanza'): void {
  const def = ARMAS[arma];
  let empuje = def.empuje;
  j.cd = def.cd;
  if (arma === 'punos') {
    j.combo = est.tick <= j.comboHasta ? j.combo + 1 : 1;
    j.comboHasta = est.tick + COMBO.ventana;
    if (j.combo >= 3) {
      empuje = COMBO.empuje;
      j.combo = 0;
      j.cd = COMBO.cd;
    }
  }
  const fx = Math.cos(j.mira);
  const fy = Math.sin(j.mira);
  ev(est, 'ataque', j.x, j.y, j.idx, undefined, empuje, arma);
  const medio = (def.arco * Math.PI) / 360;
  for (const o of est.jugadores) {
    if (o === j || !o.vivo || o.agarradoPor === j.idx) continue;
    const dx = o.x - j.x;
    const dy = o.y - j.y;
    const d = Math.hypot(dx, dy);
    if (d > def.alcance + RADIO) continue;
    if (d > 0.05 && difAngulo(Math.atan2(dy, dx), j.mira) > medio) continue;
    recibir(est, j, o, {
      dano: def.dano,
      empuje,
      nx: d > 0.05 ? dx / d : fx,
      ny: d > 0.05 ? dy / d : fy,
      aturde: def.aturde,
      causa: 'golpe',
      arma,
      cuerpo: true,
    });
  }
  for (const p of est.proyectiles) {
    if (p.tipo !== 'bomba') continue;
    const dx = p.x - j.x;
    const dy = p.y - j.y;
    const d = Math.hypot(dx, dy);
    if (d > def.alcance + 0.3 || (d > 0.05 && difAngulo(Math.atan2(dy, dx), j.mira) > medio)) continue;
    p.vx = fx * 12;
    p.vy = fy * 12;
    p.dueno = j.idx;
    ev(est, 'patada', p.x, p.y, j.idx);
  }
}

/** Aplica un golpe. Devuelve false si lo ha esquivado o parado. */
function recibir(est: Estado, atk: Jugador | null, o: Jugador, g: Golpe): boolean {
  if (!o.vivo) return false;
  if (o.inmune > 0) {
    ev(est, 'esquiva', o.x, o.y, o.idx);
    return false;
  }
  if (atk && g.cuerpo && o.bloqueo > 0 && o.armas[o.activa] === 'sarten' && difAngulo(o.mira, Math.atan2(atk.y - o.y, atk.x - o.x)) < Math.PI / 3) {
    if (o.bloqueo <= PARADA) {
      atk.aturdido = Math.max(atk.aturdido, seg(0.6));
      empujar(atk, -g.nx, -g.ny, 4);
      ev(est, 'parada', o.x, o.y, o.idx, atk.idx);
    } else {
      empujar(o, g.nx, g.ny, 2);
      ev(est, 'bloqueo', o.x, o.y, o.idx, atk.idx);
    }
    return false;
  }
  o.hp -= g.dano;
  if (atk) {
    o.atacante = atk.idx;
    o.atacanteT = est.tick;
  }
  if (o.abriendo > 0) cancelarCofre(est, o);
  o.comiendo = 0;
  o.carga = 0;
  o.bloqueo = 0;
  if (o.agarra >= 0) soltar(o, est.jugadores[o.agarra]);
  empujar(o, g.nx, g.ny, g.empuje);
  if (g.aturde) o.aturdido = Math.max(o.aturdido, g.aturde);
  if (g.clavar) o.clavar = true;
  ev(est, 'golpe', o.x, o.y, atk?.idx ?? -1, o.idx, g.dano, g.arma ?? g.causa);
  if (o.hp <= 0) morir(est, o, g.causa, atk?.idx ?? -1);
  return true;
}

/** Empujón: cuanto más herido, más lejos sales volando. */
function empujar(o: Jugador, nx: number, ny: number, f: number): void {
  if (o.inmune > 0 || f <= 0) return;
  const k = f * (1 + AJ.empujePorVida * (VIDA - Math.max(o.hp, 0)));
  o.vx = nx * k;
  o.vy = ny * k;
  o.vuela = AJ.vueloDur;
  o.rodar = 0;
}

function trasMover(est: Estado, j: Jugador, impacto: number): void {
  if (impacto >= AJ.calcomania && j.vuela > 0) {
    const clavado = j.clavar;
    j.aturdido = Math.max(j.aturdido, clavado ? AJ.clavado : AJ.pegado);
    ev(est, clavado ? 'clavado' : 'calcomania', j.x, j.y, j.lanzadoPor >= 0 ? j.lanzadoPor : j.atacante, j.idx);
    if (j.lanzadoPor >= 0) {
      j.hp -= 1;
      if (j.hp <= 0) morir(est, j, 'lanzado', j.lanzadoPor);
    }
    j.vuela = 0;
    j.lanzadoPor = -1;
    j.clavar = false;
    j.vx = 0;
    j.vy = 0;
  }
  if (j.muroToque) {
    j.muroToque = false;
    if (j.muroCd === 0 && est.fase === 'juego' && j.vivo) {
      j.muroCd = AJ.muroCd;
      j.hp -= 1;
      ev(est, 'muro', j.x, j.y, undefined, j.idx);
      if (j.hp <= 0) morir(est, j, 'muro', -1);
    }
  }
  if (est.fase === 'plataformas' && j.plataforma >= 0 && !j.mina) {
    const p = est.arena.plataformas[j.plataforma];
    const d = Math.hypot(j.x - p.x, j.y - p.y);
    if (d > AJ.radioPlataforma) {
      j.mina = true;
      j.plataforma = -1;
      j.hp = Math.min(j.hp, 1);
      j.chamuscado = seg(8);
      empujar(j, (j.x - p.x) / d, (j.y - p.y) / d, 12);
      j.aturdido = seg(0.4);
      ev(est, 'mina', p.x, p.y, j.idx);
    }
  }
}

function morir(est: Estado, j: Jugador, causa: Causa, asesino: number): void {
  if (!j.vivo) return;
  j.vivo = false;
  j.hp = 0;
  j.causa = causa;
  j.muerteT = est.tick;
  let credito = asesino >= 0 && asesino !== j.idx ? asesino : -1;
  if (credito < 0 && j.atacante >= 0 && j.atacante !== j.idx && est.tick - j.atacanteT <= AJ.creditoBaja) credito = j.atacante;
  j.asesino = credito;
  if (credito >= 0) est.jugadores[credito].bajas++;
  j.puesto = est.jugadores.filter((o) => o.vivo).length + 1;
  if (j.agarra >= 0) soltar(j, est.jugadores[j.agarra]);
  if (j.agarradoPor >= 0) soltar(est.jugadores[j.agarradoPor], j);
  if (causa !== 'abismo' && causa !== 'cascada') soltarTodo(est, j);
  j.vx = 0;
  j.vy = 0;
  j.carga = 0;
  j.bloqueo = 0;
  j.comiendo = 0;
  if (j.abriendo > 0) cancelarCofre(est, j);
  ev(est, 'muerte', j.x, j.y, credito, j.idx, j.puesto, causa);
}

/** Un tributo abandona: cae en el sitio. */
export function abandonar(est: Estado, idx: number): void {
  const j = est.jugadores[idx];
  if (j?.vivo && est.fase !== 'fin') {
    morir(est, j, 'abandono', -1);
    if (est.modo === 'patio') j.fuera = true;
    comprobarFin(est);
  }
}

function soltarObjeto(est: Estado, tipo: TipoSuelo, x: number, y: number, n: number, vx = 0, vy = 0): void {
  est.suelo.push({ id: est.sigId++, tipo, x, y, vx, vy, n, nace: est.tick });
}

function soltarTodo(est: Estado, j: Jugador): void {
  const cosas: [TipoSuelo, number][] = [];
  for (const a of j.armas) if (a && a !== 'punos') cosas.push([a, 0]);
  if (j.flechas > 0) cosas.push(['flechas', j.flechas]);
  if (j.bombas > 0) cosas.push(['bomba', j.bombas]);
  if (j.consumible && j.nConsumible > 0) cosas.push([j.consumible, j.nConsumible]);
  cosas.forEach(([tipo, n], i) => {
    const ang = (i / Math.max(cosas.length, 1)) * Math.PI * 2 + azar(est);
    soltarObjeto(est, tipo, j.x, j.y, n, Math.cos(ang) * 4, Math.sin(ang) * 4);
  });
  j.armas = [null, null];
  j.flechas = 0;
  j.bombas = 0;
  j.consumible = null;
  j.nConsumible = 0;
}

function soltar(quien: Jugador, victima: Jugador): void {
  if (quien.agarra === victima.idx) quien.agarra = -1;
  if (victima.agarradoPor === quien.idx) victima.agarradoPor = -1;
  victima.escape = 0;
  victima.agarreT = 0;
}

function agarrar(est: Estado, j: Jugador, o: Jugador): void {
  j.agarra = o.idx;
  o.agarradoPor = j.idx;
  o.escape = 0;
  o.agarreT = 0;
  o.carga = 0;
  o.bloqueo = 0;
  o.rodar = 0;
  o.comiendo = 0;
  if (o.abriendo > 0) cancelarCofre(est, o);
  o.atacante = j.idx;
  o.atacanteT = est.tick;
  ev(est, 'agarrar', o.x, o.y, j.idx, o.idx);
}

function llevar(est: Estado, j: Jugador): void {
  const o = est.jugadores[j.agarra];
  if (!o || !o.vivo || o.agarradoPor !== j.idx) {
    j.agarra = -1;
    return;
  }
  o.x = j.x + Math.cos(j.mira) * 0.8;
  o.y = j.y + Math.sin(j.mira) * 0.8;
  o.vx = j.vx;
  o.vy = j.vy;
  resolverSolidos(est.arena, o, RADIO * 0.8);
}

function lanzarPersona(est: Estado, j: Jugador): void {
  const o = est.jugadores[j.agarra];
  soltar(j, o);
  const fx = Math.cos(j.mira);
  const fy = Math.sin(j.mira);
  o.vx = fx * AJ.lanzarVel;
  o.vy = fy * AJ.lanzarVel;
  o.vuela = AJ.lanzarVuelo;
  o.lanzadoPor = j.idx;
  o.aturdido = Math.max(o.aturdido, AJ.lanzarVuelo + seg(0.3));
  o.atacante = j.idx;
  o.atacanteT = est.tick;
  j.cd = seg(0.3);
  ev(est, 'lanzar', j.x, j.y, j.idx, o.idx, 0, 'persona');
}

function separar(est: Estado): void {
  const js = est.jugadores;
  for (let i = 0; i < js.length; i++) {
    const a = js[i];
    if (!a.vivo || a.agarradoPor >= 0 || a.rodar > 0) continue;
    for (let k = i + 1; k < js.length; k++) {
      const b = js[k];
      if (!b.vivo || b.agarradoPor >= 0 || b.rodar > 0 || a.agarra === k || b.agarra === i) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = RADIO * 2;
      if (d >= min) continue;
      const nx = d > 1e-4 ? dx / d : 1;
      const ny = d > 1e-4 ? dy / d : 0;
      const s = (min - d) / 2;
      a.x -= nx * s;
      a.y -= ny * s;
      b.x += nx * s;
      b.y += ny * s;
    }
  }
}

const esArma = (t: TipoSuelo): t is 'sarten' | 'arco' | 'lanza' => t === 'sarten' || t === 'arco' || t === 'lanza';

/** E: agarrar a quien esté aturdido o de espaldas; si no, coger un arma; si no, abrir un cofre. */
function accion(est: Estado, j: Jugador): void {
  let mejor: Jugador | null = null;
  let md = Infinity;
  for (const o of est.jugadores) {
    if (o === j || !o.vivo || o.agarradoPor >= 0 || o.agarra >= 0 || o.inmune > 0) continue;
    const dx = o.x - j.x;
    const dy = o.y - j.y;
    const d = Math.hypot(dx, dy);
    if (d > AJ.agarreAlcance + RADIO || d >= md) continue;
    if (d > 0.05 && difAngulo(Math.atan2(dy, dx), j.mira) > Math.PI * 0.42) continue;
    const deEspaldas = difAngulo(o.mira, Math.atan2(j.y - o.y, j.x - o.x)) > Math.PI * 0.6;
    if (o.aturdido > 0 || o.vuela > 0 || deEspaldas) {
      mejor = o;
      md = d;
    }
  }
  if (mejor) {
    agarrar(est, j, mejor);
    return;
  }
  let s: Suelo | null = null;
  md = AJ.alcanceUsar;
  for (const it of est.suelo) {
    const d = Math.hypot(it.x - j.x, it.y - j.y);
    if (d < md && (esArma(it.tipo) || it.tipo === 'pan' || it.tipo === 'botiquin')) {
      s = it;
      md = d;
    }
  }
  if (s) {
    cogerConE(est, j, s);
    return;
  }
  for (let i = 0; i < est.cofres.length; i++) {
    const c = est.cofres[i];
    if (c.estado === 0 && Math.hypot(c.x - j.x, c.y - j.y) < AJ.alcanceUsar + 0.3) {
      c.estado = 1;
      j.abriendo = AJ.abrir;
      j.cofre = i;
      return;
    }
  }
}

function cogerConE(est: Estado, j: Jugador, s: Suelo): void {
  if (esArma(s.tipo)) {
    const slot = j.armas[j.activa] == null ? j.activa : j.armas[1 - j.activa] == null ? 1 - j.activa : j.activa;
    const vieja = j.armas[slot];
    if (vieja && vieja !== 'punos') soltarObjeto(est, vieja, j.x, j.y, 0, -Math.cos(j.mira) * 2, -Math.sin(j.mira) * 2);
    j.armas[slot] = s.tipo;
    j.activa = slot;
    if (s.tipo === 'arco') j.flechas = Math.min(ARCO.flechasMax, j.flechas + s.n);
  } else {
    const tipo = s.tipo === 'pan' ? 'pan' : 'botiquin';
    if (j.consumible === tipo) j.nConsumible = Math.min(3, j.nConsumible + s.n);
    else {
      if (j.consumible && j.nConsumible > 0) soltarObjeto(est, j.consumible, j.x, j.y, j.nConsumible);
      j.consumible = tipo;
      j.nConsumible = s.n;
    }
  }
  est.suelo = est.suelo.filter((it) => it !== s);
  ev(est, 'coger', s.x, s.y, j.idx, undefined, s.n, s.tipo);
}

function cancelarCofre(est: Estado, j: Jugador): void {
  const c = est.cofres[j.cofre];
  if (c && c.estado === 1) c.estado = 0;
  j.abriendo = 0;
  j.cofre = -1;
}

const BOTIN_NORMAL: [TipoSuelo, number, number][] = [
  ['sarten', 22, 0],
  ['arco', 16, 5],
  ['lanza', 16, 0],
  ['bomba', 14, 1],
  ['pan', 18, 1],
  ['flechas', 8, 3],
  ['botiquin', 6, 1],
];
const BOTIN_BUENO: [TipoSuelo, number, number][] = [
  ['arco', 22, 5],
  ['lanza', 22, 0],
  ['sarten', 14, 0],
  ['bomba', 20, 2],
  ['botiquin', 12, 1],
  ['flechas', 10, 5],
];

function abrirCofre(est: Estado, j: Jugador): void {
  const c = est.cofres[j.cofre];
  j.cofre = -1;
  if (!c) return;
  c.estado = 2;
  c.abiertoT = est.tick;
  const tabla = c.bueno ? BOTIN_BUENO : BOTIN_NORMAL;
  const total = tabla.reduce((s, t) => s + t[1], 0);
  const cuantos = c.bueno ? 3 : 2;
  const base = Math.atan2(j.y - c.y, j.x - c.x);
  for (let i = 0; i < cuantos; i++) {
    let r = azar(est) * total;
    let elegido = tabla[0];
    for (const t of tabla) {
      r -= t[1];
      if (r <= 0) {
        elegido = t;
        break;
      }
    }
    const ang = base + (i - (cuantos - 1) / 2) * 0.7;
    soltarObjeto(est, elegido[0], c.x, c.y, elegido[2], Math.cos(ang) * 4, Math.sin(ang) * 4);
  }
  ev(est, 'cofre', c.x, c.y, j.idx);
}

function gastarConsumible(j: Jugador): void {
  j.nConsumible--;
  if (j.nConsumible <= 0) {
    j.nConsumible = 0;
    j.consumible = null;
  }
}

function usarConsumible(est: Estado, j: Jugador): void {
  if (!j.consumible || j.nConsumible <= 0 || j.hp >= VIDA) return;
  if (j.consumible === 'pan') {
    j.hp = Math.min(VIDA, j.hp + 2);
    gastarConsumible(j);
    ev(est, 'comer', j.x, j.y, j.idx, undefined, 2, 'pan');
  } else j.comiendo = AJ.botiquin;
}

function nuevoProyectil(est: Estado, j: Jugador, tipo: Proyectil['tipo'], v: number, dano: number, empuje: number, vida: number, carga: number): void {
  const fx = Math.cos(j.mira);
  const fy = Math.sin(j.mira);
  est.proyectiles.push({
    id: est.sigId++,
    tipo,
    x: j.x + fx * 0.6,
    y: j.y + fy * 0.6,
    vx: fx * v + (tipo === 'bomba' ? j.vx * 0.3 : 0),
    vy: fy * v + (tipo === 'bomba' ? j.vy * 0.3 : 0),
    dueno: j.idx,
    dano,
    empuje,
    vida,
    carga,
    mecha: tipo === 'bomba' ? BOMBA.mecha : 0,
    tocados: [],
  });
}

function lanzarBomba(est: Estado, j: Jugador): void {
  if (j.bombas <= 0) return;
  j.bombas--;
  nuevoProyectil(est, j, 'bomba', BOMBA.vel, BOMBA.dano, BOMBA.empuje, 0, 0);
  ev(est, 'lanzar', j.x, j.y, j.idx, undefined, 0, 'bomba');
}

function disparar(est: Estado, j: Jugador): void {
  const c = Math.max(0.15, Math.min(1, j.carga / ARCO.cargaMax));
  const v = ARCO.velMin + (ARCO.velMax - ARCO.velMin) * c;
  j.flechas--;
  j.cd = ARCO.cd;
  nuevoProyectil(est, j, 'flecha', v, ARCO.danoMin + Math.round((ARCO.danoMax - ARCO.danoMin) * c), 4 + 8 * c, Math.round((ARCO.alcance / v) * HZ), c);
  ev(est, 'disparo', j.x, j.y, j.idx, undefined, c);
}

function lanzarLanza(est: Estado, j: Jugador): void {
  j.armas[j.activa] = null;
  j.cd = seg(0.4);
  nuevoProyectil(est, j, 'lanza', LANZA.vel, LANZA.dano, LANZA.empuje, Math.round((LANZA.alcance / LANZA.vel) * HZ), 1);
  // Si queda otra arma en el otro hueco, se saca sola (mejor que quedarse con los puños).
  if (j.armas[1 - j.activa]) j.activa = 1 - j.activa;
  ev(est, 'lanzar', j.x, j.y, j.idx, undefined, 0, 'lanza');
}

/** Una flecha o una lanza que se para queda en el suelo para recogerla (salvo en el agua o el abismo). */
function dejarCaer(est: Estado, p: Proyectil): void {
  const a = est.arena;
  if (enLago(a, p.x, p.y) || enAbismo(a, p.x, p.y)) return;
  soltarObjeto(est, p.tipo === 'flecha' ? 'flechas' : 'lanza', p.x, p.y, 1);
}

function moverProyectil(est: Estado, p: Proyectil): boolean {
  const a = est.arena;
  if (p.tipo === 'bomba') {
    p.mecha--;
    p.vx *= 0.93;
    p.vy *= 0.93;
    p.x += p.vx * DT;
    p.y += p.vy * DT;
    resolverSolidos(a, p, 0.25, 0.5);
    const d = Math.hypot(p.x, p.y);
    if (est.fase === 'juego' && d > est.muro - 0.25) {
      p.x *= (est.muro - 0.25) / d;
      p.y *= (est.muro - 0.25) / d;
      p.vx = -p.vx * 0.5;
      p.vy = -p.vy * 0.5;
    }
    if (enLago(a, p.x, p.y) || enAbismo(a, p.x, p.y)) {
      ev(est, 'apagada', p.x, p.y);
      return false;
    }
    if (p.mecha <= 0) {
      explotar(est, p);
      return false;
    }
    return true;
  }
  const pasos = 3;
  for (let s = 0; s < pasos; s++) {
    const sx = (p.vx * DT) / pasos;
    const sy = (p.vy * DT) / pasos;
    p.x += sx;
    p.y += sy;
    if (solidoEn(a, p.x, p.y) || (est.fase === 'juego' && Math.hypot(p.x, p.y) > est.muro)) {
      p.x -= sx;
      p.y -= sy;
      dejarCaer(est, p);
      return false;
    }
    for (const o of est.jugadores) {
      if (!o.vivo || p.tocados.includes(o.idx) || Math.hypot(o.x - p.x, o.y - p.y) > RADIO + 0.15) continue;
      const vel = Math.hypot(p.vx, p.vy) || 1;
      const nx = p.vx / vel;
      const ny = p.vy / vel;
      // La sartén devuelve lo que le llega de frente (bloqueando) o por la espalda (colgada).
      const conSarten = o.armas.includes('sarten');
      const deFrente = o.bloqueo > 0 && o.armas[o.activa] === 'sarten' && difAngulo(o.mira, Math.atan2(-ny, -nx)) < Math.PI / 3;
      const porDetras = o.armas[o.activa] !== 'sarten' && difAngulo(o.mira, Math.atan2(ny, nx)) < Math.PI / 4;
      if (conSarten && (deFrente || porDetras)) {
        p.vx = -p.vx;
        p.vy = -p.vy;
        p.dueno = o.idx;
        p.tocados = [o.idx];
        p.vida = Math.max(p.vida, 12);
        ev(est, 'rebote', o.x, o.y, o.idx);
        break;
      }
      const atk = est.jugadores[p.dueno] ?? null;
      const ok = recibir(est, atk, o, {
        dano: p.dano,
        empuje: p.empuje,
        nx,
        ny,
        aturde: 0,
        causa: p.tipo === 'flecha' ? 'flecha' : 'lanza',
        arma: p.tipo,
        clavar: p.tipo === 'flecha' && p.carga >= 0.95,
      });
      p.tocados.push(o.idx);
      if (!ok) continue;
      if (p.tipo === 'flecha') {
        soltarObjeto(est, 'flechas', o.x, o.y, 1, nx * 2, ny * 2);
        return false;
      }
      if (p.tocados.length >= LANZA.atraviesa) {
        dejarCaer(est, p);
        return false;
      }
    }
  }
  if (--p.vida <= 0) {
    dejarCaer(est, p);
    return false;
  }
  return true;
}

function explotar(est: Estado, p: Proyectil): void {
  ev(est, 'explosion', p.x, p.y, p.dueno);
  const atk = est.jugadores[p.dueno] ?? null;
  for (const o of est.jugadores) {
    if (!o.vivo) continue;
    const dx = o.x - p.x;
    const dy = o.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > BOMBA.radio) continue;
    const k = 1 - d / BOMBA.radio;
    recibir(est, atk, o, {
      dano: Math.max(1, Math.round(BOMBA.dano * k)),
      empuje: 6 + BOMBA.empuje * k,
      nx: d > 0.05 ? dx / d : 1,
      ny: d > 0.05 ? dy / d : 0,
      aturde: seg(0.3),
      causa: 'bomba',
      arma: 'bomba',
    });
  }
  for (const q of est.proyectiles) if (q !== p && q.tipo === 'bomba' && Math.hypot(q.x - p.x, q.y - p.y) < BOMBA.radio) q.mecha = Math.min(q.mecha, 4);
  for (const s of est.suelo) {
    const dx = s.x - p.x;
    const dy = s.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < BOMBA.radio && d > 0.05) {
      s.vx += (dx / d) * 8;
      s.vy += (dy / d) * 8;
    }
  }
}

function moverSuelo(est: Estado): void {
  const a = est.arena;
  const quedan: Suelo[] = [];
  for (const s of est.suelo) {
    s.vx *= 0.85;
    s.vy *= 0.85;
    const [cx, cy] = enLago(a, s.x, s.y) ? corriente(a, s.x, s.y) : [0, 0];
    s.x += (s.vx + cx * 0.8) * DT;
    s.y += (s.vy + cy * 0.8) * DT;
    resolverSolidos(a, s, 0.3, 0.3);
    if (enAbismo(a, s.x, s.y) || enCascada(a, s.x, s.y)) continue;
    const d = Math.hypot(s.x, s.y);
    if (est.fase === 'juego' && d > est.muro - 0.4) {
      s.x *= (est.muro - 0.4) / d;
      s.y *= (est.muro - 0.4) / d;
    }
    if (!recogerSolo(est, s)) quedan.push(s);
  }
  est.suelo = quedan;
}

/** Flechas, bombas y comida se cogen al pasar por encima; las armas, con E. */
function recogerSolo(est: Estado, s: Suelo): boolean {
  if (est.tick - s.nace < 8 || esArma(s.tipo)) return false;
  for (const j of est.jugadores) {
    if (!j.vivo || j.agarradoPor >= 0 || Math.hypot(j.x - s.x, j.y - s.y) > AJ.recoger) continue;
    if (s.tipo === 'flechas') {
      if (j.flechas >= ARCO.flechasMax) continue;
      j.flechas = Math.min(ARCO.flechasMax, j.flechas + s.n);
    } else if (s.tipo === 'bomba') {
      if (j.bombas >= BOMBA.max) continue;
      j.bombas = Math.min(BOMBA.max, j.bombas + s.n);
    } else {
      if ((j.consumible && j.consumible !== s.tipo) || j.nConsumible >= 3) continue;
      j.consumible = s.tipo === 'pan' ? 'pan' : 'botiquin';
      j.nConsumible = Math.min(3, j.nConsumible + s.n);
    }
    ev(est, 'coger', s.x, s.y, j.idx, undefined, s.n, s.tipo);
    return true;
  }
  return false;
}

function peligros(est: Estado): void {
  const a = est.arena;
  for (const j of est.jugadores) {
    if (!j.vivo) continue;
    if (enAbismo(a, j.x, j.y)) morir(est, j, 'abismo', -1);
    else if (enCascada(a, j.x, j.y)) morir(est, j, 'cascada', -1);
  }
}

function comprobarFin(est: Estado): void {
  // El patio y la galería no terminan por bajas (la galería acaba por tiempo).
  if (est.fase !== 'juego' || (est.modo && est.modo !== 'partida')) return;
  const vivos = est.jugadores.filter((j) => j.vivo);
  const n = est.jugadores.length;
  if (n === 1 ? vivos.length > 0 : vivos.length > 1) return;
  est.fase = 'fin';
  est.finTick = est.tick;
  const g = vivos[0];
  est.ganador = g && n > 1 ? g.idx : -1;
  if (g) g.puesto = 1;
  ev(est, 'fin', g?.x ?? 0, g?.y ?? 0, est.ganador);
}
