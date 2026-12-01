import { useEffect, useRef } from 'react';
import type { GameMap } from '@ceniza/engine';
import type { TimelineEntryDTO } from '@ceniza/shared';
import { TerrainArt } from '../match/art/terrain';
import { PIN, artMapOf, isLocated, placeOf, trailOf, type LocatedEntry } from './mapMarks';

export interface KeyedEntry {
  e: TimelineEntryDTO;
  key: string;
}

/**
 * Mapa de la partida con dónde pasó cada cosa de la cronología (GDD §14). El terreno se vuelve a dibujar con la
 * semilla; encima van las marcas de lo que enseña la lista ahora (con sus filtros). Tocar una marca la elige en la
 * lista; elegir una entrada de la lista la resalta aquí. La lista es la forma accesible: las marcas son un atajo.
 */
export function TimelineMap({ seed, map, items, selected, who, onSelect }: { seed: string; map: GameMap; items: KeyedEntry[]; selected: string | null; who: string | null; onSelect: (key: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const img = new TerrainArt(artMapOf(seed, map)).renderOverview('carta');
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')?.drawImage(img, 0, 0);
  }, [seed, map]);

  const pins = items.filter((x): x is { e: LocatedEntry; key: string } => isLocated(x.e));
  const sel = pins.find((p) => p.key === selected) ?? null;
  const trail = who ? trailOf(items.map((x) => x.e), who) : [];
  const size = map.size;
  const pr = Math.max(0.9, size / 70);
  const place = sel ? placeOf(map, sel.e) : null;

  return (
    <figure className="rv-map">
      <div className="rv-map-box">
        <canvas ref={canvas} className="rv-map-art" aria-hidden />
        <svg className="rv-map-pins" viewBox={`0 0 ${size} ${size}`} aria-hidden>
          {trail.length > 1 && <polyline className="rv-trail" points={trail.map((p) => `${p.x + 0.5},${p.y + 0.5}`).join(' ')} />}
          {sel?.e.r !== undefined && <circle className="rv-ring" cx={sel.e.x + 0.5} cy={sel.e.y + 0.5} r={sel.e.r} stroke={PIN[sel.e.kind].color} />}
          {pins.map(({ e, key }) => {
            const on = key === selected;
            const look = PIN[e.kind];
            const cx = e.x + 0.5;
            const cy = e.y + 0.5;
            const r = on ? pr * 1.6 : pr;
            return (
              <g key={key} className={`rv-pin${on ? ' on' : ''}`} onClick={() => onSelect(key)}>
                <title>{e.text}</title>
                <circle className="rv-hit" cx={cx} cy={cy} r={pr * 2.6} />
                {on && <circle className="rv-pulse" cx={cx} cy={cy} r={r * 2.2} stroke={look.color} />}
                {look.ring ? (
                  <rect x={cx - r * 0.8} y={cy - r * 0.8} width={r * 1.6} height={r * 1.6} transform={`rotate(45 ${cx} ${cy})`} fill={look.color} />
                ) : (
                  <circle cx={cx} cy={cy} r={r} fill={look.color} />
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="small" aria-live="polite">
        {sel ? (
          <>
            <strong>{place ?? 'En la arena'}</strong> · {sel.e.text}
          </>
        ) : pins.length ? (
          <span className="muted">Elige una entrada o toca una marca para ver dónde pasó.</span>
        ) : (
          <span className="muted">Nada de lo que se ve en la lista tiene sitio en el mapa.</span>
        )}
      </figcaption>
    </figure>
  );
}
