import { describe, expect, it } from 'vitest';
import type { ModelId } from '@ceniza/shared';
import { modeFor, whyNot, type GpuCaps } from './caps';

const ALL: ModelId[] = ['runtime', 'faceParsing', 'portraitStyle'];
const caps = (o: Partial<GpuCaps> = {}): GpuCaps => ({ webgpu: true, f16: true, maxBufferMB: 4096, memoryGB: 16, mobile: false, adapter: 'prueba', installed: new Set(ALL), ...o });

describe('qué hace la GPU de cada equipo', () => {
  it('con WebGPU y f16, la cara y el retrato en la GPU', () => {
    expect(modeFor('cara', caps())).toEqual({ device: 'webgpu', dtype: 'fp16' });
    expect(modeFor('estilo', caps())?.device).toBe('webgpu');
  });

  it('sin WebGPU, la cara y el retrato por WASM', () => {
    const c = caps({ webgpu: false, f16: false, maxBufferMB: 0 });
    expect(modeFor('cara', c)).toEqual({ device: 'wasm', dtype: 'q8' });
    expect(modeFor('estilo', c)?.device).toBe('wasm');
    expect(whyNot('cara', c)).toBeNull();
    // Con poca memoria, la cara por WASM no cabe.
    expect(modeFor('cara', caps({ webgpu: false, f16: false, memoryGB: 1 }))).toBeNull();
  });

  it('sin los modelos no hay nada', () => {
    const none = caps({ installed: new Set(['runtime']) });
    for (const j of ['cara', 'estilo'] as const) {
      expect(modeFor(j, none)).toBeNull();
      expect(whyNot(j, none)).toMatch(/no están instalados/);
    }
  });
});
