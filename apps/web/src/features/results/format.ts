/** Formato de la pantalla final y del historial (funciones puras, con prueba). */
import type { TimelineEntryDTO, TimelineKind } from '@ceniza/shared';

/** Reloj de partida: «1:15», «1:02:05». */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** «45 s», «7 min 15 s», «2 h 5 min», «3 d 1 h». */
export function durationText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  if (h >= 24) return h % 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`;
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  if (m) return r ? `${m} min ${r} s` : `${m} min`;
  return `${r} s`;
}

/** Redondeado al minuto: «24 min» (o «45 s» si no llega). */
export function minutesText(ms: number): string {
  return ms < 60_000 ? durationText(ms) : durationText(Math.round(ms / 60_000) * 60_000);
}

export function pct(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)} %` : '—';
}

/** Grupos del filtro de la cronología. */
export type TimelineFilter = 'caidas' | 'social' | 'arena';
export const TIMELINE_FILTERS: { key: TimelineFilter; label: string; kinds: TimelineKind[] }[] = [
  { key: 'caidas', label: 'Caídas', kinds: ['primeraSangre', 'eliminado'] },
  { key: 'social', label: 'Alianzas y traiciones', kinds: ['alianza', 'traicion', 'pacto'] },
  { key: 'arena', label: 'La arena', kinds: ['inicio', 'etapa', 'zona', 'evento', 'fin'] },
];

export function filterTimeline(entries: TimelineEntryDTO[], filter: TimelineFilter | null, actorId: string | null): TimelineEntryDTO[] {
  const kinds = filter ? new Set(TIMELINE_FILTERS.find((f) => f.key === filter)!.kinds) : null;
  return entries.filter((e) => (!kinds || kinds.has(e.kind)) && (!actorId || e.actors.includes(actorId)));
}

export function dateText(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}
