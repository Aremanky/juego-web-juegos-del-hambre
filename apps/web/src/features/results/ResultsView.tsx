import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ACHIEVEMENTS, CAUSE_LABEL, OBJECTIVE_INFO, districtById, isAchievementKey, type FrameKey, type MatchSummaryDTO, type ResultParticipantDTO } from '@ceniza/shared';
import { Portrait } from '../../components/ui';
import { MapPin } from 'lucide-react';
import { TIMELINE_FILTERS, clockText, dateText, durationText, filterTimeline, pct, type TimelineFilter } from './format';
import { TimelineMap } from './TimelineMap';
import { Survey } from './Survey';
import { entryKey, isLocated, placeOf, summaryMap } from './mapMarks';

type Tab = 'clasificacion' | 'cronologia';

/**
 * Pantalla final de una partida (GDD §14): ganador, logros nuevos, momentos destacados, clasificación con
 * estadísticas y cronología. La usan el final de la partida y la página de la partida del historial.
 */
export function ResultsView({ summary, me, actions }: { summary: MatchSummaryDTO; me: string | null; actions?: ReactNode }) {
  const [tab, setTab] = useState<Tab>('clasificacion');
  const [selected, setSelected] = useState<string | null>(null);
  const byId = useMemo(() => new Map(summary.participants.map((p) => [p.id, p])), [summary]);
  const winners = summary.participants.filter((p) => p.place === 1);
  const mine = (me && summary.achievements?.[me]?.filter(isAchievementKey)) || [];
  const meP = me ? byId.get(me) : undefined;

  const pick = (id: string | null) => {
    setSelected(id);
    if (id) setTab('clasificacion');
  };

  return (
    <section className="results-view" aria-label="Resultados de la partida">
      <header className="rv-head">
        {winners.length ? (
          <div className="rv-winner">
            <div className="winner-portraits">
              {winners.map((p) => (
                <Portrait key={p.id} portrait={p.victoryPhoto ?? p.portrait} look={p.victoryPhoto ? null : p.look} color={p.color} frame={p.frame as FrameKey} size={winners.length > 1 ? 88 : 112} />
              ))}
            </div>
            <h2 className="display winner-name">{winners.map((p) => p.name).join(' y ')}</h2>
            <p className="muted">{winners.length > 1 ? `ganan juntos los Juegos de la Ceniza (Distrito ${districtById(winners[0].district)?.roman ?? ''})` : 'gana los Juegos de la Ceniza'}</p>
          </div>
        ) : (
          <h2 className="rv-nowinner">La partida termina sin ganador</h2>
        )}
        <dl className="rv-meta">
          <div>
            <dt>Duración</dt>
            <dd className="num">{durationText(summary.durationMs)}</dd>
          </div>
          <div>
            <dt>Participantes</dt>
            <dd className="num">{summary.participants.length}</dd>
          </div>
          {summary.roomName && (
            <div>
              <dt>Sala</dt>
              <dd>{summary.roomName}</dd>
            </div>
          )}
          {summary.endedAt && (
            <div>
              <dt>Fecha</dt>
              <dd>{dateText(summary.endedAt)}</dd>
            </div>
          )}
        </dl>
      </header>

      {mine.length > 0 && (
        <div className="rv-unlocked" role="status">
          <h3>Logros nuevos</h3>
          <ul>
            {mine.map((k) => (
              <li key={k}>
                <strong>{ACHIEVEMENTS[k].name}</strong>
                <span className="small muted">Desbloquea: {ACHIEVEMENTS[k].piece.label.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary.highlights.length > 0 && (
        <ul className="rv-highlights" aria-label="Momentos destacados">
          {summary.highlights.map((h) => (
            <li key={h.key}>
              <button type="button" className={`rv-moment m-${h.key}`} onClick={() => pick(h.actors[0] ?? null)}>
                <span className="rv-moment-title">{h.title}</span>
                <span className="rv-moment-text">{h.text}</span>
                {h.t != null && <span className="rv-moment-time num">{clockText(h.t)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {summary.predictions && summary.predictions.length > 0 && <PredictionsResult summary={summary} byId={byId} me={me} />}

      {meP?.kind === 'human' && <Survey matchId={summary.matchId} fell={meP.place !== 1} />}

      <div className="tabs rv-tabs" role="tablist" aria-label="Detalle de la partida">
        <button role="tab" aria-selected={tab === 'clasificacion'} onClick={() => setTab('clasificacion')}>
          Clasificación
        </button>
        <button role="tab" aria-selected={tab === 'cronologia'} onClick={() => setTab('cronologia')}>
          Cronología
        </button>
      </div>

      {tab === 'clasificacion' ? (
        <Ranking summary={summary} me={me} selected={selected} onSelect={setSelected} />
      ) : (
        <Timeline summary={summary} byId={byId} onPick={pick} />
      )}

      {actions && <div className="row-actions rv-actions">{actions}</div>}
    </section>
  );
}

function Ranking({ summary, me, selected, onSelect }: { summary: MatchSummaryDTO; me: string | null; selected: string | null; onSelect: (id: string | null) => void }) {
  const rows = useRef(new Map<string, HTMLTableRowElement>());
  useEffect(() => {
    if (selected) rows.current.get(selected)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);
  const name = (id: string | null) => (id ? (summary.participants.find((p) => p.id === id)?.name ?? '—') : null);
  return (
    <div className="rv-table-wrap" tabIndex={0} role="region" aria-label="Clasificación con estadísticas">
      <table className="rv-table">
        <thead>
          <tr>
            <th scope="col">Puesto</th>
            <th scope="col" className="rv-who">Participante</th>
            <th scope="col">Tiempo</th>
            <th scope="col">Bajas</th>
            <th scope="col" title="Daño hecho y recibido">Daño</th>
            <th scope="col">Combates</th>
            <th scope="col" title="Objetos encontrados y fabricados">Objetos</th>
            <th scope="col" title="Alianzas y traiciones">Alianzas</th>
            <th scope="col">Favor</th>
            <th scope="col" title="Casillas recorridas">Distancia</th>
            <th scope="col">Regiones</th>
            <th scope="col">Objetivo</th>
            <th scope="col">Final</th>
          </tr>
        </thead>
        <tbody>
          {summary.participants.map((p) => (
            <tr
              key={p.id}
              ref={(el) => {
                if (el) rows.current.set(p.id, el);
              }}
              className={`${p.id === me ? 'me ' : ''}${p.id === selected ? 'selected' : ''}`}
              onClick={() => onSelect(p.id === selected ? null : p.id)}
            >
              <td className="num rank">{p.place ?? '—'}</td>
              <th scope="row" className="rv-who">
                <Portrait portrait={p.portrait} look={p.look} color={p.color} frame={p.frame as FrameKey} size={32} bot={p.kind === 'bot'} grayscale={p.place !== 1} />
                <span>
                  {p.name}
                  {p.id === me && <span className="small faint"> (tú)</span>}
                </span>
              </th>
              <td className="num">{clockText(p.survivedMs)}</td>
              <td className="num">{p.stats.kills}</td>
              <td className="num">
                {p.stats.dealt} <span className="faint">/ {p.stats.taken}</span>
              </td>
              <td className="num">{p.stats.fights}</td>
              <td className="num">
                {p.stats.found} <span className="faint">/ {p.stats.crafted}</span>
              </td>
              <td className="num">
                {p.stats.alliances}
                {p.stats.betrayals > 0 && <span className="rv-betray"> · {p.stats.betrayals} trai.</span>}
              </td>
              <td className="num">{p.stats.favor}</td>
              <td className="num">{p.stats.distance}</td>
              <td className="num">{pct(p.stats.regions, summary.regions)}</td>
              <td>{objectiveCell(p)}</td>
              <td className="small">{p.place === 1 ? 'Gana' : p.cause ? `${CAUSE_LABEL[p.cause]}${p.killerId && name(p.killerId) ? `: ${name(p.killerId)}` : ''}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function objectiveCell(p: ResultParticipantDTO): ReactNode {
  if (!p.objective) return <span className="faint">—</span>;
  const text = OBJECTIVE_INFO[p.objective.key]?.text ?? '';
  return <span title={text} className={p.objective.done ? 'rv-done' : 'faint'}>{p.objective.done ? 'Cumplido' : 'No'}</span>;
}

function Timeline({ summary, byId, onPick }: { summary: MatchSummaryDTO; byId: Map<string, ResultParticipantDTO>; onPick: (id: string) => void }) {
  const [filter, setFilter] = useState<TimelineFilter | null>(null);
  const [who, setWho] = useState<string>('');
  const [sel, setSel] = useState<string | null>(null);
  const map = useMemo(() => summaryMap(summary), [summary]);
  const keyed = useMemo(() => summary.timeline.map((e, i) => ({ e, key: entryKey(e, i) })), [summary]);
  const shown = new Set(filterTimeline(summary.timeline, filter, who || null));
  const items = keyed.filter((x) => shown.has(x.e));
  const choose = (key: string, scroll: boolean) => {
    setSel(key);
    if (!scroll) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(`tl-${key}`)?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  };
  return (
    <div className={`rv-timeline-wrap${map ? ' with-map' : ''}`}>
      <div className="rv-filters">
        <div className="seg" role="group" aria-label="Qué enseñar">
          <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)}>
            Todo
          </button>
          {TIMELINE_FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="rv-who-filter">
          <span className="small muted">Participante</span>
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Todos</option>
            {summary.participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {map && <TimelineMap seed={summary.seed} map={map} items={items} selected={sel} who={who || null} onSelect={(key) => choose(key, true)} />}
      {items.length ? (
        <ol className="rv-timeline">
          {items.map(({ e, key }) => (
            <li key={key} id={`tl-${key}`} className={`k-${e.kind}${sel === key ? ' sel' : ''}`}>
              <span className="rv-time num">{clockText(e.t)}</span>
              <span className="rv-dot" aria-hidden />
              <span className="rv-text">
                <span className="rv-line">
                  <span>
                    {e.text}
                    {map && isLocated(e) && <span className="faint small"> · {placeOf(map, e) ?? 'en la arena'}</span>}
                  </span>
                  {map && isLocated(e) && (
                    <button type="button" className="rv-where" aria-pressed={sel === key} onClick={() => choose(key, false)} title="Ver dónde pasó" aria-label={`Ver en el mapa dónde pasó: ${e.text}`}>
                      <MapPin size={16} aria-hidden />
                    </button>
                  )}
                </span>
                {e.actors.length > 0 && (
                  <span className="rv-actors">
                    {e.actors.map((id) =>
                      byId.has(id) ? (
                        <button key={id} type="button" className="rv-actor" onClick={() => onPick(id)} title="Ver en la clasificación">
                          {byId.get(id)!.name}
                        </button>
                      ) : null,
                    )}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">No hay nada de eso en esta partida.</p>
      )}
    </div>
  );
}

/** Pronósticos de la grada (0.9.3): quién acertó más y quién vio venir al ganador. */
function PredictionsResult({ summary, byId, me }: { summary: MatchSummaryDTO; byId: Map<string, ResultParticipantDTO>; me: string | null }) {
  const myUser = (me && byId.get(me)?.userId) || null;
  const rows = [...(summary.predictions ?? [])].sort((a, b) => Number(b.winnerHit) - Number(a.winnerHit) || b.hits - a.hits || a.tries - b.tries);
  return (
    <div className="rv-predictions">
      <h3>Pronósticos de la grada</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.userId} className={r.userId === myUser ? 'me' : undefined}>
            <strong>{r.name}</strong>
            {r.userId === myUser && <span className="small faint"> (tú)</span>}
            <span className="small muted">
              {' '}
              · {r.hits} de {r.tries} aciertos
              {r.winner && ` · dijo que ganaría ${byId.get(r.winner)?.name ?? 'alguien'}${r.winnerHit ? ' y acertó' : ''}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
