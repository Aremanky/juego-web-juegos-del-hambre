import { useEffect, useRef, useState } from 'react';
import { photoUrl, type Look } from '@ceniza/shared';
import { errorMessage } from '../../lib/api';
import { usePhotos } from '../../lib/queries';
import { modeFor, whyNot } from '../../gpu/caps';
import { loadSquare, parseFace, progressText, type Progress } from '../../gpu/client';
import { lookFromParsing, type FacePoints } from '../../gpu/faceAnalysis';
import { useGpuCaps } from '../../gpu/useCaps';
import { loadPixels, lookFromPixels } from './photoLook';

/**
 * «Crear desde una foto» (GDD §5.9). Con la GPU (o por WASM), el modelo de partes de la cara da los puntos de la cara
 * y los rasgos: forma, ojos, cejas, nariz, boca, orejas, pelo con su largo, volumen y flequillo, barba, gafas, gorro y
 * joyas. Sin modelos, el análisis básico de la 0.9 (piel, pelo y barba).
 */
export function FromPhoto({ onLook }: { onLook: (l: Look) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [seen, setSeen] = useState<{ url: string; points: FacePoints } | null>(null);
  const { data: photos } = usePhotos(open);
  const caps = useGpuCaps(open);
  const mode = caps ? modeFor('cara', caps) : null;

  const analyze = async (id: string, v: number) => {
    setBusy(true);
    setMsg(null);
    setSeen(null);
    const url = photoUrl(id, 'avatar', v);
    let why = '';
    try {
      if (mode) {
        const img = await loadSquare(url, 512);
        const r = await parseFace(img, mode, setProgress);
        const res = lookFromParsing({ width: r.width, height: r.height, labels: r.labels }, img);
        if (res) {
          onLook(res.look);
          setSeen({ url, points: res.points });
          setMsg(`Leído con ${mode.device === 'webgpu' ? 'la GPU' : 'el procesador (sin WebGPU)'}: ${res.notes.join(', ').toLowerCase()}.${res.check.length ? ` Revisa ${res.check.join(' y ')}.` : ''}`);
          setOpen(false);
          return;
        }
        why = 'No se ha encontrado una cara clara: se hace el análisis básico. ';
      }
    } catch (e) {
      why = `El modelo de la cara ha fallado (${errorMessage(e)}): se hace el análisis básico. `;
    } finally {
      setProgress(null);
    }
    try {
      const r = lookFromPixels(await loadPixels(url));
      onLook(r.look);
      setMsg(`${why}Tomado de la foto: ${r.notes.join(', ').toLowerCase()}. Revisa los ojos, la forma de la cara y los complementos: no se leen bien sin el modelo.`);
      setOpen(false);
    } catch (e) {
      setMsg(`No se ha podido leer la foto: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-sm">
      <button type="button" className="btn btn-sm btn-gold" onClick={() => setOpen(!open)} aria-expanded={open}>
        Crear desde una foto
      </button>
      {open && (
        <>
          {caps && (
            <p className="hint">
              {mode
                ? `Con ${mode.device === 'webgpu' ? 'la GPU' : 'el procesador'}: puntos de la cara, forma, ojos, pelo, barba, gafas y complementos. La primera vez baja el modelo (unos 170 MB).`
                : `Análisis básico (piel, pelo y barba): ${whyNot('cara', caps)?.toLowerCase()}.`}
            </p>
          )}
          <div className="photo-pick" role="group" aria-label="Elige una de tus fotos">
            {!photos?.length ? (
              <p className="hint">Sube antes una foto en «Fotos».</p>
            ) : (
              photos.map((p) => (
                <button key={p.id} type="button" className="photo-pick-item" disabled={busy} onClick={() => void analyze(p.id, p.v)} title={p.label || 'Foto'}>
                  <img src={photoUrl(p.id, 'marker', p.v)} alt={p.label || 'Foto'} width={56} height={56} />
                </button>
              ))
            )}
          </div>
        </>
      )}
      {progress && (
        <p className="hint" role="status" aria-live="polite">
          {progressText(progress)}
        </p>
      )}
      {seen && <FacePointsView url={seen.url} points={seen.points} />}
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

/** La foto con los puntos de la cara que ha encontrado el modelo: así se ve qué ha leído. */
function FacePointsView({ url, points }: { url: string; points: FacePoints }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d')!;
    const S = c.width;
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight);
      g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, S, S);
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(95,227,208,0.9)';
      g.beginPath();
      points.contour.forEach((r, i) => (i ? g.lineTo(r.l * S, r.y * S) : g.moveTo(r.l * S, r.y * S)));
      for (let i = points.contour.length - 1; i >= 0; i--) g.lineTo(points.contour[i].r * S, points.contour[i].y * S);
      g.closePath();
      g.stroke();
      const dot = (p: { x: number; y: number } | null, color: string) => {
        if (!p) return;
        g.fillStyle = color;
        g.strokeStyle = '#0b0f10';
        g.beginPath();
        g.arc(p.x * S, p.y * S, 3.2, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      };
      for (const p of [points.eyeL, points.eyeR]) dot(p, '#5fe3d0');
      for (const p of [points.browL, points.browR]) dot(p, '#c9a24b');
      dot(points.noseTip, '#f26a2e');
      for (const p of [points.mouthL, points.mouthR]) dot(p, '#c2263a');
      dot(points.chin, '#efe7da');
      for (const p of [points.earL, points.earR]) dot(p, '#b3aa9c');
    };
    img.src = url;
  }, [url, points]);
  return <canvas ref={ref} width={168} height={168} className="face-points" role="img" aria-label="Tu foto con los puntos de la cara que se han leído: ojos, cejas, nariz, boca, barbilla y contorno" />;
}
