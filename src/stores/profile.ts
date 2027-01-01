import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ViewPrefs } from './editor'

/** Small preferences only. Documents and media live in IndexedDB. */
interface ProfileState {
  name: string
  favorites: string[]
  templateUses: Record<string, number>
  recentColors: string[]
  view: Partial<ViewPrefs>
  setName: (name: string) => void
  toggleFavorite: (id: string) => void
  countUse: (id: string) => void
  pushColor: (color: string) => void
}

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      name: '',
      favorites: [],
      templateUses: {},
      recentColors: [],
      view: {},
      setName: (name) => set({ name }),
      toggleFavorite: (id) =>
        set((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((f) => f !== id) : [id, ...s.favorites] })),
      countUse: (id) => set((s) => ({ templateUses: { ...s.templateUses, [id]: (s.templateUses[id] ?? 0) + 1 } })),
      pushColor: (c) => set((s) => ({ recentColors: [c, ...s.recentColors.filter((x) => x !== c)].slice(0, 12) })),
    }),
    {
      name: 'canvio-profile', version: 1,
      // The AI service moved to the server. A key that older versions kept here is removed with this.
      migrate: (old) => { const { ai: _ai, ...rest } = (old ?? {}) as Record<string, unknown>; return rest as unknown as ProfileState },
    },
  ),
)

export const displayName = (): string => useProfile.getState().name || 'You'
