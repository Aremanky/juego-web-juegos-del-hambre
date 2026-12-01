import { useLayoutEffect, useRef } from 'react';
import type { ActorView, SelfDTO } from '@ceniza/shared';
import { CombatChoices, PlaceActions, doAct, offerShort } from './Survival';

/**
 * Barra de acciones encima del mapa en el móvil (0.9.2): antes las acciones quedaban debajo del mapa y había que
 * bajar para buscar, beber o elegir en un combate. Enseña lo más urgente primero: el combate (con lo que se elige
 * cada ronda) o, si no, una propuesta que te han hecho y lo que estás haciendo (con «Parar»), cada cosa en su fila, y
 * debajo las acciones del sitio, que se deslizan de lado si no caben. En escritorio no se ve: todo eso está en el
 * panel de la derecha. Su alto se publica en `--dock-h` para que los botones del mapa queden encima.
 */
export function MobileDock({ self, me, actors, canAct, now }: { self: SelfDTO; me: string; actors: Record<string, ActorView>; canAct: boolean; now: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const stage = el?.parentElement;
    if (!el || !stage || typeof ResizeObserver === 'undefined') return;
    const put = () => stage.style.setProperty('--dock-h', `${el.offsetHeight}px`);
    put();
    const ro = new ResizeObserver(put);
    ro.observe(el);
    return () => {
      ro.disconnect();
      stage.style.removeProperty('--dock-h');
    };
  }, []);

  const c = self.combat;
  const offer = c ? undefined : self.offers.find((o) => o.to === me);
  const busy = c ? null : self.busy;
  return (
    <div ref={ref} className="mobile-dock" role="group" aria-label={c ? 'Combate' : 'Acciones'}>
      {c ? (
        <div className="dock-row">
          <span className="dock-note">
            <strong>{actors[c.foe]?.name ?? 'Rival'}</strong> <span className="num faint">· R{c.round} · {Math.max(0, Math.ceil((c.nextAt - now) / 1000))} s</span>
          </span>
          <CombatChoices self={self} canAct={canAct} />
        </div>
      ) : (
        <>
          {offer && (
            <div className="dock-line">
              <span className="dock-note">
                <strong>{actors[offer.from]?.name ?? 'Alguien'}</strong>: {offerShort(offer)}
              </span>
              <button className="btn btn-sm btn-gold" disabled={!canAct} onClick={() => void doAct({ type: 'responder', offer: offer.id, yes: true })}>
                Aceptar
              </button>
              <button className="btn btn-sm" disabled={!canAct} onClick={() => void doAct({ type: 'responder', offer: offer.id, yes: false })}>
                Rechazar
              </button>
            </div>
          )}
          {(busy || self.pursuit) && (
            <div className="dock-line">
              <span className="dock-note">
                {busy ? `${busy.label}…` : 'Persiguiendo para atacar'}
                {busy && <span className="num faint"> {Math.ceil(Math.max(0, busy.until - now) / 1000)} s</span>}
              </span>
              <button className="btn btn-sm btn-ghost" disabled={!canAct} onClick={() => void doAct({ type: 'cancelar' })}>
                {busy ? 'Parar' : 'Dejarlo'}
              </button>
            </div>
          )}
          <div className="dock-row">
            <PlaceActions self={self} canAct={canAct} now={now} />
          </div>
        </>
      )}
    </div>
  );
}
