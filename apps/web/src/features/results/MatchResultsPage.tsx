import { Link, useParams } from 'react-router';
import { ApiFailure } from '../../lib/api';
import { useMatchSummary, useMe } from '../../lib/queries';
import { Empty, Spinner } from '../../components/ui';
import { ResultsView } from './ResultsView';

/** Resultados de una partida del historial (`/partidas/:id`). */
export function MatchResultsPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const { data: summary, error, isLoading } = useMatchSummary(id);
  if (isLoading) return <Spinner label="Cargando los resultados" />;
  if (!summary) {
    const forbidden = error instanceof ApiFailure && error.status === 403;
    return (
      <main className="page page-narrow">
        <Empty title={forbidden ? 'Esta partida no es tuya' : 'No hay resultados'}>
          <p>{forbidden ? 'Solo quien estuvo en la sala puede ver sus resultados.' : 'La partida no existe o aún no ha terminado.'}</p>
          <Link className="btn" to="/historial">
            Ir al historial
          </Link>
        </Empty>
      </main>
    );
  }
  const mine = summary.participants.find((p) => p.userId === me?.id)?.id ?? null;
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <Link className="back" to="/historial">
            Historial
          </Link>
          <h1>{summary.roomName || 'Partida'}</h1>
        </div>
      </div>
      <div className="panel">
        <ResultsView summary={summary} me={mine} />
      </div>
    </main>
  );
}
