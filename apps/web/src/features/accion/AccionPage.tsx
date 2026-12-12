import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router';
import { VIDA, type JugadorVista } from '@ceniza/accion';
import type { LobbyState } from '@ceniza/shared';
import { ConfirmButton } from '../../components/ui';
import { emitAck, getSocket } from '../../lib/socket';
import { errorMessage } from '../../lib/api';
import { useLobby } from '../../stores/lobby';
import { toast } from '../../stores/toast';
import { ClienteAccion, type Graficos, type UiAccion } from './cliente';
import { Glifo } from './Glifo';
import { TactilControles } from './TactilControles';
import { Survey } from '../history/Survey';
import { Unlocked } from '../history/Unlocked';
import { CAUSA_LARGA, NOMBRE_ARMA, NOMBRE_CONSUMIBLE } from './textos';
import './accion.css';

interface Opciones {
  sonido: boolean;
  temblor: number;
  destellos: boolean;
  graficos: Graficos;
}

const GRAFICOS: Graficos[] = ['auto', 'alta', 'baja'];

const CLAVE_OPCIONES = 'ceniza.accion.opciones';

function leerOpciones(): Opciones {
  try {
    const o = JSON.parse(localStorage.getItem(CLAVE_OPCIONES) ?? 'null') as Partial<Opciones> | null;
    const graficos = GRAFICOS.includes(o?.graficos as Graficos) ? (o!.graficos as Graficos) : 'auto';
    return { sonido: o?.sonido ?? true, temblor: typeof o?.temblor === 'number' ? o.temblor : 1, destellos: o?.destellos ?? true, graficos };
  } catch {
    return { sonido: true, temblor: 1, destellos: true, graficos: 'auto' };
  }
}

const sinSuscripcion = () => () => undefined;

/** Pantalla del juego de acción: lienzo, HUD y controles. */
export function AccionPage({ lobby }: { lobby: LobbyState }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const lienzo3d = useRef<HTMLCanvasElement>(null);
  const [cliente, setCliente] = useState<ClienteAccion | null>(null);
  const [opciones, setOpciones] = useState<Opciones>(leerOpciones);
  const [tactil, setTactil] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);

  useEffect(() => {
    if (!lienzo.current) return;
    const c = new ClienteAccion(getSocket(), lienzo.current, lienzo3d.current);
    c.iniciar();
    setCliente(c);
    const conToque = () => setTactil(true);
    window.addEventListener('touchstart', conToque, { once: true, passive: true });
    // Para las pruebas automáticas: estado de la partida en texto.
    const w = window as unknown as { render_game_to_text?: () => string };
    w.render_game_to_text = () => c.texto();
    return () => {
      window.removeEventListener('touchstart', conToque);
      delete w.render_game_to_text;
      c.destruir();
    };
  }, []);

  useEffect(() => {
    if (!cliente) return;
    cliente.sonido.activo = opciones.sonido;
    cliente.efectos.opciones = { temblor: opciones.temblor, destellos: opciones.destellos };
    cliente.ponerGraficos(opciones.graficos);
    try {
      localStorage.setItem(CLAVE_OPCIONES, JSON.stringify(opciones));
    } catch {
      // Sin almacenamiento (modo privado): las opciones duran lo que la pestaña.
    }
  }, [cliente, opciones]);

  const ui = useSyncExternalStore(cliente?.ui.subscribe ?? sinSuscripcion, () => cliente?.ui.get() ?? null);

  return (
    <div className={`accion${tactil ? ' is-tactil' : ''}`}>
      <canvas ref={lienzo3d} className="accion-lienzo3d" aria-hidden="true" />
      <canvas ref={lienzo} className="accion-lienzo" aria-label="Arena" />
      {cliente && ui && (
        <>
          <Hud ui={ui} lobby={lobby} cliente={cliente} opciones={opciones} setOpciones={setOpciones} tactil={tactil} />
          {tactil && ui.yo?.vivo && !ui.fin && <TactilControles controles={cliente.controles} yo={ui.yo} />}
          {ui.fin && <Resultados ui={ui} lobby={lobby} />}
          {ui.modo === 'patio' && <NotaGaleria />}
          {ui.sin3d && <AvisoSin3d motivo={ui.sin3d} />}
        </>
      )}
    </div>
  );
}

/** Se juega en la vista 2D sencilla aunque se quería 3D: se avisa una vez (se cierra solo o con el botón). */
function AvisoSin3d({ motivo }: { motivo: string }) {
  const [cerrado, setCerrado] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setCerrado(true), 20_000);
    return () => clearTimeout(t);
  }, []);
  if (cerrado) return null;
  return (
    <div className="acc-aviso" role="status">
      <span>{motivo}: se juega en la vista 2D sencilla. Prueba con otro navegador o activa la aceleración por hardware.</span>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCerrado(true)}>
        Entendido
      </button>
    </div>
  );
}

function Hud({ ui, lobby, cliente, opciones, setOpciones, tactil }: { ui: UiAccion; lobby: LobbyState; cliente: ClienteAccion; opciones: Opciones; setOpciones: (o: Opciones) => void; tactil: boolean }) {
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const total = ui.inicio?.jugadores.length ?? 0;
  const cuenta = Math.ceil(ui.segundosGong);
  const ultimaCuenta = useRef(0);
  useEffect(() => {
    if (ui.fase === 'plataformas' && cuenta > 0 && cuenta <= 3 && cuenta !== ultimaCuenta.current) cliente.sonido.tocar('tic', 0.8);
    ultimaCuenta.current = cuenta;
  }, [cuenta, ui.fase, cliente]);
  const [pista, setPista] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setPista(false), 16_000);
    return () => clearTimeout(t);
  }, []);

  const salir = async () => {
    try {
      await useLobby.getState().leave();
    } finally {
      navigate('/menu');
    }
  };
  const min = Math.floor(ui.segundos / 60);
  const seg = Math.floor(ui.segundos % 60);

  const practica = ui.modo !== 'partida';
  return (
    <div className={`acc-hud is-${ui.modo}`}>
      {ui.modo === 'patio' ? (
        <div className="acc-estado acc-patio">
          <span className="acc-vivos">
            <strong>Patio</strong> · {total} {total === 1 ? 'tributo' : 'tributos'}
          </span>
          <button type="button" className="btn btn-sm btn-gold" onClick={() => void emitAck('patio:galeria').catch((e) => toast.error(errorMessage(e)))}>
            Galería de tiro (30 s)
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void emitAck('patio:leave').catch(() => undefined)}>
            Volver a la sala
          </button>
        </div>
      ) : ui.modo === 'galeria' ? (
        <div className="acc-estado acc-galeria" aria-live="polite">
          <span className="acc-vivos">
            <strong>Galería de tiro</strong>
          </span>
          <span className="acc-reloj">{ui.fase === 'plataformas' ? 'Prepárate' : `0:${String(Math.ceil(ui.galeria?.segundos ?? 0)).padStart(2, '0')}`}</span>
          <span className="acc-puntos num">{ui.galeria?.puntos ?? 0} puntos</span>
        </div>
      ) : (
      <div className="acc-estado">
        <span className="acc-vivos">
          <strong>{ui.vivos}</strong>/{total} en pie
        </span>
        <span className="acc-reloj">{ui.fase === 'plataformas' ? 'Plataformas' : `${min}:${String(seg).padStart(2, '0')}`}</span>
        {ui.muroCerrando && <span className="acc-muro">El muro se cierra</span>}
        <span className="acc-episodio">Episodio {ui.inicio?.episodio ?? 1} · {lobby.room.name}</span>
      </div>
      )}

      <div className="acc-arriba-der">
        <button type="button" className="acc-icono" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Opciones">
          Opciones
        </button>
        {menu && (
          <div className="acc-menu" role="dialog" aria-label="Opciones de la prueba">
            <label className="acc-op">
              <input type="checkbox" checked={opciones.sonido} onChange={(e) => setOpciones({ ...opciones, sonido: e.target.checked })} /> Sonido
            </label>
            <label className="acc-op">
              Temblor de cámara
              <select value={String(opciones.temblor)} onChange={(e) => setOpciones({ ...opciones, temblor: Number(e.target.value) })}>
                <option value="1">Normal</option>
                <option value="0.5">Suave</option>
                <option value="0">Sin temblor</option>
              </select>
            </label>
            <label className="acc-op">
              <input type="checkbox" checked={opciones.destellos} onChange={(e) => setOpciones({ ...opciones, destellos: e.target.checked })} /> Destellos de pantalla
            </label>
            <label className="acc-op">
              Gráficos
              <select value={opciones.graficos} onChange={(e) => setOpciones({ ...opciones, graficos: e.target.value as Graficos })}>
                <option value="auto">Automático (3D si hay gráfica)</option>
                <option value="alta">3D alto</option>
                <option value="baja">3D ligero</option>
              </select>
            </label>
            {practica && (
              <button type="button" className="btn btn-ghost" onClick={() => void emitAck('patio:leave').catch(() => undefined)}>
                Volver a la sala
              </button>
            )}
            <ConfirmButton className="btn btn-ghost" confirmText="¿Salir de la sala? Pulsa otra vez" onConfirm={() => void salir()}>
              Salir de la sala
            </ConfirmButton>
          </div>
        )}
        <ol className="acc-feed" aria-live="polite">
          {ui.feed.map((f) => (
            <li key={f.id} className={f.mio ? 'is-mio' : undefined}>
              {f.texto}
            </li>
          ))}
        </ol>
      </div>

      {ui.fase === 'plataformas' && cuenta > 0 && (
        <div className="acc-cuenta" aria-live="assertive">
          <span key={cuenta} className="acc-cuenta-n">
            {cuenta}
          </span>
          <span className="acc-cuenta-txt">{ui.modo === 'galeria' ? 'Muñecos a la vista: cada golpe suma; tirarlos al agua o al abismo, más.' : 'Quieto en tu plataforma: si te bajas antes del gong, explota.'}</span>
        </div>
      )}

      {ui.banner && (
        <div key={ui.banner.id} className={`acc-banner is-${ui.banner.tono}`} aria-live="assertive">
          {ui.banner.texto}
        </div>
      )}

      {ui.yo && !ui.yo.vivo && !ui.fin && !practica && (
        <div className="acc-espectador">
          Has caído{ui.puesto ? ` (puesto ${ui.puesto})` : ''}.{ui.mirando ? ` Mirando a ${ui.mirando}.` : ''}
        </div>
      )}

      {ui.yo?.vivo && <Inventario yo={ui.yo} />}

      {!tactil && pista && ui.yo?.vivo && (
        <div className="acc-pista">
          <b>WASD</b> moverse · <b>ratón</b> apuntar · <b>clic</b> atacar (mantén para cargar el arco o la lanza) · <b>clic derecho</b> tapar con la sartén · <b>espacio</b> rodar · <b>E</b> coger, abrir o agarrar · <b>Q</b> comer · <b>R</b> bomba · <b>1/2</b> o <b>rueda</b> cambiar de arma
        </div>
      )}
    </div>
  );
}

/** Resultado de la galería de tiro: la nota de los jueces, grande. */
function NotaGaleria() {
  const g = useLobby((s) => s.galeria);
  const cerrar = useLobby((s) => s.cerrarGaleria);
  if (!g) return null;
  return (
    <div className="acc-nota" role="dialog" aria-label="Nota de los jueces">
      <span className="acc-nota-tit">Nota de los jueces</span>
      <strong className="acc-nota-n num">{g.nota}</strong>
      <span className="muted">
        {g.puntos} puntos · {g.golpes} golpes · {g.derribos} {g.derribos === 1 ? 'muñeco derribado' : 'muñecos derribados'}
        {g.escenario ? ` (${g.escenario} con el escenario)` : ''}
      </span>
      <span className="small">{g.mejor > g.nota ? `Te quedas con tu mejor nota: ${g.mejor}.` : 'Es tu mejor nota: sale en la Cosecha y te da favor.'}</span>
      <div className="row" style={{ gap: '0.5rem', justifyContent: 'center' }}>
        <button
          type="button"
          className="btn btn-gold"
          onClick={() => {
            cerrar();
            void emitAck('patio:galeria').catch((e) => toast.error(errorMessage(e)));
          }}
        >
          Otra vez
        </button>
        <button type="button" className="btn" onClick={cerrar}>
          Seguir en el patio
        </button>
      </div>
    </div>
  );
}

function Inventario({ yo }: { yo: JugadorVista }) {
  return (
    <div className="acc-inv">
      <div className="acc-vida" aria-label={`Vida ${yo.hp} de ${VIDA}`}>
        {Array.from({ length: VIDA }, (_, i) => (
          <span key={i} className={i < yo.hp ? (yo.hp <= 3 ? 'is-baja' : 'is-llena') : undefined} />
        ))}
      </div>
      <div className="acc-armas">
        {[0, 1].map((h) => {
          const a = yo.armas[h];
          return (
            <div key={h} className={`acc-hueco${yo.activa === h ? ' is-activa' : ''}${a ? '' : ' is-vacio'}`}>
              <kbd>{h + 1}</kbd>
              {a || yo.activa === h ? <Glifo tipo={a ?? 'punos'} /> : <span className="acc-hueco-nada" />}
              <span>{a ? NOMBRE_ARMA[a] : yo.activa === h ? 'Puños' : 'Vacío'}</span>
              {a === 'arco' && <small>{yo.flechas} flechas</small>}
            </div>
          );
        })}
        <div className={`acc-hueco is-extra${yo.bombas ? '' : ' is-vacio'}`}>
          <kbd>R</kbd>
          <Glifo tipo="bomba" />
          <span>×{yo.bombas}</span>
        </div>
        <div className={`acc-hueco is-extra${yo.consumible ? '' : ' is-vacio'}`}>
          <kbd>Q</kbd>
          <Glifo tipo={yo.consumible ?? 'pan'} />
          <span>{yo.consumible ? `${NOMBRE_CONSUMIBLE[yo.consumible]} ×${yo.nConsumible}` : 'Nada'}</span>
        </div>
      </div>
    </div>
  );
}

/** Ya guardado: tus logros nuevos, el enlace al resumen y la encuesta (plegada: es opcional). */
function FinGuardado({ ui }: { ui: UiAccion }) {
  const g = ui.guardado!;
  const tu = ui.inicio?.tu ?? -1;
  const [encuesta, setEncuesta] = useState(false);
  const puesto = ui.fin?.resultados.find((r) => r.i === tu)?.puesto ?? null;
  return (
    <div className="acc-fin-guardado">
      <Unlocked keys={g.achievements} />
      <div className="acc-fin-enlaces">
        <Link className="btn btn-sm btn-ghost" to={`/partidas/${g.id}`} target="_blank" rel="noopener">
          Ver el resumen
        </Link>
        {tu >= 0 && !encuesta && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEncuesta(true)}>
            Encuesta (medio minuto)
          </button>
        )}
      </div>
      {tu >= 0 && encuesta && (
        <>
          <Survey episodeId={g.id} fell={puesto !== 1} compact />
          <p className="small faint">Si empieza la revancha antes, puedes acabarla desde el historial.</p>
        </>
      )}
    </div>
  );
}

function Resultados({ ui, lobby }: { ui: UiAccion; lobby: LobbyState }) {
  const fin = ui.fin!;
  const js = ui.inicio?.jugadores ?? [];
  const [ahora, setAhora] = useState(() => performance.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(performance.now()), 250);
    return () => clearInterval(t);
  }, []);
  const resta = fin.revanchaEn >= 0 ? Math.max(0, Math.ceil((fin.revanchaEn - (ahora - ui.finRecibido)) / 1000)) : null;
  const filas = [...fin.resultados].sort((a, b) => a.puesto - b.puesto);
  const ganador = fin.ganador >= 0 ? js[fin.ganador] : null;
  const control = async (cmd: 'revancha' | 'sala') => {
    try {
      await emitAck('accion:control', { cmd });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <div className="acc-fin" role="dialog" aria-labelledby="acc-fin-titulo">
      <div className="acc-fin-panel">
        <p className="acc-fin-sub">Episodio {fin.episodio}</p>
        <h2 id="acc-fin-titulo">{ganador ? `${ganador.nombre} gana` : 'No queda nadie en pie'}</h2>
        <ol className="acc-tabla">
          {filas.map((r) => {
            const j = js[r.i];
            const asesino = r.asesino >= 0 && r.asesino !== r.i ? js[r.asesino]?.nombre : null;
            return (
              <li key={r.i} className={r.i === ui.inicio?.tu ? 'is-yo' : undefined}>
                <span className="acc-puesto">{r.puesto}º</span>
                <span className="acc-punto" style={{ background: j?.color }} />
                <span className="acc-nombre">
                  {j?.nombre ?? '?'}
                  {j?.bot && <em> bot</em>}
                </span>
                <span className="acc-bajas">{r.bajas} {r.bajas === 1 ? 'baja' : 'bajas'}</span>
                <span className="acc-causa">{r.puesto === 1 ? 'Vencedor' : r.causa ? `${CAUSA_LARGA[r.causa]}${asesino ? ` (${asesino})` : ''}` : ''}</span>
              </li>
            );
          })}
        </ol>
        {ui.guardado && <FinGuardado ui={ui} />}
        <p className="acc-fin-revancha">{resta != null ? (resta > 0 ? `Revancha en ${resta} s…` : 'Preparando la revancha…') : 'Revancha en pausa: nadie conectado.'}</p>
        {lobby.me.isHost ? (
          <div className="acc-fin-botones">
            <button type="button" className="btn btn-primary" onClick={() => void control('revancha')}>
              Revancha ya
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void control('sala')}>
              Volver a la sala
            </button>
          </div>
        ) : (
          <p className="muted">El anfitrión puede empezar la revancha ya o devolver a todos a la sala.</p>
        )}
      </div>
    </div>
  );
}
