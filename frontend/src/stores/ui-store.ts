import { create } from 'zustand';

interface UiState {
  muted: boolean;
  toggleMuted: () => void;
}

/** Placeholder UI store; real stores (session, room, game) arrive in Phase 3. */
export const useUiStore = create<UiState>()((set) => ({
  muted: false,
  toggleMuted: () => set((state) => ({ muted: !state.muted })),
}));
