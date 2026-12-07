import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { SortMode } from '@/lib/moves';

export type CardBack = 'royal' | 'emerald' | 'onyx';

export interface SettingsState {
  muted: boolean;
  /** 0..1 */
  volume: number;
  fourColor: boolean;
  /** 'system' follows prefers-reduced-motion. */
  reducedMotion: 'system' | 'on' | 'off';
  sortMode: SortMode;
  cardBack: CardBack;
  set: (patch: Partial<Omit<SettingsState, 'set'>>) => void;
}

/** Per-device preferences (sound, deck colours, motion), remembered in localStorage. */
export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      muted: false,
      volume: 0.7,
      fourColor: false,
      reducedMotion: 'system',
      sortMode: 'suit',
      cardBack: 'royal',
      set: (patch) => set(patch),
    }),
    {
      name: 'seep-settings',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ set: _set, ...rest }) => rest,
    },
  ),
);
