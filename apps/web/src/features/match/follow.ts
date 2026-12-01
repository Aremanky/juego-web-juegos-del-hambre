import type { ActorView } from '@ceniza/shared';

/**
 * Cámara de quien mira (0.9.3): a quién enfocar. «accion» busca lo más movido: un combate (y no lo suelta mientras
 * dure) y, si no hay, la pareja de vivos más cercana entre sí, que es donde suele pasar algo. Se reconsidera cada
 * pocos segundos para que la cámara no dé bandazos.
 */
export function followTarget(actors: Record<string, ActorView>, follow: string, current: string | null, now: number, pickedAt: number): { id: string | null; pickedAt: number } {
  const live = Object.values(actors).filter((a) => a.alive && a.seen);
  if (follow !== 'accion') return { id: live.some((a) => a.id === follow) ? follow : null, pickedAt };
  const cur = current ? live.find((a) => a.id === current) : undefined;
  if (cur?.act === 'combate') return { id: cur.id, pickedAt };
  const fighting = live.find((a) => a.act === 'combate');
  if (fighting) return { id: fighting.id, pickedAt: now };
  if (cur && now - pickedAt < 6000) return { id: cur.id, pickedAt };
  let best: { id: string; d: number } | null = null;
  for (const a of live)
    for (const b of live) {
      if (a.id >= b.id) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!best || d < best.d) best = { id: a.id, d };
    }
  return { id: best?.id ?? live[0]?.id ?? null, pickedAt: now };
}
