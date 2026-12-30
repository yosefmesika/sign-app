import { create } from 'zustand'
import { api } from '@/lib/api'
import type { SignFound, SignState } from '@/lib/types'

interface SignStore {
  /** null: looked and not found. undefined: not looked yet. */
  found: SignFound | null | undefined
  state: SignState
  looking: boolean
  /** Set while the server is talking to the sign ("check", "clock", "send"). */
  busy: string | null
  error: string | null
  refresh: () => Promise<void>
  setState: (s: SignState | undefined) => void
  setBusy: (b: string | null) => void
}

export const useSign = create<SignStore>()((set, get) => ({
  found: undefined,
  state: {},
  looking: false,
  busy: null,
  error: null,
  refresh: async () => {
    if (get().looking || get().busy) return
    set({ looking: true })
    try {
      const r = await api.signStatus()
      if (!r.ok) set({ error: r.error ?? 'generic' })
      else if (r.busy) set({ state: r.sign ?? {}, error: null })
      else set({ found: r.found ?? null, state: r.sign ?? {}, error: null })
    } catch (e) {
      set({ error: String((e as Error)?.message || e) })
    } finally {
      set({ looking: false })
    }
  },
  setState: (s) => { if (s) set({ state: s }) },
  setBusy: (busy) => set({ busy }),
}))
