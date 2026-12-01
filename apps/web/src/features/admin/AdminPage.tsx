import { useDeferredValue, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminUserDTO, AdminUsersPageDTO } from '@ceniza/shared';
import { api, errorMessage } from '../../lib/api';
import { useAdminMatches, useAdminOverview, useAdminRooms, useAdminUsers, useMe } from '../../lib/queries';
import { toast } from '../../stores/toast';
import { ConfirmButton, Empty, Spinner } from '../../components/ui';
import { dateText, durationText } from '../results/format';

type Tab = 'resumen' | 'usuarios' | 'salas' | 'partidas';
const TABS: { key: Tab; label: string }[] = [
  { key: 'resumen', label: 'Resumen' },
  { key: 'usuarios', label: 'Usuarios' },
  { key: 'salas', label: 'Salas' },
  { key: 'partidas', label: 'Partidas' },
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
