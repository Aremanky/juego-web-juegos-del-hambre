import { useEffect, useState } from 'react';
import { AGAIN_LABEL, BORED_LABEL, FEEDBACK_QUESTIONS, UNDERSTOOD_LABEL, type AgainKey, type BoredKey, type MatchFeedback, type UnderstoodKey } from '@ceniza/shared';
import { Segmented } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useMatchFeedback, useSendFeedback } from '../../lib/queries';

const opts = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
const SCALE = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));

/**
 * Encuesta al terminar (0.9.3): cinco preguntas que se contestan en medio minuto. Ayudan a ver si la partida
 * divierte: el momento favorito, cuándo aburre, si se entiende por qué se cae y si se volvería a jugar.
 */
export function Survey({ matchId, fell }: { matchId: string; fell: boolean }) {
  const { data: saved, isLoading } = useMatchFeedback(matchId, true);
  const send = useSendFeedback(matchId);
  const [editing, setEditing] = useState(false);
  const [favorite, setFavorite] = useState('');
  const [bored, setBored] = useState<BoredKey | ''>('');
  const [understood, setUnderstood] = useState<UnderstoodKey | ''>(fell ? '' : 'nocai');
  const [decisions, setDecisions] = useState<number>(0);
  const [again, setAgain] = useState<AgainKey | ''>('');
  useEffect(() => {
    if (!saved) return;
    setFavorite(saved.favorite);
    setBored(saved.bored);
    setUnderstood(saved.understood);
    setDecisions(saved.decisions);
    setAgain(saved.again);
  }, [saved]);
  if (isLoading) return null;
  if (saved && !editing)
    return (
      <div className="rv-survey done" role="status">
        <span>Gracias por contar qué tal: así sabemos qué hace gracia y qué aburre.</span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>
          Cambiar respuesta
        </button>
      </div>
    );
  const ready = !!bored && !!understood && decisions > 0 && !!again;
  const submit = () => {
    if (!ready) return;
    const f: MatchFeedback = { favorite: favorite.trim(), bored, understood, decisions, again };
    send.mutate(f, { onSuccess: () => setEditing(false) });
  };
  return (
    <form
      className="rv-survey"
      aria-labelledby="survey-title"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 id="survey-title">¿Qué tal la partida?</h3>
      <p className="hint">Cinco preguntas, medio minuto. En la administración se ve todo junto, sin nombres.</p>
      <label className="field">
        <span>{FEEDBACK_QUESTIONS.favorite}</span>
        <input className="input" value={favorite} maxLength={200} placeholder="Opcional" onChange={(e) => setFavorite(e.target.value)} />
      </label>
      <div className="field">
        <span>{FEEDBACK_QUESTIONS.bored}</span>
        <Segmented<BoredKey | ''> label={FEEDBACK_QUESTIONS.bored} value={bored} options={opts(BORED_LABEL)} onChange={setBored} />
      </div>
      <div className="field">
        <span>{FEEDBACK_QUESTIONS.understood}</span>
        <Segmented<UnderstoodKey | ''> label={FEEDBACK_QUESTIONS.understood} value={understood} options={opts(UNDERSTOOD_LABEL)} onChange={setUnderstood} />
      </div>
      <div className="field">
        <span>{FEEDBACK_QUESTIONS.decisions}</span>
        <Segmented<number> label={FEEDBACK_QUESTIONS.decisions} value={decisions} options={SCALE} onChange={setDecisions} />
      </div>
      <div className="field">
        <span>{FEEDBACK_QUESTIONS.again}</span>
        <Segmented<AgainKey | ''> label={FEEDBACK_QUESTIONS.again} value={again} options={opts(AGAIN_LABEL)} onChange={setAgain} />
      </div>
      {send.error && (
        <p className="hint" role="alert">
          {errorMessage(send.error)}
        </p>
      )}
      <div className="row-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={!ready || send.isPending}>
          {send.isPending ? 'Enviando…' : 'Enviar'}
        </button>
        {editing && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(false)}>
            Dejarlo como estaba
          </button>
        )}
      </div>
    </form>
  );
}
