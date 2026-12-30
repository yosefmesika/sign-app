// Sending a program: one TCP connection, no SDK. The steps and their bytes
// are in PROTOCOL.md under "Sending a program".

import { SignError, open } from './link.js'
import { CHUNK, T, u32, u64 } from './protocol.js'

// HDPlayer lets at most two data chunks wait for their 001a at a time.
const WINDOW = 2

/** The MD5 names in 0012 bodies: ASCII, each ending in a NUL. */
export function parseList(body) {
  return body.toString('latin1').split('\0').filter(Boolean)
}

/**
 * @param link     an open Link (after the 000b/000c opening)
 * @param program  what buildProgram() returned
 * @param onProgress ({ step, sent, size, file }) for the UI
 */
export async function sendProgram(link, program, onProgress = () => {}) {
  link.send(T.BEGIN)
  await link.expect(T.BEGIN_OK, '00000000')

  // The total counts every file the program uses, including ones the sign
  // already has, plus the program itself.
  link.send(T.TOTAL, u64(program.total))
  await link.expect(T.TOTAL_OK, '01000000')

  // The files on the sign, possibly over several answers; a lone 00 ends it.
  const onSign = []
  for (let i = 0; ; i++) {
    if (i > 1000) throw new SignError('bad_reply', 'file list does not end')
    link.send(T.LIST)
    const m = await link.next(T.LIST_PART)
    if (m.body.length === 1 && m.body[0] === 0) break
    onSign.push(...parseList(m.body))
  }
  link.send(T.LIST_DONE)
  await link.next(T.LIST_DONE_OK)

  // Everything the new program does not use is deleted, by its place in the
  // list. The old program is always among them, since its GUIDs differ.
  const used = new Set([program.boo.md5, ...program.files.map((f) => f.md5)])
  const drop = []
  onSign.forEach((name, i) => {
    if (!used.has(name)) drop.push(i)
  })
  link.send(T.DELETE, Buffer.concat(drop.map(u32)))
  await link.expect(T.DELETE_OK, '00000000')

  // New files first, the program last, as HDPlayer does.
  const have = new Set(onSign)
  const queue = [...program.files.filter((f) => !have.has(f.md5)), program.boo]
  const size = queue.reduce((n, f) => n + f.data.length, 0)
  let sent = 0
  onProgress({ step: 'files', sent, size, count: queue.length, deleted: drop.length })

  for (const f of queue) {
    const name = `${f.md5}${f.ext}`
    link.send(T.FILE, Buffer.from(`${name}\0`, 'latin1'))
    await link.expect(T.FILE_OK, '00000000')

    let offset = 0
    let waiting = 0
    while (offset < f.data.length || waiting >= WINDOW) {
      if (waiting < WINDOW && offset < f.data.length) {
        const chunk = f.data.subarray(offset, offset + CHUNK)
        link.send(T.DATA, chunk)
        offset += chunk.length
        waiting++
        continue
      }
      await link.expect(T.DATA_OK, '00000000')
      waiting--
      sent += Math.min(CHUNK, f.data.length)
      onProgress({ step: 'files', sent: Math.min(sent, size), size, file: name })
    }
    link.send(T.FILE_END)
    while (waiting > 0) {
      await link.expect(T.DATA_OK, '00000000')
      waiting--
    }
    // The sign answers once the file is stored, which can take a while for a
    // big one, hence the long wait.
    await link.expect(T.FILE_SAVED, '00000000', 60000)
    sent = queue.slice(0, queue.indexOf(f) + 1).reduce((n, x) => n + x.data.length, 0)
    onProgress({ step: 'files', sent, size, file: name })
  }

  onProgress({ step: 'finishing', sent: size, size })
  link.send(T.FINISH)
  await link.next(T.FINISH_OK, 60000)
  link.send(T.APPLY)
  await link.next(T.APPLY_OK, 60000)
  onProgress({ step: 'done', sent: size, size })
  return { deleted: drop.length, uploaded: queue.length, bytes: size, onSign: onSign.length }
}

export async function send(host, program, { onProgress, ...options } = {}) {
  const link = await open(host, options)
  try {
    return await sendProgram(link, program, onProgress)
  } finally {
    link.close()
  }
}
