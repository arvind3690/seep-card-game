/** Admin REST client. Only imported by /admin routes, so it never ships in player bundles. */
import type {
  AdminDashboard,
  AdminMatchRow,
  AdminReport,
  AdminRoomRow,
  AdminSettings,
  AdminUserDetail,
  AdminUserRow,
  Announcement,
  AuditEntry,
  MatchDetailResponse,
  Paged,
} from '@seep/shared';
import { request } from './api';

function qs(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length
    ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()}`
    : '';
}

export const adminApi = {
  dashboard: () => request<AdminDashboard>('GET', '/admin/dashboard'),
  rooms: () => request<{ items: AdminRoomRow[] }>('GET', '/admin/rooms'),
  closeRoom: (code: string) => request<{ ok: true }>('POST', `/admin/rooms/${code}/close`),
  users: (q: {
    q?: string;
    role?: string;
    banned?: string;
    guest?: string;
    limit?: number;
    offset?: number;
  }) => request<Paged<AdminUserRow>>('GET', `/admin/users${qs(q)}`),
  user: (id: string) => request<AdminUserDetail>('GET', `/admin/users/${encodeURIComponent(id)}`),
  adjustChips: (id: string, amount: number, reason: string) =>
    request<AdminUserRow>('POST', `/admin/users/${id}/chips`, { amount, reason }),
  ban: (id: string, hours: number | null, reason: string) =>
    request<AdminUserRow>('POST', `/admin/users/${id}/ban`, { hours, reason }),
  unban: (id: string, reason: string) =>
    request<AdminUserRow>('POST', `/admin/users/${id}/unban`, { reason }),
  reset: (id: string, what: { username?: boolean; avatar?: boolean }) =>
    request<AdminUserRow>('POST', `/admin/users/${id}/reset`, what),
  setRole: (id: string, role: 'USER' | 'ADMIN', reason: string) =>
    request<AdminUserRow>('POST', `/admin/users/${id}/role`, { role, reason }),
  matches: (q: {
    userId?: string;
    roomCode?: string;
    status?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }) => request<Paged<AdminMatchRow>>('GET', `/admin/matches${qs(q)}`),
  match: (id: string) =>
    request<MatchDetailResponse>('GET', `/admin/matches/${encodeURIComponent(id)}`),
  reports: (q: { status?: string; limit?: number; offset?: number }) =>
    request<Paged<AdminReport>>('GET', `/admin/reports${qs(q)}`),
  resolveReport: (id: string, status: 'RESOLVED' | 'DISMISSED', resolution: string) =>
    request<AdminReport>('POST', `/admin/reports/${id}/resolve`, { status, resolution }),
  settings: () => request<AdminSettings>('GET', '/admin/settings'),
  saveSettings: (patch: Partial<AdminSettings>) =>
    request<AdminSettings>('PUT', '/admin/settings', patch),
  announcements: () => request<{ items: Announcement[] }>('GET', '/admin/announcements'),
  createAnnouncement: (message: string, endsAt: string | null) =>
    request<Announcement>('POST', '/admin/announcements', { message, endsAt }),
  updateAnnouncement: (id: string, patch: { active?: boolean; message?: string }) =>
    request<Announcement>('PATCH', `/admin/announcements/${id}`, patch),
  deleteAnnouncement: (id: string) => request<undefined>('DELETE', `/admin/announcements/${id}`),
  audit: (q: { action?: string; limit?: number; offset?: number }) =>
    request<Paged<AuditEntry>>('GET', `/admin/audit${qs(q)}`),
};
