// Thin fetch wrapper. Every call is same-origin: in production the express
// server serves both the UI and /api, and in dev Vite proxies /api to it.

import type {
  HdplayerInfo, ImportReport, Project, ProjectSave, PublishResult, SetAside, Settings, SignClock, SignFound,
  SignInfo, SignJob, SignPlan, SignState,
} from './types'

type Answer = { ok: boolean; error?: string; detail?: string }

async function call<T>(path: string, body?: unknown, options?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...options,
  }).catch(() => {
    throw new Error('offline')
  })
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    /* an empty or non-JSON body is handled below */
  }
  if (data == null) throw new Error(`http_${res.status}`)
  return data as T
}

/**
 * Whether a save still arrives when the page closes right after sending it.
 * Browsers refuse such requests over 64 KB.
 */
export const outlivesPage = (save: ProjectSave) => new Blob([JSON.stringify(save)]).size < 60_000

export const api = {
  project: () => call<Answer & { project: Project; rev: string | null; setAside: SetAside[] }>('/project'),

  projectRev: () => call<Answer & { rev: string | null }>('/project/rev'),

  saveProject: (save: ProjectSave) =>
    call<Answer & { rev: string }>('/project', save, { method: 'PUT', keepalive: outlivesPage(save) }),

  settings: () => call<Answer & { settings: Settings }>('/settings'),

  saveSettings: (settings: Partial<Settings>) =>
    call<Answer & { settings: Settings }>('/settings', settings),

  hdplayer: () => call<HdplayerInfo>('/hdplayer'),

  importBoo: (body: { file?: string; xml?: string }) =>
    call<Answer & { project?: Project; report?: ImportReport }>('/import', body),

  uploadMedia: (name: string, data: string) =>
    call<Answer & { file?: string }>('/media', { name, data }),

  publish: (project: Project, rev: string | null, fileName: string, renders: Record<string, string>) =>
    call<PublishResult>('/publish', { project, rev, fileName, renders }),

  signStatus: () =>
    call<Answer & { found?: SignFound | null; busy?: string; sign?: SignState }>('/sign/status'),

  signCheck: () => call<Answer & { info?: SignInfo; sign?: SignState }>('/sign/check', {}),

  signClock: () =>
    call<Answer & { before?: SignClock; sent?: string; after?: SignClock; sign?: SignState }>('/sign/clock', {}),

  signPlan: (project: Project) =>
    call<Answer & { plan?: SignPlan }>('/sign/plan', { project }),

  signSend: (project: Project, rev: string | null, renders: Record<string, string>) =>
    call<Answer & { job?: string }>('/sign/send', { project, rev, renders }),

  signJob: (id: string) => call<Answer & { job?: SignJob }>(`/sign/job/${id}`),
}
