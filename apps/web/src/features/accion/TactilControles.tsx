import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { B, type JugadorVista } from '@ceniza/accion';
import type { Controles } from './controles';
import { Glifo } from './Glifo';

const RADIO_JOY = 56;

/** Joystick a la izquierda (aparece donde pones el pulgar) y botones a la derecha. */
export function TactilControles({ controles, yo }: { controles: Controles; yo: JugadorVista | null }) {
  const [joy, setJoy] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const joyId = useRef<number | null>(null);

  const joyAbajo = (e: RPointerEvent<HTMLDivElement>) => {
    if (joyId.current != null) return;
    joyId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    controles.modo = 'tactil';
    const r = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - r.left;
    const oy = e.clientY - r.top;
    setJoy({ ox, oy, x: ox, y: oy });
  };
  const joyMover = (e: RPointerEvent<HTMLDivElement>) => {
    if (joyId.current !== e.pointerId || !joy) return;
    const r = e.currentTarget.getBoundingClientRect();
    let dx = e.clientX - r.left - joy.ox;
    let dy = e.clientY - r.top - joy.oy;
    const d = Math.hypot(dx, dy);
    if (d > RADIO_JOY) {
      dx = (dx / d) * RADIO_JOY;
      dy = (dy / d) * RADIO_JOY;
    }
    // Zona muerta pequeña y respuesta lineal hasta el borde.
    const k = d < 8 ? 0 : 1 / RADIO_JOY;
    controles.joyX = dx * k;
    controles.joyY = dy * k;
    setJoy({ ...joy, x: joy.ox + dx, y: joy.oy + dy });
  };
  const joyArriba = (e: RPointerEvent<HTMLDivElement>) => {
    if (joyId.current !== e.pointerId) return;
    joyId.current = null;
    controles.joyX = 0;
    controles.joyY = 0;
    setJoy(null);
  };

  const sinBombas = !yo || yo.bombas <= 0;
  const sinObjeto = !yo || !yo.consumible;
  const sinSegunda = !yo || !yo.armas[0] || !yo.armas[1];
  const conSarten = yo?.arma === 'sarten';

  return (
    <div className="acc-tactil">
      <div className="acc-joyzona" onPointerDown={joyAbajo} onPointerMove={joyMover} onPointerUp={joyArriba} onPointerCancel={joyArriba}>
        {joy ? (
          <>
            <span className="acc-joybase" style={{ left: joy.ox, top: joy.oy }} />
            <span className="acc-joypomo" style={{ left: joy.x, top: joy.y }} />
          </>
        ) : (
          <span className="acc-joypista">Mueve</span>
        )}
      </div>
      <div className="acc-botones">
        <BotonAtaque controles={controles} arma={yo?.arma ?? 'punos'} />
        <BotonT controles={controles} bit={B.RODAR} clase="acc-b-rodar" etiqueta="Rodar" glifo="rodar" />
        <BotonT controles={controles} bit={B.ACCION} clase="acc-b-accion" etiqueta="Coger" glifo="mano" />
        <BotonT controles={controles} bit={B.BLOQUEAR} clase="acc-b-bloquear" etiqueta="Tapar" glifo="escudo" apagado={!conSarten} />
        <BotonT controles={controles} bit={B.BOMBA} clase="acc-b-bomba" etiqueta={`Bomba${yo && yo.bombas > 1 ? ` ×${yo.bombas}` : ''}`} glifo="bomba" apagado={sinBombas} />
        <BotonT controles={controles} bit={B.OBJETO} clase="acc-b-objeto" etiqueta="Comer" glifo={yo?.consumible ?? 'pan'} apagado={sinObjeto} />
        <BotonT controles={controles} bit={B.CAMBIAR} clase="acc-b-cambiar" etiqueta="Cambiar" glifo="cambiar" apagado={sinSegunda} />
      </div>
    </div>
  );
}

function BotonT({ controles, bit, clase, etiqueta, glifo, apagado }: { controles: Controles; bit: number; clase: string; etiqueta: string; glifo: string; apagado?: boolean }) {
  return (
    <button
      type="button"
      className={`acc-bt ${clase}${apagado ? ' is-off' : ''}`}
      aria-label={etiqueta}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        controles.modo = 'tactil';
        controles.pulsar(bit);
      }}
      onPointerUp={() => controles.soltar(bit)}
      onPointerCancel={() => controles.soltar(bit)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Glifo tipo={glifo} size={20} />
      <span>{etiqueta}</span>
    </button>
  );
}

/** Atacar: tocar apunta solo al más cercano; arrastrar desde el botón apunta a mano (y carga el arco o la lanza). */
function BotonAtaque({ controles, arma }: { controles: Controles; arma: string }) {
  const origen = useRef<{ x: number; y: number; id: number } | null>(null);
  return (
    <button
      type="button"
      className="acc-bt acc-b-atacar"
      aria-label="Atacar"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        controles.modo = 'tactil';
        origen.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        controles.pulsar(B.ATACAR);
      }}
      onPointerMove={(e) => {
        const o = origen.current;
        if (!o || o.id !== e.pointerId) return;
        const dx = e.clientX - o.x;
        const dy = e.clientY - o.y;
        controles.apuntarTactil = Math.hypot(dx, dy) > 14 ? { x: dx, y: dy } : null;
      }}
      onPointerUp={() => {
        origen.current = null;
        controles.soltar(B.ATACAR);
        controles.apuntarTactil = null;
      }}
      onPointerCancel={() => {
        origen.current = null;
        controles.soltar(B.ATACAR);
        controles.apuntarTactil = null;
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Glifo tipo={arma} size={30} />
      <span>Atacar</span>
    </button>
  );
}
