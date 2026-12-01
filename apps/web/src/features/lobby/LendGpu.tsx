import { Switch } from '../../components/ui';
import { useLend, useLendGpu } from '../../gpu/host';

/**
 * Prestar la GPU a la sala (GDD §13 y §17). Solo se ofrece lo que este equipo puede hacer (WebGPU con f16, memoria y
 * los modelos instalados en el servidor): frases para los bots y, desde la 0.9.2, piezas para otros jugadores de la
 * sala cuyo equipo no puede generarlas. El modelo de frases solo recibe el carácter y la situación, nada de la
 * partida; las piezas, la descripción y, si quien la encarga la elige, su retrato.
 */
export function LendGpu() {
  const { capable, capablePieces } = useLendGpu(true);
  const { on, pieces, status, busy, download, set, setPieces } = useLend();
  if (!capable && !capablePieces) return null;
  const working = (on && capable) || (pieces && capablePieces);
  return (
    <section className="panel lend-gpu" aria-labelledby="lend-gpu-title">
      <div className="panel-title">
        <h2 id="lend-gpu-title">Prestar tu GPU</h2>
      </div>
      {capable && (
        <>
          <Switch checked={on} onChange={set} label="Frases nuevas para los bots" />
          <p className="hint">Un modelo de lenguaje pequeño escribe en tu equipo frases con el carácter de cada bot. La primera vez baja unos 500 MB. Solo recibe el carácter y la situación, nada de la partida, y el servidor revisa cada frase.</p>
        </>
      )}
      {capablePieces && (
        <>
          <Switch checked={pieces} onChange={setPieces} label="Piezas para quien no puede generarlas" />
          <p className="hint">Si alguien de la sala encarga una pieza (gafas, un tocado, una marca…) y su equipo no puede, la genera el tuyo. La primera vez baja unos 2,6 GB. Recibes su descripción y, si la elige, su retrato; la pieza se guarda en su cuenta.</p>
        </>
      )}
      {working && (
        <p className="small" role="status" aria-live="polite">
          {statusText(busy, download, status)}
        </p>
      )}
    </section>
  );
}

function statusText(busy: null | 'frases' | 'pieza', download: number | null, status: ReturnType<typeof useLend.getState>['status']): string {
  if (download !== null) return `Bajando el modelo: ${download} %`;
  if (busy === 'pieza') return 'Generando una pieza para otro jugador…';
  if (busy === 'frases') return 'Escribiendo frases…';
  if (!status) return 'Esperando trabajo de la sala…';
  const parts = [`Frases nuevas: ${status.lines}`];
  if (status.pending) parts.push(status.pending === 1 ? 'falta 1 tanda' : `faltan ${status.pending} tandas`);
  if (status.pieces) parts.push(status.pieces === 1 ? '1 pieza encargada' : `${status.pieces} piezas encargadas`);
  return parts.join(' · ');
}
