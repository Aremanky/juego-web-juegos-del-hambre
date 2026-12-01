/** Panel de administración (fase 10): lo que ve un administrador. */
import type { UserRole } from './api.js';

export interface AdminOverviewDTO {
  version: string;
  uptimeS: number;
  users: { total: number; admins: number; disabled: number; newThisWeek: number };
  rooms: { lobby: number; inGame: number; finished: number; closed: number; loaded: number };
  matches: { live: number; finished: number; today: number };
  photos: number;
  sockets: number;
}

export interface AdminUserDTO {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
  disabledAt: string | null;
  matches: number;
  wins: number;
}

/** Una página de la lista de usuarios: 50 por página, `more` si hay más. */
export interface AdminUsersPageDTO {
  users: AdminUserDTO[];
  more: boolean;
}

export interface AdminRoomDTO {
  id: string;
  code: string;
  name: string;
  status: string;
  loaded: boolean;
  humans: number;
  bots: number;
  sockets: number;
  /** Fase de la partida si hay una cargada. */
  phase: string | null;
  updatedAt: string;
}

export interface AdminMatchDTO {
  id: string;
  roomName: string;
  status: string;
  startedAt: string;
  endedAt: string | null;
  participants: number;
  winnerName: string | null;
}
