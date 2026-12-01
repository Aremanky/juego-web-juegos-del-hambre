import { describe, expect, it } from 'vitest';
import { MODEL_CATALOG, MODEL_GROUPS, groupsToInstall, hfUrl, installedIds, integrityHex, localPath, npmTarballUrl } from './models.js';

describe('modelos de la GPU (GDD §17)', () => {
  it('cada archivo tiene su sitio en /models y ninguno se pisa', () => {
    const seen = new Set<string>();
    for (const m of MODEL_CATALOG)
      for (const a of m.assets)
        for (const f of a.files) {
          const p = localPath(a, f);
          expect(seen.has(p), p).toBe(false);
          seen.add(p);
          expect(p.startsWith('/') || p.includes('..')).toBe(false);
        }
    // transformers.js busca los modelos en /models/<repo>/<archivo>; la biblioteca y los .wasm, en /models/lib.
    expect(seen.has('Xenova/face-parsing/onnx/model_fp16.onnx')).toBe(true);
    expect(seen.has('lib/transformers/transformers.min.js')).toBe(true);
    expect(seen.has('lib/ort/ort-wasm-simd-threaded.jsep.wasm')).toBe(true);
    expect(MODEL_CATALOG.every((m) => MODEL_GROUPS.includes(m.group) && m.license && m.licenseUrl.startsWith('https://'))).toBe(true);
  });

  it('las direcciones de descarga son las de Hugging Face y del registro de npm', () => {
    expect(hfUrl('Xenova/face-parsing', 'main', 'onnx/model_fp16.onnx')).toBe('https://huggingface.co/Xenova/face-parsing/resolve/main/onnx/model_fp16.onnx');
    expect(npmTarballUrl('@huggingface/transformers', '4.2.0')).toBe('https://registry.npmjs.org/@huggingface/transformers/-/transformers-4.2.0.tgz');
    expect(npmTarballUrl('onnxruntime-web', '1.26.0-dev.20260416-b7804b056c')).toBe('https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.26.0-dev.20260416-b7804b056c.tgz');
  });

  it('la integridad de npm se pasa a hexadecimal', () => {
    // sha1 de «abc» en base64.
    expect(integrityHex('sha1-qZk+NkcGgWq6PiVxeFDCbJzQ2J0=')).toEqual({ algo: 'sha1', hex: 'a9993e364706816aba3e25717850c26c9cd0d89d' });
    expect(integrityHex('md5:nope')).toBeNull();
  });

  it('grupos: todos por defecto, siempre la base, y sin difusión si se pide', () => {
    expect(groupsToInstall({})).toEqual([...MODEL_GROUPS]);
    expect(groupsToInstall({ grupos: 'cara' })).toEqual(['base', 'cara']);
    expect(groupsToInstall({ sinDifusion: true })).not.toContain('difusion');
    expect(() => groupsToInstall({ grupos: 'cara,magia' })).toThrow(/magia/);
    expect([...installedIds({ v: 1, at: '', models: { faceParsing: { group: 'cara', files: [] } } })]).toEqual(['faceParsing']);
    expect(installedIds(null).size).toBe(0);
  });
});
