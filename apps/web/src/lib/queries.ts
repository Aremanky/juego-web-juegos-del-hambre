import { QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AchievementOwnedDTO, AdminEpisodeDTO, AdminFeedbackDTO, EpisodeFeedback, EpisodeSummaryDTO, AdminOverviewDTO, AdminRoomDTO, AdminUsersPageDTO, Character, HistoryDTO, MatchSummaryDTO, PhotoDTO, PieceDTO, RoomPreviewDTO, ServerInfoDTO, TemplateDTO, UserDTO } from '@ceniza/shared';
import { api, ApiFailure } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: (n, e) => !(e instanceof ApiFailure && e.status < 500) && n < 2, refetchOnWindowFocus: false },
  },
});

export const keys = {
  me: ['me'] as const,
  info: ['server-info'] as const,
  photos: ['photos'] as const,
  templates: ['templates'] as const,
  myRooms: ['rooms', 'mine'] as const,
  room: (code: string) => ['rooms', code] as const,
  summary: (id: string) => ['match-summary', id] as const,
  episode: (id: string) => ['episode', id] as const,
  feedback: (id: string) => ['episode-feedback', id] as const,
  history: ['history'] as const,
  achievements: ['achievements'] as const,
  pieces: ['pieces'] as const,
  admin: (what: string, q = '') => ['admin', what, q] as const,
};

export function useServerInfo() {
  return useQuery({ queryKey: keys.info, queryFn: () => api.get<ServerInfoDTO>('/api/server-info'), staleTime: Infinity });
}

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return (await api.get<{ user: UserDTO }>('/api/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

/** 0.9.1: piezas generadas del jugador. */
export function usePieces(enabled = true) {
  return useQuery({ queryKey: keys.pieces, queryFn: async () => (await api.get<{ pieces: PieceDTO[] }>('/api/pieces')).pieces, enabled, staleTime: 60_000 });
}

export function usePhotos(enabled = true) {
  return useQuery({ queryKey: keys.photos, queryFn: async () => (await api.get<{ photos: PhotoDTO[] }>('/api/photos')).photos, enabled });
}

export function useTemplates(enabled = true) {
  return useQuery({ queryKey: keys.templates, queryFn: async () => (await api.get<{ templates: TemplateDTO[] }>('/api/characters')).templates, enabled });
}

export interface MyRoom {
  id: string;
  code: string;
  name: string;
  status: string;
  isHost: boolean;
  humans: number;
  bots: number;
  maxParticipants: number;
  updatedAt: string;
}
export function useMyRooms() {
  return useQuery({ queryKey: keys.myRooms, queryFn: async () => (await api.get<{ rooms: MyRoom[] }>('/api/rooms/mine')).rooms, staleTime: 5_000 });
}

export function useRoomPreview(code: string | null) {
  return useQuery({
    queryKey: keys.room(code ?? ''),
    queryFn: async () => (await api.get<{ room: RoomPreviewDTO }>(`/api/rooms/${code}`)).room,
    enabled: !!code && code.length === 6,
    retry: false,
  });
}

export function useSaveTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: Character }) =>
      id ? (await api.put<{ template: TemplateDTO }>(`/api/characters/${id}`, { data })).template : (await api.post<{ template: TemplateDTO }>('/api/characters', { data })).template,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.templates }),
  });
}

// ------------------------------------------------------------------ fase 10
/**
 * Resumen de una partida terminada. Justo al terminar el servidor aún lo está calculando (404): se vuelve a
 * pedir cada segundo y medio hasta que llega.
 */
export function useMatchSummary(id: string | null, enabled = true) {
  return useQuery({
    queryKey: keys.summary(id ?? ''),
    queryFn: async () => (await api.get<{ summary: MatchSummaryDTO }>(`/api/matches/${id}/summary`)).summary,
    enabled: !!id && enabled,
    retry: (n, e) => e instanceof ApiFailure && e.status === 404 && n < 40,
    retryDelay: 1500,
    staleTime: Infinity,
  });
}

/** Resumen de un episodio terminado (se guarda al acabar: si se pide justo entonces puede tardar un momento). */
export function useEpisodeSummary(id: string | null) {
  return useQuery({
    queryKey: keys.episode(id ?? ''),
    queryFn: async () => (await api.get<{ summary: EpisodeSummaryDTO }>(`/api/episodes/${id}`)).summary,
    enabled: !!id,
    retry: (n, e) => e instanceof ApiFailure && e.status === 404 && n < 5,
    retryDelay: 1000,
    staleTime: Infinity,
  });
}

export function useHistory() {
  return useQuery({ queryKey: keys.history, queryFn: () => api.get<HistoryDTO>('/api/history'), staleTime: 10_000 });
}

export function useAchievements(enabled = true) {
  return useQuery({ queryKey: keys.achievements, queryFn: async () => (await api.get<{ owned: AchievementOwnedDTO[] }>('/api/achievements')).owned, enabled, staleTime: 60_000 });
}

export function useAdminOverview() {
  return useQuery({ queryKey: keys.admin('overview'), queryFn: () => api.get<AdminOverviewDTO>('/api/admin/overview'), staleTime: 5_000 });
}

/** Usuarios de 50 en 50: cada página sigue donde acabó la anterior («Ver más»). */
export function useAdminUsers(q: string) {
  return useInfiniteQuery({
    queryKey: keys.admin('users', q),
    queryFn: ({ pageParam }: { pageParam: number }) => api.get<AdminUsersPageDTO>(`/api/admin/users?q=${encodeURIComponent(q)}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last: AdminUsersPageDTO, pages: AdminUsersPageDTO[]) => (last.more ? pages.reduce((n, p) => n + p.users.length, 0) : undefined),
    staleTime: 5_000,
  });
}

export function useAdminRooms() {
  return useQuery({ queryKey: keys.admin('rooms'), queryFn: async () => (await api.get<{ rooms: AdminRoomDTO[] }>('/api/admin/rooms')).rooms, staleTime: 5_000 });
}

export function useAdminEpisodes() {
  return useQuery({ queryKey: keys.admin('episodes'), queryFn: async () => (await api.get<{ episodes: AdminEpisodeDTO[] }>('/api/admin/episodes')).episodes, staleTime: 5_000 });
}

// ------------------------------------------------------------------ encuesta al terminar un episodio
export function useEpisodeFeedback(episodeId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.feedback(episodeId),
    queryFn: async () => (await api.get<{ feedback: EpisodeFeedback | null }>(`/api/episodes/${episodeId}/feedback`)).feedback,
    enabled,
    retry: false,
    staleTime: Infinity,
  });
}

export function useSendFeedback(episodeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (f: EpisodeFeedback) => {
      await api.post(`/api/episodes/${episodeId}/feedback`, f);
      return f;
    },
    onSuccess: (f) => qc.setQueryData(keys.feedback(episodeId), f),
  });
}

export function useAdminFeedback() {
  return useQuery({ queryKey: keys.admin('feedback'), queryFn: async () => (await api.get<{ feedback: AdminFeedbackDTO }>('/api/admin/feedback')).feedback, staleTime: 5_000 });
}
