// The endpoints that talk to the sign itself.
//
// The first time, the order is fixed: check the sign (read only), then set
// its clock, and only then send a program. settings.sign remembers how far
// this computer got, so the order holds across restarts.
//
// For testing without the sign, point these at the fake sign:
//   node server/sign/simulator.js --port 9600
//   set SIGN_HOST=127.0.0.1 & set SIGN_PORT=9600 & npm start

import { randomUUID } from 'node:crypto'

import { discover } from './sign/discovery.js'
import { makeResolver } from './sign/files.js'
import { SignError, open } from './sign/link.js'
import { planProject, programFromProject } from './sign/project.js'
import { readInfo, setClock } from './sign/sdk.js'
import { send } from './sign/transfer.js'
import { findHdplayer } from './hdplayer.js'
import { loadSettings, saveProject, updateSettings } from './store.js'

// The link-local address a Huidu C10 controller gives itself on a direct cable
// when no DHCP server is present.
const KNOWN_ADDRESS = '169.254.255.254'

const env = {
  host: process.env.SIGN_HOST || '',
  port: Number(process.env.SIGN_PORT) || undefined,
}

// One conversation with the sign at a time. Two at once would mix answers
// on the sign's side, and HDPlayer never does it either.
let busy = null

async function exclusive(what, fn) {
  if (busy) throw new SignError('busy', busy)
  busy = what
  try {
    return await fn()
  } finally {
    busy = null
  }
}

/**
 * Finds the sign: first the UDP search HDPlayer uses, then, if nothing
 * answers (HDPlayer may hold the port), a plain TCP connection to the
 * address the sign is known to have.
 */
async function findSign(settings) {
  const targets = env.host ? [env.host] : undefined
  const signPort = env.port || undefined
  const found = await discover({ targets, signPort, timeout: 2000 })
  if (found.signs.length) {
    const s = found.signs[0]
    return { id: s.id, address: s.address, via: 'udp', others: found.signs.length - 1 }
  }
  const address = env.host || KNOWN_ADDRESS
  try {
    const link = await open(address, { port: env.port, timeout: 2000 })
    link.close()
    return { id: settings.sign?.id || null, address, via: 'tcp', others: 0 }
  } catch {
    return null
  }
}

async function needSign(settings) {
  const sign = await findSign(settings)
  if (!sign) throw new SignError('not_found')
  return sign
}

const connectOptions = () => (env.port ? { port: env.port } : {})

async function remember(patch) {
  const updated = await updateSettings((current) => ({
    ...current,
    sign: { ...(current.sign || {}), ...patch },
  }))
  return updated.sign
}

// Sends run in the background; the UI asks how far they got.
const jobs = new Map()

export function signRoutes(app, { guard, fail }) {
  const answerError = (res, error) => {
    if (error instanceof SignError) return fail(res, `sign_${error.code}`, error.detail)
    throw error
  }

  app.get('/api/sign/status', guard(async (req, res) => {
    const settings = await loadSettings()
    if (busy) return res.json({ ok: true, busy, sign: settings.sign || {} })
    try {
      const found = await exclusive('status', () => findSign(settings))
      if (found?.id && found.id !== settings.sign?.id) await remember({ id: found.id })
      res.json({ ok: true, found, sign: (await loadSettings()).sign || {} })
    } catch (error) {
      answerError(res, error)
    }
  }))

  // Read only: GetIFVersion, TryLock and the Get* methods HDPlayer reads.
  app.post('/api/sign/check', guard(async (req, res) => {
    try {
      const info = await exclusive('check', async () => {
        const settings = await loadSettings()
        const found = await needSign(settings)
        const read = await readInfo(found.address, connectOptions())
        return { ...read, id: found.id, address: found.address }
      })
      const sign = await remember({
        ...(info.id ? { id: info.id } : {}),
        checkedAt: new Date().toISOString(),
        screen: info.screen,
        firmware: info.firmware,
      })
      res.json({ ok: true, info, sign })
    } catch (error) {
      answerError(res, error)
    }
  }))

  app.post('/api/sign/clock', guard(async (req, res) => {
    try {
      const settings = await loadSettings()
      if (!settings.sign?.checkedAt) throw new SignError('check_first')
      const result = await exclusive('clock', async () => {
        const found = await needSign(settings)
        return setClock(found.address, connectOptions())
      })
      const sign = await remember({ clockAt: new Date().toISOString() })
      res.json({ ok: true, ...result, sign })
    } catch (error) {
      answerError(res, error)
    }
  }))

  app.post('/api/sign/plan', guard(async (req, res) => {
    const project = req.body?.project
    if (!project || !Array.isArray(project.scenes)) return fail(res, 'bad_project')
    const settings = await loadSettings()
    const resolve = makeResolver({ hdplayerDir: findHdplayer(settings) })
    res.json({ ok: true, plan: planProject(project, { resolve }) })
  }))

  app.post('/api/sign/send', guard(async (req, res) => {
    const project = req.body?.project
    if (!project || !Array.isArray(project.scenes) || !Number.isFinite(project.width) || !Number.isFinite(project.height)) {
      return fail(res, 'bad_project')
    }
    let reserved = false
    try {
      const settings = await loadSettings()
      if (!settings.sign?.checkedAt) throw new SignError('check_first')
      if (!settings.sign?.clockAt) throw new SignError('clock_first')
      if (busy) throw new SignError('busy', busy)
      busy = 'send'
      reserved = true
      await saveProject(project, { rev: req.body?.rev })

      const screen = settings.sign.screen
      if (screen?.width && (screen.width !== project.width || screen.height !== project.height)) {
        throw new SignError('size_mismatch', `${screen.width}x${screen.height} / ${project.width}x${project.height}`)
      }
      const deviceId = settings.sign.id || project.devices?.find((d) => d.id)?.id
      if (!deviceId) throw new SignError('no_id')
      const program = programFromProject(project, {
        renders: req.body?.renders || {},
        deviceId,
        width: project.width,
        height: project.height,
        resolve: makeResolver({ hdplayerDir: findHdplayer(settings) }),
      })

      const id = randomUUID()
      const job = { id, step: 'finding', sent: 0, size: program.total, done: false, error: null, result: null }
      jobs.set(id, job)
      reserved = false
      ;(async () => {
        try {
          const found = await needSign(settings)
          job.step = 'connecting'
          const result = await send(found.address, program, {
            ...connectOptions(),
            onProgress: (p) => Object.assign(job, p),
          })
          job.result = {
            ...result,
            scenes: program.sceneCount,
            missing: program.missing,
            drawn: program.drawn,
          }
          await remember({ sentAt: new Date().toISOString() })
        } catch (error) {
          job.error = error instanceof SignError
            ? { error: `sign_${error.code}`, detail: error.detail }
            : { error: 'server_error', detail: String(error?.message || error) }
          if (!(error instanceof SignError)) console.error('[sign-app]', error)
        } finally {
          busy = null
          job.done = true
          // Kept a while so a slow poll still sees how it ended.
          setTimeout(() => jobs.delete(id), 10 * 60 * 1000).unref()
        }
      })()
      res.json({ ok: true, job: id })
    } catch (error) {
      if (reserved) busy = null
      answerError(res, error)
    }
  }))

  app.get('/api/sign/job/:id', (req, res) => {
    const job = jobs.get(req.params.id)
    if (!job) return res.status(404).json({ ok: false, error: 'not_found' })
    res.json({ ok: true, job })
  })
}
