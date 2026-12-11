import { useEffect, useState } from 'react';
import {
  AGAIN_LABEL,
  BORED_LABEL,
  DURATION_LABEL,
  FEEDBACK_QUESTIONS,
  UNDERSTOOD_LABEL,
  type AgainKey,
  type BoredKey,
  type DurationKey,
  type EpisodeFeedback,
  type UnderstoodKey,
} from '@ceniza/shared';
import { Segmented } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useEpisodeFeedback, useSendFeedback } from '../../lib/queries';

const opts = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

/**
 * Encuesta al terminar un episodio: cinco preguntas que se contestan en medio minuto. Ayudan a ver si el juego
 * divierte: el momento favorito, cuándo aburre, si se entiende por qué se cae, la duración y si se volvería a jugar.
 */
export function Survey({ episodeId, fell, compact = false }: { episodeId: string; fell: boolean; compact?: boolean }) {
  const { data: saved, isLoading } = useEpisodeFeedback(episodeId, true);
  const send = useSendFeedback(episodeId);
  const [editing, setEditing] = useState(false);
  const [favorite, setFavorite] = useState('');
  const [bored, setBored] = useState<BoredKey | ''>('');
  const [understood, setUnderstood] = useState<UnderstoodKey | ''>(fell ? '' : 'nocai');
  const [duration, setDuration] = useState<DurationKey | ''>('');
  const [again, setAgain] = useState<AgainKey | ''>('');
  useEffect(() => {
    if (!saved) return;
    setFavorite(saved.favorite);
    setBored(saved.bored);
    setUnderstood(saved.understood);
    setDuration(saved.duration);
    setAgain(saved.again);
  }, [saved]);
  if (isLoading) return null;
  if (saved && !editing)
    return (
      <div className="ep-survey done" role="status">
        <span>Gracias por contar qué tal: así sabemos qué hace gracia y qué aburre.</span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(true)}>
          Cambiar respuesta
        </button>
      </div>
    );
  const ready = !!bored && !!understood && !!duration && !!again;
  const submit = () => {
    if (!ready) return;
    const f: EpisodeFeedback = { favorite: favorite.trim(), bored, understood, duration, again };
    send.mutate(f, { onSuccess: () => setEditing(false) });
  };
  return (
    <form
      className={`ep-survey${compact ? ' compact' : ''}`}
      aria-labelledby={`survey-${episodeId}`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 id={`survey-${episodeId}`}>¿Qué tal el episodio?</h3>
      {!compact && <p className="hint">Cinco preguntas, medio minuto. En la administración se ve todo junto, sin nombres.</p>}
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
        <span>{FEEDBACK_QUESTIONS.duration}</span>
        <Segmented<DurationKey | ''> label={FEEDBACK_QUESTIONS.duration} value={duration} options={opts(DURATION_LABEL)} onChange={setDuration} />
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
