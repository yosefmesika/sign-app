// The project being edited.
//
// Everything is local to this computer: each change is saved to
// data/project.json shortly after typing stops. The sign itself changes only
// when you send to it directly or publish a file for HDPlayer.

import { create } from 'zustand'
import { api, outlivesPage } from '@/lib/api'
import type { Content, Line, Project, ProjectSave, Scene, Schedule, SetAside } from '@/lib/types'
import { newLine } from '@/lib/templates'
import { uid } from '@/lib/utils'

type Status = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'
type ContentPatch = Partial<Omit<Extract<Content, { kind: 'text' }>, 'kind'>>
  | Partial<Omit<Extract<Content, { kind: 'image' }>, 'kind'>>

interface State {
  project: Project | null
  selectedId: string | null
  status: Status
  loadError: string | null
  /** The saved copy the edits here started from. null: nothing was saved yet. */
  rev: string | null
  setAside: SetAside[]

  load: () => Promise<void>
  /** Save what is waiting. False if it could not be saved. */
  flush: () => Promise<boolean>
  /** Load what another device or window saved. True if there was something new. */
  sync: () => Promise<boolean>
  /** Send the last edits as the page closes. False if they may not arrive. */
  leave: () => boolean
  /** The sign has what is saved here. */
  markSent: () => void
  /** Swap in a whole project (an import). Saved at once, with a backup of the old one. */
  replace: (project: Project) => Promise<void>
  /** The two ways out of a conflict: the copy on the server, or the one here. */
  takeSaved: () => Promise<void>
  keepMine: () => Promise<void>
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
/** The project as the server has it. */
let synced: Project | null = null
/** One save at a time: the next one needs the revision this one returns. */
let saving: Promise<boolean> | null = null

function moved<T extends { id: string }>(list: T[], id: string, dir: -1 | 1) {
  const i = list.findIndex((x) => x.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

export const useProject = create<State>((set, get) => {
  const saveLater = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void get().flush(), 700)
  }

  const commit = (fn: (p: Project) => Project) => {
    const p = get().project
    if (!p) return
    set({ project: fn(p), status: 'saving' })
    saveLater()
  }

  const pending = (project: Project): ProjectSave => {
    const { rev } = get()
    const known = new Set(rev === null ? [] : synced?.scenes)
    return {
      project: { ...project, scenes: project.scenes.map((s) => (known.has(s) ? { id: s.id, keep: true } : s)) },
      rev,
    }
  }

  const save = async (project: Project) => {
    try {
      const r = await api.saveProject(pending(project))
      if (!r.ok) {
        set({ status: r.error === 'conflict' ? 'conflict' : 'error' })
        return false
      }
      synced = project
      set({ rev: r.rev })
    } catch {
      set({ status: 'error' })
      return false
    }
    if (get().project === project) set({ status: 'saved' })
    else saveLater()
    return true
  }

  const saveOver = async (project: Project) => {
    clearTimeout(timer)
    while (saving) await saving
    const r = await api.saveProject({ project, replace: true })
    if (!r.ok) throw new Error(r.error)
    synced = project
    set({ project, rev: r.rev, status: 'saved' })
  }

  const fetchSaved = async () => {
    const r = await api.project()
    if (!r.ok) throw new Error([r.error, r.detail].filter(Boolean).join(': '))
    if (r.setAside.length) set({ setAside: r.setAside })
    return r
  }

  const show = ({ project, rev }: { project: Project; rev: string | null }) => {
    clearTimeout(timer)
    synced = project
    const kept = project.scenes.find((s) => s.id === get().selectedId) ?? project.scenes[0]
    set({ project, rev, selectedId: kept?.id ?? null, status: 'idle', loadError: null })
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
    rev: null,
    setAside: [],

    load: async () => {
      try {
        show(await fetchSaved())
      } catch (error) {
        set({ loadError: (error as Error).message })
      }
    },

    flush: async () => {
      clearTimeout(timer)
      while (saving) await saving
      const { project, rev, status } = get()
      if (!project || (project === synced && rev !== null)) return true
      if (status === 'conflict') return false
      saving = save(project)
      const saved = await saving
      saving = null
      return saved
    },

    sync: async () => {
      const { project, rev, status, flush } = get()
      if (status === 'error') {
        await flush()
        return false
      }
      if (!project || project !== synced || saving) return false
      try {
        if ((await api.projectRev()).rev === rev) return false
        const r = await fetchSaved()
        if (get().project !== project || saving) return false
        show(r)
        return true
      } catch {
        return false
      }
    },

    leave: () => {
      const { project, status, flush } = get()
      if (!project || project === synced) return true
      // A save that has not returned may be waiting for a server that is down.
      if (saving) return false
      void flush()
      return status === 'saving' && outlivesPage(pending(project))
    },

    markSent: () => {
      if (get().project === synced) set({ status: 'idle' })
    },

    replace: async (project) => {
      await saveOver(project)
      set({ selectedId: project.scenes[0]?.id ?? null })
    },

    takeSaved: async () => show(await fetchSaved()),

    keepMine: () => saveOver(get().project!),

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
