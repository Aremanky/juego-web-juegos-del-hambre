import type { RoomConfig } from '@ceniza/shared';
import { ChatPanel } from '../../components/ChatPanel';
import { useLobby } from '../../stores/lobby';

/**
 * Chat durante la partida (GDD §10): según la sala, nadie, solo la alianza o todos; los caídos y quien solo mira
 * hablan entre ellos en el chat de espectadores, que los vivos no leen.
 */
export function MatchChat({ alive, inAlliance, mode }: { alive: boolean; inAlliance: boolean; mode: RoomConfig['matchChat'] }) {
  const roomChat = useLobby((s) => s.roomChat);
  const placeholder = !alive ? 'Escribe a los espectadores…' : mode === 'todos' ? 'Escribe a la arena…' : mode === 'alianza' ? (inAlliance ? 'Escribe a tu alianza…' : 'Sin alianza no puedes hablar') : 'Chat desactivado en esta partida';
  const disabled = alive && (mode === 'desactivado' || (mode === 'alianza' && !inAlliance));
  return (
    <section className="panel match-chat" aria-label="Chat de la partida">
      <h2>{alive ? 'Chat' : 'Chat de espectadores'}</h2>
      <ChatPanel channel="room" messages={roomChat.slice(-60)} placeholder={placeholder} disabled={disabled} />
    </section>
  );
}
