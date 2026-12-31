// Saving the project from more than one page, and files damaged on disk.

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const DIR = mkdtempSync(path.join(os.tmpdir(), 'store-'))
process.env.SIGNAPP_DATA = DIR
const {
  StaleProject, ensureDirs, loadProject, loadSettings, projectRev, saveProject, setAsideDamaged,
} = await import('../server/store.js')
await ensureDirs()
after(() => rmSync(DIR, { recursive: true, force: true }))

const named = (project, name) => ({ ...project, scenes: [{ ...project.scenes[0], name }] })
const backups = (prefix) => readdirSync(path.join(DIR, 'backups')).filter((f) => f.startsWith(prefix))

test('a save from an older copy is refused, and replacing keeps a backup', async () => {
  const first = await loadProject()
  assert.equal(first.rev, null)

  const fromPc = await saveProject(named(first.project, 'computer'), { rev: null })
  assert.equal(await projectRev(), fromPc)
  await assert.rejects(saveProject(named(first.project, 'phone'), { rev: null }), StaleProject)
  await assert.rejects(saveProject(named(first.project, 'phone')), StaleProject)
  assert.equal((await loadProject()).project.scenes[0].name, 'computer')

  await saveProject(named(first.project, 'phone'), { replace: true })
  assert.equal((await loadProject()).project.scenes[0].name, 'phone')
  const [copy] = backups('project-')
  assert.equal(JSON.parse(readFileSync(path.join(DIR, 'backups', copy), 'utf8')).scenes[0].name, 'computer')
})

test('scenes sent as kept come from the saved project', async () => {
  const { project, rev } = await loadProject()
  const [scene] = project.scenes
  const both = await saveProject({ ...project, scenes: [scene, { ...scene, id: 'B', name: 'second' }] }, { rev })

  await saveProject({ ...project, scenes: [{ ...scene, id: 'B', name: 'edited' }, { id: scene.id, keep: true }] }, { rev: both })
  assert.deepEqual((await loadProject()).project.scenes, [{ ...scene, id: 'B', name: 'edited' }, scene])

  const now = await projectRev()
  await assert.rejects(saveProject({ ...project, scenes: [{ id: 'gone', keep: true }] }, { rev: now }))
  assert.equal(await projectRev(), now)
})

test('damaged files move to the backups and the defaults load', async () => {
  assert.deepEqual(await setAsideDamaged(), [])

  writeFileSync(path.join(DIR, 'settings.json'), '{"hdplayerDir": "C:\\\\HD')
  writeFileSync(path.join(DIR, 'project.json'), '{}')
  assert.deepEqual((await setAsideDamaged()).map((m) => m.what), ['project', 'settings'])
  assert.equal(backups('project-damaged-').length, 1)
  assert.equal(backups('settings-damaged-').length, 1)
  assert.deepEqual(await loadSettings(), { hdplayerDir: '', fileName: '' })
  assert.equal((await loadProject()).rev, null)
})
