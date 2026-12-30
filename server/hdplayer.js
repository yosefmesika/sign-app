// Finding HDPlayer on this computer.
//
// Nothing here runs HDPlayer or talks to the sign. The app only needs HDPlayer's
// folder: its `work` subfolder is where projects (.boo) are opened from, and
// where the published project is written so HDPlayer can open and send it.

import { existsSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { ROOT } from './store.js'

export function candidates(settings) {
  const local = process.env.LOCALAPPDATA
  return [...new Set([
    process.env.HDPLAYER_DIR,
    settings.hdplayerDir,
    // The usual layout: this app unpacked beside HDPlayer in the same folder.
    path.resolve(ROOT, '..', 'HDPlayer'),
    'D:\\Program Files\\HDPlayer',
    'C:\\Program Files\\HDPlayer',
    'C:\\Program Files (x86)\\HDPlayer',
    local && path.join(local, 'HDPlayer', 'HDPlayer'),
  ].filter(Boolean))]
}

export function findHdplayer(settings) {
  return candidates(settings).find((dir) =>
    existsSync(path.join(dir, 'HDPlayer.exe')) || existsSync(path.join(dir, 'work'))) ?? null
}

/**
 * The project HDPlayer opened last, from its config.ini. Qt writes non-ASCII
 * characters there as \xHHHH and doubles backslashes.
 */
export async function lastProjectFile(dir) {
  try {
    const ini = await readFile(path.join(dir, 'config.ini'), 'latin1')
    const m = /^LastProjectFile=(.*)$/m.exec(ini)
    if (!m) return null
    const value = m[1].trim().replace(/^"|"$/g, '')
      .replace(/\\x([0-9a-fA-F]{1,4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\\\/g, '\\')
    return path.win32.basename(value)
  } catch {
    return null
  }
}

export async function listBoo(dir, last) {
  const work = path.join(dir, 'work')
  if (!existsSync(work)) return []
  const files = []
  for (const name of await readdir(work)) {
    if (!name.toLowerCase().endsWith('.boo')) continue
    const info = await stat(path.join(work, name))
    files.push({ name, size: info.size, mtime: info.mtime.toISOString(), last: name === last })
  }
  return files.sort((a, b) => b.mtime.localeCompare(a.mtime))
}
