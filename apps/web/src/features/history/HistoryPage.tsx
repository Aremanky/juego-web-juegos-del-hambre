import { useState } from 'react';
import { Link } from 'react-router';
import { ACHIEVEMENTS, ACHIEVEMENT_KEYS, EPISODE_CAUSE_LABEL, type HistoryDTO, type HistoryEpisodeDTO } from '@ceniza/shared';
import { api, errorMessage } from '../../lib/api';
import { useHistory } from '../../lib/queries';
import { toast } from '../../stores/toast';
import { Empty, Spinner } from '../../components/ui';
import { dateText, durationText, minutesText, pct } from './format';

/** Historial del usuario en el juego de acción: totales, récords, logros, rivales y episodios jugados. */
export function HistoryPage() {
  const { data, isLoading, error } = useHistory();
  const [extra, setExtra] = useState<HistoryEpisodeDTO[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  if (isLoading) return <Spinner label="Cargando tu historial" />;
  if (!data)
    return (
      <main className="page page-narrow">
        <Empty title="No se ha podido cargar el historial">
          <p>{errorMessage(error)}</p>
        </Empty>
      </main>
    );
  const t = data.totals;
  const list = [...data.episodes, ...extra];
  const loadMore = async () => {
    setLoading(true);
    try {
      const page = await api.get<HistoryDTO>(`/api/history?offset=${list.length}`);
      setExtra((m) => [...m, ...page.episodes]);
      setMore(page.more);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };
  const owned = new Map(data.achievements.map((a) => [a.key, a]));

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Historial</h1>
          <p className="muted" style={{ margin: 0 }}>
            Tus episodios, tus récords, tus logros y a quién has tirado (y quién a ti).
          </p>
        </div>
      </div>

      {t.episodes === 0 ? (
        <Empty title="Aún no has jugado ningún episodio">
          <p>Cuando termines el primero, aquí verás cómo te fue y tus estadísticas.</p>
          <Link className="btn btn-primary" to="/salas/nueva">
            Crear una sala
          </Link>
        </Empty>
      ) : (
        <dl className="hist-tiles">
          <Tile label="Episodios" value={t.episodes} />
          <Tile label="Victorias" value={t.wins} sub={pct(t.wins, t.episodes)} />
          <Tile label="Entre los tres primeros" value={t.top3} sub={pct(t.top3, t.episodes)} />
          <Tile label="Bajas" value={t.kills} />
          <Tile label="Al abismo o a la cascada" value={t.abyssKills} />
          <Tile label="Mejor racha" value={t.bestStreak} sub={t.bestStreak === 1 ? 'victoria' : 'victorias seguidas'} />
          <Tile label="Tiempo medio en la arena" value={minutesText(t.avgSurvivedMs)} />
        </dl>
      )}

      {t.episodes > 0 && (
        <section className="hist-section" aria-labelledby="h-records">
          <h2 id="h-records">Récords</h2>
          <ul className="hist-records">
            <Record label="Más bajas en un episodio" r={data.records.kills} fmt={String} />
            <Record label="Más tiempo en la arena" r={data.records.survivedMs} fmt={durationText} />
          </ul>
        </section>
      )}

      <section className="hist-section" aria-labelledby="h-ach">
        <h2 id="h-ach">
          Logros <span className="muted small num">{owned.size} de {ACHIEVEMENT_KEYS.length}</span>
        </h2>
        <ul className="ach-grid">
          {ACHIEVEMENT_KEYS.map((k) => {
            const a = ACHIEVEMENTS[k];
            const got = owned.get(k);
            return (
              <li key={k} className={`ach${got ? ' owned' : ''}`}>
                <span className="ach-mark" aria-hidden>
                  <Medal />
                </span>
                <strong>{a.name}</strong>
                <p>{a.desc}</p>
                <p className="ach-piece">
                  {got ? `Conseguido el ${dateText(got.at)}. ` : 'Sin conseguir. '}
                  Desbloquea: {a.piece.label.toLowerCase()}.
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      {data.rivals.length > 0 && (
        <section className="hist-section" aria-labelledby="h-rivals">
          <h2 id="h-rivals">Rivales</h2>
          <div className="hist-table-wrap" tabIndex={0} role="region" aria-labelledby="h-rivals">
            <table className="hist-table">
              <thead>
                <tr>
                  <th scope="col">Con quién</th>
                  <th scope="col" className="num">Episodios juntos</th>
                  <th scope="col" className="num">Le tiraste</th>
                  <th scope="col" className="num">Te tiró</th>
                </tr>
              </thead>
              <tbody>
                {data.rivals.map((r) => (
                  <tr key={r.userId ?? 'bots'}>
                    <td>{r.name}</td>
                    <td className="num">{r.episodes}</td>
                    <td className="num">{r.youKilled}</td>
                    <td className={`num${r.killedYou ? ' hist-bad' : ''}`}>{r.killedYou}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {list.length > 0 && (
        <section className="hist-section" aria-labelledby="h-episodes">
          <h2 id="h-episodes">Episodios</h2>
          <div className="hist-table-wrap" tabIndex={0} role="region" aria-labelledby="h-episodes">
            <table className="hist-table">
              <thead>
                <tr>
                  <th scope="col">Sala</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">Tributo</th>
                  <th scope="col" className="num">Puesto</th>
                  <th scope="col" className="num">Bajas</th>
                  <th scope="col" className="num">Aguantaste</th>
                  <th scope="col">Final</th>
                </tr>
              </thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.episodeId}>
                    <td>
                      <Link to={`/partidas/${m.episodeId}`}>
                        {m.roomName} <span className="faint">· {m.number}</span>
                      </Link>
                    </td>
                    <td>{dateText(m.endedAt)}</td>
                    <td>{m.characterName}</td>
                    <td className={`num${m.place === 1 ? ' hist-place-1' : ''}`}>
                      {m.place} <span className="faint">de {m.of}</span>
                    </td>
                    <td className="num">{m.kills}</td>
                    <td className="num">{minutesText(m.survivedMs)}</td>
                    <td>{finalText(m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(more ?? data.more) && (
            <button className="btn" onClick={() => void loadMore()} disabled={loading}>
              {loading ? 'Cargando…' : 'Ver más episodios'}
            </button>
          )}
        </section>
      )}
    </main>
  );
}

function finalText(m: HistoryEpisodeDTO): string {
  if (!m.cause) return m.place === 1 ? 'Ganas' : m.winnerName ? `Gana ${m.winnerName}` : '—';
  const how = `${EPISODE_CAUSE_LABEL[m.cause]}${m.killerName ? ` (${m.killerName})` : ''}`;
  return m.winnerName ? `${how} · gana ${m.winnerName}` : how;
}

function Tile({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="hist-tile">
      <dt>{label}</dt>
      <dd className="num">
        {value} {sub && <small>{sub}</small>}
      </dd>
    </div>
  );
}

function Record({ label, r, fmt }: { label: string; r: HistoryDTO['records']['kills']; fmt: (n: number) => string }) {
  if (!r)
    return (
      <li>
        <div>
          <span className="small muted">{label}</span>
          <strong>—</strong>
        </div>
      </li>
    );
  return (
    <li>
      <Link to={`/partidas/${r.episodeId}`}>
        <span className="small muted">{label}</span>
        <strong className="num">{fmt(r.value)}</strong>
        <span className="small faint">{dateText(r.at)}</span>
      </Link>
    </li>
  );
}

/** Medalla con su cinta, en la línea de los glifos del juego. */
function Medal() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="square">
      <path d="M8 2.8 10.6 9M16 2.8 13.4 9" />
      <circle cx="12" cy="14.6" r="5.6" />
      <path d="M12 11.6 12.9 13.6 15 13.8 13.4 15.2 13.9 17.3 12 16.2 10.1 17.3 10.6 15.2 9 13.8 11.1 13.6Z" />
    </svg>
  );
}
