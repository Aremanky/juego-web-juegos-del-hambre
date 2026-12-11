import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ACCESSORIES, ACCESSORY_LABEL, ACHIEVEMENTS, BEARD_LABEL, BEARD_STYLES, BROW_LABEL, BROW_STYLES, CAMEO_HAIR_STYLES, DISTRICTS, EAR_LABEL, EAR_STYLES,
  EYE_COLORS, EYE_COLOR_LABEL, EYE_LABEL, EYE_SHAPES, FACE_LABEL, FACE_SHAPES, GLASSES_LABEL, GLASSES_STYLES, GLOVE_LABEL, GLOVE_STYLES, HAIR_COLORS, HAIR_LABEL, HAT_LABEL,
  HAT_STYLES, JEWEL_LABEL, JEWEL_STYLES, MARK_COLORS, MARK_COLOR_LABEL, MARK_KINDS, MARK_LABEL, MAX_MARKS, MOUSTACHE_LABEL, MOUSTACHE_STYLES, MOUTH_LABEL, MOUTH_STYLES,
  NOSE_LABEL, NOSE_STYLES, OUTFIT_COLORS, OUTFIT_LABEL, OUTFIT_STYLES, PANTS_COLORS, POSES, POSE_LABEL, SKIN_TONES, TAUNTS, TAUNT_LABEL, TAUNT_MS, VICTORY_LABEL, VICTORY_POSES, appearanceOf, districtById,
  FRINGES, FRINGE_LABEL, HAIR_PARTS, HAIR_PART_LABEL, STREAKS, STREAKS_LABEL, STREAK_COLORS, STREAK_COLOR_LABEL,
  pieceLock, type Character, type FrameKey, type Look, type Mark, type PieceSlot, type Rasgo,
} from '@ceniza/shared';
import { Portrait, Segmented } from '../../components/ui';
import { useAchievements } from '../../lib/queries';
import { drawFigure, type Facing } from '../match/figure';
import { FromPhoto, PiecesPanel } from './GpuParts';
import { Preview3D } from './Preview3D';

/**
 * Apariencia del personaje (GDD §5.9): cuerpo y ropa, cara, vello y marcas, complementos y poses. Lo que no
 * se toca sale de su retrato; «Como su retrato» lo devuelve todo a eso. Las piezas de los logros solo se
 * pueden poner si se tiene el logro (los bots no las llevan).
 */
const FACINGS: Facing[] = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
export type PreviewMode = 'andar' | 'presentar' | 'celebrar' | 'burla';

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
      // El gesto de burla se repite: 1,8 s de gesto y una pausa (con «reducir movimiento», a medio gesto).
      const cycle = TAUNT_MS + 900;
      const taunt = mode === 'burla' ? (reduce ? 0.5 : (t % cycle) / TAUNT_MS) : undefined;
      drawFigure(g, lookRef.current, cx, cy, size * 0.82, { facing, t, moving: walking && !reduce, running: false, swimming: false, crouched: false, dead: false, celebrating: mode === 'celebrar', climbing: false, presenting: mode === 'presentar', taunt: taunt !== undefined && taunt < 1 ? taunt : undefined });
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

type Part = 'cuerpo' | 'pelo' | 'cara' | 'vello' | 'complementos' | 'poses';

/** Deslizadores de los rasgos continuos de la cara (−1 a 1), con sus extremos. */
const RASGOS_UI: [Rasgo, string, string, string][] = [
  ['ojosSep', 'Separación de los ojos', 'Juntos', 'Separados'],
  ['ojosTam', 'Tamaño de los ojos', 'Pequeños', 'Grandes'],
  ['ojosAlto', 'Altura de los ojos', 'Bajos', 'Altos'],
  ['cejasAlto', 'Altura de las cejas', 'Bajas', 'Altas'],
  ['narizAncho', 'Ancho de la nariz', 'Fina', 'Ancha'],
  ['narizLargo', 'Largo de la nariz', 'Corta', 'Larga'],
  ['bocaAncho', 'Ancho de la boca', 'Pequeña', 'Ancha'],
  ['bocaAlto', 'Altura de la boca', 'Baja', 'Alta'],
  ['caraAncho', 'Ancho de la cara', 'Estrecha', 'Ancha'],
  ['caraLargo', 'Largo de la cara', 'Corta', 'Larga'],
  ['menton', 'Mentón', 'Afilado', 'Ancho'],
];
const PARTS: { value: Part; label: string }[] = [
  { value: 'cuerpo', label: 'Cuerpo y ropa' },
  { value: 'pelo', label: 'Pelo' },
  { value: 'cara', label: 'Cara' },
  { value: 'vello', label: 'Vello y marcas' },
  { value: 'complementos', label: 'Complementos' },
  { value: 'poses', label: 'Poses' },
];

/** Deslizador continuo (0.9.1) con lo que hay a cada lado; guarda dos decimales para que el JSON siga corto. */
function Slider({ label, value, min, max, step = 0.01, left, right, onChange }: { label: string; value: number; min: number; max: number; step?: number; left: string; right: string; onChange: (v: number) => void }) {
  const pct = Math.round(((value - min) / (max - min)) * 100);
  return (
    <label className="field slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={`${pct} % hacia ${right.toLowerCase()}`} onChange={(e) => onChange(Math.round(Number(e.target.value) * 100) / 100)} />
      <span className="slider-ends small faint" aria-hidden>
        <span>{left}</span>
        <span>{right}</span>
      </span>
    </label>
  );
}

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
      height: Math.round((Math.random() * 4 - 2) * 20) / 20,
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
      taunt: pick(TAUNTS),
      skinTone: Math.round(Math.random() * 100) / 100,
      buildW: Math.round((Math.random() * 2 - 1) * 100) / 100,
      hairLen: Math.round(Math.random() * 100) / 100,
      hairVol: Math.round((0.25 + Math.random() * 0.5) * 100) / 100,
      fringe: Math.random() < 0.35 ? pick(FRINGES) : 'ninguno',
      streaks: Math.random() < 0.15 ? pick(STREAKS) : 'ninguna',
      streakColor: Math.floor(Math.random() * STREAK_COLORS.length),
    });
  };

  return (
    <div className="stack appearance">
      <div className="appearance-head">
        <div className="appearance-previews">
          <Preview3D c={c} mode={preview} />
          {c.portrait.kind === 'generated' && <Portrait portrait={c.portrait} look={c.look} color={c.color} frame={c.frame as FrameKey} size={88} title="Tu camafeo" />}
        </div>
        <div className="stack-sm">
          <p className="hint">Así te verán en la partida. Lo que no cambies sale de tu retrato.</p>
          <Segmented label="Vista previa" value={preview} options={[{ value: 'andar', label: 'Andando' }, { value: 'presentar', label: 'Presentación' }, { value: 'celebrar', label: 'Victoria' }, { value: 'burla', label: 'Burla' }]} onChange={setPreview} />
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
            <Swatches label="Piel" items={SKIN_TONES.map((_, i) => i)} value={look.skinTone === undefined ? skinIdx : -1} color={(i) => SKIN_TONES[i][0]} onPick={(i) => put({ skin: i, skinTone: undefined })} title={(i) => `Tono ${i + 1}`} />
          </Field>
          <div className="grid-2">
            <Slider label="Tono de piel" value={look.skinTone ?? Math.max(0, skinIdx) / (SKIN_TONES.length - 1)} min={0} max={1} left="Más clara" right="Más oscura" onChange={(v) => put({ skinTone: v })} />
            <Slider label="Subtono" value={look.skinWarm ?? 0} min={-1} max={1} left="Frío" right="Cálido" onChange={(v) => put({ skinWarm: v || undefined })} />
          </div>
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
            <Slider label="Complexión" value={look.buildW ?? (look.build === 'delgada' ? -1 : look.build === 'robusta' ? 1 : 0)} min={-1} max={1} left="Delgada" right="Robusta" onChange={(v) => put({ buildW: v })} />
            <Slider label="Estatura" value={look.height ?? 0} min={-2} max={2} step={0.05} left="Baja" right="Alta" onChange={(v) => put({ height: v })} />
            <Slider label="Hombros" value={look.shoulders ?? 0} min={-1} max={1} left="Estrechos" right="Anchos" onChange={(v) => put({ shoulders: v || undefined })} />
            <Slider label="Piernas" value={look.legs ?? 0} min={-1} max={1} left="Cortas" right="Largas" onChange={(v) => put({ legs: v || undefined })} />
          </div>
        </>
      )}

      {part === 'pelo' && (
        <>
          <Field label="Peinado">
            <Segmented label="Peinado" value={resolved.hairStyle} options={CAMEO_HAIR_STYLES.map((s) => ({ value: s, label: HAIR_LABEL[s] }))} onChange={(s) => put({ hairStyle: s })} />
          </Field>
          <div className="grid-2">
            <Slider label="Largo" value={resolved.hairLen} min={0} max={1} left="Más corto" right="Más largo" onChange={(v) => put({ hairLen: v === 0.5 ? undefined : v })} />
            <Slider label="Volumen" value={resolved.hairVol} min={0} max={1} left="Pegado" right="Con volumen" onChange={(v) => put({ hairVol: v === 0.5 ? undefined : v })} />
          </div>
          <Field label="Raya">
            <Segmented label="Raya" value={resolved.hairPart} options={HAIR_PARTS.map((s) => ({ value: s, label: HAIR_PART_LABEL[s] }))} onChange={(s) => put({ hairPart: s })} />
          </Field>
          <Field label="Flequillo">
            <Segmented label="Flequillo" value={resolved.fringe} options={FRINGES.map((s) => ({ value: s, label: FRINGE_LABEL[s] }))} onChange={(s) => put({ fringe: s })} />
          </Field>
          <Field label="Color del pelo">
            <Swatches label="Color del pelo" items={HAIR_COLORS.map((_, i) => i)} value={hairIdx} color={(i) => HAIR_COLORS[i][0]} onPick={(i) => put({ hairColor: i })} title={(i) => `Pelo ${i + 1}`} />
          </Field>
          <Field label="Mechas">
            <Segmented label="Mechas" value={resolved.streaks} options={STREAKS.map((s) => ({ value: s, label: STREAKS_LABEL[s] }))} onChange={(s) => put({ streaks: s })} />
          </Field>
          {resolved.streaks !== 'ninguna' && (
            <Field label="Color de las mechas">
              <Swatches label="Color de las mechas" items={STREAK_COLORS.map((_, i) => i)} value={look.streakColor ?? 0} color={(i) => STREAK_COLORS[i]} onPick={(i) => put({ streakColor: i })} title={(i) => STREAK_COLOR_LABEL[i]} />
            </Field>
          )}
          {(resolved.hairStyle === 'rapado' || resolved.hairStyle === 'capucha') && <p className="hint">Con el {resolved.hairStyle === 'rapado' ? 'rapado' : 'pelo bajo la capucha'} no se ven el largo, la raya, el flequillo ni las mechas.</p>}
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

      {part === 'cara' && (
        <Field label="Rasgos finos (se ven en 3D; la foto los rellena sola)">
          <div className="grid-2">
            {RASGOS_UI.map(([k, label, left, right]) => (
              <Slider key={k} label={label} value={look.rasgos?.[k] ?? 0} min={-1} max={1} left={left} right={right} onChange={(v) => put({ rasgos: { ...look.rasgos, [k]: v || undefined } })} />
            ))}
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => put({ rasgos: undefined })} disabled={!look.rasgos}>
            Rasgos como el modelo
          </button>
        </Field>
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
          {!bot && (
            <Field label="Piezas generadas">
              <PiecesPanel look={look} put={put} />
            </Field>
          )}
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
          <Field label="Gesto de burla">
            <Segmented label="Gesto de burla" value={resolved.taunt} options={TAUNTS.map((s) => ({ value: s, label: TAUNT_LABEL[s] }))} onChange={(s) => {
              put({ taunt: s });
              setPreview('burla');
            }} />
          </Field>
          <p className="hint">La de presentación se ve al empezar la partida; la de victoria, si ganas. El gesto de burla lo haces en la partida con «Burlarse», y lo ve quien te ve.</p>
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
