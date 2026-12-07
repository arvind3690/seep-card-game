import {
  CSRF_HEADER,
  type AuthResponse,
  type CreateRoomResponse,
  type DailyClaimResponse,
  type LeaderboardEntry,
  type MatchDetailResponse,
  type MeResponse,
  type PublicStatus,
  type RoomListItem,
  type RoomView,
  type RoomVisibility,
  type RuleConfig,
  type TableMode,
  type UserStatsResponse,
} from '@seep/shared';
import { apiUrl } from './config';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

let refreshing: Promise<boolean> | null = null;

/** Rotates the refresh cookie once (shared by concurrent callers). Returns false when the session is gone. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${apiUrl}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { [CSRF_HEADER]: '1' },
  })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      setTimeout(() => (refreshing = null), 0);
    });
  return refreshing;
}

/** Calls the backend with cookies. On 401 it refreshes the session once and retries. */
export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  retry = true,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl}${path}`, {
      method,
      credentials: 'include',
      headers: {
        [CSRF_HEADER]: '1',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the game server. Check your connection.');
  }
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshSession()) return request<T>(method, path, body, false);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = (data as ErrorBody | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'INTERNAL',
      err?.message ?? 'Something went wrong.',
    );
  }
  return data as T;
}

export const api = {
  me: () => request<MeResponse>('GET', '/me'),
  guest: (nickname: string) => request<AuthResponse>('POST', '/auth/guest', { nickname }),
  register: (body: { username: string; email: string; password: string }) =>
    request<AuthResponse>('POST', '/auth/register', body),
  login: (body: { email: string; password: string }) =>
    request<AuthResponse>('POST', '/auth/login', body),
  logout: () => request<undefined>('POST', '/auth/logout'),
  updateMe: (body: { username?: string; avatar?: string }) =>
    request<MeResponse>('PATCH', '/me', body),
  claimDaily: () => request<DailyClaimResponse>('POST', '/me/daily-chips'),
  createRoom: (body: {
    mode: TableMode;
    rules?: Partial<RuleConfig>;
    visibility?: RoomVisibility;
    turnTimerSeconds?: number;
  }) => request<CreateRoomResponse>('POST', '/rooms', body),
  rooms: () => request<{ rooms: RoomListItem[] }>('GET', '/rooms'),
  room: (code: string) => request<{ room: RoomView }>('GET', `/rooms/${encodeURIComponent(code)}`),
  stats: (userId: string) =>
    request<UserStatsResponse>('GET', `/users/${encodeURIComponent(userId)}/stats`),
  leaderboard: (limit = 50) =>
    request<{ entries: LeaderboardEntry[] }>('GET', `/leaderboard?limit=${limit}`),
  match: (id: string) => request<MatchDetailResponse>('GET', `/matches/${encodeURIComponent(id)}`),
  status: () => request<PublicStatus>('GET', '/status'),
  report: (body: { targetUserId: string; reason: string; details: string; roomCode?: string }) =>
    request<{ id: string }>('POST', '/reports', body),
};
