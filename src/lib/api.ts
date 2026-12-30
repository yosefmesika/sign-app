// Thin fetch wrapper. Every call is same-origin: in production the express
// server serves both the UI and /api, and in dev Vite proxies /api to it.

import type {
  HdplayerInfo, ImportReport, Project, PublishResult, Settings, SignClock, SignFound, SignInfo, SignJob,
  SignPlan, SignState,
} from './types'

type Answer = { ok: boolean; error?: string; detail?: string }

async function call<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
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

export const api = {
  project: () => call<Answer & { project: Project }>('/project'),

  saveProject: (project: Project, reason?: 'import') =>
    call<Answer>('/project', { project, reason }, 'PUT'),

  settings: () => call<Answer & { settings: Settings }>('/settings'),

  saveSettings: (settings: Partial<Settings>) =>
    call<Answer & { settings: Settings }>('/settings', settings),

  hdplayer: () => call<HdplayerInfo>('/hdplayer'),

  importBoo: (body: { file?: string; xml?: string }) =>
    call<Answer & { project?: Project; report?: ImportReport }>('/import', body),

  uploadMedia: (name: string, data: string) =>
    call<Answer & { file?: string }>('/media', { name, data }),

  publish: (project: Project, fileName: string, renders: Record<string, string>) =>
    call<PublishResult>('/publish', { project, fileName, renders }),

  signStatus: () =>
    call<Answer & { found?: SignFound | null; busy?: string; sign?: SignState }>('/sign/status'),

  signCheck: () => call<Answer & { info?: SignInfo; sign?: SignState }>('/sign/check', {}),

  signClock: () =>
    call<Answer & { before?: SignClock; sent?: string; after?: SignClock; sign?: SignState }>('/sign/clock', {}),

  signPlan: (project: Project) =>
    call<Answer & { plan?: SignPlan }>('/sign/plan', { project }),

  signSend: (project: Project, renders: Record<string, string>) =>
    call<Answer & { job?: string }>('/sign/send', { project, renders }),

  signJob: (id: string) => call<Answer & { job?: SignJob }>(`/sign/job/${id}`),
}
