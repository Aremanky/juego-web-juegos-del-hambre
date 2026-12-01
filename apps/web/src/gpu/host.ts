/**
 * Prestar la GPU a la sala (GDD §17): si el jugador lo acepta y su equipo puede, anuncia al servidor qué presta —frases
 * para los bots y, desde la 0.9.2, piezas para otros jugadores de la sala—, hace los trabajos que le llegan en un
 * worker y devuelve el resultado. Se puede quitar en cualquier momento; sin nadie que la preste, los bots hablan con
 * sus plantillas y las piezas solo las genera cada uno en su equipo.
 */
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { PIECE_PX, PIECE_SLOT_LABEL, type ComputeJobDTO, type ComputeStatusDTO, type PieceDoneDTO } from '@ceniza/shared';
import { getSocket, onSocketConnect } from '../lib/socket';
import { blobToDataUri } from '../lib/media';
import { keys } from '../lib/queries';
import { toast } from '../stores/toast';
import { modeFor, type GpuCaps } from './caps';
import { generatePieceImage, loadSquare, pngOf } from './client';
import type { LlmReply, LlmRequest } from './llm.worker';
import { finishPiece } from './pieceQC';
import { useGpuCaps } from './useCaps';

const KEY = 'ceniza:prestarGpu';
const KEY_PIECES = 'ceniza:prestarGpuPiezas';

interface LendState {
  /** Frases de los bots. */
  on: boolean;
  /** Piezas de otros jugadores (0.9.2). */
  pieces: boolean;
  status: ComputeStatusDTO | null;
  busy: null | 'frases' | 'pieza';
  download: number | null;
  set(on: boolean): void;
  setPieces(on: boolean): void;
}

const read = (k: string) => {
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
};
const save = (k: string, on: boolean) => {
  try {
    localStorage.setItem(k, on ? '1' : '0');
  } catch {
    // Sin almacenamiento: vale para esta visita.
  }
};

export const useLend = create<LendState>((set) => ({
  on: read(KEY),
  pieces: read(KEY_PIECES),
  status: null,
  busy: null,
  download: null,
  set: (on) => {
    save(KEY, on);
    set({ on });
  },
  setPieces: (on) => {
    save(KEY_PIECES, on);
    set({ pieces: on });
  },
}));

let worker: Worker | null = null;
function llm(): Worker {
  worker ??= new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

const pct = (p: { loaded?: number; total?: number }) => (p.total ? Math.round(((p.loaded ?? 0) / p.total) * 100) : null);

/** Frases con el modelo de lenguaje, en su worker. */
function runLines(job: Extract<ComputeJobDTO, { kind: 'frases' }>): Promise<{ lines: string[] } | { error: string }> {
  return new Promise((resolve) => {
    const w = llm();
    const done = (e: MessageEvent<LlmReply>) => {
      const m = e.data;
      if (m.id !== job.id) return;
      if ('progress' in m) {
        useLend.setState({ download: pct(m.progress) });
        return;
      }
      w.removeEventListener('message', done);
      resolve('lines' in m ? { lines: m.lines } : { error: m.error.slice(0, 300) });
    };
    w.addEventListener('message', done);
    w.postMessage({ id: job.id, system: job.system, user: job.user, max: job.max } satisfies LlmRequest);
  });
}

/** Una pieza para otro jugador: la genera, la controla como en el editor (dos intentos) y la devuelve en PNG. */
async function runPiece(job: Extract<ComputeJobDTO, { kind: 'pieza' }>, caps: GpuCaps): Promise<{ png: string } | { error: string }> {
  const mode = modeFor('pieza', caps);
  if (!mode) return { error: 'Este equipo ya no puede generar piezas' };
  try {
    const init = job.init ? (await loadSquare(job.init, 512)).data : null;
    for (let i = 0; i < 2; i++) {
      const img = await generatePieceImage({ prompt: job.prompt, seed: job.seed + i, init, strength: job.strength }, mode, (p) => useLend.setState({ download: pct(p) }));
      const fin = finishPiece(img.data, 512, job.slot);
      if (!fin.check.ok) continue;
      const px = PIECE_PX[job.slot];
      const uri = await blobToDataUri(await pngOf({ width: px, height: px, data: fin.rgba }));
      return { png: uri.slice(uri.indexOf(',') + 1) };
    }
    return { error: 'La imagen no pasa el control' };
  } catch (e) {
    return { error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/**
 * Mientras se está en una sala: anuncia qué presta este equipo (al entrar, al reconectar y al cambiarlo), hace los
 * trabajos y avisa de las piezas que este jugador encargó. Devuelve qué puede prestar (para enseñar las opciones).
 */
export function useLendGpu(inRoom: boolean): { capable: boolean; capablePieces: boolean } {
  const qc = useQueryClient();
  const caps = useGpuCaps(inRoom);
  const capable = !!caps && !!modeFor('lenguaje', caps);
  const capablePieces = !!caps && !!modeFor('pieza', caps);
  const on = useLend((s) => s.on);
  const pieces = useLend((s) => s.pieces);
  const [, force] = useState(0);

  // Avisos de las piezas encargadas: también en equipos que no prestan nada (son los que más las encargan).
  useEffect(() => {
    if (!inRoom) return;
    const socket = getSocket();
    const onDone = (d: PieceDoneDTO) => {
      if (d.ok) {
        toast.success(`Ya tienes tu pieza nueva (${PIECE_SLOT_LABEL[d.piece.slot].toLowerCase()}): está en tus piezas.`);
        void qc.invalidateQueries({ queryKey: keys.pieces });
      } else toast.error(`Tu pieza (${PIECE_SLOT_LABEL[d.slot].toLowerCase()}) no ha salido: ${d.error}`);
    };
    socket.on('compute:pieceDone', onDone);
    return () => {
      socket.off('compute:pieceDone', onDone);
    };
  }, [inRoom, qc]);

  useEffect(() => {
    if (!inRoom || !caps || (!capable && !capablePieces)) return;
    const socket = getSocket();
    const announce = () => socket.emit('compute:caps', { lenguaje: capable && on, pieza: capablePieces && pieces }, () => undefined);
    announce();
    const off = onSocketConnect(announce);
    const onJob = (job: ComputeJobDTO) => {
      const s = useLend.getState();
      if (job.kind === 'frases' ? !s.on : !s.pieces) return;
      useLend.setState({ busy: job.kind });
      const run = job.kind === 'frases' ? runLines(job) : runPiece(job, caps);
      void run.then((r) => {
        useLend.setState({ busy: null, download: null });
        socket.emit('compute:result', { id: job.id, ...r }, () => undefined);
      });
    };
    const onStatus = (s: ComputeStatusDTO) => {
      useLend.setState({ status: s });
      force((n) => n + 1);
    };
    socket.on('compute:job', onJob);
    socket.on('compute:status', onStatus);
    return () => {
      off();
      socket.off('compute:job', onJob);
      socket.off('compute:status', onStatus);
    };
  }, [inRoom, caps, capable, capablePieces, on, pieces]);
  return { capable, capablePieces };
}
