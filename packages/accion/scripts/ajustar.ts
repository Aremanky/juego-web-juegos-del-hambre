/**
 * Banco de ajuste de la prueba de acción: juega miles de episodios solo con bots y mide lo que pide el diseño
 * (primer encuentro, duración de las peleas, encuentros por jugador, golpes hasta caer, causas de las bajas y
 * duración del episodio), y lo compara con los objetivos.
 *
 *   npx tsx packages/accion/scripts/ajustar.ts --partidas 600 --n 4,8,16,24 --hilos 2 \
 *     [--ajustes ajustes.json] [--salida resultado.json]
 *
 * `--ajustes`: JSON con valores que sustituyen a los de config.ts por ruta, por ejemplo
 * {"ARMAS.punos.dano": 1, "MURO.espera": 30}. Los campos en ticks (cd, aturde, rodarCd…) van en ticks (30 por s).
 */
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { entradaBot } from '../src/bots';
import { AJ, ARCO, ARENA, ARMAS, BOMBA, COMBO, HZ, LANZA, MURO, seg } from '../src/config';
import { crearPartida, paso } from '../src/sim';

const RAICES: Record<string, Record<string, unknown>> = { AJ, ARCO, ARENA, ARMAS, BOMBA, COMBO, LANZA, MURO };

function arg(nombre: string, def: string): string {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

export function aplicarAjustes(ajustes: Record<string, number>): void {
  for (const [ruta, valor] of Object.entries(ajustes)) {
    const partes = ruta.split('.');
    let o: Record<string, unknown> | undefined = RAICES[partes[0]];
    for (const p of partes.slice(1, -1)) o = o?.[p] as Record<string, unknown> | undefined;
    const ultima = partes[partes.length - 1];
    if (!o || !(ultima in o)) throw new Error(`Ajuste desconocido: ${ruta}`);
    o[ultima] = valor;
  }
}

/** Datos crudos de un tamaño de sala (se juntan entre procesos). */
interface Crudo {
  partidas: number;
  sinTerminar: number;
  duracion: number[];
  primerGolpe: number[];
  peleas: number[];
  peleasUnGolpe: number;
  peleasKo: number[];
  duelos: number[];
  encuentros: number[];
  huecos: number[];
  golpesHastaCaer: number[];
  causas: Record<string, number>;
  danoArma: Record<string, number>;
  golpesArma: Record<string, number>;
  vivosAlCerrar: number[];
  ticks: number;
}

const vacio = (): Crudo => ({
  partidas: 0, sinTerminar: 0, duracion: [], primerGolpe: [], peleas: [], peleasUnGolpe: 0, peleasKo: [], duelos: [], encuentros: [], huecos: [], golpesHastaCaer: [],
  causas: {}, danoArma: {}, golpesArma: {}, vivosAlCerrar: [], ticks: 0,
});

const PELEA_HUECO = seg(4);
/** Un tributo está «en un encuentro» mientras da o recibe golpes con menos de 6 s de pausa (un empujón que separa
 * unos segundos no parte la pelea en dos; seis segundos sin golpes, sí). */
const ENCUENTRO_HUECO = seg(6);
const DANO = new Set(['golpe', 'flecha', 'lanza', 'bomba']);

/** Un episodio entero con n bots. */
function jugar(n: number, semilla: number, c: Crudo): void {
  const est = crearPartida(semilla, Array.from({ length: n }, (_, i) => ({ id: `b${i}`, nombre: `B${i}`, bot: true })));
  const tope = seg(20 * 60);
  let primer = -1;
  const recibidos = new Array<number>(n).fill(0);
  const abiertas = new Map<number, { ini: number; ult: number; golpes: number; a: number; b: number }>();
  const inicios: number[][] = Array.from({ length: n }, () => []);
  const muerte = new Array<number>(n).fill(-1);
  let cierre = -1;
  const cerrar = (clave: number, koEn: number) => {
    const p = abiertas.get(clave);
    if (!p) return;
    abiertas.delete(clave);
    if (p.golpes >= 2) c.peleas.push((p.ult - p.ini) / HZ);
    else c.peleasUnGolpe++;
  };
  // Encuentros de cada tributo: inicio y último golpe dado o recibido.
  const encuentro = new Array<number>(n).fill(-1e9);
  const rivales: Set<number>[] = Array.from({ length: n }, () => new Set());
  const toques = new Array<number>(n).fill(0);
  const tocar = (i: number, otro: number, t: number) => {
    if (t - encuentro[i] > ENCUENTRO_HUECO) {
      // Se cierra el encuentro anterior (si tuvo más de un golpe): lo que duró, del primer al último golpe.
      if (toques[i] >= 2) c.encuentros.push((encuentro[i] - inicios[i][inicios[i].length - 1]) / HZ);
      inicios[i].push(t);
      rivales[i].clear();
      toques[i] = 0;
    }
    toques[i]++;
    rivales[i].add(otro);
    encuentro[i] = t;
  };
  while (est.fase !== 'fin' && est.tick < tope) {
    paso(est, est.jugadores.map((j) => (j.vivo ? entradaBot(est, j) : undefined)));
    const t = est.tick;
    if (est.fase === 'juego' && cierre < 0 && est.muro <= MURO.fin + 1e-6) {
      cierre = t;
      c.vivosAlCerrar.push(est.jugadores.filter((j) => j.vivo).length);
    }
    for (const e of est.eventos) {
      if (e.k === 'golpe' && e.a !== undefined && e.b !== undefined && e.a >= 0 && e.a !== e.b) {
        if (primer < 0) primer = t;
        recibidos[e.b]++;
        const arma = e.s ?? '?';
        c.danoArma[arma] = (c.danoArma[arma] ?? 0) + (e.v ?? 0);
        c.golpesArma[arma] = (c.golpesArma[arma] ?? 0) + 1;
        const clave = Math.min(e.a, e.b) * 100 + Math.max(e.a, e.b);
        const p = abiertas.get(clave);
        if (p && t - p.ult <= PELEA_HUECO) {
          p.ult = t;
          p.golpes++;
        } else {
          if (p) cerrar(clave, -1);
          abiertas.set(clave, { ini: t, ult: t, golpes: 1, a: e.a, b: e.b });
        }
        tocar(e.a, e.b, t);
        tocar(e.b, e.a, t);
      } else if (e.k === 'muerte' && e.b !== undefined) {
        const causa = e.s ?? '?';
        c.causas[causa] = (c.causas[causa] ?? 0) + 1;
        if (DANO.has(causa)) c.golpesHastaCaer.push(recibidos[e.b]);
        muerte[e.b] = t;
        // Lo que duró el encuentro en el que cayó (si estaba peleando): de su primer golpe dado o recibido a la baja.
        if (causa !== 'muro' && causa !== 'abandono' && t - encuentro[e.b] <= ENCUENTRO_HUECO && inicios[e.b].length) {
          const dur = (t - inicios[e.b][inicios[e.b].length - 1]) / HZ;
          c.peleasKo.push(dur);
          if (toques[e.b] >= 2) c.encuentros.push(dur);
          toques[e.b] = 0;
          // Duelo: en su último encuentro solo se las vio con un rival.
          if (rivales[e.b].size === 1) c.duelos.push(dur);
        }
        for (const [clave, p] of [...abiertas]) if (p.a === e.b || p.b === e.b) cerrar(clave, e.a !== undefined && e.a >= 0 && (p.a === e.a || p.b === e.a) ? t : -1);
      }
    }
    est.eventos = [];
  }
  for (const clave of [...abiertas.keys()]) cerrar(clave, -1);
  c.partidas++;
  c.ticks += est.tick;
  if (est.fase !== 'fin') c.sinTerminar++;
  const g = est.tGong;
  c.duracion.push((est.tick - g) / HZ);
  if (primer >= 0) c.primerGolpe.push((primer - g) / HZ);
  // Hueco entre encuentros de cada tributo mientras sigue vivo (desde el gong).
  for (let i = 0; i < n; i++) {
    for (let k = 1; k < inicios[i].length; k++) c.huecos.push((inicios[i][k] - inicios[i][k - 1]) / HZ);
  }
}

// ------------------------------------------------------------------ estadística e informe

const pct = (xs: number[], p: number): number => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
};
const med = (xs: number[]) => pct(xs, 50);
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Objetivos del diseño para la prueba (episodio corto, como el modo Fiesta sin sus extras). */
export const OBJETIVOS = {
  primerGolpeP90: 40,
  peleaMediana: [3, 6] as const,
  huecoMediana: [20, 40] as const,
  golpesHastaCaer: [4, 9] as const,
  /** Bajas por el escenario (abismo, cascada, mina, lanzado contra algo y el muro de fuerza, como en el diseño). */
  escenarioMin: 0.3,
  muroMax: 0.15,
  duracion: { 4: [120, 240], 8: [180, 300], 12: [210, 330], 16: [240, 360], 24: [300, 420] } as Record<number, readonly [number, number]>,
};

export interface Resumen {
  n: number;
  partidas: number;
  sinTerminar: number;
  duracion: { p10: number; mediana: number; p90: number };
  primerGolpe: { mediana: number; p90: number };
  pelea: { p25: number; mediana: number; p75: number; unGolpe: number; ko: number; duelo: number; duelos: number; encuentro: number; encuentroP75: number };
  hueco: { mediana: number; p75: number };
  golpesHastaCaer: number;
  causas: Record<string, number>;
  escenario: number;
  muro: number;
  vivosAlCerrar: number;
  armas: Record<string, { golpes: number; dano: number }>;
  msPorPartida: number;
}

function resumir(n: number, c: Crudo, ms: number): Resumen {
  const bajas = Object.values(c.causas).reduce((a, b) => a + b, 0) || 1;
  const causas = Object.fromEntries(Object.entries(c.causas).map(([k, v]) => [k, Math.round((v / bajas) * 1000) / 10]));
  const golpes = Object.values(c.golpesArma).reduce((a, b) => a + b, 0) || 1;
  const dano = Object.values(c.danoArma).reduce((a, b) => a + b, 0) || 1;
  return {
    n,
    partidas: c.partidas,
    sinTerminar: c.sinTerminar,
    duracion: { p10: r1(pct(c.duracion, 10)), mediana: r1(med(c.duracion)), p90: r1(pct(c.duracion, 90)) },
    primerGolpe: { mediana: r1(med(c.primerGolpe)), p90: r1(pct(c.primerGolpe, 90)) },
    pelea: {
      p25: r1(pct(c.peleas, 25)), mediana: r1(med(c.peleas)), p75: r1(pct(c.peleas, 75)),
      unGolpe: Math.round((c.peleasUnGolpe / Math.max(1, c.peleasUnGolpe + c.peleas.length)) * 100), ko: r1(med(c.peleasKo)),
      encuentro: r1(med(c.encuentros)), encuentroP75: r1(pct(c.encuentros, 75)),
      duelo: r1(med(c.duelos)), duelos: Math.round((c.duelos.length / Math.max(1, c.peleasKo.length)) * 100),
    },
    hueco: { mediana: r1(med(c.huecos)), p75: r1(pct(c.huecos, 75)) },
    golpesHastaCaer: med(c.golpesHastaCaer),
    causas,
    escenario: Math.round((((c.causas.abismo ?? 0) + (c.causas.cascada ?? 0) + (c.causas.mina ?? 0) + (c.causas.lanzado ?? 0) + (c.causas.muro ?? 0)) / bajas) * 100) / 100,
    muro: Math.round(((c.causas.muro ?? 0) / bajas) * 100) / 100,
    vivosAlCerrar: r1(c.vivosAlCerrar.length ? c.vivosAlCerrar.reduce((a, b) => a + b, 0) / c.vivosAlCerrar.length : 0),
    armas: Object.fromEntries(Object.keys(c.golpesArma).map((k) => [k, { golpes: Math.round((c.golpesArma[k] / golpes) * 100), dano: Math.round(((c.danoArma[k] ?? 0) / dano) * 100) }])),
    msPorPartida: Math.round(ms / Math.max(1, c.partidas)),
  };
}

const dentro = (v: number, [a, b]: readonly [number, number]) => v >= a && v <= b;

export function veredicto(r: Resumen): Record<string, boolean> {
  const d = OBJETIVOS.duracion[r.n];
  return {
    primerGolpe: r.primerGolpe.p90 <= OBJETIVOS.primerGolpeP90,
    pelea: dentro(r.pelea.encuentro, OBJETIVOS.peleaMediana),
    hueco: dentro(r.hueco.mediana, OBJETIVOS.huecoMediana),
    golpes: dentro(r.golpesHastaCaer, OBJETIVOS.golpesHastaCaer),
    escenario: r.escenario >= OBJETIVOS.escenarioMin,
    muro: r.muro <= OBJETIVOS.muroMax,
    duracion: d ? dentro(r.duracion.mediana, d) : true,
    terminan: r.sinTerminar === 0,
  };
}

function informe(rs: Resumen[]): string {
  const ok = (b: boolean) => (b ? '✔' : '✘');
  const filas = rs.map((r) => {
    const v = veredicto(r);
    const causas = Object.entries(r.causas).sort((a, b) => b[1] - a[1]).map(([k, x]) => `${k} ${x}`).join(', ');
    return [
      `n=${r.n} · ${r.partidas} partidas (${r.msPorPartida} ms/partida)${r.sinTerminar ? ` · ${r.sinTerminar} SIN TERMINAR` : ''}`,
      `  duración ${r.duracion.mediana} s (p10 ${r.duracion.p10}, p90 ${r.duracion.p90}) ${ok(v.duracion)} · primer golpe ${r.primerGolpe.mediana} s (p90 ${r.primerGolpe.p90}) ${ok(v.primerGolpe)}`,
      `  pelea ${r.pelea.encuentro} s (p75 ${r.pelea.encuentroP75}) ${ok(v.pelea)} (hasta la baja: duelo ${r.pelea.duelo} s, con varios ${r.pelea.ko} s; intercambios ${r.pelea.mediana} s, p25 ${r.pelea.p25}, p75 ${r.pelea.p75}; de 1 golpe ${r.pelea.unGolpe} %) · encuentro cada ${r.hueco.mediana} s ${ok(v.hueco)}`,
      `  golpes hasta caer ${r.golpesHastaCaer} ${ok(v.golpes)} · escenario ${Math.round(r.escenario * 100)} % ${ok(v.escenario)} · muro ${Math.round(r.muro * 100)} % ${ok(v.muro)} · vivos al cerrarse ${r.vivosAlCerrar}`,
      `  bajas: ${causas}`,
      `  golpes por arma (% golpes / % daño): ${Object.entries(r.armas).map(([k, a]) => `${k} ${a.golpes}/${a.dano}`).join(', ')}`,
    ].join('\n');
  });
  return filas.join('\n');
}

// ------------------------------------------------------------------ procesos

async function principal(): Promise<void> {
  const partidas = arg('partidas', '200');
  const ns = partidas.includes(':') ? partidas.split(',').map((x) => Number(x.split(':')[0])) : arg('n', '4,8,16,24').split(',').map(Number);
  const hilos = Number(arg('hilos', '2'));
  const ajustesRuta = arg('ajustes', '');
  const semilla0 = Number(arg('semilla', '1000'));
  const t0 = Date.now();
  const trozos = await Promise.all(
    Array.from({ length: hilos }, (_, k) =>
      new Promise<Record<number, Crudo>>((resolver, fallar) => {
        const hijo = fork(fileURLToPath(import.meta.url), ['--hijo', String(k), '--hilos', String(hilos), '--partidas', partidas, '--n', ns.join(','), '--semilla', String(semilla0), ...(ajustesRuta ? ['--ajustes', ajustesRuta] : [])], { execArgv: process.execArgv });
        hijo.on('message', (m) => resolver(m as Record<number, Crudo>));
        hijo.on('error', fallar);
        hijo.on('exit', (code) => code && fallar(new Error(`hijo ${k} salió con ${code}`)));
      }),
    ),
  );
  const ms = Date.now() - t0;
  const rs = ns.map((n) => {
    const c = vacio();
    for (const t of trozos) {
      const x = t[n];
      c.partidas += x.partidas;
      c.sinTerminar += x.sinTerminar;
      c.ticks += x.ticks;
      c.peleasUnGolpe += x.peleasUnGolpe;
      for (const k of ['duracion', 'primerGolpe', 'peleas', 'peleasKo', 'duelos', 'encuentros', 'huecos', 'golpesHastaCaer', 'vivosAlCerrar'] as const) c[k].push(...x[k]);
      for (const k of ['causas', 'danoArma', 'golpesArma'] as const) for (const [a, v] of Object.entries(x[k])) c[k][a] = (c[k][a] ?? 0) + v;
    }
    return resumir(n, c, (ms * hilos) / ns.length);
  });
  console.log(informe(rs));
  console.log(`\n${rs.reduce((a, r) => a + r.partidas, 0)} partidas en ${(ms / 1000).toFixed(1)} s con ${hilos} procesos`);
  const salida = arg('salida', '');
  if (salida) writeFileSync(salida, JSON.stringify({ ajustes: ajustesRuta ? JSON.parse(readFileSync(ajustesRuta, 'utf8')) : {}, resultados: rs.map((r) => ({ ...r, veredicto: veredicto(r) })) }, null, 1));
}

function hijo(): void {
  const k = Number(arg('hijo', '0'));
  const hilos = Number(arg('hilos', '1'));
  const partidas = arg('partidas', '200');
  const cuantas = (n: number) => (partidas.includes(':') ? Number(partidas.split(',').find((x) => Number(x.split(':')[0]) === n)?.split(':')[1] ?? 0) : Number(partidas));
  const ns = arg('n', '8').split(',').map(Number);
  const semilla0 = Number(arg('semilla', '1000'));
  const ajustesRuta = arg('ajustes', '');
  if (ajustesRuta) aplicarAjustes(JSON.parse(readFileSync(ajustesRuta, 'utf8')));
  const out: Record<number, Crudo> = {};
  for (const n of ns) {
    const c = vacio();
    for (let i = k; i < cuantas(n); i += hilos) jugar(n, semilla0 + n * 100_000 + i, c);
    out[n] = c;
  }
  process.send!(out);
}

if (process.argv.includes('--hijo')) hijo();
else await principal();
