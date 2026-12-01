/**
 * Prestar la GPU para la sala (GDD §17): si el jugador lo acepta y su equipo puede, anuncia al servidor que escribe
 * frases para los bots, hace los trabajos que le llegan en un worker y devuelve las líneas. Se puede quitar en
 * cualquier momento; sin nadie que la preste, los bots hablan con sus plantillas de siempre.
 */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { ComputeJobDTO, ComputeStatusDTO } from '@ceniza/shared';
import { getSocket, onSocketConnect } from '../lib/socket';
import { modeFor } from './caps';
import type { LlmReply, LlmRequest } from './llm.worker';
import { useGpuCaps } from './useCaps';

const KEY = 'ceniza:prestarGpu';

interface LendState {
  on: boolean;
  status: ComputeStatusDTO | null;
  busy: boolean;
  download: number | null;
  set(on: boolean): void;
}

const readOn = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

export const useLend = create<LendState>((set) => ({
  on: readOn(),
  status: null,
  busy: false,
  download: null,
  set: (on) => {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      // Sin almacenamiento: vale para esta visita.
    }
    set({ on });
  },
}));

let worker: Worker | null = null;
function llm(): Worker {
  worker ??= new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/**
 * Mientras se está en una sala: anuncia si se presta la GPU (al entrar, al reconectar y al cambiarlo) y hace los
 * trabajos. Devuelve si este equipo puede (para enseñar o no la opción).
 */
export function useLendGpu(inRoom: boolean): { capable: boolean } {
  const caps = useGpuCaps(inRoom);
  const capable = !!caps && !!modeFor('lenguaje', caps);
  const on = useLend((s) => s.on);
  const [, force] = useState(0);
  useEffect(() => {
    if (!inRoom || !capable) return;
    const socket = getSocket();
    const announce = () => socket.emit('compute:caps', { lenguaje: on }, () => undefined);
    announce();
    const off = onSocketConnect(announce);
    const onJob = (job: ComputeJobDTO) => {
      if (!useLend.getState().on) return;
      useLend.setState({ busy: true });
      const w = llm();
      const done = (e: MessageEvent<LlmReply>) => {
        const m = e.data;
        if (m.id !== job.id) return;
        if ('progress' in m) {
          useLend.setState({ download: m.progress.total ? Math.round(((m.progress.loaded ?? 0) / m.progress.total) * 100) : null });
          return;
        }
        w.removeEventListener('message', done);
        useLend.setState({ busy: false, download: null });
        socket.emit('compute:result', 'lines' in m ? { id: job.id, lines: m.lines } : { id: job.id, error: m.error.slice(0, 300) }, () => undefined);
      };
      w.addEventListener('message', done);
      w.postMessage({ id: job.id, system: job.system, user: job.user, max: job.max } satisfies LlmRequest);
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
  }, [inRoom, capable, on]);
  return { capable };
}
