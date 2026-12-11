import { useState } from 'react';
import { DISTRICTS, FRAME_KEYS, FRAME_LABEL, PLAYER_COLORS, districtById, randomSeed, type Character } from '@ceniza/shared';
import { AppearanceTab } from './AppearanceTab';
import { Portrait, Segmented } from '../../components/ui';
import { PhotoPicker } from '../photos/photoWidgets';

export type EditorTab = 'identidad' | 'apariencia';

/** Editor de personaje: identidad (nombre, retrato, color, marco, distrito) y apariencia del tributo 3D. */
export function CharacterEditor({ value, onChange, mode }: { value: Character; onChange: (c: Character) => void; mode: 'template' | 'room' | 'bot' }) {
  const [tab, setTab] = useState<EditorTab>('identidad');
  const set = <K extends keyof Character>(k: K, v: Character[K]) => onChange({ ...value, [k]: v });

  return (
    <div className="editor">
      <aside className="editor-side">
        <CharacterPreview c={value} />
      </aside>
      <div className="editor-main">
        <div className="tabs" role="tablist">
          {(
            [
              ['identidad', 'Identidad'],
              ['apariencia', 'Apariencia'],
            ] as [EditorTab, string][]
          ).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="editor-body">
          {tab === 'identidad' && <IdentityTab c={value} set={set} mode={mode} />}
          {tab === 'apariencia' && <AppearanceTab c={value} set={set} bot={mode === 'bot'} />}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────── vista previa
export function CharacterPreview({ c }: { c: Character }) {
  const d = districtById(c.district);
  return (
    <div className="preview">
      <div className="preview-card">
        <Portrait portrait={c.portrait} look={c.look} color={c.color} frame={c.frame} size={112} />
        <div className="preview-name display">{c.name || 'Sin nombre'}</div>
        {c.epithet && <div className="muted small">{c.epithet}</div>}
        <div className="small faint">{d ? `Distrito ${d.roman}, ${d.name}` : 'Distrito por asignar'}</div>
      </div>
      <div className="preview-row" aria-label="Así se verá en la clasificación">
        <span className="num faint">1</span>
        <Portrait portrait={c.portrait} look={c.look} color={c.color} frame="sencillo" size={28} />
        <span className="preview-row-name">{c.name}</span>
        <span className="display small faint">{d?.roman ?? '—'}</span>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────── identidad
function IdentityTab({ c, set, mode }: { c: Character; set: <K extends keyof Character>(k: K, v: Character[K]) => void; mode: 'template' | 'room' | 'bot' }) {
  const [picking, setPicking] = useState<'portrait' | 'victory' | null>(null);
  return (
    <div className="stack">
      <div className="grid-2">
        <label className="field">
          <span>Nombre del personaje</span>
          <input className="input" value={c.name} maxLength={24} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="field">
          <span>Epíteto (opcional)</span>
          <input className="input" value={c.epithet} maxLength={32} onChange={(e) => set('epithet', e.target.value)} placeholder="la Implacable" />
        </label>
      </div>
      <div className="field">
        <span>Género (decide tu plaza en el distrito)</span>
        <Segmented
          label="Género"
          value={c.gender}
          options={[
            { value: 'F', label: 'Femenino' },
            { value: 'M', label: 'Masculino' },
          ]}
          onChange={(g) => set('gender', g)}
        />
      </div>

      <div className="field">
        <span>Retrato</span>
        <div className="row">
          <Portrait portrait={c.portrait} look={c.look} color={c.color} frame={c.frame} size={72} />
          <button type="button" className="btn" onClick={() => setPicking('portrait')}>
            {mode === 'bot' ? 'Usar una de mis fotos' : 'Elegir de mis fotos'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => set('portrait', { kind: 'generated', seed: randomSeed() })}>
            Cara generada
          </button>
        </div>
      </div>

      {mode !== 'bot' && (
        <div className="field">
          <span>Foto de victoria (opcional)</span>
          <div className="row">
            {c.victoryPhoto ? <Portrait portrait={c.victoryPhoto} color="#c9a24b" frame="laurel" size={56} /> : <span className="hint">Se usará tu retrato si no eliges otra.</span>}
            <button type="button" className="btn btn-sm" onClick={() => setPicking('victory')}>
              Elegir
            </button>
            {c.victoryPhoto && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => set('victoryPhoto', null)}>
                Quitar
              </button>
            )}
          </div>
        </div>
      )}

      <div className="field">
        <span>Color identificativo</span>
        <div className="swatches" role="radiogroup" aria-label="Color">
          {PLAYER_COLORS.map((col) => (
            <button key={col} type="button" role="radio" aria-checked={c.color.toLowerCase() === col} className="swatch" style={{ background: col }} onClick={() => set('color', col)} aria-label={col} />
          ))}
        </div>
      </div>

      <div className="field">
        <span>Marco del marcador</span>
        <div className="frames">
          {FRAME_KEYS.map((f) => (
            <button key={f} type="button" className="frame-opt" aria-pressed={c.frame === f} onClick={() => set('frame', f)}>
              <Portrait portrait={c.portrait} look={c.look} color={c.color} frame={f} size={40} />
              <span className="small">{FRAME_LABEL[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span>{mode === 'room' ? 'Distrito preferido (en la sala lo eliges en el tablero)' : 'Distrito preferido'}</span>
        <div className="district-picker">
          <button type="button" className="district-opt" aria-pressed={c.district == null} onClick={() => set('district', null)}>
            <span className="display">?</span>
            <span className="small">Cualquiera</span>
          </button>
          {DISTRICTS.map((d) => (
            <button key={d.id} type="button" className="district-opt" aria-pressed={c.district === d.id} onClick={() => set('district', d.id)} title={d.industry} style={{ ['--dc' as string]: d.color }}>
              <span className="display">{d.roman}</span>
              <span className="small">{d.name}</span>
            </button>
          ))}
        </div>
        {districtById(c.district) && <p className="hint">{districtById(c.district)!.industry}</p>}
      </div>

      <label className="field">
        <span>Presentación (se lee al empezar la partida)</span>
        <textarea className="textarea" value={c.bio} maxLength={240} onChange={(e) => set('bio', e.target.value)} placeholder="Una frase que te defina en la arena." />
      </label>

      {picking && (
        <PhotoPicker
          title={picking === 'portrait' ? 'Elige tu retrato' : 'Elige la foto de victoria'}
          selectedId={picking === 'portrait' && c.portrait.kind === 'photo' ? c.portrait.photoId : c.victoryPhoto?.kind === 'photo' ? c.victoryPhoto.photoId : null}
          onClose={() => setPicking(null)}
          onSelect={(p) => {
            set(picking === 'portrait' ? 'portrait' : 'victoryPhoto', { kind: 'photo', photoId: p.id, v: p.v });
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}
