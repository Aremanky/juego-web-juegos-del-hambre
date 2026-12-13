import { Minus, Plus } from 'lucide-react';
import { ARENA_LABEL, DISCONNECT_LABEL, FILL_LABEL, WALL_LABEL, type RoomConfig, type RoomConfigPatch } from '@ceniza/shared';
import { Segmented, Switch } from '../../components/ui';

function Stepper({ value, min, max, onChange, disabled, label }: { value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="btn btn-icon btn-sm" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} aria-label={`Menos ${label}`}>
        <Minus />
      </button>
      <span className="num stepper-v">{value}</span>
      <button type="button" className="btn btn-icon btn-sm" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label={`Más ${label}`}>
        <Plus />
      </button>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="cfg-row">
      <div>
        <div className="cfg-label">{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      <div className="cfg-control">{children}</div>
    </div>
  );
}

const opts = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

export function RoomConfigForm({ value: c, onChange, readOnly, minParticipants = 1 }: { value: RoomConfig; onChange: (p: RoomConfigPatch) => void; readOnly?: boolean; minParticipants?: number }) {
  const d = readOnly;
  return (
    <div className="cfg">
      <section>
        <h3>Partida</h3>
        <Row label="Participantes máximos" hint="Humanos y bots, de 1 a 24 (12 distritos × 2 plazas).">
          <Stepper label="participantes" value={c.maxParticipants} min={Math.max(1, minParticipants)} max={24} onChange={(v) => onChange({ maxParticipants: v })} disabled={d} />
        </Row>
        <Row label="Tamaño de la arena" hint="La arena crece con los participantes; esto la hace algo más pequeña o más grande.">
          <Segmented label="Arena" value={c.arena} options={opts(ARENA_LABEL)} onChange={(v) => onChange({ arena: v })} disabled={d} />
        </Row>
        <Row label="Muro de fuego" hint={c.muro === 'sin' ? 'Sin muro: el episodio dura hasta que quede uno en pie.' : 'Cuánto tarda en cerrarse la arena: rápido para episodios cortos, lento para explorar más.'}>
          <Segmented label="Muro" value={c.muro} options={opts(WALL_LABEL)} onChange={(v) => onChange({ muro: v })} disabled={d} />
        </Row>
        <Row label="Semilla de la arena" hint="Déjala vacía para una arena aleatoria, o repite una semilla para volver a jugar la misma.">
          <input className="input" style={{ maxWidth: 220 }} value={c.seed} maxLength={32} onChange={(e) => onChange({ seed: e.target.value })} disabled={d} placeholder="Aleatoria" />
        </Row>
      </section>

      <section>
        <h3>Bots</h3>
        <Row label="Quién puede añadir y editar bots">
          <Segmented
            label="Quién añade bots"
            value={c.botsWhoCanAdd}
            options={[
              { value: 'todos', label: 'Cualquiera' },
              { value: 'anfitrion', label: 'Solo el anfitrión' },
            ]}
            onChange={(v) => onChange({ botsWhoCanAdd: v })}
            disabled={d}
          />
        </Row>
        <Row label="Huecos al empezar" hint={c.fill === 'preguntar' ? 'Si faltan tributos, el anfitrión decide al empezar si se rellenan con bots.' : c.fill === 'siempre' ? 'Los huecos se rellenan con bots sin preguntar (aunque se pase del máximo de bots).' : 'Se juega con los que haya.'}>
          <Segmented label="Huecos al empezar" value={c.fill} options={opts(FILL_LABEL)} onChange={(v) => onChange({ fill: v })} disabled={d} />
        </Row>
        <Row label="Máximo de bots en la sala">
          <Stepper label="bots en total" value={c.botsMaxTotal} min={0} max={23} onChange={(v) => onChange({ botsMaxTotal: v })} disabled={d} />
        </Row>
        <Row label="Máximo de bots por persona">
          <Stepper label="bots por persona" value={c.botsMaxPerUser} min={1} max={23} onChange={(v) => onChange({ botsMaxPerUser: v })} disabled={d} />
        </Row>
        <Row label="Prioridad humana" hint="Si la sala está llena, un humano que entra ocupa la plaza del último bot.">
          <Switch checked={c.humanPriority} onChange={(v) => onChange({ humanPriority: v })} label={c.humanPriority ? 'Sí' : 'No'} disabled={d} />
        </Row>
      </section>

      <section>
        <h3>Conexión</h3>
        <Row label="Si alguien se desconecta" hint={c.disconnectPolicy === 'bot' ? 'Un bot lleva su tributo hasta que vuelva.' : 'Un bot lo lleva mientras dura el margen; después, cae.'}>
          <Segmented label="Desconexión" value={c.disconnectPolicy} options={opts(DISCONNECT_LABEL)} onChange={(v) => onChange({ disconnectPolicy: v })} disabled={d} />
        </Row>
        {c.disconnectPolicy === 'caer' && (
          <Row label="Minutos de margen antes de caer">
            <Stepper label="minutos" value={c.disconnectGraceMin} min={1} max={60} onChange={(v) => onChange({ disconnectGraceMin: v })} disabled={d} />
          </Row>
        )}
        <Row label="Empezar solo cuando todos estén listos" hint="Así no hace falta que el anfitrión pulse nada.">
          <Switch checked={c.autoStart} onChange={(v) => onChange({ autoStart: v })} label={c.autoStart ? 'Sí' : 'No'} disabled={d} />
        </Row>
      </section>
    </div>
  );
}
