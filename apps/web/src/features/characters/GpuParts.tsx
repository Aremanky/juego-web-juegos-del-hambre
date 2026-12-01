import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PIECE_PX, PIECE_SLOTS, PIECE_SLOT_HINT, PIECE_SLOT_LABEL, photoUrl, piecePrompt, wearDecal, type Look, type PieceDTO, type PieceSlotGen } from '@ceniza/shared';
import { Segmented } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { SocketFailure, emitAck } from '../../lib/socket';
import { blobToDataUri, primePieceUri } from '../../lib/media';
import { keys, usePhotos, usePieces } from '../../lib/queries';
import { modeFor, whyNot } from '../../gpu/caps';
import { generatePieceImage, loadSquare, parseFace, pngOf, progressText, type Progress } from '../../gpu/client';
import { lookFromParsing, type FacePoints } from '../../gpu/faceAnalysis';
import { finishPiece, type PieceCheck } from '../../gpu/pieceQC';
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

const SLOT_SHORT: Record<PieceSlotGen, string> = { marca: 'Marca', emblema: 'Emblema', gafas: 'Gafas', tocado: 'Tocado' };

/**
 * Piezas generadas (GDD §5.9, pasos 4 y 5): una marca de la cara o un emblema del pecho, creado con SD-Turbo en la GPU
 * del jugador desde una descripción (y, si quiere, una de sus fotos), controlado y guardado en el servidor.
 */
export function PiecesPanel({ look, put }: { look: Look; put: (patch: Partial<Look>) => void }) {
  const qc = useQueryClient();
  const { data: pieces } = usePieces();
  const [creating, setCreating] = useState(false);
  const caps = useGpuCaps(creating);
  const mode = caps ? modeFor('pieza', caps) : null;
  const { data: photos } = usePhotos(creating);
  const [slot, setSlot] = useState<PieceSlotGen>('marca');
  const [desc, setDesc] = useState('');
  const [fromPhoto, setFromPhoto] = useState<{ id: string; v: number } | null>(null);
  const [result, setResult] = useState<{ rgba: Uint8ClampedArray; check: PieceCheck; slot: PieceSlotGen } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const decals = look.decals ?? [];
  const worn = (id: string) => decals.find((d) => d.id === id);

  const wear = (p: PieceDTO) => put({ decals: worn(p.id) ? decals.filter((d) => d.id !== p.id) : wearDecal(decals, p) });
  const move = (id: string, patch: { x?: number; y?: number; s?: number }) => put({ decals: decals.map((d) => (d.id === id ? { ...d, ...patch } : d)) });

  const generate = async () => {
    if (!mode || !desc.trim()) return;
    setBusy(true);
    setMsg(null);
    setResult(null);
    try {
      const prompt = piecePrompt(slot, desc);
      const init = fromPhoto ? (await loadSquare(photoUrl(fromPhoto.id, 'avatar', fromPhoto.v), 512)).data : null;
      const img = await generatePieceImage({ prompt, seed: Math.floor(Math.random() * 2 ** 31), init, strength: 0.55 }, mode, setProgress);
      const fin = finishPiece(img.data, 512, slot);
      setResult({ ...fin, slot });
      if (!fin.check.ok) setMsg(`No pasa el control: ${fin.check.problems.join(', ').toLowerCase()}. Prueba otra vez o cambia la descripción.`);
    } catch (e) {
      setMsg(`No se ha podido generar: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const save = async () => {
    if (!result?.check.ok) return;
    setBusy(true);
    try {
      const px = PIECE_PX[result.slot];
      const png = await pngOf({ width: px, height: px, data: result.rgba });
      const fd = new FormData();
      fd.append('slot', result.slot);
      fd.append('label', desc.trim().slice(0, 40));
      fd.append('file', png, 'pieza.png');
      const { piece } = await api.upload<{ piece: PieceDTO }>('/api/pieces', fd);
      primePieceUri(piece.id, await blobToDataUri(png));
      await qc.invalidateQueries({ queryKey: keys.pieces });
      put({ decals: wearDecal(decals, piece) });
      setResult(null);
      setMsg('Guardada en tus piezas y puesta. Puedes moverla con los deslizadores.');
    } catch (e) {
      setMsg(`No se ha podido guardar: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  /**
   * Encargarla a quien presta su GPU en la sala (0.9.2), cuando este equipo no puede. Llega un aviso cuando está
   * (`compute:pieceDone`, en useLendGpu) y queda en «Tus piezas».
   */
  const order = async () => {
    if (!desc.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const { ahead } = await emitAck<{ ahead: number }>('compute:piece', { slot, desc: desc.trim(), ...(fromPhoto ? { photoId: fromPhoto.id } : {}) });
      setMsg(ahead ? `Encargada: van ${ahead} delante. Te avisamos cuando esté en tus piezas.` : 'Encargada. Te avisamos cuando esté en tus piezas.');
    } catch (e) {
      setMsg(e instanceof SocketFailure ? e.message : `No se ha podido encargar: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: PieceDTO) => {
    try {
      await api.del(`/api/pieces/${p.id}`);
      if (worn(p.id)) put({ decals: decals.filter((d) => d.id !== p.id) });
      await qc.invalidateQueries({ queryKey: keys.pieces });
    } catch (e) {
      setMsg(errorMessage(e));
    }
  };

  return (
    <div className="stack-sm pieces">
      {pieces?.length ? (
        <ul className="piece-list" aria-label="Tus piezas generadas">
          {pieces.map((p) => {
            const d = worn(p.id);
            return (
              <li key={p.id}>
                <img src={`/api/pieces/${p.id}.png`} alt="" width={48} height={48} />
                <span className="small">
                  {p.label || PIECE_SLOT_LABEL[p.slot]} <span className="faint">· {PIECE_SLOT_LABEL[p.slot].toLowerCase()}</span>
                </span>
                <button type="button" className="btn btn-sm" aria-pressed={!!d} onClick={() => wear(p)}>
                  {d ? 'Quitar' : 'Ponerla'}
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => void remove(p)}>
                  Borrar
                </button>
                {d && (
                  <div className="piece-pos">
                    <label>
                      <span className="small">A los lados</span>
                      <input type="range" min={-10} max={10} value={d.x} onChange={(e) => move(p.id, { x: Number(e.target.value) })} />
                    </label>
                    <label>
                      <span className="small">Arriba y abajo</span>
                      <input type="range" min={-10} max={10} value={d.y} onChange={(e) => move(p.id, { y: Number(e.target.value) })} />
                    </label>
                    <label>
                      <span className="small">Tamaño</span>
                      <input type="range" min={0.5} max={1.5} step={0.05} value={d.s ?? 1} onChange={(e) => move(p.id, { s: Number(e.target.value) })} />
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint">Aún no tienes piezas generadas.</p>
      )}
      <button type="button" className="btn btn-sm" aria-expanded={creating} onClick={() => setCreating(!creating)}>
        Crear una pieza nueva
      </button>
      {creating && (
        <div className="stack-sm piece-new">
          {caps && !mode && <p className="hint">{whyNot('pieza', caps)}. Las piezas que ya tienes sí se pueden poner, y en una sala puedes encargársela a quien preste su GPU.</p>}
          <Segmented label="Ranura" value={slot} options={PIECE_SLOTS.map((s) => ({ value: s, label: SLOT_SHORT[s], title: PIECE_SLOT_LABEL[s] }))} onChange={setSlot} />
          <label className="field">
            <span>Qué es (en pocas palabras)</span>
            <input className="input" value={desc} maxLength={60} onChange={(e) => setDesc(e.target.value)} placeholder={PIECE_SLOT_HINT[slot]} />
          </label>
          {caps && !mode && (
            <p className="hint">Al encargarla, quien presta su GPU recibe tu descripción y, si eliges una, tu foto. La pieza se guarda en tus piezas.</p>
          )}
          {!!photos?.length && (
            <div className="photo-pick" role="group" aria-label="Partir de una de tus fotos (opcional)">
              {photos.slice(0, 8).map((p) => (
                <button key={p.id} type="button" className="photo-pick-item" aria-pressed={fromPhoto?.id === p.id} onClick={() => setFromPhoto(fromPhoto?.id === p.id ? null : { id: p.id, v: p.v })} title="Partir de esta foto">
                  <img src={photoUrl(p.id, 'marker', p.v)} alt={p.label || 'Foto'} width={40} height={40} />
                </button>
              ))}
            </div>
          )}
          <div className="row-wrap">
            {mode || !caps ? (
              <button type="button" className="btn btn-sm btn-gold" disabled={!mode || busy || !desc.trim()} onClick={() => void generate()}>
                {result ? 'Otra' : 'Generar'}
              </button>
            ) : (
              <button type="button" className="btn btn-sm btn-gold" disabled={busy || !desc.trim()} onClick={() => void order()} title="La genera quien presta su GPU en tu sala">
                Encargar a la sala
              </button>
            )}
            {result && (
              <button type="button" className="btn btn-sm" disabled={busy || !result.check.ok} onClick={() => void save()}>
                Guardar y ponerla
              </button>
            )}
          </div>
          {progress && (
            <p className="hint" role="status" aria-live="polite">
              {progressText(progress)}
            </p>
          )}
          {result && <PiecePreview rgba={result.rgba} size={PIECE_PX[result.slot]} />}
        </div>
      )}
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

function PiecePreview({ rgba, size }: { rgba: Uint8ClampedArray; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = c.height = size;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), size, size), 0, 0);
  }, [rgba, size]);
  return <canvas ref={ref} className="piece-preview" role="img" aria-label="La pieza generada" />;
}
