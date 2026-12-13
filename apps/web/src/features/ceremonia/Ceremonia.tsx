import { useEffect, useState } from 'react';
import { RESPUESTA_MAX, districtById, type CeremoniaState, type TributoCeremoniaDTO } from '@ceniza/shared';
import { Portrait } from '../../components/ui';
import { useLobby } from '../../stores/lobby';
import { act } from '../lobby/LobbyParts';
import './ceremonia.css';

/** Segundos que quedan de la fase, con el reloj del servidor. */
function useQuedan(hasta: number): number {
  const desfase = useLobby((s) => s.desfase);
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), 250);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, Math.ceil((hasta - (Date.now() + desfase)) / 1000));
}

const TITULO: Record<CeremoniaState['fase'], string> = { cosecha: 'La Cosecha', responder: 'La Entrevista', votar: 'La Entrevista', resultado: 'La Entrevista' };

/** Antes de cada episodio: la Cosecha (con voluntarios) y la Entrevista (con votación). Ocupa toda la pantalla. */
export function Ceremonia({ c }: { c: CeremoniaState }) {
  const quedan = useQuedan(c.hasta);
  return (
    <div className="cer" role="dialog" aria-modal="true" aria-label={TITULO[c.fase]} data-fase={c.fase}>
      <header className="cer-cab">
        <span className="cer-ep">Episodio {c.episodio}</span>
        <h1 className="cer-tit display">{TITULO[c.fase]}</h1>
        <span className="cer-reloj num" aria-label={`Quedan ${quedan} segundos`}>
          {quedan}
        </span>
      </header>
      {c.fase === 'cosecha' ? <Cosecha c={c} /> : <Entrevista c={c} />}
    </div>
  );
}

function Cosecha({ c }: { c: CeremoniaState }) {
  const yo = c.tributos.find((t) => t.tuyo);
  const todos = c.tributos.length >= c.totalTributos;
  const ultimo = c.tributos[c.tributos.length - 1];
  const voluntarios = new Set(c.tributos.map((t) => t.voluntarioPor).filter(Boolean));
  const d = districtById(ultimo?.ficha.district);
  const puede = (t: TributoCeremoniaDTO) => c.puedesPresentarte && !!yo && !t.tuyo && t.genero === yo.genero && !t.voluntarioPor && !voluntarios.has(t.nombre);
  return (
    <section className="cer-cuerpo">
      <p className="cer-presentador" aria-live="polite">
        <b>{c.presentador}:</b>{' '}
        {todos ? (
          <>«¿Algún {yo?.genero === 'F' ? 'voluntario o voluntaria' : 'voluntario'}?» Toca a otro tributo de tu género para ocupar su sitio.</>
        ) : d ? (
          <>«Distrito {d.roman}, {d.name}…»</>
        ) : (
          <>«¡Que empiece la Cosecha!»</>
        )}
      </p>
      <ul className="cer-tributos">
        {c.tributos.map((t) => {
          const dd = districtById(t.ficha.district);
          const sale = puede(t);
          return (
            <li key={t.id} className={`cer-trib${t.tuyo ? ' is-tuyo' : ''}${t.voluntarioPor ? ' is-sustituido' : ''}${voluntarios.has(t.nombre) ? ' is-voluntario' : ''}`}>
              <Portrait portrait={t.ficha.portrait ?? undefined} look={t.ficha.look ?? undefined} color={t.ficha.color} frame={t.ficha.frame} size={64} bot={t.bot} />
              <div className="cer-trib-txt">
                <strong>{t.nombre}</strong>
                <span className="small muted">{dd ? `Distrito ${dd.roman}, ${dd.name}` : ''}</span>
                <span className="cer-trib-tags">
                  {t.nota != null && <span className="chip chip-gold num">Nota {t.nota}</span>}
                  {voluntarios.has(t.nombre) && <span className="chip chip-ember">{t.genero === 'F' ? 'Voluntaria' : 'Voluntario'}</span>}
                  {t.voluntarioPor && <span className="chip">Le sustituye {t.voluntarioPor}</span>}
                </span>
              </div>
              {sale && (
                <button type="button" className="btn btn-sm btn-gold cer-vol" onClick={() => void act('ceremonia:volunteer', { tributeId: t.id })}>
                  ¡Me presento {yo?.genero === 'F' ? 'voluntaria' : 'voluntario'}!
                </button>
              )}
            </li>
          );
        })}
        {Array.from({ length: Math.max(0, c.totalTributos - c.tributos.length) }, (_, i) => (
          <li key={`x${i}`} className="cer-trib is-oculto" aria-hidden="true">
            <span className="cer-sobre">?</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Entrevista({ c }: { c: CeremoniaState }) {
  const e = c.entrevista!;
  return (
    <section className="cer-cuerpo">
      <p className="cer-presentador">
        <b>{c.presentador}:</b>
      </p>
      <p className="cer-pregunta display">«{e.pregunta}»</p>
      {c.fase === 'responder' && <Responder c={c} />}
      {c.fase === 'votar' && (
        <>
          <p className="muted">Vota la respuesta más graciosa (no se ve de quién es). {e.faltan > 0 ? `Faltan ${e.faltan} por votar.` : ''}</p>
          <ul className="cer-resps">
            {e.respuestas.map((r) => (
              <li key={r.id}>
                <button type="button" className={`cer-resp${e.miVoto === r.id ? ' is-votada' : ''}`} disabled={r.tuya} onClick={() => void act('ceremonia:vote', { answerId: r.id })} aria-pressed={e.miVoto === r.id}>
                  <span>{r.texto}</span>
                  {r.tuya && <small>La tuya</small>}
                  {e.miVoto === r.id && <small>Tu voto</small>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {c.fase === 'resultado' && (
        <>
          <ul className="cer-resps">
            {[...e.respuestas]
              .sort((a, b) => (b.votos ?? 0) - (a.votos ?? 0))
              .map((r) => (
                <li key={r.id} className={`cer-resp is-fija${r.ganadora ? ' is-ganadora' : ''}${r.tuya ? ' is-tuya' : ''}`}>
                  <span>{r.texto}</span>
                  <small>
                    {r.autor}
                    {e.seVota ? ` · ${r.votos ?? 0} ${r.votos === 1 ? 'voto' : 'votos'}` : ''}
                    {r.ganadora ? ' · ¡La más graciosa!' : ''}
                  </small>
                </li>
              ))}
          </ul>
          {!!c.favor.length && (
            <div className="cer-favor">
              <h2>Favor del público</h2>
              <ol>
                {c.favor.slice(0, 6).map((f) => (
                  <li key={f.id}>
                    <span>{f.nombre}</span>
                    <strong className="num">{f.favor}</strong>
                  </li>
                ))}
              </ol>
              <p className="hint">Sale de la nota de los jueces, presentarse voluntario y los votos de la entrevista. Se gastará en el palco.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Responder({ c }: { c: CeremoniaState }) {
  const e = c.entrevista!;
  const mia = e.respuestas.find((r) => r.tuya)?.texto ?? '';
  const [texto, setTexto] = useState(mia);
  const [editando, setEditando] = useState(!e.respondida);
  const juega = c.tributos.some((t) => t.tuyo);
  if (!juega) return <p className="muted">Los tributos están contestando.</p>;
  const enviar = async () => {
    const r = await act('ceremonia:answer', { text: texto });
    if (r.ok) setEditando(false);
  };
  return (
    <div className="cer-responder">
      {editando ? (
        <form
          className="row"
          onSubmit={(ev) => {
            ev.preventDefault();
            void enviar();
          }}
        >
          <input className="input cer-input" value={texto} maxLength={RESPUESTA_MAX} onChange={(ev) => setTexto(ev.target.value)} placeholder="Tu respuesta, en una línea" aria-label="Tu respuesta" autoFocus />
          <button className="btn btn-primary" disabled={!texto.trim()}>
            Responder
          </button>
        </form>
      ) : (
        <p>
          Tu respuesta: <b>«{mia}»</b>{' '}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditando(true)}>
            Cambiar
          </button>
        </p>
      )}
      <p className="hint">
        {e.faltan > 0 ? `Faltan ${e.faltan} por responder.` : 'Ya habéis respondido todos.'} {e.seVota ? 'Después se vota la más graciosa, sin nombres.' : 'Con un solo humano no se vota: el público aplaude.'}
      </p>
    </div>
  );
}
