/// <reference lib="webworker" />
/**
 * Modelo de lenguaje de la GPU del anfitrión (GDD §13): escribe frases de los bots por carácter y situación. Solo
 * recibe el texto de la petición (nada de la partida) y devuelve líneas; el servidor las comprueba todas.
 */
import { MODELS_URL, RUNTIME_URLS } from '@ceniza/shared';

/* eslint-disable @typescript-eslint/no-explicit-any -- la biblioteca se carga en tiempo de ejecución, sin tipos */
let gen: Promise<any> | null = null;

export interface LlmRequest {
  id: number;
  system: string;
  user: string;
  max: number;
}
export type LlmReply = { id: number; lines: string[] } | { id: number; error: string } | { id: number; progress: { loaded?: number; total?: number } };

const post = (m: LlmReply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

function generator(id: number): Promise<any> {
  gen ??= import(/* @vite-ignore */ RUNTIME_URLS.transformers).then((T: any) => {
    T.env.localModelPath = MODELS_URL;
    T.env.allowRemoteModels = false;
    T.env.useBrowserCache = true;
    if (T.env.backends?.onnx?.wasm) T.env.backends.onnx.wasm.wasmPaths = RUNTIME_URLS.wasm;
    return T.pipeline('text-generation', 'onnx-community/Qwen2.5-0.5B-Instruct', {
      device: 'webgpu',
      dtype: 'q4f16',
      progress_callback: (p: { status?: string; loaded?: number; total?: number }) => {
        if (p.status === 'progress') post({ id, progress: { loaded: p.loaded, total: p.total } });
      },
    });
  });
  return gen;
}

self.onmessage = async (e: MessageEvent<LlmRequest>) => {
  const { id, system, user, max } = e.data;
  try {
    const g = await generator(id);
    const out = await g(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { max_new_tokens: 28 * max, do_sample: true, temperature: 0.85, top_p: 0.92, repetition_penalty: 1.1 },
    );
    const last = out?.[0]?.generated_text;
    const text = Array.isArray(last) ? String(last[last.length - 1]?.content ?? '') : String(last ?? '');
    post({ id, lines: text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 12) });
  } catch (err) {
    gen = null;
    post({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
