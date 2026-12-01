import { useState } from 'react';
import {
  FIRE_TOOLS,
  ITEMS,
  ITEM_KEYS,
  PACT_MINUTES,
  RECIPES,
  RECIPE_KEYS,
  STATUS_INFO,
  TAUNT_COOLDOWN_MS,
  isItemKey,
  recipeProblem,
  type Act,
  type ActorView,
  type CombatChoice,
  type DropDTO,
  type ItemKey,
  type SelfDTO,
  type Stack,
  bestGear,
  spareItem,
  urgentAdvice,
  usesOf,
  type UrgentAdvice,
} from '@ceniza/shared';
import { Portrait } from '../../components/ui';
import { gameNow } from '../../stores/match';
import { act } from '../lobby/LobbyParts';

/**
 * Supervivencia en la partida (GDD §4, §6, §8–§10): medidores y estados, acciones del sitio (buscar, beber,
 * posturas), inventario con fabricación, panel de combate y propuestas de alianza. Todo lo decide el
 * servidor: aquí solo se pide y se muestra lo que llega en la vista propia (`self`).
 */
export const doAct = (p: Act) => act('match:act', p);

const KIND_LABEL: Record<string, string> = {
  comida: 'Comida',
  agua: 'Agua',
  material: 'Material',
  herramienta: 'Herramienta',
  arma: 'Arma',
  municion: 'Munición',
  proteccion: 'Protección',
  medicina: 'Medicina',
  especial: 'Especial',
};

export const itemName = (k: string) => (isItemKey(k) ? ITEMS[k].name : k);

function Meter({ label, value, max, tone, warn }: { label: string; value: number; max: number; tone: string; warn?: boolean }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className={`meter${warn ? ' meter-warn' : ''}`}>
      <div className="meter-head">
        <span>{label}</span>
        <span className="num">
          {Math.round(value)}
          <span className="faint">/{max}</span>
        </span>
      </div>
      <div className="meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
        <div className={`meter-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const SEARCH_LABEL: Record<NonNullable<SelfDTO['search_here']>, string> = {
  alijo: 'Rebuscar en el alijo',
  lugar: 'Investigar el lugar',
  terreno: 'Buscar recursos',
  agotado: 'Zona rebuscada',
};

/** Medidores, estados y lo que se puede hacer donde está. */
export function SurvivalHud({ self, canAct }: { self: SelfDTO; canAct: boolean }) {
  const now = gameNow();
  const busy = self.busy;
  const busyLeft = busy ? Math.max(0, busy.until - now) : 0;
  return (
    <div className="survival">
      <div className="meters">
        <Meter label="Salud" value={self.hp} max={self.maxHp} tone="fill-hp" warn={self.hp / self.maxHp < 0.3} />
        <Meter label="Energía" value={self.energy} max={self.maxEnergy} tone="fill-energy" warn={self.energy <= 0} />
        <Meter label="Agua" value={self.water} max={100} tone="fill-water" warn={self.water < 25} />
        <Meter label="Comida" value={self.food} max={100} tone="fill-food" warn={self.food < 25} />
      </div>
      {self.status.length > 0 && (
        <ul className="status-chips" aria-label="Estados">
          {self.status.map((s) => (
            <li key={s.key} className={`chip chip-${s.key}`} title={STATUS_INFO[s.key].desc}>
              {STATUS_INFO[s.key].name}
              {s.until ? <span className="num faint"> {Math.max(0, Math.ceil((s.until - now) / 1000))} s</span> : null}
            </li>
          ))}
        </ul>
      )}
      <UrgentLine self={self} canAct={canAct} />
      {busy && (
        <div className="busy" aria-live="polite">
          <span>{busy.label}…</span>
          <span className="num faint">{Math.ceil(busyLeft / 1000)} s</span>
          <button className="btn btn-sm btn-ghost" disabled={!canAct} onClick={() => void doAct({ type: 'cancelar' })}>
            Parar
          </button>
        </div>
      )}
      {self.pursuit && !busy && (
        <div className="busy">
          <span>Persiguiendo para atacar</span>
          <button className="btn btn-sm btn-ghost" disabled={!canAct} onClick={() => void doAct({ type: 'cancelar' })}>
            Dejarlo
          </button>
        </div>
      )}
      <PlaceActions self={self} canAct={canAct} now={now} />
      {(self.fire_here || self.torch) && (
        <p className="small faint warm-note">{self.fire_here ? 'Junto al fuego: das calor y puedes cocinar o hervir.' : 'Llevas la antorcha encendida: ves de noche y das calor, pero se te ve.'}</p>
      )}
    </div>
  );
}

/** Botón de la acción que arregla lo más urgente. */
function adviceLabel(act: NonNullable<UrgentAdvice['act']>): string {
  if (act.type === 'beber') return 'Beber';
  if (act.type === 'postura') return 'Descansar';
  const k = act.item;
  const kind = isItemKey(k) ? ITEMS[k].kind : null;
  return kind === 'comida' ? 'Comer' : kind === 'agua' ? 'Beber' : 'Usar';
}

/**
 * Lo más urgente (0.9.3): con varios estados a la vez, una frase con lo que te puede matar antes y la acción que lo
 * arregla, en lugar de varios avisos rojos sin más.
 */
export function UrgentLine({ self, canAct }: { self: SelfDTO; canAct: boolean }) {
  const a = urgentAdvice(self);
  if (!a) return null;
  return (
    <div className="urgent" role="status">
      <span>{a.text}</span>
      {a.act && (
        <button className="btn btn-sm btn-gold" disabled={!canAct || (!!self.combat && a.act.type !== 'usar')} onClick={() => void doAct(a.act!)}>
          {adviceLabel(a.act)}
        </button>
      )}
    </div>
  );
}

/**
 * Lo que se puede hacer donde estás: buscar, beber, posturas, fuego y burla. En el panel y, en el móvil (0.9.2), en
 * la barra de acciones encima del mapa.
 */
export function PlaceActions({ self, canAct, now }: { self: SelfDTO; canAct: boolean; now: number }) {
  const busy = self.busy;
  const free = canAct && !self.combat;
  return (
    <div className="row-actions place-actions">
      <button
        className="btn btn-sm"
        disabled={!free || !self.search_here || self.search_here === 'agotado' || !!busy}
        title={self.search_here === 'agotado' ? 'Esta zona ya está rebuscada: muévete unas casillas' : self.search_here ? '' : 'Aquí no hay nada que buscar'}
        onClick={() => void doAct({ type: 'buscar' })}
      >
        {self.search_here ? SEARCH_LABEL[self.search_here] : 'Buscar'}
      </button>
      <button
        className="btn btn-sm"
        disabled={!free || !self.water_here || !!busy}
        title={self.water_here ? (self.water_here === 'turbia' ? 'Agua turbia: puede sentarte mal' : 'Agua limpia de manantial') : 'Acércate a una orilla, un río o un manantial'}
        onClick={() => void doAct({ type: 'beber' })}
      >
        {self.water_here === 'turbia' ? 'Beber (turbia)' : 'Beber'}
      </button>
      <button className="btn btn-sm" aria-pressed={self.stance === 'descansar'} disabled={!free} onClick={() => void doAct({ type: 'postura', stance: self.stance === 'descansar' ? 'normal' : 'descansar' })}>
        Descansar
      </button>
      <button className="btn btn-sm" aria-pressed={self.stance === 'vigilar'} disabled={!free} onClick={() => void doAct({ type: 'postura', stance: self.stance === 'vigilar' ? 'normal' : 'vigilar' })}>
        Vigilar
      </button>
      <button className="btn btn-sm" aria-pressed={self.stance === 'esconder'} disabled={!free} onClick={() => void doAct({ type: 'postura', stance: self.stance === 'esconder' ? 'normal' : 'esconder' })}>
        Esconderse
      </button>
      <FireButton self={self} free={free && !busy} />
      <TauntButton self={self} canAct={canAct} now={now} />
    </div>
  );
}

/**
 * Gesto de burla (0.9.1): al aire desde aquí, o a alguien desde su tarjeta. Lo ven quienes te ven y no cambia nada
 * del juego; escondido no se puede, y después hay que esperar unos segundos.
 */
function TauntButton({ self, canAct, now }: { self: SelfDTO; canAct: boolean; now: number }) {
  const left = self.tauntAt != null ? Math.max(0, self.tauntAt + TAUNT_COOLDOWN_MS - now) : 0;
  const hidden = self.stance === 'esconder';
  return (
    <button
      className="btn btn-sm"
      disabled={!canAct || hidden || left > 0 || !!self.busy}
      title={hidden ? 'Escondido te delatarías' : 'Tu gesto de burla: lo ve quien te ve. Te paras un momento.'}
      onClick={() => void doAct({ type: 'burla' })}
    >
      {left > 0 ? (
        <>
          Burlarse <span className="num faint">{Math.ceil(left / 1000)} s</span>
        </>
      ) : (
        'Burlarse'
      )}
    </button>
  );
}

/** Encender fuego (GDD §6): madera, yesca y con qué prenderlo. Dice qué falta en vez de esconder el botón. */
function FireButton({ self, free }: { self: SelfDTO; free: boolean }) {
  const has = (k: ItemKey) => self.inv.some((s) => s.k === k);
  const missing = [!has('madera') && 'madera', !has('yesca') && 'yesca', !FIRE_TOOLS.some(has) && 'encendedor o pedernal'].filter(Boolean) as string[];
  const why = self.fire_here ? 'Ya hay un fuego aquí' : missing.length ? `Te falta: ${missing.join(', ')}` : 'Da calor, luz y deja cocinar; su humo se ve a 25 casillas';
  return (
    <button className="btn btn-sm" disabled={!free || !!missing.length || !!self.fire_here} title={why} onClick={() => void doAct({ type: 'fuego' })}>
      Encender fuego
    </button>
  );
}

/** Inventario, fabricación y lo que hay en el suelo al alcance. */
export function InventoryPanel({ self, canAct, near, onAim }: { self: SelfDTO; canAct: boolean; near: DropDTO[]; onAim?: (item: string) => void }) {
  const [tab, setTab] = useState<'mochila' | 'fabricar'>('mochila');
  const [sel, setSel] = useState<string | null>(null);
  const free = canAct && !self.combat;
  const stack = sel ? self.inv.find((s) => s.k === sel) : undefined;
  const def = stack && isItemKey(stack.k) ? ITEMS[stack.k] : null;
  const inv = self.inv as Stack[];
  // 0.9.3: menos papeleo. Recetas posibles primero, lo mejor para ponerse de un toque y qué sobra si vas lleno.
  const recipes = RECIPE_KEYS.map((k) => ({ k, problem: recipeProblem(RECIPES[k], inv, self.ingenio, self.maxKg, !!self.fire_here) }));
  const ready = recipes.filter((r) => !r.problem);
  const later = recipes.filter((r) => r.problem);
  const best = bestGear(self.inv, self.eq);
  const full = self.inv.length >= self.slots || self.kg > self.maxKg;
  const spare = full ? spareItem(self.inv, self.eq) : null;
  const recipeRow = (k: (typeof RECIPE_KEYS)[number], problem: string | null) => {
    const r = RECIPES[k];
    return (
      <li key={k} className={problem ? 'locked' : ''}>
        <div>
          <strong className="small">{r.name}</strong>
          <span className="small faint">
            {' '}
            · {Object.entries(r.inputs)
              .map(([i, n]) => `${itemName(i).toLowerCase()}${(n ?? 0) > 1 ? ` ×${n}` : ''}`)
              .join(', ')}
            {r.tool ? ` · con ${r.tool.map((t) => itemName(t).toLowerCase()).join(' o ')}` : ''}
            {r.station === 'fuego' ? ' · junto a un fuego' : ''}
          </span>
          {problem && <div className="small faint">{problem}</div>}
        </div>
        <button className="btn btn-sm" disabled={!free || !!problem || !!self.busy} onClick={() => void doAct({ type: 'fabricar', recipe: k })}>
          {r.secs} s
        </button>
      </li>
    );
  };
  return (
    <section className="panel inv-panel" aria-label="Inventario">
      <div className="inv-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'mochila'} className="tab" onClick={() => setTab('mochila')}>
          Inventario <span className="num faint">{self.inv.length}/{self.slots}</span>
        </button>
        <button role="tab" aria-selected={tab === 'fabricar'} className="tab" onClick={() => setTab('fabricar')}>
          Fabricar {ready.length > 0 && <span className="num faint">({ready.length})</span>}
        </button>
        <span className={`num small inv-kg${self.kg > self.maxKg ? ' over' : ''}`} title={self.kg > self.maxKg ? 'Sobrecarga: vas más lento y te cansas' : 'Peso que llevas'}>
          {self.kg.toFixed(1)}/{self.maxKg} kg
        </span>
      </div>
      {tab === 'mochila' ? (
        <>
          {(best.weapon || best.armor) && (
            <div className="inv-hint">
              <span className="small">Llevas algo mejor de lo que tienes puesto: {[best.weapon, best.armor].filter(Boolean).map((k) => itemName(k!).toLowerCase()).join(' y ')}.</span>
              <button
                className="btn btn-sm btn-gold"
                disabled={!free}
                onClick={() => {
                  void (async () => {
                    if (best.weapon) await doAct({ type: 'equipar', item: best.weapon });
                    if (best.armor) await doAct({ type: 'equipar', item: best.armor });
                  })();
                }}
              >
                Ponerte lo mejor
              </button>
            </div>
          )}
          {spare && (
            <div className="inv-hint">
              <span className="small">{self.kg > self.maxKg ? 'Vas sobrecargado' : 'Vas lleno'}: te sobra {itemName(spare).toLowerCase()}.</span>
              <button className="btn btn-sm" disabled={!canAct} onClick={() => void doAct({ type: 'tirar', item: spare, n: self.inv.find((s) => s.k === spare)?.n ?? 1 })}>
                Tirarlo
              </button>
            </div>
          )}
          {self.inv.length === 0 ? (
            <p className="small faint">Vacío. Busca recursos, investiga los lugares o corre al alijo del Obelisco.</p>
          ) : (
            <ul className="inv-grid">
              {self.inv.map((s, i) => {
                const d = isItemKey(s.k) ? ITEMS[s.k] : null;
                const equipped = self.eq.w === s.k || self.eq.a === s.k;
                return (
                  <li key={`${s.k}-${i}`}>
                    <button className={`inv-slot kind-${d?.kind ?? 'material'}${sel === s.k ? ' sel' : ''}${equipped ? ' equipped' : ''}`} onClick={() => setSel(sel === s.k ? null : s.k)} aria-pressed={sel === s.k}>
                      <span className="inv-name">{itemName(s.k)}</span>
                      <span className="num faint">{s.n > 1 ? `×${s.n}` : s.u !== undefined ? `${s.u} usos` : equipped ? 'en uso' : ''}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {def && stack && (
            <div className="inv-detail">
              <p className="small">
                <strong>{def.name}</strong> <span className="faint">· {KIND_LABEL[def.kind]} · {def.kg} kg</span>
              </p>
              <p className="small faint">{def.desc}</p>
              {def.kind === 'material' && usesOf(def.key).length > 0 && <p className="small faint">Sirve para: {usesOf(def.key).join(', ').toLowerCase()}.</p>}
              <div className="row-actions">
                {(def.kind === 'comida' || def.kind === 'agua' || def.kind === 'medicina' || def.key === 'veneno') && (
                  <button className="btn btn-sm btn-gold" disabled={!free} onClick={() => void doAct({ type: 'usar', item: stack.k })}>
                    {def.kind === 'comida' ? 'Comer' : def.kind === 'agua' ? 'Beber' : def.key === 'veneno' ? 'Untar el arma' : 'Usar'}
                  </button>
                )}
                {(def.kind === 'arma' || def.kind === 'proteccion') && (
                  <button className="btn btn-sm btn-gold" disabled={!free} onClick={() => void doAct({ type: 'equipar', item: stack.k })}>
                    {self.eq.w === stack.k || self.eq.a === stack.k ? 'Quitar' : def.kind === 'arma' ? 'Empuñar' : 'Ponérsela'}
                  </button>
                )}
                {(def.key === 'trampaLazo' || def.key === 'trampaPinchos') && (
                  <button className="btn btn-sm btn-gold" disabled={!free || !!self.busy} title={`Trampas puestas: ${self.traps ?? 0} de ${self.trapMax ?? 2} (la más antigua se desmonta)`} onClick={() => void doAct({ type: 'trampa', item: stack.k })}>
                    Poner aquí
                  </button>
                )}
                {def.key === 'refugio' && (
                  <button className="btn btn-sm btn-gold" disabled={!free || !!self.busy} onClick={() => void doAct({ type: 'montar' })}>
                    Montar aquí
                  </button>
                )}
                {(def.key === 'bengala' || def.key === 'explosivo') && onAim && (
                  <button className="btn btn-sm btn-gold" disabled={!free} onClick={() => onAim(stack.k)}>
                    Lanzar…
                  </button>
                )}
                {def.key === 'humo' && (
                  <button className="btn btn-sm btn-gold" disabled={!canAct} title={self.combat ? 'En pleno combate: escapas entre el humo' : 'Una nube a tus pies que tapa la vista 25 s'} onClick={() => void doAct({ type: 'usar', item: 'humo' })}>
                    {self.combat ? 'Escapar entre el humo' : 'Usar'}
                  </button>
                )}
                {def.key === 'antorcha' && (
                  <button className="btn btn-sm btn-gold" disabled={!free} onClick={() => void doAct({ type: 'usar', item: 'antorcha' })}>
                    {self.torch ? 'Apagar' : 'Encender'}
                  </button>
                )}
                {def.key === 'mapaSector' && (
                  <button className="btn btn-sm btn-gold" disabled={!free} onClick={() => void doAct({ type: 'usar', item: 'mapaSector' })}>
                    Estudiar el mapa
                  </button>
                )}
                <button
                  className="btn btn-sm"
                  disabled={!canAct}
                  onClick={() => {
                    void doAct({ type: 'tirar', item: stack.k, n: stack.n });
                    setSel(null);
                  }}
                >
                  Tirar
                </button>
              </div>
            </div>
          )}
          {near.length > 0 && (
            <div className="near-drops">
              <p className="small faint">En el suelo, a tu lado:</p>
              <ul>
                {near.map((d) => (
                  <li key={d.id}>
                    <button className="btn btn-sm" disabled={!free} onClick={() => void doAct({ type: 'recoger', drop: d.id })}>
                      Recoger {itemName(d.k)}
                      {d.n > 1 ? ` ×${d.n}` : ''}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <div className="recipes-wrap">
          {ready.length === 0 && <p className="small faint">Ahora no puedes fabricar nada: abajo, lo que le falta a cada receta.</p>}
          <ul className="recipes">{ready.map((r) => recipeRow(r.k, null))}</ul>
          {later.length > 0 && (
            <details className="recipes-later">
              <summary className="small">Te falta algo ({later.length})</summary>
              <ul className="recipes">{later.map((r) => recipeRow(r.k, r.problem))}</ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

const CHOICE_LABEL: Record<CombatChoice, string> = {
  atacar: 'Atacar',
  brutal: 'Golpe brutal',
  defender: 'Defender',
  esquivar: 'Esquivar',
  contraataque: 'Contraataque',
  acercarse: 'Acercarse',
  alejarse: 'Alejarse',
  huir: 'Huir',
  intimidar: 'Intimidar',
  curarse: 'Curarse',
  tregua: 'Pedir tregua',
};

const CHOICE_HINT: Partial<Record<CombatChoice, string>> = {
  defender: '−50 % de daño; tu siguiente golpe, +20 %',
  esquivar: 'Esquiva ×2,5; cuesta 12 de energía',
  huir: 'Si sale bien, te alejas; si no, te golpean por la espalda',
  tregua: 'Si los dos la piden, el combate acaba',
  curarse: 'Gasta un botiquín o unas vendas',
};

/** Panel de combate (GDD §9.10): rival, salud, distancia, ronda, acciones y desarrollo. */
export function CombatPanel({ self, me, actors, canAct }: { self: SelfDTO; me: ActorView; actors: Record<string, ActorView>; canAct: boolean }) {
  const c = self.combat!;
  const foe = actors[c.foe];
  const left = Math.max(0, Math.ceil((c.nextAt - gameNow()) / 1000));
  const names = (ids: string[]) => ids.map((id) => actors[id]?.name ?? '¿?').join(', ');
  return (
    <section className="panel combat-panel" aria-label="Combate" aria-live="polite">
      <div className="combat-head">
        <h2 className="display">{c.support ? 'Apoyas en un combate' : 'Combate'}</h2>
        <span className="num small faint">
          Ronda {c.round} · {c.distance === 'cerca' ? 'cuerpo a cuerpo' : 'a distancia'} · {left} s
        </span>
      </div>
      <div className="combat-vs">
        <div className="combat-side">
          <Portrait portrait={me.portrait} look={me.look} color={me.color} frame="sencillo" size={40} />
          <div className="combat-bars">
            <strong className="small">{me.name}</strong>
            <div className="meter-track">
              <div className="meter-fill fill-hp" style={{ width: `${(self.hp / self.maxHp) * 100}%` }} />
            </div>
            <div className="meter-track thin">
              <div className="meter-fill fill-energy" style={{ width: `${(self.energy / self.maxEnergy) * 100}%` }} />
            </div>
          </div>
        </div>
        <span className="combat-x display" aria-hidden>
          ×
        </span>
        <div className="combat-side">
          {foe && <Portrait portrait={foe.portrait} look={foe.look} color={foe.color} frame="sencillo" size={40} />}
          <div className="combat-bars">
            <strong className="small">{foe?.name ?? 'Rival'}</strong>
            <div className="meter-track">
              <div className="meter-fill fill-hp foe" style={{ width: `${c.foeHp * 100}%` }} />
            </div>
            {foe?.weapon && <span className="small faint">{itemName(foe.weapon)}</span>}
          </div>
        </div>
      </div>
      {c.roster && c.roster.length > 2 ? (
        <ul className="combat-roster" aria-label="Quién pelea">
          {c.roster.map((f) => (
            <li key={f.id} className={f.mine ? 'mine' : 'foe'}>
              <span className="small roster-name">
                {actors[f.id]?.name ?? '¿?'}
                <span className="faint"> · {f.vs ? `contra ${actors[f.vs]?.name ?? '¿?'}` : 'flanquea'}</span>
              </span>
              <span className="meter-track" aria-label={`Salud de ${actors[f.id]?.name ?? '¿?'}`}>
                <span className={`meter-fill fill-hp${f.mine ? '' : ' foe'}`} style={{ width: `${f.hp * 100}%`, display: 'block' }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        (c.allies.length > 0 || c.enemies.length > 0) && (
          <p className="small faint">
            {c.allies.length > 0 && <>Contigo: {names(c.allies)}. </>}
            {c.enemies.length > 0 && <>Con tu rival: {names(c.enemies)}.</>}
          </p>
        )
      )}
      <CombatChoices self={self} canAct={canAct} />
      <p className="small faint combat-note">{c.support ? 'Flanqueas: sumas tu golpe al de tu bando y nadie te encara, pero no eliges la acción. Si cae alguien, te toca.' : c.chosen ? 'Se repite cada ronda hasta que elijas otra cosa.' : 'Sin elegir, decide tu estrategia de combate.'}</p>
      {c.log.length > 0 && (
        <ol className="combat-log">
          {c.log.map((l, i) => (
            <li key={`${c.round}-${i}`}>{l}</li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Lo que eliges en cada ronda (en el panel de combate y, en el móvil, en la barra de encima del mapa). */
export function CombatChoices({ self, canAct }: { self: SelfDTO; canAct: boolean }) {
  const c = self.combat!;
  return (
    <div className="combat-actions">
      {c.can.map((ch) => (
        <button
          key={ch}
          className={`btn btn-sm${c.chosen === ch ? ' btn-gold' : ''}${ch === 'huir' ? ' btn-danger' : ''}`}
          aria-pressed={c.chosen === ch}
          title={CHOICE_HINT[ch]}
          disabled={!canAct}
          onClick={() => void doAct({ type: 'combate', choice: ch })}
        >
          {c.support && ch === 'huir' ? 'Retirarse' : CHOICE_LABEL[ch]}
        </button>
      ))}
    </div>
  );
}

/** Lo que te proponen, en pocas palabras (para la barra del móvil). */
export function offerShort(o: SelfDTO['offers'][number]): string {
  if (o.kind === 'pacto') return `pacto de ${o.min ?? 5} min`;
  if (o.kind === 'trueque') return `${itemName(o.give ?? '').toLowerCase()} por tu ${itemName(o.get ?? '').toLowerCase()}`;
  return 'alianza';
}

/** Propuestas de alianza que te han hecho (y la tuya, mientras espera respuesta). */
export function Offers({ self, actors, canAct, me }: { self: SelfDTO; actors: Record<string, ActorView>; canAct: boolean; me: string }) {
  if (!self.offers.length) return null;
  const now = gameNow();
  return (
    <section className="panel offer-box" aria-live="polite">
      {self.offers.map((o) => {
        const left = Math.max(0, Math.ceil((o.expiresAt - now) / 1000));
        if (o.from === me) {
          return (
            <p key={o.id} className="small">
              Esperando respuesta de {actors[o.to]?.name ?? '¿?'} <span className="num faint">({left} s)</span>
            </p>
          );
        }
        const what =
          o.kind === 'pacto' ? (
            <>
              te propone un pacto de no agresión de <span className="num">{o.min ?? 5}</span> min.
            </>
          ) : o.kind === 'trueque' ? (
            <>
              te ofrece {itemName(o.give ?? '').toLowerCase()} a cambio de tu {itemName(o.get ?? '').toLowerCase()}.
            </>
          ) : (
            <>te propone una alianza.</>
          );
        return (
          <div key={o.id}>
            <p>
              <strong>{actors[o.from]?.name ?? 'Alguien'}</strong> {what} <span className="num small faint">{left} s</span>
            </p>
            <div className="row-actions">
              <button className="btn btn-gold btn-sm" disabled={!canAct} onClick={() => void doAct({ type: 'responder', offer: o.id, yes: true })}>
                Aceptar
              </button>
              <button className="btn btn-sm" disabled={!canAct} onClick={() => void doAct({ type: 'responder', offer: o.id, yes: false })}>
                Rechazar
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Acciones sobre otro participante desde su tarjeta: atacar (o traicionar, o romper un pacto), aliarse, pactar,
 * hacer un trueque, contarle lo que sabes, robarle, liberarle, abandonar la alianza y dar objetos.
 */
export function CardActions({ actor, self, canAct, near, adjacent, onDone }: { actor: ActorView; self: SelfDTO; canAct: boolean; near: boolean; adjacent: boolean; onDone: () => void }) {
  const [give, setGive] = useState<string>('');
  const [min, setMin] = useState<number>(10);
  const [offer, setOffer] = useState<string>('');
  const [want, setWant] = useState<string>('');
  if (!actor.alive || !actor.seen) return null;
  const free = canAct && !self.combat;
  const ally = !!actor.ally;
  const pact = self.pacts?.find((p) => p.with === actor.id);
  const trapped = actor.fx?.includes('atrapado');
  const run = (p: Act) => void doAct(p).then((r) => r.ok && onDone());
  const mine = [...new Set(self.inv.map((s) => s.k))];
  return (
    <div className="pcard-actions">
      {pact && (
        <p className="small pact-note">
          Pacto de no agresión: <span className="num">{Math.max(0, Math.ceil((pact.until - gameNow()) / 60_000))}</span> min. Atacarle lo rompe y se sabe.
        </p>
      )}
      <div className="row-actions">
        <button
          className={`btn btn-sm ${ally || pact ? 'btn-danger' : 'btn-gold'}`}
          disabled={!free}
          onClick={() => run({ type: 'atacar', target: actor.id })}
          title={ally ? 'Romper la alianza a traición: −30 de reputación' : pact ? 'Romper el pacto: −15 de reputación y lo sabrá toda la arena' : 'Si está lejos, vas a por él y atacas al alcanzarle'}
        >
          {ally ? 'Traicionar' : pact ? 'Romper el pacto y atacar' : 'Atacar'}
        </button>
        {ally ? (
          <button className="btn btn-sm" disabled={!canAct} onClick={() => run({ type: 'abandonar' })} title="Salir de la alianza: −5 de reputación">
            Abandonar la alianza
          </button>
        ) : (
          <button className="btn btn-sm" disabled={!canAct} onClick={() => run({ type: 'aliarse', target: actor.id })}>
            Proponer alianza
          </button>
        )}
        {(ally || near) && (
          <button className="btn btn-sm" disabled={!canAct} title="Le pasas las regiones que conoces y las trampas que has visto: +3 de reputación" onClick={() => run({ type: 'informar', target: actor.id })}>
            Contarle lo que sé
          </button>
        )}
        {trapped && adjacent && (
          <button className="btn btn-sm btn-gold" disabled={!free} onClick={() => run({ type: 'liberar', target: actor.id })}>
            Liberarle (4 s)
          </button>
        )}
        <button className="btn btn-sm" disabled={!canAct || self.stance === 'esconder' || (self.tauntAt != null && gameNow() - self.tauntAt < TAUNT_COOLDOWN_MS)} title="Tu gesto de burla, dirigido a él: lo ve quien os ve a los dos" onClick={() => run({ type: 'burla', target: actor.id })}>
          Burlarse
        </button>
        {adjacent && (
          <button className={`btn btn-sm${ally ? ' btn-danger' : ''}`} disabled={!free || self.energy < 10} title={ally ? 'Robar a un aliado es traición' : 'Sigilo contra su Instinto: si te pilla, te ataca. 10 de energía'} onClick={() => run({ type: 'robar', target: actor.id })}>
            Robar
          </button>
        )}
      </div>
      {!ally && !pact && (
        <div className="row-actions give-row">
          <select className="select" value={min} onChange={(e) => setMin(Number(e.target.value))} aria-label="Duración del pacto">
            {PACT_MINUTES.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
          <button className="btn btn-sm" disabled={!canAct} title="Ninguno puede atacar al otro sin romperlo (y romperlo se sabe)" onClick={() => run({ type: 'pacto', target: actor.id, min: min as 5 | 10 | 15 })}>
            Proponer pacto
          </button>
        </div>
      )}
      {near && mine.length > 0 && (
        <div className="row-actions give-row trade-row">
          <select className="select" value={offer} onChange={(e) => setOffer(e.target.value)} aria-label="Lo que das en el trueque">
            <option value="">Doy…</option>
            {mine.map((k) => (
              <option key={k} value={k}>
                {itemName(k)}
              </option>
            ))}
          </select>
          <select className="select" value={want} onChange={(e) => setWant(e.target.value)} aria-label="Lo que pides en el trueque">
            <option value="">Pido…</option>
            {ITEM_KEYS.filter((k) => k !== offer).map((k) => (
              <option key={k} value={k}>
                {ITEMS[k].name}
              </option>
            ))}
          </select>
          <button className="btn btn-sm" disabled={!canAct || !offer || !want} title="Si acepta, se cambian los dos a la vez (o ninguno)" onClick={() => run({ type: 'trueque', target: actor.id, give: offer, get: want })}>
            Trueque
          </button>
        </div>
      )}
      {ally && near && self.inv.length > 0 && (
        <div className="row-actions give-row">
          <select className="select" value={give} onChange={(e) => setGive(e.target.value)} aria-label="Objeto para dar">
            <option value="">Dar un objeto…</option>
            {[...new Set(self.inv.map((s) => s.k))].map((k) => (
              <option key={k} value={k}>
                {itemName(k as ItemKey)}
              </option>
            ))}
          </select>
          <button className="btn btn-sm" disabled={!canAct || !give} onClick={() => run({ type: 'dar', target: actor.id, item: give })}>
            Dar
          </button>
        </div>
      )}
    </div>
  );
}
