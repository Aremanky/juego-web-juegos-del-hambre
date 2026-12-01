import { useEffect, useState } from 'react';
import { detectCaps, type GpuCaps } from './caps';

/** Lo que puede hacer la GPU de este navegador (se mide una vez por sesión). */
export function useGpuCaps(enabled = true): GpuCaps | null {
  const [caps, setCaps] = useState<GpuCaps | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void detectCaps().then((c) => alive && setCaps(c));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return caps;
}
