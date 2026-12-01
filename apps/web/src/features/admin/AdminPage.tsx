import { useDeferredValue, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AGAIN_LABEL, BORED_LABEL, FEEDBACK_QUESTIONS, UNDERSTOOD_LABEL, type AdminUserDTO, type AdminUsersPageDTO } from '@ceniza/shared';
import { api, errorMessage } from '../../lib/api';
import { useAdminFeedback, useAdminMatches, useAdminOverview, useAdminRooms, useAdminUsers, useMe } from '../../lib/queries';
import { toast } from '../../stores/toast';
import { ConfirmButton, Empty, Spinner } from '../../components/ui';
import { dateText, durationText } from '../results/format';

type Tab = 'resumen' | 'usuarios' | 'salas' | 'partidas' | 'diversion';
const TABS: { key: Tab; label: string }[] = [
  { key: 'resumen', label: 'Resumen' },
  { key: 'usuarios', label: 'Usuarios' },
  { key: 'salas', label: 'Salas' },
  { key: 'partidas', label: 'Partidas' },
  { key: 'diversion', label: 'Diversión' },
];

const STATUS_LABEL: Record<string, string> = { lobby: 'En el lobby', starting: 'Empezando', in_game: 'En partida', paused: 'En pausa', finished: 'Terminada', closed: 'Cerrada', terminada: 'Terminada', presentacion: 'Presentación', cuenta_atras: 'Cuenta atrás', en_curso: 'En curso' };

/** Panel de administración (fase 10): solo para administradores. */
export function AdminPage() {
  const { data: me } = useMe();
  const [tab, setTab] = useState<Tab>('resumen');
  if (!me) return null;
  if (me.role !== 'admin')
    return (
      <main className="page page-narrow">
        <Empty title="Solo para administradores">
          <p>Esta parte la ve quien administra el servidor.</p>
          <Link className="btn" to="/menu">
            Volver al menú
          </Link>
        </Empty>
      </main>
    );
  return (
    <main className="page">
      <div className="page-head">
        <h1>Administración</h1>
      </div>
      <div className="tabs" role="tablist" aria-label="Secciones de la administración">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="hist-section" style={{ marginTop: '1.25rem' }}>
        {tab === 'resumen' && <Overview />}
        {tab === 'usuarios' && <Users meId={me.id} />}
        {tab === 'salas' && <Rooms />}
        {tab === 'partidas' && <Matches />}
        {tab === 'diversion' && <Fun />}
      </div>
    </main>
  );
}

function useAdminAction() {
  const qc = useQueryClient();
  return async (path: string, body: unknown, done: string) => {
    try {
      await api.post(path, body);
      toast.success(done);
      await qc.invalidateQueries({ queryKey: ['admin'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
}

function Overview() {
  const { data: o, isLoading } = useAdminOverview();
  if (isLoading || !o) return <Spinner label="Cargando el resumen" />;
  return (
    <dl className="hist-tiles">
      <Tile label="Usuarios" value={o.users.total} sub={`${o.users.newThisWeek} esta semana`} />
      <Tile label="Administradores" value={o.users.admins} />
      <Tile label="Cuentas desactivadas" value={o.users.disabled} />
      <Tile label="Salas en el lobby" value={o.rooms.lobby} />
      <Tile label="Salas en partida" value={o.rooms.inGame} sub={`${o.rooms.loaded} en memoria`} />
      <Tile label="Partidas en curso" value={o.matches.live} />
      <Tile label="Partidas terminadas" value={o.matches.finished} sub={`${o.matches.today} hoy`} />
      <Tile label="Fotos" value={o.photos} />
      <Tile label="Conexiones en tiempo real" value={o.sockets} />
      <Tile label="Versión" value={o.version} sub={`activo ${durationText(o.uptimeS * 1000)}`} />
    </dl>
  );
}

function Users({ meId }: { meId: string }) {
  const [q, setQ] = useState('');
  const term = useDeferredValue(q);
  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = useAdminUsers(term);
  const users = data?.pages.flatMap((p: AdminUsersPageDTO) => p.users);
  const run = useAdminAction();
  return (
    <>
      <div className="admin-tools">
        <label className="field">
          <span className="small muted">Buscar por nombre o usuario</span>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o usuario" maxLength={40} />
        </label>
      </div>
      {isLoading || !users ? (
        <Spinner label="Cargando usuarios" />
      ) : users.length === 0 ? (
        <p className="muted">Nadie coincide con la búsqueda.</p>
      ) : (
        <Table head={['Usuario', 'Rol', 'Alta', 'Último acceso', 'Partidas', 'Estado', '']} nums={[4]}>
          {users.map((u: AdminUserDTO) => (
            <tr key={u.id}>
              <td>
                {u.displayName} <span className="faint small">@{u.username}</span>
              </td>
              <td>{u.role === 'admin' ? 'Administrador' : 'Jugador'}</td>
              <td>{dateText(u.createdAt)}</td>
              <td>{dateText(u.lastLoginAt)}</td>
              <td className="num">
                {u.matches} <span className="faint">({u.wins} ganadas)</span>
              </td>
              <td className={u.disabledAt ? 'hist-bad' : ''}>{u.disabledAt ? 'Desactivada' : 'Activa'}</td>
              <td>
                {u.id === meId ? (
                  <span className="faint small">Tu cuenta</span>
                ) : (
                  <div className="admin-actions">
                    <button className="btn btn-sm" onClick={() => void run(`/api/admin/users/${u.id}/role`, { role: u.role === 'admin' ? 'user' : 'admin' }, u.role === 'admin' ? `${u.displayName} ya no es administrador` : `${u.displayName} es ahora administrador`)}>
                      {u.role === 'admin' ? 'Quitar administrador' : 'Hacer administrador'}
                    </button>
                    {u.disabledAt ? (
                      <button className="btn btn-sm" onClick={() => void run(`/api/admin/users/${u.id}/enable`, {}, `Cuenta de ${u.displayName} reactivada`)}>
                        Reactivar
                      </button>
                    ) : (
                      <ConfirmButton className="btn btn-sm btn-danger" confirmText="Pulsa otra vez para desactivar" onConfirm={() => void run(`/api/admin/users/${u.id}/disable`, {}, `Cuenta de ${u.displayName} desactivada`)}>
                        Desactivar
                      </ConfirmButton>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {hasNextPage && (
        <div className="admin-more">
          <button className="btn" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage} aria-busy={isFetchingNextPage}>
            {isFetchingNextPage ? 'Cargando…' : 'Ver más'}
          </button>
          <span className="small muted">Se ven {users?.length ?? 0}</span>
        </div>
      )}
    </>
  );
}

function Rooms() {
  const { data: rooms, isLoading } = useAdminRooms();
  const run = useAdminAction();
  if (isLoading || !rooms) return <Spinner label="Cargando salas" />;
  if (!rooms.length) return <p className="muted">No hay salas abiertas ni cerradas hoy.</p>;
  return (
    <Table head={['Sala', 'Estado', 'Personas', 'Conectados', 'Actividad', '']} nums={[2, 3]}>
      {rooms.map((r) => (
        <tr key={r.id}>
          <td>
            {r.name} <span className="faint small num">{r.code}</span>
          </td>
          <td>
            {STATUS_LABEL[r.status] ?? r.status}
            {r.phase && r.phase !== 'terminada' && <span className="faint small"> · {STATUS_LABEL[r.phase] ?? r.phase}</span>}
          </td>
          <td className="num">
            {r.humans} <span className="faint">+ {r.bots} bots</span>
          </td>
          <td className="num">{r.sockets}</td>
          <td>{dateText(r.updatedAt)}</td>
          <td>
            {r.status !== 'closed' && (
              <ConfirmButton className="btn btn-sm btn-danger" confirmText={r.phase === 'en_curso' ? 'La partida acaba sin ganador: pulsa otra vez' : 'Pulsa otra vez para cerrar'} onConfirm={() => void run(`/api/admin/rooms/${r.id}/close`, {}, `Sala «${r.name}» cerrada`)}>
                Cerrar
              </ConfirmButton>
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Matches() {
  const { data: matches, isLoading } = useAdminMatches();
  if (isLoading || !matches) return <Spinner label="Cargando partidas" />;
  if (!matches.length) return <p className="muted">Aún no se ha jugado ninguna partida.</p>;
  return (
    <Table head={['Sala', 'Estado', 'Empezó', 'Duración', 'Participantes', 'Ganador']} nums={[3, 4]}>
      {matches.map((m) => (
        <tr key={m.id}>
          <td>{m.status === 'terminada' ? <Link to={`/partidas/${m.id}`}>{m.roomName}</Link> : m.roomName}</td>
          <td>{STATUS_LABEL[m.status] ?? m.status}</td>
          <td>{dateText(m.startedAt)}</td>
          <td className="num">{m.endedAt ? durationText(Date.parse(m.endedAt) - Date.parse(m.startedAt)) : '—'}</td>
          <td className="num">{m.participants}</td>
          <td>{m.winnerName ?? '—'}</td>
        </tr>
      ))}
    </Table>
  );
}

/** 0.9.3: encuesta al terminar y métricas de diversión de las últimas 100 partidas. */
function Fun() {
  const { data: f, isLoading } = useAdminFeedback();
  if (isLoading || !f) return <Spinner label="Cargando la encuesta" />;
  const m = f.metrics;
  const v = (x: number | null, unit = '') => (x === null ? '—' : `${x.toLocaleString('es-ES')}${unit}`);
  const share = <K extends string>(labels: Record<K, string>, counts: Record<K, number>) => {
    const total = Object.values<number>(counts).reduce((a, b) => a + b, 0);
    return (Object.keys(labels) as K[]).map((k) => (
      <li key={k}>
        <span>{labels[k]}</span>
        <span className="num">
          {counts[k]} {total > 0 && <small className="faint">({Math.round((100 * counts[k]) / total)} %)</small>}
        </span>
      </li>
    ));
  };
  return (
    <div className="fun-admin">
      <h2 className="h3">Métricas de las últimas {m.matches} partidas</h2>
      <dl className="hist-tiles">
        <Tile label="Duración media" value={v(m.durationMin, ' min')} />
        <Tile label="Hasta el primer encuentro" value={v(m.firstMeetMin, ' min')} sub="media por jugador" />
        <Tile label="Tiempo parado" value={v(m.idlePct, ' %')} sub="del tiempo vivo" />
        <Tile label="Búsquedas" value={v(m.searches)} sub="por jugador" />
        <Tile label="Combates" value={v(m.fights)} sub="por jugador" />
        <Tile label="Alianzas" value={v(m.alliances)} sub="por partida" />
        <Tile label="Traiciones" value={v(m.betrayals)} sub="por partida" />
        <Tile label="Se quedan mirando" value={v(m.watchedPct, ' %')} sub="del tiempo tras caer" />
        <Tile label="Repiten" value={f.players ? `${f.repeaters} de ${f.players}` : '—'} sub="jugadores con más de una partida" />
      </dl>
      <h2 className="h3">Encuesta al terminar ({f.responses} respuestas)</h2>
      {f.responses === 0 ? (
        <p className="muted">Aún no ha respondido nadie.</p>
      ) : (
        <div className="fun-grid">
          <section>
            <h3 className="small">{FEEDBACK_QUESTIONS.bored}</h3>
            <ul className="fun-list">{share(BORED_LABEL, f.bored)}</ul>
          </section>
          <section>
            <h3 className="small">{FEEDBACK_QUESTIONS.understood}</h3>
            <ul className="fun-list">{share(UNDERSTOOD_LABEL, f.understood)}</ul>
          </section>
          <section>
            <h3 className="small">¿Decisiones interesantes? (1 a 5)</h3>
            <ul className="fun-list">
              {share({ 1: '1', 2: '2', 3: '3', 4: '4', 5: '5' }, { 1: f.decisions[0]!, 2: f.decisions[1]!, 3: f.decisions[2]!, 4: f.decisions[3]!, 5: f.decisions[4]! })}
              <li>
                <strong>Media</strong>
                <strong className="num">{v(f.decisionsAvg)}</strong>
              </li>
            </ul>
          </section>
          <section>
            <h3 className="small">{FEEDBACK_QUESTIONS.again}</h3>
            <ul className="fun-list">{share(AGAIN_LABEL, f.again)}</ul>
          </section>
          <section className="fun-wide">
            <h3 className="small">{FEEDBACK_QUESTIONS.favorite}</h3>
            {f.favorites.length ? (
              <ul className="fun-quotes">
                {f.favorites.map((q, i) => (
                  <li key={i}>
                    «{q.text}» <small className="faint">{dateText(q.at)}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">Nadie ha escrito su momento favorito todavía.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Table({ head, nums = [], children }: { head: string[]; nums?: number[]; children: ReactNode }) {
  return (
    <div className="hist-table-wrap" tabIndex={0} role="region" aria-label="Tabla">
      <table className="hist-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={nums.includes(i) ? 'num' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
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
