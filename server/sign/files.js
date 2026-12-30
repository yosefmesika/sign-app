// Finding the files an HDPlayer item refers to (a clock's digit pictures,
// for example) so they can go to the sign under their MD5.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Optional local copies of HDPlayer assets (e.g. outputpath/Clock/*) can be
// placed under server/sign/assets/<subfolder>/ so sends work without HDPlayer.
export const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets')

const read = (p) => {
  try {
    return existsSync(p) ? readFileSync(p) : null
  } catch {
    return null
  }
}

/**
 * Looks for a file in this order: the path as written; the same path under
 * this computer's HDPlayer folder (projects made on another PC point at
 * that PC's install); SignApp's own copies, by file name.
 */
export function makeResolver({ hdplayerDir } = {}) {
  return (file) => {
    const direct = read(file)
    if (direct) return direct
    const rel = /\/HDPlayer\/+(?:HDPlayer\/+)?(outputpath\/.+)$/i.exec(file.replace(/\\/g, '/'))?.[1]
    if (rel && hdplayerDir) {
      const local = read(path.join(hdplayerDir, ...rel.split(/\/+/)))
      if (local) return local
    }
    const base = path.basename(file.replace(/\\/g, '/'))
    const sub = /\/outputpath\/+([^/]+)\//i.exec(file.replace(/\\/g, '/'))?.[1]?.toLowerCase()
    if (sub) return read(path.join(ASSETS, sub, base))
    return null
  }
}
