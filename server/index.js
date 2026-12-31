// SignApp backend.
//
// Serves the built UI and a handful of endpoints: the project being edited,
// pictures, reading an HDPlayer project, writing one back, and talking to the
// sign directly (signApi.js). Writing a .boo for HDPlayer stays as a fallback.
//
// It listens on the local network so the site can be opened from a phone.
// Nothing here is authenticated, because nothing here is reachable from outside
// the local network.

import express from 'express'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import path from 'node:path'

import { BooError, buildBoo, parseBoo } from './boo.js'
import { candidates, findHdplayer, lastProjectFile, listBoo } from './hdplayer.js'
import { ownPagesOnly } from './own-pages.js'
import { makeResolver } from './sign/files.js'
import { convertedPhotoPath } from './sign/program.js'
import { signRoutes } from './signApi.js'
import {
  BACKUPS, MEDIA, OUT, RENDERS, ROOT, StaleProject, cleanName, ensureDirs, loadProject, loadSettings,
  projectRev, saveProject, setAsideDamaged, stamp, updateSettings, validProject,
} from './store.js'

const DIST = path.join(ROOT, 'dist')
const PORT = Number(process.env.PORT) || 47046
const IMAGE = /\.(png|jpe?g|gif|bmp)$/i

const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  next()
})
// Pictures arrive as data URLs, and a publish carries one per text scene.
app.use(ownPagesOnly)
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})
app.use(express.json({ limit: '60mb' }))

const fail = (res, error, detail) => res.status(400).json({ ok: false, error, detail })

/** Wrap a handler so a thrown error becomes a clean JSON answer. */
const guard = (handler) => async (req, res) => {
  try {
    await handler(req, res)
  } catch (error) {
    if (error instanceof BooError) return fail(res, error.message, error.detail)
    if (error instanceof StaleProject) return res.status(409).json({ ok: false, error: 'conflict' })
    console.error('[sign-app]', error)
    return fail(res, 'server_error', String(error?.message || error))
  }
}

const forward = (p) => p.replace(/\\/g, '/')

app.get('/api/health', guard(async (req, res) => {
  res.json({ ok: true, hdplayer: findHdplayer(await loadSettings()) })
}))

await ensureDirs()
const setAside = await setAsideDamaged()
for (const { file } of setAside) console.error(`[sign-app] damaged file moved to ${path.join(BACKUPS, file)}`)

// --- the project ------------------------------------------------------------
app.get('/api/project', guard(async (req, res) => {
  // The first page to open tells about a file that was set aside at startup.
  res.json({ ok: true, ...await loadProject(), setAside: setAside.splice(0) })
}))

app.get('/api/project/rev', guard(async (req, res) => {
  res.json({ ok: true, rev: await projectRev() })
}))

app.put('/api/project', guard(async (req, res) => {
  const { project, rev, replace } = req.body ?? {}
  if (!validProject(project)) return fail(res, 'bad_project')
  res.json({ ok: true, rev: await saveProject(project, { rev, replace: replace === true }) })
}))

// --- settings -----------------------------------------------------------------
app.get('/api/settings', guard(async (req, res) => {
  res.json({ ok: true, settings: await loadSettings() })
}))

app.post('/api/settings', guard(async (req, res) => {
  const settings = await updateSettings((current) => {
    const next = { ...current }
    if (typeof req.body?.hdplayerDir === 'string') next.hdplayerDir = req.body.hdplayerDir.trim()
    if (typeof req.body?.fileName === 'string') next.fileName = cleanName(req.body.fileName)
    return next
  })
  res.json({ ok: true, settings })
}))

// --- HDPlayer -------------------------------------------------------------------
app.get('/api/hdplayer', guard(async (req, res) => {
  const settings = await loadSettings()
  const dir = findHdplayer(settings)
  const last = dir ? await lastProjectFile(dir) : null
  res.json({
    ok: true,
    dir,
    last,
    files: dir ? await listBoo(dir, last) : [],
    candidates: candidates(settings),
  })
}))

/** Read a .boo into a project. Nothing is saved - the UI decides. */
app.post('/api/import', guard(async (req, res) => {
  let xml = req.body?.xml
  let source = 'upload'
  if (req.body?.file) {
    const dir = findHdplayer(await loadSettings())
    if (!dir) return fail(res, 'no_hdplayer')
    const name = path.basename(String(req.body.file))
    if (!name.toLowerCase().endsWith('.boo')) return fail(res, 'bad_file')
    xml = await readFile(path.join(dir, 'work', name), 'utf8')
    source = name
  }
  if (typeof xml !== 'string' || !xml.trim()) return fail(res, 'empty')
  const { project, report } = parseBoo(xml.replace(/^\uFEFF/, ''))
  project.source = source
  res.json({ ok: true, project, report })
}))

// --- pictures ---------------------------------------------------------------------
app.post('/api/media', guard(async (req, res) => {
  const m = /^data:[^;]+;base64,(.+)$/s.exec(String(req.body?.data || ''))
  if (!m) return fail(res, 'bad_data')
  const base = path.basename(String(req.body?.name || 'image.png')).replace(/[^\p{L}\p{N}._-]+/gu, '_')
  if (!IMAGE.test(base)) return fail(res, 'bad_type')
  const stored = `${Date.now().toString(36)}-${base}`
  await writeFile(path.join(MEDIA, stored), Buffer.from(m[1], 'base64'))
  res.json({ ok: true, file: `media:${stored}` })
}))

app.get('/api/media/:name', (req, res) => {
  const file = path.join(MEDIA, path.basename(req.params.name))
  if (!existsSync(file)) return res.status(404).end()
  res.sendFile(file)
})

// A picture an imported scene points at somewhere on this computer. Only
// paths the saved project actually uses are served - not any file by name.
// If the original source file is gone, fall back to HDPlayer's converted copy
// so imported pictures like the flag still preview.
app.get('/api/file', guard(async (req, res) => {
  const want = String(req.query.path || '')
  const { project } = await loadProject()
  const scene = project.scenes.find((s) => s.content?.kind === 'image' && s.content.file === want)
  if (!scene || !IMAGE.test(want)) return res.status(403).end()
  const file = path.resolve(want)
  if (existsSync(file)) return res.sendFile(file, { dotfiles: 'allow' })
  const converted = convertedPhotoPath(scene.original)
  if (converted) {
    const resolve = makeResolver({ hdplayerDir: findHdplayer(await loadSettings()) })
    const data = resolve(converted)
    if (data) return res.type(path.extname(converted)).send(data)
  }
  return res.status(404).end()
}))

// --- publish: the project as a .boo HDPlayer can open ---------------------------------
app.post('/api/publish', guard(async (req, res) => {
  const project = req.body?.project
  if (!validProject(project)) return fail(res, 'bad_project')
  await saveProject(project, { rev: req.body?.rev })
  const settings = await loadSettings()
  const fileName = cleanName(req.body?.fileName || settings.fileName || project.name)
  if (!fileName) return fail(res, 'bad_name')

  // Decode all renders and build the XML before touching disk, so a missing
  // render or image never wipes an earlier publish's pictures.
  const renders = req.body?.renders || {}
  const renderDir = path.join(RENDERS, fileName)
  if (path.dirname(renderDir) !== RENDERS) return fail(res, 'bad_name')
  const renderPaths = {}
  const renderFiles = []
  for (const scene of project.scenes) {
    if (!scene.enabled || scene.content?.kind !== 'text' || (scene.useOriginal && scene.original)) continue
    const m = /^data:image\/png;base64,(.+)$/s.exec(String(renders[scene.id] || ''))
    if (!m) return fail(res, 'missing_render', scene.name)
    const png = Buffer.from(m[1], 'base64')
    const hash = createHash('sha1').update(png).digest('hex').slice(0, 8)
    const file = path.join(renderDir, `${scene.id}-${hash}.png`)
    renderPaths[scene.id] = forward(file)
    renderFiles.push({ file, png })
  }

  const { xml, written, skipped } = buildBoo(project, {
    renderPath: (id) => renderPaths[id],
    mediaPath: (file) => (file.startsWith('media:')
      ? forward(path.join(MEDIA, path.basename(file.slice(6))))
      : file),
  })

  // The rendered pictures stay on disk: HDPlayer reads them from these paths
  // every time it sends. The content hash is in the name because HDPlayer
  // caches by path and size, and an edited scene can come out the same size.
  await rm(renderDir, { recursive: true, force: true })
  await mkdir(renderDir, { recursive: true })
  for (const { file, png } of renderFiles) await writeFile(file, png)

  const dir = findHdplayer(settings)
  const targetDir = dir ? path.join(dir, 'work') : OUT
  await mkdir(targetDir, { recursive: true })
  const target = path.join(targetDir, `${fileName}.boo`)
  let backup = null
  if (existsSync(target)) {
    backup = path.join(BACKUPS, `${fileName}-${stamp()}.boo`)
    await copyFile(target, backup)
  }
  await writeFile(target, xml, 'utf8')
  await updateSettings((current) => ({ ...current, fileName }))
  res.json({ ok: true, fileName, path: target, backup, inHdplayer: Boolean(dir), scenes: written, skipped })
}))

signRoutes(app, { guard, fail })

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'not_found' }))

// --- the built UI -------------------------------------------------------------
if (existsSync(DIST)) {
  app.use('/assets', express.static(path.join(DIST, 'assets'), {
    maxAge: '1y',
    immutable: true,
  }))
  app.use(express.static(DIST, {
    setHeaders: (res, filePath) => {
      if (/\.(html|webmanifest|jpg)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache')
      }
    },
  }))
  app.get(/.*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(DIST, 'index.html'))
  })
}

function lanAddress() {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address
    }
  }
  return 'localhost'
}

app.listen(PORT, '0.0.0.0', async () => {
  const dir = findHdplayer(await loadSettings())
  console.log('')
  console.log('  The LED sign - SignApp')
  console.log('  ----------------------')
  console.log(`  On this computer :  http://localhost:${PORT}`)
  console.log(`  On your phone    :  http://${lanAddress()}:${PORT}`)
  console.log('')
  if (!existsSync(DIST)) console.log('  (no dist folder - run BUILD.bat, or npm run dev)')
  console.log(dir
    ? `  HDPlayer: ${dir}`
    : '  HDPlayer: not found - set its folder in the app settings')
  console.log('')
})
