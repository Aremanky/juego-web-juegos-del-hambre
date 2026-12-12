import { Link, useParams } from 'react-router';
import { EPISODE_CAUSE_LABEL, districtById, type EpisodePlayerDTO, type EpisodeSummaryDTO } from '@ceniza/shared';
import { ApiFailure } from '../../lib/api';
import { useEpisodeSummary, useMe } from '../../lib/queries';
import { Empty, Portrait, Spinner } from '../../components/ui';
import { dateText, durationText, minutesText } from './format';
import { Survey } from './Survey';
import { Unlocked } from './Unlocked';

/** Resumen de un episodio (`/partidas/:id`): ganador, clasificación, bajas, cómo cayó cada uno y la encuesta. */
export function EpisodePage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const { data: summary, error, isLoading } = useEpisodeSummary(id);
  if (isLoading) return <Spinner label="Cargando el episodio" />;
  if (!summary) {
    const forbidden = error instanceof ApiFailure && error.status === 403;
    return (
      <main className="page page-narrow">
        <Empty title={forbidden ? 'Este episodio no es tuyo' : 'No existe ese episodio'}>
          <p>{forbidden ? 'Solo quien estuvo en la sala puede ver su resumen.' : 'Puede que el enlace esté mal copiado.'}</p>
          <Link className="btn" to="/historial">
            Ir al historial
          </Link>
        </Empty>
      </main>
    );
  }
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <Link className="back" to="/historial">
            Historial
          </Link>
          <h1>
            {summary.roomName} · episodio {summary.number}
          </h1>
        </div>
      </div>
      <div className="panel">
        <EpisodeView summary={summary} meId={me?.id ?? null} />
      </div>
    </main>
  );
}

export function EpisodeView({ summary, meId }: { summary: EpisodeSummaryDTO; meId: string | null }) {
  const winner = summary.players.find((p) => p.place === 1 && !p.cause) ?? null;
  const mine = summary.players.find((p) => p.userId === meId) ?? null;
  return (
    <section className="ep-view" aria-label="Resumen del episodio">
      <header className="ep-head">
        {winner ? (
          <div className="ep-winner">
            <Portrait portrait={winner.portrait} look={winner.look} color={winner.color} frame={winner.frame} size={104} bot={winner.kind === 'bot'} />
            <h2 className="display">{winner.name}</h2>
            <p className="muted">gana el episodio</p>
          </div>
        ) : (
          <h2 className="ep-nowinner">No queda nadie en pie</h2>
        )}
        <dl className="ep-meta">
          <div>
            <dt>Duración</dt>
            <dd className="num">{durationText(summary.durationMs)}</dd>
          </div>
          <div>
            <dt>Participantes</dt>
            <dd className="num">{summary.players.length}</dd>
          </div>
          <div>
            <dt>Fecha</dt>
            <dd>{dateText(summary.endedAt)}</dd>
          </div>
        </dl>
      </header>

      {meId && <Unlocked keys={summary.achievements[meId] ?? []} title="Logros que conseguiste aquí" />}

      <div className="hist-table-wrap" tabIndex={0} role="region" aria-label="Clasificación">
        <table className="hist-table ep-table">
          <thead>
            <tr>
              <th scope="col" className="num">Puesto</th>
              <th scope="col">Tributo</th>
              <th scope="col" className="num">Bajas</th>
              <th scope="col" className="num">Aguantó</th>
              <th scope="col">Cómo cayó</th>
            </tr>
          </thead>
          <tbody>
            {summary.players.map((p) => (
              <tr key={p.participantId} className={p.userId && p.userId === meId ? 'me' : undefined}>
                <td className={`num${p.place === 1 ? ' hist-place-1' : ''}`}>{p.place}º</td>
                <td>
                  <span className="ep-who">
                    <span className="ep-dot" style={{ background: p.color }} aria-hidden />
                    {p.name}
                    {p.kind === 'bot' && <em className="faint"> bot</em>}
                    <span className="faint small">{districtById(p.district) ? ` · Distrito ${districtById(p.district)!.roman}` : ''}</span>
                  </span>
                </td>
                <td className="num">{p.kills}</td>
                <td className="num">{minutesText(p.survivedMs)}</td>
                <td>{fall(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mine && <Survey episodeId={summary.id} fell={mine.place !== 1} />}
    </section>
  );
}

function fall(p: EpisodePlayerDTO): string {
  if (!p.cause) return p.place === 1 ? 'Gana' : '—';
  return `${EPISODE_CAUSE_LABEL[p.cause]}${p.killerName ? ` (${p.killerName})` : ''}`;
}
