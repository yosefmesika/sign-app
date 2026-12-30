// Where the app keeps its own things: the project being edited, a couple of
// settings, uploaded pictures, the images rendered for the last publish, and
// backups. All of it under ./data, which is this computer's and nobody else's.

import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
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

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback()
    throw error
  }
}

const queues = new Map()

function enqueue(file, task) {
  const prev = queues.get(file) || Promise.resolve()
  const next = prev.catch(() => {}).then(task)
  queues.set(file, next)
  return next
}

/** Write to a unique temp file beside the target and rename over it, serialized per path. */
function writeJson(file, data) {
  return enqueue(file, async () => {
    const temp = `${file}.${randomUUID()}.tmp`
    try {
      await writeFile(temp, JSON.stringify(data, null, 2), 'utf8')
      await rename(temp, file)
    } catch (error) {
      await rm(temp, { force: true }).catch(() => {})
      throw error
    }
  })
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

export const loadProject = () => readJson(PROJECT, defaultProject)

export function saveProject(project, { backup = false } = {}) {
  return enqueue(PROJECT, async () => {
    if (backup && existsSync(PROJECT)) await copyFile(PROJECT, path.join(BACKUPS, `project-${stamp()}.json`))
    const temp = `${PROJECT}.${randomUUID()}.tmp`
    try {
      await writeFile(temp, JSON.stringify(project, null, 2), 'utf8')
      await rename(temp, PROJECT)
    } catch (error) {
      await rm(temp, { force: true }).catch(() => {})
      throw error
    }
  })
}

export const loadSettings = () => readJson(SETTINGS, () => ({ hdplayerDir: '', fileName: '' }))
export const saveSettings = (settings) => writeJson(SETTINGS, settings)

export function updateSettings(fn) {
  return enqueue(SETTINGS, async () => {
    const current = await loadSettings()
    const next = await fn(current)
    const temp = `${SETTINGS}.${randomUUID()}.tmp`
    try {
      await writeFile(temp, JSON.stringify(next, null, 2), 'utf8')
      await rename(temp, SETTINGS)
    } catch (error) {
      await rm(temp, { force: true }).catch(() => {})
      throw error
    }
    return next
  })
}
