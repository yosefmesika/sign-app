// The project being edited.
//
// Everything is local to this computer: each change is saved to
// data/project.json shortly after typing stops. The sign itself changes only
// when you send to it directly or publish a file for HDPlayer.

import { create } from 'zustand'
import { api } from '@/lib/api'
import type { Content, Line, Project, Scene, Schedule } from '@/lib/types'
import { newLine } from '@/lib/templates'
import { uid } from '@/lib/utils'

type Status = 'idle' | 'saving' | 'saved' | 'error'
type ContentPatch = Partial<Omit<Extract<Content, { kind: 'text' }>, 'kind'>>
  | Partial<Omit<Extract<Content, { kind: 'image' }>, 'kind'>>

interface State {
  project: Project | null
  selectedId: string | null
  status: Status
  loadError: string | null

  load: () => Promise<void>
  flush: () => Promise<void>
  markSaved: () => void
  /** Swap in a whole project (an import). Saved at once, with a backup of the old one. */
  replace: (project: Project) => Promise<void>
  select: (id: string | null) => void
  setMeta: (patch: Partial<Pick<Project, 'name' | 'width' | 'height' | 'devices'>>) => void

  patchScene: (id: string, patch: Partial<Pick<Scene, 'name' | 'enabled' | 'useOriginal'>>) => void
  /** Content edits end the scene's use of HDPlayer's original design. */
  patchContent: (id: string, patch: ContentPatch) => void
  patchSchedule: (id: string, patch: Partial<Schedule>) => void

  updateLine: (id: string, lineId: string, patch: Partial<Line>) => void
  addLine: (id: string) => void
  removeLine: (id: string, lineId: string) => void
  moveLine: (id: string, lineId: string, dir: -1 | 1) => void

  addScene: (scene: Scene) => void
  duplicate: (id: string) => void
  remove: (id: string) => void
  move: (id: string, dir: -1 | 1) => void
}

let timer: ReturnType<typeof setTimeout> | undefined

function moved<T extends { id: string }>(list: T[], id: string, dir: -1 | 1) {
  const i = list.findIndex((x) => x.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

export const useProject = create<State>((set, get) => {
  const commit = (fn: (p: Project) => Project) => {
    const p = get().project
    if (!p) return
    set({ project: fn(p), status: 'saving' })
    clearTimeout(timer)
    timer = setTimeout(() => void get().flush(), 700)
  }

  const mapScene = (id: string, fn: (s: Scene) => Scene) =>
    commit((p) => ({ ...p, scenes: p.scenes.map((s) => (s.id === id ? fn(s) : s)) }))

  const mapLines = (id: string, fn: (lines: Line[]) => Line[]) =>
    mapScene(id, (s) => (s.content.kind !== 'text'
      ? s
      : { ...s, useOriginal: false, content: { ...s.content, lines: fn(s.content.lines) } }))

  return {
    project: null,
    selectedId: null,
    status: 'idle',
    loadError: null,

    load: async () => {
      try {
        const r = await api.project()
        if (!r.ok) throw new Error(r.error || 'load_failed')
        set({ project: r.project, selectedId: r.project.scenes[0]?.id ?? null, loadError: null })
      } catch (error) {
        set({ loadError: String((error as Error)?.message || error) })
      }
    },

    flush: async () => {
      clearTimeout(timer)
      const p = get().project
      if (!p) return
      try {
        const r = await api.saveProject(p)
        set({ status: r.ok ? 'saved' : 'error' })
      } catch {
        set({ status: 'error' })
      }
    },

    markSaved: () => {
      clearTimeout(timer)
      set({ status: 'saved' })
    },

    replace: async (project) => {
      clearTimeout(timer)
      const r = await api.saveProject(project, 'import')
      if (!r.ok) throw new Error(r.error || 'save_failed')
      set({ project, selectedId: project.scenes[0]?.id ?? null, status: 'saved' })
    },

    select: (id) => set({ selectedId: id }),

    setMeta: (patch) => commit((p) => ({ ...p, ...patch })),

    patchScene: (id, patch) => mapScene(id, (s) => ({ ...s, ...patch })),

    patchContent: (id, patch) =>
      mapScene(id, (s) => ({ ...s, useOriginal: false, content: { ...s.content, ...patch } as Content })),

    patchSchedule: (id, patch) => mapScene(id, (s) => ({ ...s, schedule: { ...s.schedule, ...patch } })),

    updateLine: (id, lineId, patch) =>
      mapLines(id, (lines) => lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l))),

    addLine: (id) => mapLines(id, (lines) => {
      const last = lines.at(-1)
      return [...lines, newLine(last ? { color: last.color, size: last.size, align: last.align } : {})]
    }),

    removeLine: (id, lineId) => mapLines(id, (lines) => lines.filter((l) => l.id !== lineId)),

    moveLine: (id, lineId, dir) => mapLines(id, (lines) => moved(lines, lineId, dir)),

    addScene: (scene) => {
      commit((p) => ({ ...p, scenes: [...p.scenes, scene] }))
      set({ selectedId: scene.id })
    },

    duplicate: (id) => {
      const source = get().project?.scenes.find((s) => s.id === id)
      if (!source) return
      const copy: Scene = { ...structuredClone(source), id: uid(), name: `${source.name} 2` }
      if (copy.content.kind === 'text') copy.content.lines = copy.content.lines.map((l) => ({ ...l, id: uid() }))
      commit((p) => {
        const scenes = [...p.scenes]
        scenes.splice(scenes.findIndex((s) => s.id === id) + 1, 0, copy)
        return { ...p, scenes }
      })
      set({ selectedId: copy.id })
    },

    remove: (id) => {
      const scenes = get().project?.scenes ?? []
      const i = scenes.findIndex((s) => s.id === id)
      const next = scenes[i + 1] ?? scenes[i - 1] ?? null
      commit((p) => ({ ...p, scenes: p.scenes.filter((s) => s.id !== id) }))
      if (get().selectedId === id) set({ selectedId: next?.id ?? null })
    },

    move: (id, dir) => commit((p) => ({ ...p, scenes: moved(p.scenes, id, dir) })),
  }
})
