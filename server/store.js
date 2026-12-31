// Where the app keeps its own things: the project being edited, a couple of
// settings, uploaded pictures, the images rendered for the last publish, and
// backups. All of it under ./data, which is this computer's and nobody else's.

import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { uid } from './boo.js'

const here = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(here, '..')
export const DATA = process.env.SIGNAPP_DATA || path.join(ROOT, 'data')
export const MEDIA = path.join(DATA, 'media')
export const RENDERS = path.join(DATA, 'renders')
export const BACKUPS = path.join(DATA, 'backups')
export const OUT = path.join(DATA, 'out')
const PROJECT = path.join(DATA, 'project.json')
const SETTINGS = path.join(DATA, 'settings.json')

export async function ensureDirs() {
  for (const dir of [DATA, MEDIA, RENDERS, BACKUPS, OUT]) await mkdir(dir, { recursive: true })
}

export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** Turn user input into a safe Windows file stem (no path segments or reserved names). */
export function cleanName(name) {
  const cleaned = String(name || '')
    .replace(/(\.boo)+$/i, '')
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 60)
    .replace(/[.\s]+$/g, '')
  return !cleaned || RESERVED_NAME.test(cleaned) ? '' : cleaned
}

async function readText(file) {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const parse = (text) => JSON.parse(text.replace(/^\uFEFF/, ''))

const queues = new Map()

function enqueue(file, task) {
  const prev = queues.get(file) || Promise.resolve()
  const next = prev.catch(() => {}).then(task)
  queues.set(file, next)
  return next
}

/** Write to a unique temp file beside the target and rename over it. */
async function replaceFile(file, text) {
  const temp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temp, text, 'utf8')
    await rename(temp, file)
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {})
    throw error
  }
}

const line = (text, patch = {}) => ({
  id: uid(), text, value: '', color: '#ffffff', valueColor: '#ffff00', size: 16, bold: false, align: 'center', ...patch,
})

export function defaultProject() {
  return {
    name: 'Sign',
    width: 192,
    height: 96,
    devices: [],
    scenes: [{
      id: uid(),
      name: 'ברוכים הבאים',
      enabled: true,
      useOriginal: false,
      content: {
        kind: 'text', font: 'Heebo', bg: '#000000', valign: 'middle', autoFit: true, gap: 2,
        lines: [
          line('ברוכים הבאים', { color: '#ffff00', size: 22, bold: true }),
          line('שלט הלד מוכן לעריכה', { size: 16 }),
        ],
      },
      schedule: {
        seconds: 7,
        dates: { on: false, from: '', to: '' },
        week: { on: false, days: [true, true, true, true, true, true, true] },
        hours: { on: false, from: '00:00', to: '23:59' },
      },
    }],
  }
}

export const validProject = (p) => p && typeof p === 'object' && Array.isArray(p.scenes)
  && Number.isFinite(p.width) && Number.isFinite(p.height)

/** A save that started from an older copy of the project than the one on disk. */
export class StaleProject extends Error {}

const revision = (text) => (text === null ? null : createHash('sha1').update(text).digest('hex'))

export const projectRev = async () => revision(await readText(PROJECT))

export async function loadProject() {
  const text = await readText(PROJECT)
  return { project: text === null ? defaultProject() : parse(text), rev: revision(text) }
}

/**
 * The page sends a scene it did not touch as { id, keep: true }, so that the
 * last save still fits in what a browser sends from a page that is closing.
 */
function withKept(project, text) {
  if (!project.scenes.some((s) => s.keep)) return project
  const saved = new Map(text === null ? [] : parse(text).scenes.map((s) => [s.id, s]))
  return {
    ...project,
    scenes: project.scenes.map((s) => {
      if (!s.keep) return s
      if (!saved.has(s.id)) throw new Error(`scene ${s.id} is not in the saved project`)
      return saved.get(s.id)
    }),
  }
}

/**
 * Save over the copy that `rev` names, or over whatever is there with
 * `replace`, which backs it up first. Returns the new revision.
 */
export function saveProject(project, { rev, replace = false } = {}) {
  return enqueue(PROJECT, async () => {
    const current = await readText(PROJECT)
    if (!replace && rev !== revision(current)) throw new StaleProject()
    if (replace && current !== null) await copyFile(PROJECT, path.join(BACKUPS, `project-${stamp()}.json`))
    const text = JSON.stringify(withKept(project, current), null, 2)
    await replaceFile(PROJECT, text)
    return revision(text)
  })
}

export async function loadSettings() {
  const text = await readText(SETTINGS)
  return text === null ? { hdplayerDir: '', fileName: '' } : parse(text)
}

export function updateSettings(fn) {
  return enqueue(SETTINGS, async () => {
    const current = await loadSettings()
    const next = await fn(current)
    await replaceFile(SETTINGS, JSON.stringify(next, null, 2))
    return next
  })
}

const validSettings = (s) => s && typeof s === 'object' && !Array.isArray(s)

/**
 * A power cut can leave a file here cut short or empty. Moves such a file to
 * the backups, so that the app opens with the defaults, and returns what moved.
 */
export async function setAsideDamaged() {
  const moved = []
  for (const [what, file, valid] of [['project', PROJECT, validProject], ['settings', SETTINGS, validSettings]]) {
    const text = await readText(file)
    if (text === null) continue
    try {
      if (valid(parse(text))) continue
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
    const name = `${what}-damaged-${stamp()}.json`
    await rename(file, path.join(BACKUPS, name))
    moved.push({ what, file: name })
  }
  return moved
}
