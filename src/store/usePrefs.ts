import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Lang = 'he' | 'en'
export type Theme = 'light' | 'dark'

interface Prefs {
  lang: Lang
  theme: Theme
  toggleLang: () => void
  toggleTheme: () => void
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      lang: 'he',
      theme: 'light',
      toggleLang: () => set((s) => ({ lang: s.lang === 'he' ? 'en' : 'he' })),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),
    }),
    { name: 'sign-app-prefs' },
  ),
)
