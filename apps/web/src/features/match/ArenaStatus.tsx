import { EVENT_INFO, STAGE_LABEL, zoneCircleAt, type ActorView, type EventDTO, type MatchStage, type ZoneDTO } from '@ceniza/shared';
import { routePosition } from '@ceniza/engine';
import { gameNow } from '../../stores/match';

/**
 * Estado de la arena (fase 9): en qué etapa va la partida, cómo está la zona segura respecto a ti y qué
 * eventos han anunciado los Arquitectos, con su cuenta atrás. Lo ven también los espectadores.
 */
export function ArenaStatus({ stage, zone, events, me }: { stage: MatchStage | null; zone: ZoneDTO | null; events: EventDTO[]; me: ActorView | null }) {
  const t = gameNow();
  if (!stage) return null;
  const secs = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
  let zoneLine: string | null = null;
  let outside = false;
  if (zone) {
    const c = zoneCircleAt(zone, t);
    if (me?.alive && me.seen) {
      const p = me.route ? routePosition(me.route, t) : { x: me.x, y: me.y };
      outside = c.r < 1 || Math.hypot(p.x - c.x, p.y - c.y) > c.r;
    }
    if (t < zone.warnAt) zoneLine = zone.stage === 0 ? `La zona empezará a cerrarse en ${Math.ceil((zone.warnAt - t) / 60_000)} min` : `Próximo cierre en ${Math.ceil((zone.warnAt - t) / 60_000)} min`;
    else if (t < zone.closeAt) zoneLine = `La zona se cerrará en ${secs(zone.closeAt - t)} s: ve al círculo punteado`;
    else if (t < zone.doneAt) zoneLine = `Cierre ${zone.stage} de ${zone.stages}: termina en ${secs(zone.doneAt - t)} s`;
    else zoneLine = zone.stage >= zone.stages ? 'Ya no queda ningún sitio seguro' : `Zona: cierre ${zone.stage} de ${zone.stages}`;
  }
  return (
    <section className="panel arena-status" aria-label="Estado de la arena" aria-live="polite">
      <div className="arena-head">
        <span className={`stage-chip stage-${stage}`}>{STAGE_LABEL[stage]}</span>
        {zoneLine && <span className="small">{zoneLine}</span>}
      </div>
      {outside && zone && (
        <p className="small arena-warn">
          Estás fuera de la zona{zone.damage > 0 ? `: pierdes un ${Math.round(zone.damage * 100)} % de tu salud por minuto` : ''}.
        </p>
      )}
      {events.length > 0 && (
        <ul className="arena-events">
          {events.map((e) => (
            <li key={e.id} title={EVENT_INFO[e.key].desc}>
              <strong className="small">{EVENT_INFO[e.key].name}</strong>
              <span className="num small faint">{e.phase === 'aviso' ? ` · empieza en ${secs(e.startsAt - t)} s` : ` · ${secs(e.until - t)} s`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
