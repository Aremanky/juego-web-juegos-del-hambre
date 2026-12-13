import { z } from 'zod';
import { CharacterSchema, type Character, type PublicCharacter } from './character.js';
import { RoomCodeSchema, RoomConfigPatchSchema, RoomNameSchema, type RoomConfig, type RoomStatus } from './room.js';
import { DISTRICT_COUNT } from '../game/districts.js';
import type { Ack, ChatMessageDTO } from './api.js';
import type { Gender } from '../game/districts.js';
import type { EntradaRed, EstadoRed, FinRed, InicioRed } from '@ceniza/accion';
import type { EpisodeSavedDTO } from './episode.js';
import { RESPUESTA_MAX, type CeremoniaState } from '../game/ceremonia.js';
import { cleanText } from './character.js';

const cid = z.string().min(8).max(64).optional();

// ---------- Cargas de eventos cliente → servidor ----------
export const JoinRoomPayload = z.object({ code: RoomCodeSchema });
export const SetCharacterPayload = z.object({ character: CharacterSchema, cid });
export const ApplyTemplatePayload = z.object({ templateId: z.uuid(), cid });
export const SetSlotPayload = z.object({ district: z.number().int().min(1).max(DISTRICT_COUNT).nullable() });
export const SetReadyPayload = z.object({ ready: z.boolean() });
export const AddBotPayload = z.object({ cid: z.string().min(8).max(64) });
export const UpdateBotPayload = z.object({ botId: z.uuid(), character: CharacterSchema, cid });
/** «Otro al azar»: nombre, color, marco y aspecto nuevos. */
export const RerollBotPayload = z.object({ botId: z.uuid() });
export const RemoveBotPayload = z.object({ botId: z.uuid() });
export const KickPayload = z.object({ participantId: z.uuid() });
export const UpdateConfigPayload = z.object({ patch: RoomConfigPatchSchema.optional(), name: RoomNameSchema.optional() });
export const TransferHostPayload = z.object({ userId: z.uuid() });
/** Respuesta del anfitrión a «¿rellenar los huecos con bots?». */
export const FillPayload = z.object({ fill: z.boolean() });
export const VolunteerPayload = z.object({ tributeId: z.uuid() });
export const AnswerPayload = z.object({ text: z.string().transform(cleanText).pipe(z.string().min(1, 'Escribe algo').max(RESPUESTA_MAX)) });
export const VotePayload = z.object({ answerId: z.number().int().min(0).max(64) });

/** Lo que te ha dado la galería de tiro. */
export interface GaleriaResultadoDTO {
  puntos: number;
  nota: number;
  /** Tu mejor nota en esta sala (la que cuenta). */
  mejor: number;
  golpes: number;
  derribos: number;
  escenario: number;
}

// ---------- Estado del lobby (servidor → cliente, filtrado por destinatario) ----------
export interface LobbyParticipant {
  id: string;
  kind: 'human' | 'bot';
  userId: string | null;
  username: string | null;
  displayName: string | null;
  online: boolean;
  ready: boolean;
  isHost: boolean;
  addedBy: { userId: string; displayName: string } | null;
  slot: { district: number | null; gender: Gender | null };
  /** Personaje completo: solo para uno mismo y para los bots. */
  character: Character | null;
  /** Lo que ven los demás de un humano. */
  publicCharacter: PublicCharacter | null;
  lastEditedBy: string | null;
  joinedAt: number;
  /** Nota de los jueces (galería de tiro); los bots la reciben en la Cosecha. */
  nota: number | null;
  /** Está en el patio de la sala de espera. */
  inPatio: boolean;
}

export interface LobbyState {
  version: number;
  room: {
    id: string;
    code: string;
    name: string;
    status: RoomStatus;
    hostUserId: string;
    config: RoomConfig;
    createdAt: string;
  };
  participants: LobbyParticipant[];
  me: { userId: string; participantId: string | null; isHost: boolean };
  start: {
    canStart: boolean;
    reasons: string[];
    countdownEndsAt: number | null;
    /** El anfitrión puede empezar sin esperar a que todos se preparen. */
    canForce: boolean;
    forceReasons: string[];
    /** Se está preguntando al anfitrión si rellena los huecos con bots. */
    fillQuestion: { slots: number; endsAt: number } | null;
  };
  bots: { total: number; mine: number; canAdd: boolean; reason: string | null };
}

// ---------- Tipos de eventos para Socket.IO ----------
type Cb<T = undefined> = (res: Ack<T>) => void;

export interface ClientToServerEvents {
  'room:join': (p: z.input<typeof JoinRoomPayload>, cb: Cb<LobbyState>) => void;
  'room:leave': (p: Record<string, never>, cb: Cb) => void;
  'lobby:setCharacter': (p: z.input<typeof SetCharacterPayload>, cb: Cb) => void;
  'lobby:applyTemplate': (p: z.input<typeof ApplyTemplatePayload>, cb: Cb) => void;
  'lobby:setSlot': (p: z.input<typeof SetSlotPayload>, cb: Cb) => void;
  'lobby:setReady': (p: z.input<typeof SetReadyPayload>, cb: Cb) => void;
  'lobby:addBot': (p: z.input<typeof AddBotPayload>, cb: Cb<{ botId: string }>) => void;
  'lobby:updateBot': (p: z.input<typeof UpdateBotPayload>, cb: Cb) => void;
  'lobby:rerollBot': (p: z.input<typeof RerollBotPayload>, cb: Cb) => void;
  'lobby:removeBot': (p: z.input<typeof RemoveBotPayload>, cb: Cb) => void;
  'lobby:kick': (p: z.input<typeof KickPayload>, cb: Cb) => void;
  'lobby:updateConfig': (p: z.input<typeof UpdateConfigPayload>, cb: Cb) => void;
  'lobby:transferHost': (p: z.input<typeof TransferHostPayload>, cb: Cb) => void;
  'chat:send': (p: { channel: 'global' | 'room'; body: string }, cb: Cb) => void;
  'chat:history': (p: { channel: 'global' | 'room' }, cb: Cb<ChatMessageDTO[]>) => void;
  'lobby:forceStart': (p: Record<string, never>, cb: Cb) => void;
  // Juego de acción: las entradas van sin confirmación, 30 por segundo.
  'accion:input': (p: EntradaRed) => void;
  'accion:sync': (p: Record<string, never>, cb: Cb<InicioRed | null>) => void;
  'accion:control': (p: { cmd: 'revancha' | 'sala' }, cb: Cb) => void;
  'lobby:fill': (p: z.input<typeof FillPayload>, cb: Cb) => void;
  // Sala de espera: patio y galería de tiro (mismas entradas `accion:input`).
  'patio:enter': (p: Record<string, never>, cb: Cb) => void;
  'patio:leave': (p: Record<string, never>, cb: Cb) => void;
  'patio:galeria': (p: Record<string, never>, cb: Cb) => void;
  // Ceremonia antes de cada episodio.
  'ceremonia:sync': (p: Record<string, never>, cb: Cb<CeremoniaState | null>) => void;
  'ceremonia:volunteer': (p: z.input<typeof VolunteerPayload>, cb: Cb) => void;
  'ceremonia:answer': (p: z.input<typeof AnswerPayload>, cb: Cb) => void;
  'ceremonia:vote': (p: z.input<typeof VotePayload>, cb: Cb) => void;
}

export interface ServerToClientEvents {
  'lobby:state': (s: LobbyState) => void;
  'room:kicked': (p: { roomId: string; code: string; reason: string }) => void;
  'room:closed': (p: { roomId: string }) => void;
  'chat:message': (m: ChatMessageDTO) => void;
  notify: (p: { kind: 'info' | 'success' | 'warning' | 'error'; text: string }) => void;
  'accion:inicio': (i: InicioRed) => void;
  'accion:estado': (e: EstadoRed) => void;
  'accion:fin': (f: FinRed) => void;
  'accion:guardado': (g: EpisodeSavedDTO) => void;
  /** Estado de la ceremonia (null cuando termina y empieza el episodio). */
  'ceremonia:estado': (c: CeremoniaState | null) => void;
  'patio:galeria': (r: GaleriaResultadoDTO) => void;
}
