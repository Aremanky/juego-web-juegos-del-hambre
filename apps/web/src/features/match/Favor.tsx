import { ITEMS, isItemKey, type SelfDTO } from '@ceniza/shared';
import { gameNow } from '../../stores/match';
import { doAct } from './Survival';

/**
 * Audiencia (GDD §5.7, §11 y §12): el favor que da el público, el objetivo secreto, la misión de un evento y
 * los mecenas (envío en dron a los 20 s) o el mercado negro (al momento y a mitad de favor). Lo que cuesta cada
 * cosa lo calcula el servidor con el Carisma de cada uno.
 */
export function FavorPanel({ self, canAct }: { self: SelfDTO; canAct: boolean }) {
  const now = gameNow();
  const favor = self.favor ?? 0;
  const o = self.objective;
  const m = self.mission;
  const sponsor = self.sponsor;
  const free = canAct && !self.combat;
  return (
    <section className="panel favor-panel" aria-label="Favor del público">
      <div className="favor-head">
        <h2>Favor del público</h2>
        <span className="favor-amount num" aria-label={`${favor} de favor`}>
          {favor}
        </span>
      </div>
      {o && (
        <div className={`objective${o.done ? ' done' : ''}`}>
          <span className="small faint">Objetivo secreto{o.done ? ' · cumplido' : ''}</span>
          <p className="small">
            {o.text}
            {o.progress && !o.done ? <span className="faint"> · {o.progress}</span> : null}
          </p>
        </div>
      )}
      {m && (
        <div className={`objective mission${m.done ? ' done' : ''}`}>
          <span className="small faint">Misión de los Arquitectos{m.done ? ' · cumplida' : ''}</span>
          <p className="small">{m.done ? 'Premio recogido.' : <>Llega a la bandera de tu mapa · <span className="num">{Math.max(0, Math.ceil((m.until - now) / 1000))} s</span></>}</p>
        </div>
      )}
      {sponsor && (
        <p className="small sponsor-eta" aria-live="polite">
          Dron en camino con {isItemKey(sponsor.item) ? ITEMS[sponsor.item].name.toLowerCase() : 'tu envío'} · <span className="num">{Math.max(0, Math.ceil((sponsor.at - now) / 1000))} s</span>
        </p>
      )}
      {self.shop && (
        <details className="shop" open={!!self.market}>
          <summary className="small">{self.market ? 'Mercado negro abierto: mitad de favor' : 'Pedir a los mecenas (llega en 20 s; el dron se ve de cerca)'}</summary>
          <ul className="shop-list">
            {self.shop.map((it) => {
              const name = isItemKey(it.k) ? ITEMS[it.k].name : it.k;
              const price = self.market ? it.market : it.cost;
              const short = favor < price;
              return (
                <li key={it.k}>
                  <span className="small">
                    {name}
                    {it.n > 1 ? <span className="faint"> ×{it.n}</span> : null}
                  </span>
                  <button
                    className="btn btn-sm"
                    disabled={!free || short || (!self.market && !!sponsor)}
                    title={short ? `Te faltan ${price - favor} de favor` : self.market ? 'Al momento' : 'Llega en dron en 20 s'}
                    onClick={() => void doAct(self.market ? { type: 'comprar', item: it.k } : { type: 'mecenas', item: it.k })}
                  >
                    <span className="num">{price}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
