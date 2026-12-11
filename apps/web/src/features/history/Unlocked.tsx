import { ACHIEVEMENTS, isAchievementKey } from '@ceniza/shared';

/** Logros que se estrenan en un episodio, con la pieza que desbloquea cada uno. */
export function Unlocked({ keys, title = 'Logros nuevos' }: { keys: readonly string[]; title?: string }) {
  const list = keys.filter(isAchievementKey);
  if (!list.length) return null;
  return (
    <div className="ep-unlocked" role="status">
      <h3>{title}</h3>
      <ul>
        {list.map((k) => (
          <li key={k}>
            <strong>{ACHIEVEMENTS[k].name}</strong>
            <span className="small muted">Desbloquea: {ACHIEVEMENTS[k].piece.label.toLowerCase()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
