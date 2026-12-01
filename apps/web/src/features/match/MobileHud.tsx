import { STATUS_INFO, urgentAdvice, type SelfDTO } from '@ceniza/shared';

/**
 * Resumen de los medidores encima del mapa en el móvil (en escritorio no se ve: están en el panel). Así no hay
 * que bajar hasta el panel para saber cómo va uno; cada barra lleva su número y su nombre (no solo el color).
 */
export function MobileHud({ self }: { self: SelfDTO }) {
  const bars: [string, number, number, string, boolean][] = [
    ['Salud', self.hp, self.maxHp, 'fill-hp', self.hp / self.maxHp < 0.3],
    ['Energía', self.energy, self.maxEnergy, 'fill-energy', self.energy <= 0],
    ['Agua', self.water, 100, 'fill-water', self.water < 25],
    ['Comida', self.food, 100, 'fill-food', self.food < 25],
  ];
  const urgent = urgentAdvice(self);
  const worst = self.status.find((s) => ['sangrado', 'envenenado', 'quemado', 'frio', 'atrapado', 'aturdido', 'fractura', 'panico'].includes(s.key));
  return (
    <div className="mobile-hud" role="group" aria-label="Tus medidores">
      {bars.map(([label, v, max, tone, warn]) => (
        <div key={label} className={`mhud-bar${warn ? ' warn' : ''}`}>
          <span className="mhud-label">{label}</span>
          <span className="mhud-track">
            <span className={`mhud-fill ${tone}`} style={{ width: `${Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100))}%` }} />
          </span>
          <span className="mhud-num num">{Math.round(v)}</span>
        </div>
      ))}
      <div className="mhud-foot">
        <span className="num">{self.favor ?? 0}</span> de favor
        {worst && <span className="mhud-status"> · {STATUS_INFO[worst.key].name}</span>}
      </div>
      {/* 0.9.3: lo más urgente, en una frase (los botones están en la barra de abajo y en el panel). */}
      {urgent && <div className="mhud-urgent">{urgent.text}</div>}
    </div>
  );
}
