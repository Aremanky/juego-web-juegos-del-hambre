import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { photoUrl, type PhotoDTO } from '@ceniza/shared';
import { api, errorMessage } from '../../lib/api';
import { keys } from '../../lib/queries';
import { toast } from '../../stores/toast';
import { modeFor, whyNot } from '../../gpu/caps';
import { loadSquare, pngOf, progressText, stylizePortrait, type Progress } from '../../gpu/client';
import type { Pixels } from '../../gpu/protocol';
import { useGpuCaps } from '../../gpu/useCaps';

/**
 * Retrato estilizado (GDD §17): la foto pintada con un modelo pequeño (unos 9 MB) en la GPU del jugador, o por WASM.
 * El resultado se guarda como una foto nueva de la biblioteca: se usa igual que las demás (retrato, victoria…).
 */
export function StylizePortrait({ photo }: { photo: PhotoDTO }) {
  const qc = useQueryClient();
  const caps = useGpuCaps();
  const mode = caps ? modeFor('estilo', caps) : null;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [out, setOut] = useState<Pixels | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c || !out) return;
    c.width = out.width;
    c.height = out.height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out.data), out.width, out.height), 0, 0);
  }, [out]);

  const paint = async () => {
    if (!mode) return;
    setBusy(true);
    try {
      const img = await loadSquare(photoUrl(photo.id, 'avatar', photo.v), 512);
      setOut(await stylizePortrait(img, mode, setProgress));
    } catch (e) {
      toast.error(`No se ha podido pintar: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const keep = async () => {
    if (!out) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('label', `${photo.label || 'Retrato'} (pintado)`.slice(0, 40));
      fd.append('tags', JSON.stringify(['pintado']));
      fd.append('file', await pngOf(out), 'retrato-pintado.png');
      await api.upload<{ photo: PhotoDTO }>('/api/photos', fd);
      await qc.invalidateQueries({ queryKey: keys.photos });
      toast.success('Retrato pintado guardado en tu biblioteca');
      setOut(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="stack-sm" aria-label="Retrato pintado">
      <div className="row-wrap">
        <button type="button" className="btn btn-sm" disabled={!mode || busy} onClick={() => void paint()}>
          Pintar este retrato
        </button>
        {out && (
          <button type="button" className="btn btn-sm btn-gold" disabled={busy} onClick={() => void keep()}>
            Guardar como foto nueva
          </button>
        )}
      </div>
      {caps && !mode && <p className="hint">Para pintar el retrato: {whyNot('estilo', caps)?.toLowerCase()}.</p>}
      {mode && !out && !progress && <p className="hint">Lo pinta {mode.device === 'webgpu' ? 'la GPU' : 'el procesador'} de este equipo; la foto no sale de aquí.</p>}
      {progress && (
        <p className="hint" role="status" aria-live="polite">
          {progressText(progress)}
        </p>
      )}
      {out && <canvas ref={ref} className="stylized-preview" role="img" aria-label="Tu retrato pintado" />}
    </section>
  );
}
