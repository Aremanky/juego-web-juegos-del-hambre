import { create } from 'zustand';
import type { CeremoniaState, ChatMessageDTO, GaleriaResultadoDTO, LobbyState } from '@ceniza/shared';
import { emitAck, getSocket, onSocketConnect, SocketFailure } from '../lib/socket';
import { toast } from './toast';

type Status = 'idle' | 'joining' | 'joined' | 'error' | 'kicked' | 'closed';

interface LobbyStore {
  code: string | null;
  status: Status;
  error: string | null;
  state: LobbyState | null;
  roomChat: ChatMessageDTO[];
  globalChat: ChatMessageDTO[];
  /** Cosecha y Entrevista antes de cada episodio (null fuera de ellas). */
  ceremonia: CeremoniaState | null;
  /** Diferencia entre el reloj del servidor y el nuestro (ms). */
  desfase: number;
  /** Lo último que dio la galería de tiro. */
  galeria: GaleriaResultadoDTO | null;
  cerrarGaleria(): void;
  join(code: string): Promise<void>;
  leave(): Promise<void>;
  reset(): void;
  /** Conecta los oyentes del socket (una vez por pestaña). */
  wire(): void;
}

let wired = false;

export const useLobby = create<LobbyStore>((set, get) => {
  const wire = () => {
    if (wired) return;
    wired = true;
    const s = getSocket();
    s.on('lobby:state', (st) => {
      const cur = get().state;
      if (!cur || cur.room.id !== st.room.id || st.version >= cur.version) set({ state: st });
    });
    s.on('room:kicked', (p) => {
      if (get().state?.room.id === p.roomId) {
        set({ status: 'kicked', error: p.reason });
        toast.warning(p.reason);
      }
    });
    s.on('room:closed', (p) => {
      if (get().state?.room.id === p.roomId) set({ status: 'closed' });
    });
    s.on('chat:message', (m) => {
      if (m.channel === 'global') set({ globalChat: [...get().globalChat, m].slice(-120) });
      else if (m.roomId && m.roomId === get().state?.room.id) set({ roomChat: [...get().roomChat, m].slice(-150) });
    });
    s.on('notify', (n) => toast[n.kind](n.text));
    s.on('ceremonia:estado', (c) => set(c ? { ceremonia: c, desfase: c.ahora - Date.now() } : { ceremonia: null }));
    s.on('patio:galeria', (g) => set({ galeria: g }));
    // Reconexión: la nueva conexión vuelve a entrar en la sala y recupera el estado completo.
    const loadGlobal = () =>
      void emitAck<ChatMessageDTO[]>('chat:history', { channel: 'global' })
        .then((h) => set({ globalChat: h }))
        .catch(() => undefined);
    onSocketConnect(() => {
      const { code, status } = get();
      if (code && (status === 'joined' || status === 'joining')) void get().join(code);
      loadGlobal();
    });
    if (s.connected) loadGlobal();
  };

  return {
    wire,
    code: null,
    status: 'idle',
    error: null,
    state: null,
    roomChat: [],
    globalChat: [],
    ceremonia: null,
    desfase: 0,
    galeria: null,
    cerrarGaleria: () => set({ galeria: null }),
    async join(code) {
      wire();
      const upper = code.toUpperCase();
      const sameRoom = get().code === upper && get().state;
      set({ code: upper, status: sameRoom ? get().status : 'joining', error: null });
      try {
        const st = await emitAck<LobbyState>('room:join', { code: upper });
        const cur = get().state;
        set({ status: 'joined', state: !cur || cur.room.id !== st.room.id || st.version >= cur.version ? st : cur });
        const hist = await emitAck<ChatMessageDTO[]>('chat:history', { channel: 'room' });
        set({ roomChat: hist });
        // Al recargar en plena ceremonia se recupera su estado.
        const c = await emitAck<CeremoniaState | null>('ceremonia:sync').catch(() => null);
        set(c ? { ceremonia: c, desfase: c.ahora - Date.now() } : { ceremonia: null });
      } catch (e) {
        const msg = e instanceof SocketFailure ? e.message : 'No se pudo entrar en la sala';
        if (e instanceof SocketFailure && e.code === 'timeout') return; // se reintentará al reconectar
        set({ status: e instanceof SocketFailure && e.code === 'forbidden' ? 'kicked' : 'error', error: msg });
      }
    },
    async leave() {
      try {
        await emitAck('room:leave');
      } finally {
        get().reset();
      }
    },
    reset() {
      set({ code: null, status: 'idle', error: null, state: null, roomChat: [], ceremonia: null, galeria: null });
    },
  };
});
