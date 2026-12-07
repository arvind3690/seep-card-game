import type { MeResponse } from '@seep/shared';
import { create } from 'zustand';
import { api, ApiError } from '@/lib/api';

export type SessionStatus = 'unknown' | 'loading' | 'signed-in' | 'signed-out';

interface SessionState {
  me: MeResponse | null;
  status: SessionStatus;
  load: () => Promise<MeResponse | null>;
  guest: (nickname: string) => Promise<MeResponse>;
  login: (email: string, password: string) => Promise<MeResponse>;
  register: (username: string, email: string, password: string) => Promise<MeResponse>;
  logout: () => Promise<void>;
  update: (patch: { username?: string; avatar?: string }) => Promise<void>;
  setMe: (me: MeResponse) => void;
}

export const useSession = create<SessionState>()((set, get) => ({
  me: null,
  status: 'unknown',
  load: async () => {
    if (get().status === 'loading') return get().me;
    set({ status: 'loading' });
    try {
      const me = await api.me();
      set({ me, status: 'signed-in' });
      return me;
    } catch (error) {
      if (error instanceof ApiError && error.status !== 401) {
        set({ status: 'signed-out' });
        throw error;
      }
      set({ me: null, status: 'signed-out' });
      return null;
    }
  },
  guest: async (nickname) => {
    const { user } = await api.guest(nickname);
    set({ me: user, status: 'signed-in' });
    return user;
  },
  login: async (email, password) => {
    const { user } = await api.login({ email, password });
    set({ me: user, status: 'signed-in' });
    return user;
  },
  register: async (username, email, password) => {
    const { user } = await api.register({ username, email, password });
    set({ me: user, status: 'signed-in' });
    return user;
  },
  logout: async () => {
    await api.logout().catch(() => undefined);
    set({ me: null, status: 'signed-out' });
  },
  update: async (patch) => {
    set({ me: await api.updateMe(patch) });
  },
  setMe: (me) => set({ me }),
}));
