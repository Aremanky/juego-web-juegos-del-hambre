import { Switch } from '../../components/ui';
import { useLend, useLendGpu } from '../../gpu/host';

/**
 * Prestar la GPU a la sala (GDD §13 y §17). Solo se ofrece si este equipo puede (WebGPU con f16 y el modelo instalado
 * en el servidor). El modelo solo recibe el carácter del bot y la situación: nada de la partida.
 */
export function LendGpu() {
  const { capable } = useLendGpu(true);
  const { on, status, busy, download, set } = useLend();
  if (!capable) return null;
  return (
    <section className="panel lend-gpu" aria-labelledby="lend-gpu-title">
      <div className="panel-title">
        <h2 id="lend-gpu-title">Voces de los bots</h2>
      </div>
      <Switch checked={on} onChange={set} label="Prestar mi GPU para que los bots hablen con frases nuevas" />
      <p className="hint">Un modelo de lenguaje pequeño escribe en tu equipo frases con el carácter de cada bot. La primera vez baja unos 500 MB. Solo recibe el carácter y la situación, nada de la partida, y el servidor revisa cada frase.</p>
      {on && (
        <p className="small" role="status" aria-live="polite">
          {download !== null ? `Bajando el modelo: ${download} %` : busy ? 'Escribiendo frases…' : status ? `Frases nuevas: ${status.lines}${pendingText(status.pending)}` : 'Esperando trabajo de la sala…'}
        </p>
      )}
    </section>
  );
}

const pendingText = (n: number) => (n === 0 ? '' : n === 1 ? ' · falta 1 tanda' : ` · faltan ${n} tandas`);
