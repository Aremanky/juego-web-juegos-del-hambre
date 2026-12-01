import { generateMap, regionAt, type GameMap } from '@ceniza/engine';
import type { MatchSummaryDTO, TimelineEntryDTO, TimelineKind } from '@ceniza/shared';
import type { ArtMap } from '../match/art/terrain';

/** Entrada de la cronología con sitio en el mapa. */
export type LocatedEntry = TimelineEntryDTO & { x: number; y: number };

export const isLocated = (e: TimelineEntryDTO): e is LocatedEntry => e.x !== undefined && e.y !== undefined;

/**
 * El mapa de la partida, vuelto a generar con su semilla: el resumen no lo guarda entero. Las partidas
 * de antes de la 0.9.1 no guardan el tamaño, así que no tienen mapa.
 */
export function summaryMap(s: Pick<MatchSummaryDTO, 'seed' | 'mapSize'>): GameMap | null {
  return s.mapSize ? generateMap(s.seed, s.mapSize) : null;
}

/** Lo que necesita el dibujo del mapa ilustrado (`TerrainArt`), como lo manda el servidor en la partida. */
export function artMapOf(seed: string, m: GameMap): ArtMap {
  const flat = (paths: { x: number; y: number }[][]) => paths.map((p) => p.flatMap((c) => [c.x, c.y]));
  return {
    seed,
    size: m.size,
    tiles: m.tiles,
    heights: m.heights,
    pois: m.pois.map((p) => ({ id: p.id, name: p.name, kind: p.kind, x: p.x, y: p.y })),
    center: { ...m.center },
    rivers: flat(m.rivers),
    roads: flat(m.roads),
  };
}

/** Región donde pasó (al terminar ya se conocen todos los nombres). */
export function placeOf(m: GameMap, e: LocatedEntry): string | null {
  return m.pois[regionAt(m, e.x, e.y)]?.name || null;
}

/** Color y forma de cada clase de entrada en el mapa: los mismos que el rombo de la lista. */
export const PIN: Record<TimelineKind, { color: string; ring?: boolean }> = {
  inicio: { color: '#c9a24b' },
  etapa: { color: '#f26a2e' },
  zona: { color: '#f26a2e', ring: true },
  evento: { color: '#f26a2e', ring: true },
  primeraSangre: { color: '#c2263a' },
  eliminado: { color: '#b3aa9c' },
  alianza: { color: '#5fe3d0' },
  traicion: { color: '#c2263a' },
  pacto: { color: '#5fe3d0' },
  fin: { color: '#c9a24b' },
};

/** Clave estable de una entrada en la lista (no cambia al filtrar). */
export const entryKey = (e: TimelineEntryDTO, i: number) => `${e.t}-${e.kind}-${i}`;

/**
 * Recorrido de un participante: los sitios de sus entradas, en orden y sin repetir el mismo sitio seguido.
 * Se dibuja cuando la cronología se filtra por él.
 */
export function trailOf(entries: TimelineEntryDTO[], actorId: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const e of entries) {
    if (!isLocated(e) || !e.actors.includes(actorId) || e.kind === 'zona' || e.kind === 'etapa') continue;
    const last = out[out.length - 1];
    if (last && Math.hypot(last.x - e.x, last.y - e.y) < 0.5) continue;
    out.push({ x: e.x, y: e.y });
  }
  return out;
}
