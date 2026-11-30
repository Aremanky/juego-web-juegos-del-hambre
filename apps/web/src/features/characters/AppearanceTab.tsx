import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ACCESSORIES, ACCESSORY_LABEL, ACHIEVEMENTS, BEARD_LABEL, BEARD_STYLES, BROW_LABEL, BROW_STYLES, BUILDS, BUILD_LABEL, CAMEO_HAIR_STYLES, DISTRICTS, EAR_LABEL, EAR_STYLES,
  EYE_COLORS, EYE_COLOR_LABEL, EYE_LABEL, EYE_SHAPES, FACE_LABEL, FACE_SHAPES, GLASSES_LABEL, GLASSES_STYLES, GLOVE_LABEL, GLOVE_STYLES, HAIR_COLORS, HAIR_LABEL, HAT_LABEL,
  HAT_STYLES, JEWEL_LABEL, JEWEL_STYLES, MARK_COLORS, MARK_COLOR_LABEL, MARK_KINDS, MARK_LABEL, MAX_MARKS, MOUSTACHE_LABEL, MOUSTACHE_STYLES, MOUTH_LABEL, MOUTH_STYLES,
  NOSE_LABEL, NOSE_STYLES, OUTFIT_COLORS, OUTFIT_LABEL, OUTFIT_STYLES, PANTS_COLORS, POSES, POSE_LABEL, SKIN_TONES, VICTORY_LABEL, VICTORY_POSES, appearanceOf, districtById,
  photoUrl, pieceLock, type Character, type FrameKey, type Look, type Mark, type PieceSlot,
} from '@ceniza/shared';
import { Portrait, Segmented } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useAchievements, usePhotos } from '../../lib/queries';
import { drawFigure, type Facing } from '../match/figure';
import { loadPixels, lookFromPixels } from './photoLook';

/**
 * Apariencia del personaje (GDD §5.9): cuerpo y ropa, cara, vello y marcas, complementos y poses. Lo que no
 * se toca sale de su retrato; «Como su retrato» lo devuelve todo a eso. Las piezas de los logros solo se
 * pueden poner si se tiene el logro (los bots no las llevan).
 */
const FACINGS: Facing[] = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
export type PreviewMode = 'andar' | 'presentar' | 'celebrar';

/** Figura animada que camina y va girando, o posa (presentación y victoria), sobre un trozo de suelo. */
export function FigurePreview({ c, size = 150, mode = 'andar' }: { c: Character; size?: number; mode?: PreviewMode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = appearanceOf({ portrait: c.portrait, color: c.color, district: c.district ?? 1, gender: c.gender, name: c.name, look: c.look });
  const lookRef = useRef(look);
  lookRef.current = look;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const g = el.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = size * dpr;
    el.height = size * 1.25 * dpr;
    let raf = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, size, size * 1.25);
      const cx = size / 2;
      const cy = size * 1.06;
      const ground = g.createRadialGradient(cx, cy, 2, cx, cy, size * 0.48);
      ground.addColorStop(0, 'rgba(92,104,58,0.55)');
      ground.addColorStop(1, 'rgba(92,104,58,0)');
      g.fillStyle = ground;
      g.beginPath();
      g.ellipse(cx, cy, size * 0.48, size * 0.16, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath();
      g.ellipse(cx + 6, cy, size * 0.17, size * 0.05, 0.2, 0, Math.PI * 2);
      g.fill();
      // Andando da la vuelta por los ocho rumbos (cinco vistas dibujadas y sus espejos); posando, de frente.
      const walking = mode === 'andar';
      const facing = reduce || !walking ? 'S' : FACINGS[Math.floor(t / 1400) % FACINGS.length];
      drawFigure(g, lookRef.current, cx, cy, size * 0.82, { facing, t, moving: walking && !reduce, running: false, swimming: false, crouched: false, dead: false, celebrating: mode === 'celebrar', climbing: false, presenting: mode === 'presentar' });
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size, mode]);
  return <canvas ref={ref} className="figure-preview" style={{ width: size, height: size * 1.25 }} role="img" aria-label="Así se verá tu personaje en el mapa" />;
}

function Swatches<T>({ label, items, value, color, onPick, title }: { label: string; items: readonly T[]; value: T | undefined; color: (v: T) => string; onPick: (v: T) => void; title: (v: T) => string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {items.map((it) => (
        <button key={String(title(it))} type="button" role="radio" aria-checked={value === it} className="swatch" style={{ background: color(it) }} onClick={() => onPick(it)} aria-label={title(it)} title={title(it)} />
      ))}
    </div>
  );
}

type Part = 'cuerpo' | 'cara' | 'vello' | 'complementos' | 'poses';
const PARTS: { value: Part; label: string }[] = [
  { value: 'cuerpo', label: 'Cuerpo y ropa' },
  { value: 'cara', label: 'Cara' },
  { value: 'vello', label: 'Vello y marcas' },
  { value: 'complementos', label: 'Complementos' },
  { value: 'poses', label: 'Poses' },
];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function AppearanceTab({ c, set, bot = false }: { c: Character; set: <K extends keyof Character>(k: K, v: Character[K]) => void; bot?: boolean }) {
  const [part, setPart] = useState<Part>('cuerpo');
  const [preview, setPreview] = useState<PreviewMode>('andar');
  const [lockedMsg, setLockedMsg] = useState<string | null>(null);
  const { data: achievements } = useAchievements(!bot);
  const owned = new Set(bot ? [] : (achievements ?? []).map((a) => a.key));
  const look = c.look ?? {};
  const resolved = appearanceOf({ portrait: c.portrait, color: c.color, district: c.district ?? 1, gender: c.gender, name: c.name, look: c.look });
  const put = (patch: Partial<Look>) => {
    setLockedMsg(null);
    set('look', { ...look, ...patch });
  };
  /** Una pieza de logro sin el logro no se pone: se explica cuál la da. */
  const lockOf = (slot: PieceSlot, key: string) => {
    const k = pieceLock(slot, key);
    return k && !owned.has(k) ? k : null;
  };
  const tryPut = (slot: PieceSlot, key: string, patch: Partial<Look>) => {
    const k = lockOf(slot, key);
    if (k) setLockedMsg(bot ? `${ACHIEVEMENTS[k].piece.label}: los bots no llevan piezas de logros.` : `${ACHIEVEMENTS[k].piece.label}: se consigue con el logro «${ACHIEVEMENTS[k].name}» (${ACHIEVEMENTS[k].desc.toLowerCase().replace(/\.$/, '')}).`);
    else put(patch);
  };
  const lockLabel = (slot: PieceSlot, key: string, label: string): ReactNode =>
    lockOf(slot, key) ? (
      <>
        {label}
        <span className="lock-tag"> · logro</span>
      </>
    ) : (
      label
    );
  const skinIdx = SKIN_TONES.findIndex(([b]) => b === resolved.skin);
  const hairIdx = HAIR_COLORS.findIndex(([b]) => b === resolved.hair);
  const pantsIdx = PANTS_COLORS.findIndex((p) => p === resolved.pants);
  const eyeIdx = EYE_COLORS.findIndex((e) => e === resolved.eyeColor);
  const district = districtById(c.district);
  const random = () => {
    const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
    const free = <T extends string>(slot: PieceSlot, a: readonly T[]) => a.filter((k) => !lockOf(slot, k));
    set('look', {
      skin: Math.floor(Math.random() * SKIN_TONES.length),
      hairStyle: pick(CAMEO_HAIR_STYLES),
      hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
      outfitStyle: pick(OUTFIT_STYLES),
      outfit: pick(OUTFIT_COLORS),
      pants: Math.floor(Math.random() * PANTS_COLORS.length),
      accessory: pick(ACCESSORIES),
      build: pick(BUILDS),
      height: Math.floor(Math.random() * 5) - 2,
      face: pick(FACE_SHAPES),
      eyes: pick(EYE_SHAPES),
      eyeColor: Math.floor(Math.random() * EYE_COLORS.length),
      brows: pick(BROW_STYLES),
      nose: pick(NOSE_STYLES),
      mouth: pick(MOUTH_STYLES),
      beard: c.gender === 'M' && Math.random() < 0.4 ? pick(BEARD_STYLES) : 'ninguna',
      moustache: c.gender === 'M' && Math.random() < 0.3 ? pick(MOUSTACHE_STYLES) : 'ninguno',
      hat: Math.random() < 0.25 ? pick(free('hat', HAT_STYLES)) : 'ninguno',
      glasses: Math.random() < 0.15 ? pick(free('glasses', GLASSES_STYLES)) : 'ninguna',
      jewel: Math.random() < 0.25 ? pick(free('jewel', JEWEL_STYLES)) : 'ninguna',
      pose: pick(POSES),
      victory: pick(VICTORY_POSES),
    });
  };

  return (
    <div className="stack appearance">
      <div className="appearance-head">
        <div className="appearance-previews">
          <FigurePreview c={c} mode={preview} />
          {c.portrait.kind === 'generated' && <Portrait portrait={c.portrait} look={c.look} color={c.color} frame={c.frame as FrameKey} size={88} title="Tu camafeo" />}
        </div>
        <div className="stack-sm">
          <p className="hint">Así te verán en el mapa. Lo que no cambies sale de tu retrato.</p>
          <Segmented label="Vista previa" value={preview} options={[{ value: 'andar', label: 'Andando' }, { value: 'presentar', label: 'Presentación' }, { value: 'celebrar', label: 'Victoria' }]} onChange={setPreview} />
          <div className="row-wrap">
            <button type="button" className="btn btn-sm" onClick={random}>
              Al azar
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => set('look', null)} disabled={!c.look}>
              Como su retrato
            </button>
          </div>
          <FromPhoto onLook={(l) => set('look', { ...look, ...l })} />
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Qué cambiar">
        {PARTS.map((p) => (
          <button key={p.value} type="button" role="tab" aria-selected={part === p.value} onClick={() => setPart(p.value)}>
            {p.label}
          </button>
        ))}
      </div>
      {lockedMsg && (
        <p className="hint lock-msg" role="status">
          {lockedMsg}
        </p>
      )}

      {part === 'cuerpo' && (
        <>
          <Field label="Piel">
            <Swatches label="Piel" items={SKIN_TONES.map((_, i) => i)} value={skinIdx} color={(i) => SKIN_TONES[i][0]} onPick={(i) => put({ skin: i })} title={(i) => `Tono ${i + 1}`} />
          </Field>
          <Field label="Peinado">
            <Segmented label="Peinado" value={resolved.hairStyle} options={CAMEO_HAIR_STYLES.map((s) => ({ value: s, label: HAIR_LABEL[s] }))} onChange={(s) => put({ hairStyle: s })} />
          </Field>
          <Field label="Color del pelo">
            <Swatches label="Color del pelo" items={HAIR_COLORS.map((_, i) => i)} value={hairIdx} color={(i) => HAIR_COLORS[i][0]} onPick={(i) => put({ hairColor: i })} title={(i) => `Pelo ${i + 1}`} />
          </Field>
          <Field label="Ropa">
            <Segmented label="Ropa" value={resolved.outfitStyle} options={OUTFIT_STYLES.map((s) => ({ value: s, label: OUTFIT_LABEL[s] }))} onChange={(s) => put({ outfitStyle: s })} />
          </Field>
          <Field label="Color de la ropa">
            <div className="row-wrap">
              <Swatches label="Color de la ropa" items={OUTFIT_COLORS} value={resolved.outfit.toLowerCase() as (typeof OUTFIT_COLORS)[number]} color={(v) => v} onPick={(v) => put({ outfit: v })} title={(v) => v} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => put({ outfit: undefined })} aria-pressed={!look.outfit}>
                El de jugador
              </button>
            </div>
          </Field>
          <Field label="Ribete y detalles">
            <div className="row-wrap">
              <Swatches label="Ribete" items={DISTRICTS.map((d) => d.color)} value={resolved.trim} color={(v) => v} onPick={(v) => put({ trim: v })} title={(v) => DISTRICTS.find((d) => d.color === v)?.name ?? v} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => put({ trim: undefined })} aria-pressed={!look.trim}>
                {district ? `El de ${district.name}` : 'El del distrito'}
              </button>
            </div>
          </Field>
          <Field label="Pantalón">
            <Swatches label="Pantalón" items={PANTS_COLORS.map((_, i) => i)} value={pantsIdx} color={(i) => PANTS_COLORS[i]} onPick={(i) => put({ pants: i })} title={(i) => `Pantalón ${i + 1}`} />
          </Field>
          <Field label="Complemento">
            <Segmented label="Complemento" value={resolved.accessory} options={ACCESSORIES.map((s) => ({ value: s, label: ACCESSORY_LABEL[s] }))} onChange={(s) => put({ accessory: s })} />
          </Field>
          <div className="grid-2">
            <Field label="Complexión">
              <Segmented label="Complexión" value={look.build ?? 'media'} options={BUILDS.map((s) => ({ value: s, label: BUILD_LABEL[s] }))} onChange={(s) => put({ build: s })} />
            </Field>
            <label className="field">
              <span>Estatura</span>
              <input type="range" min={-2} max={2} step={1} value={look.height ?? 0} onChange={(e) => put({ height: Number(e.target.value) })} />
            </label>
          </div>
        </>
      )}

      {part === 'cara' && (
        <>
          <Field label="Forma de la cara">
            <Segmented label="Forma de la cara" value={resolved.face} options={FACE_SHAPES.map((s) => ({ value: s, label: FACE_LABEL[s] }))} onChange={(s) => put({ face: s })} />
          </Field>
          <Field label="Ojos">
            <Segmented label="Ojos" value={resolved.eyes} options={EYE_SHAPES.map((s) => ({ value: s, label: EYE_LABEL[s] }))} onChange={(s) => put({ eyes: s })} />
          </Field>
          <Field label="Color de ojos">
            <Swatches label="Color de ojos" items={EYE_COLORS.map((_, i) => i)} value={eyeIdx} color={(i) => EYE_COLORS[i]} onPick={(i) => put({ eyeColor: i })} title={(i) => EYE_COLOR_LABEL[i]} />
          </Field>
          <Field label="Cejas">
            <Segmented label="Cejas" value={resolved.brows} options={BROW_STYLES.map((s) => ({ value: s, label: BROW_LABEL[s] }))} onChange={(s) => put({ brows: s })} />
          </Field>
          <Field label="Nariz">
            <Segmented label="Nariz" value={resolved.nose} options={NOSE_STYLES.map((s) => ({ value: s, label: NOSE_LABEL[s] }))} onChange={(s) => put({ nose: s })} />
          </Field>
          <Field label="Boca">
            <Segmented label="Boca" value={resolved.mouth} options={MOUTH_STYLES.map((s) => ({ value: s, label: MOUTH_LABEL[s] }))} onChange={(s) => put({ mouth: s })} />
          </Field>
          <div className="grid-2">
            <Field label="Orejas">
              <Segmented label="Orejas" value={resolved.ears} options={EAR_STYLES.map((s) => ({ value: s, label: EAR_LABEL[s] }))} onChange={(s) => put({ ears: s })} />
            </Field>
            <Field label="Arrugas">
              <Segmented label="Arrugas" value={resolved.wrinkles} options={[0, 1, 2].map((n) => ({ value: n, label: ['Ninguna', 'Algunas', 'Muchas'][n] }))} onChange={(n) => put({ wrinkles: n })} />
            </Field>
          </div>
          <p className="hint">La cara se ve sobre todo en el camafeo; en el mapa, los ojos y su color.</p>
        </>
      )}

      {part === 'vello' && (
        <>
          <Field label="Barba">
            <Segmented label="Barba" value={resolved.beard} options={BEARD_STYLES.map((s) => ({ value: s, label: BEARD_LABEL[s] }))} onChange={(s) => put({ beard: s })} />
          </Field>
          <Field label="Bigote">
            <Segmented label="Bigote" value={resolved.moustache} options={MOUSTACHE_STYLES.map((s) => ({ value: s, label: MOUSTACHE_LABEL[s] }))} onChange={(s) => put({ moustache: s })} />
          </Field>
          <Marks marks={look.marks ?? []} lockOf={(k) => lockOf('mark', k)} onLocked={(k) => tryPut('mark', k, {})} onChange={(marks) => put({ marks })} />
        </>
      )}

      {part === 'complementos' && (
        <>
          <Field label="En la cabeza">
            <Segmented label="En la cabeza" value={resolved.hat} options={HAT_STYLES.map((s) => ({ value: s, label: lockLabel('hat', s, HAT_LABEL[s]) }))} onChange={(s) => tryPut('hat', s, { hat: s })} />
          </Field>
          <Field label="Gafas y antifaces">
            <Segmented label="Gafas y antifaces" value={resolved.glasses} options={GLASSES_STYLES.map((s) => ({ value: s, label: lockLabel('glasses', s, GLASSES_LABEL[s]) }))} onChange={(s) => tryPut('glasses', s, { glasses: s })} />
          </Field>
          <Field label="Guantes">
            <Segmented label="Guantes" value={resolved.gloves} options={GLOVE_STYLES.map((s) => ({ value: s, label: GLOVE_LABEL[s] }))} onChange={(s) => put({ gloves: s })} />
          </Field>
          <Field label="Joyas">
            <Segmented label="Joyas" value={resolved.jewel} options={JEWEL_STYLES.map((s) => ({ value: s, label: lockLabel('jewel', s, JEWEL_LABEL[s]) }))} onChange={(s) => tryPut('jewel', s, { jewel: s })} />
          </Field>
          {resolved.hairStyle === 'capucha' && resolved.hat !== 'ninguno' && <p className="hint">Con la capucha puesta no se ve lo que lleves en la cabeza.</p>}
        </>
      )}

      {part === 'poses' && (
        <>
          <Field label="Pose de presentación">
            <Segmented label="Pose de presentación" value={resolved.pose} options={POSES.map((s) => ({ value: s, label: POSE_LABEL[s] }))} onChange={(s) => {
              put({ pose: s });
              setPreview('presentar');
            }} />
          </Field>
          <Field label="Pose de victoria">
            <Segmented label="Pose de victoria" value={resolved.victory} options={VICTORY_POSES.map((s) => ({ value: s, label: VICTORY_LABEL[s] }))} onChange={(s) => {
              put({ victory: s });
              setPreview('celebrar');
            }} />
          </Field>
          <p className="hint">La de presentación se ve al empezar la partida; la de victoria, si ganas.</p>
        </>
      )}
    </div>
  );
}

/** Marcas con posición libre (hasta cuatro): tipo, color y dónde van en la cara. */
function Marks({ marks, lockOf, onLocked, onChange }: { marks: Mark[]; lockOf: (k: string) => string | null; onLocked: (k: string) => void; onChange: (m: Mark[]) => void }) {
  const edit = (i: number, patch: Partial<Mark>) => onChange(marks.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  return (
    <div className="field marks">
      <span>Marcas en la cara</span>
      {marks.map((m, i) => (
        <div key={i} className="mark-row">
          <select
            className="input"
            aria-label={`Marca ${i + 1}`}
            value={m.k}
            onChange={(e) => {
              const k = e.target.value as Mark['k'];
              if (lockOf(k)) onLocked(k);
              else edit(i, { k });
            }}
          >
            {MARK_KINDS.map((k) => (
              <option key={k} value={k}>
                {MARK_LABEL[k]}
                {lockOf(k) ? ' (logro)' : ''}
              </option>
            ))}
          </select>
          {(m.k === 'tatuaje' || m.k === 'pintura') && (
            <Swatches label={`Color de la marca ${i + 1}`} items={MARK_COLORS.map((_, j) => j)} value={m.c ?? (m.k === 'tatuaje' ? 0 : 1)} color={(j) => MARK_COLORS[j]} onPick={(j) => edit(i, { c: j })} title={(j) => MARK_COLOR_LABEL[j]} />
          )}
          <label className="mark-pos">
            <span className="small muted">Izquierda o derecha</span>
            <input type="range" min={-10} max={10} value={m.x} onChange={(e) => edit(i, { x: Number(e.target.value) })} />
          </label>
          <label className="mark-pos">
            <span className="small muted">Arriba o abajo</span>
            <input type="range" min={-10} max={10} value={m.y} onChange={(e) => edit(i, { y: Number(e.target.value) })} />
          </label>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange(marks.filter((_, j) => j !== i))}>
            Quitar
          </button>
        </div>
      ))}
      {marks.length < MAX_MARKS && (
        <button type="button" className="btn btn-sm" onClick={() => onChange([...marks, { k: 'cicatriz', x: 3, y: 0 }])}>
          Añadir una marca
        </button>
      )}
    </div>
  );
}

/** «Crear desde una foto» sin GPU: elige una foto de tu biblioteca y se toman de ella la piel, el pelo y la barba. */
function FromPhoto({ onLook }: { onLook: (l: Look) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { data: photos } = usePhotos(open);
  const analyze = async (id: string, v: number) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = lookFromPixels(await loadPixels(photoUrl(id, 'avatar', v)));
      onLook(r.look);
      setMsg(`Tomado de la foto: ${r.notes.join(', ').toLowerCase()}. Revisa los ojos, la forma de la cara y los complementos: no se leen bien de una foto.`);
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
      )}
      {msg && (
        <p className="hint" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
