import { describe, expect, it } from 'vitest';
import type { ModelId } from '@ceniza/shared';
import { modeFor, whyNot, type GpuCaps } from './caps';

const ALL: ModelId[] = ['runtime', 'faceParsing', 'portraitStyle', 'sdTurbo', 'clipTokenizer', 'botLanguage'];
const caps = (o: Partial<GpuCaps> = {}): GpuCaps => ({ webgpu: true, f16: true, maxBufferMB: 4096, memoryGB: 16, mobile: false, adapter: 'prueba', installed: new Set(ALL), ...o });

describe('qué hace la GPU de cada equipo (GDD §17)', () => {
  it('con WebGPU y f16, todo en la GPU', () => {
    expect(modeFor('cara', caps())).toEqual({ device: 'webgpu', dtype: 'fp16' });
    expect(modeFor('estilo', caps())?.device).toBe('webgpu');
    expect(modeFor('pieza', caps())).toEqual({ device: 'webgpu', dtype: 'fp16' });
    expect(modeFor('lenguaje', caps())).toEqual({ device: 'webgpu', dtype: 'q4f16' });
  });

  it('sin WebGPU, la cara y el retrato por WASM; las piezas y el lenguaje, no', () => {
    const c = caps({ webgpu: false, f16: false, maxBufferMB: 0 });
    expect(modeFor('cara', c)).toEqual({ device: 'wasm', dtype: 'q8' });
    expect(modeFor('estilo', c)?.device).toBe('wasm');
    expect(modeFor('pieza', c)).toBeNull();
    expect(modeFor('lenguaje', c)).toBeNull();
    expect(whyNot('pieza', c)).toMatch(/WebGPU/);
    expect(whyNot('cara', c)).toBeNull();
  });

  it('las piezas piden un ordenador potente; sin los modelos no hay nada', () => {
    expect(modeFor('pieza', caps({ mobile: true }))).toBeNull();
    expect(whyNot('pieza', caps({ mobile: true }))).toMatch(/ordenador/);
    expect(modeFor('pieza', caps({ maxBufferMB: 512 }))).toBeNull();
    expect(modeFor('pieza', caps({ memoryGB: 4 }))).toBeNull();
    expect(modeFor('pieza', caps({ memoryGB: null }))?.device).toBe('webgpu');
    const none = caps({ installed: new Set(['runtime']) });
    for (const j of ['cara', 'estilo', 'pieza', 'lenguaje'] as const) {
      expect(modeFor(j, none)).toBeNull();
      expect(whyNot(j, none)).toMatch(/no están instalados/);
    }
  });
});
