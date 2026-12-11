import { useEffect, useRef, useState } from 'react';
import { appearanceOf, type Character } from '@ceniza/shared';
import { Portrait } from '../../components/ui';
import { webgl } from '../accion/webgl';
import type { ModoVitrina, Vitrina } from '../accion/tres/vitrina';

export type PreviewMode = 'andar' | 'presentar' | 'celebrar' | 'burla';

/**
 * Vista previa del editor en 3D, tal cual sale en la partida. Mientras se descarga el 3D (o si el navegador no
 * tiene WebGL, o falla) se ve su retrato.
 */
export function Preview3D({ c, size = 150, mode = 'andar' }: { c: Character; size?: number; mode?: PreviewMode }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const vitrina = useRef<Vitrina | null>(null);
  const [listo, setListo] = useState(false);
  const aspecto = appearanceOf({ portrait: c.portrait, color: c.color, district: c.district ?? 1, gender: c.gender, name: c.name, look: c.look });
  const firma = JSON.stringify(aspecto);
  const ultimo = useRef(aspecto);
  ultimo.current = aspecto;
  const modo = useRef<ModoVitrina>(mode);
  modo.current = mode;

  useEffect(() => {
    const el = lienzo.current;
    if (!el || webgl() === 'no') return;
    let vivo = true;
    import('../accion/tres/vitrina')
      .then((m) => m.crearVitrina(el, size, size * 1.25))
      .then((v) => {
        if (!vivo) {
          v.destruir();
          return;
        }
        v.ponerAspecto(ultimo.current);
        v.ponerModo(modo.current);
        vitrina.current = v;
        setListo(true);
      })
      .catch((e: unknown) => console.warn('Vista previa sin 3D:', e));
    return () => {
      vivo = false;
      vitrina.current?.destruir();
      vitrina.current = null;
      setListo(false);
    };
  }, [size]);

  useEffect(() => {
    vitrina.current?.ponerAspecto(ultimo.current);
  }, [firma, listo]);

  useEffect(() => {
    vitrina.current?.ponerModo(mode);
  }, [mode, listo]);

  return (
    <div className="preview3d" style={{ width: size, height: size * 1.25 }}>
      {!listo && (
        <div className="preview3d-espera">
          <Portrait portrait={c.portrait} look={c.look} color={c.color} frame={c.frame} size={Math.round(size * 0.7)} />
        </div>
      )}
      <canvas
        ref={lienzo}
        className="figure-preview preview3d-lienzo"
        data-listo={listo ? '3d' : undefined}
        style={{ width: size, height: size * 1.25, visibility: listo ? 'visible' : 'hidden' }}
        role="img"
        aria-label="Así se verá tu personaje en la partida"
      />
    </div>
  );
}
