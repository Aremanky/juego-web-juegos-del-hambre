/** Mensajes entre la interfaz y el worker de la GPU. */
import type { JobMode } from './caps';

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type GpuRequest =
  | { id: number; job: 'cara'; mode: JobMode; image: Pixels }
  | { id: number; job: 'estilo'; mode: JobMode; image: Pixels }
  | { id: number; job: 'pieza'; mode: JobMode; prompt: string; seed: number; init: Uint8ClampedArray | null; strength: number };

export type GpuResult =
  | { job: 'cara'; width: number; height: number; labels: Uint8Array }
  | { job: 'estilo'; width: number; height: number; data: Uint8ClampedArray }
  | { job: 'pieza'; width: number; height: number; data: Uint8ClampedArray };

export type GpuResponse = { id: number; ok: true; result: GpuResult } | { id: number; ok: false; error: string };

export interface GpuProgress {
  id: number;
  progress: { stage: string; loaded?: number; total?: number };
}
