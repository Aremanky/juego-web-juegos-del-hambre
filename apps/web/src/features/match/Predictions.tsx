import { useEffect, useState } from 'react';
import type { ActorView, PredictionStateDTO } from '@ceniza/shared';
import { SocketFailure, emitAck } from '../../lib/socket';
import { useMatch } from '../../stores/match';

/**
 * Pronósticos (0.9.3): quien ya no juega (o solo mira) apuesta quién ganará y quién cae el siguiente. No cambia la
 * partida y los vivos no lo ven; los demás que miran, sí (en su registro). Los aciertos salen en los resultados.
 */
export function Predictions({ actors, myUserId }: { actors: ActorView[]; myUserId: string }) {
  const state = useMatch((s) => s.predictions) ?? { ganador: null, siguiente: null, hits: 0, tries: 0 };
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    useMatch.setState({ myUserId });
  }, [myUserId]);
  const alive = actors.filter((a) => a.alive).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const send = async (kind: 'ganador' | 'siguiente', target: string) => {
    if (!target) return;
    try {
      const next = await emitAck<PredictionStateDTO>('match:predict', { kind, target });
      useMatch.setState({ predictions: next });
      setMsg(null);
    } catch (e) {
      setMsg(e instanceof SocketFailure ? e.message : 'No se ha podido guardar el pronóstico');
    }
  };
  // Con tres o menos en pie, el ganador ya no se cambia (sería demasiado fácil).
  const locked = alive.length <= 3 && !!state.ganador;
  const pick = (label: string, kind: 'ganador' | 'siguiente', value: string | null) => (
    <label className="field">
      <span className="small">{label}</span>
      <select className="input" value={value ?? ''} disabled={kind === 'ganador' && locked} onChange={(e) => void send(kind, e.target.value)}>
        <option value="">Elige…</option>
        {alive.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="panel predictions" aria-labelledby="pred-title">
      <div className="panel-title">
        <h2 id="pred-title">Pronósticos</h2>
        {state.tries > 0 && (
          <span className="num small faint">
            {state.hits} de {state.tries} aciertos
          </span>
        )}
      </div>
      <p className="hint">Desde la grada: ¿quién ganará y quién cae el siguiente? Los que siguen jugando no lo ven.</p>
      {pick('¿Quién ganará?', 'ganador', state.ganador)}
      {locked && <p className="hint">Quedan tres o menos: tu ganador ya no se cambia.</p>}
      {pick('¿Quién cae el siguiente?', 'siguiente', state.siguiente)}
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
