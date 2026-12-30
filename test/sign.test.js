// Tests for the Huidu C10 protocol client, .boo / RVF parser, program builder,
// fake controller, and server safety guards.

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { buildBoo, parseBoo, sceneAttributes } from '../server/boo.js'
import { ownPagesOnly } from '../server/own-pages.js'
import { cleanName } from '../server/store.js'
import {
  FORBIDDEN, T, UDP, XML, frame, parseUdp, searchPacket, searchReply, statusAck, statusPacket,
} from '../server/sign/protocol.js'
import { open } from '../server/sign/link.js'
import { parseAnswer, readInfo, setClock } from '../server/sign/sdk.js'
import { buildProgram, md5, stillFile } from '../server/sign/program.js'
import { sendProgram } from '../server/sign/transfer.js'
import { planProject, programFromProject } from '../server/sign/project.js'
import { compareSettings, readSettings } from '../server/sign/settings.js'
import { discover } from '../server/sign/discovery.js'
import { DEFAULT_SETTINGS_XML, FakeSign } from '../server/sign/simulator.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FIXTURES = path.join(HERE, 'fixtures')
const SIGN_ID = 'C10-00-00001'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
)
const TINY_PNG_URL = `data:image/png;base64,${TINY_PNG.toString('base64')}`

const sampleRaw = readFileSync(path.join(FIXTURES, 'sample.boo'), 'utf8').replace(/^\uFEFF/, '')
const sample = parseBoo(sampleRaw).project

// --- UDP ---------------------------------------------------------------------

test('UDP search, reply and status ack encode and parse cleanly', () => {
  const search = parseUdp(searchPacket())
  assert.equal(search.command, UDP.SEARCH)

  const reply = parseUdp(searchReply(SIGN_ID))
  assert.equal(reply.command, UDP.SEARCH_REPLY)
  assert.equal(reply.id, SIGN_ID)

  const seq = Buffer.from([0x50, 0x01, 0x00, 0x00])
  const statusXml = '<?xml version="1.0" encoding="utf-8"?>\n<ext1>\n    <PlayStatus value="1"/>\n    <ProgramIndex index="2"/>\n</ext1>\n'
  const status = parseUdp(statusPacket(SIGN_ID, seq, statusXml))
  assert.equal(status.command, UDP.STATUS)
  assert.equal(status.id, SIGN_ID)
  assert.equal(status.playing, true)
  assert.equal(status.programIndex, 2)

  const ack = parseUdp(statusAck(status.id, status.seq))
  assert.equal(ack.command, UDP.STATUS_ACK)
  assert.equal(ack.id, SIGN_ID)
  assert.ok(ack.seq.equals(seq))
})

// --- .boo and RVF ------------------------------------------------------------

test('sample.boo round-trips byte for byte and decodes RTL and LTR RVF text', () => {
  const built = buildBoo(sample, { renderPath: () => null, mediaPath: (f) => f })
  assert.equal(built.xml, sampleRaw)

  const welcome = sample.scenes.find((s) => s.name === 'פתיחה')
  assert.deepEqual(welcome.content.lines.map((l) => l.text), [
    'ברוכים הבאים',
    "'שלט לד'",
  ])

  const hours = sample.scenes.find((s) => s.name === 'שעות פעילות')
  assert.deepEqual(hours.content.lines.map((l) => [l.text, l.value]), [
    ['שעות פעילות', ''],
    ['פתיחה:', '08:00'],
    ['סגירה:', '18:00'],
  ])
  assert.deepEqual(hours.schedule, {
    seconds: 10,
    dates: { on: true, from: '2026-10-09', to: '2026-10-09' },
    week: { on: true, days: [false, false, false, false, false, true, false] },
    hours: { on: true, from: '08:00', to: '18:00' },
  })
  assert.deepEqual(sceneAttributes(hours), hours.sceneAttrs)
})

// --- program builder ---------------------------------------------------------

test('unrendered text scenes are drawn and converted Photo items keep their GIF', () => {
  const banner = sample.scenes.find((s) => s.content.kind === 'image')
  const fakeGif = Buffer.from('GIF87a-sample-converted-banner')
  const converted = /<Attribute Name="ConvertImage">([^<]+)</.exec(banner.original)[1]
  const resolve = (p) => (p === converted ? fakeGif : null)

  const renders = Object.fromEntries(sample.scenes.map((s) => [s.id, TINY_PNG_URL]))
  const plan = planProject(sample, { resolve })
  assert.ok(plan.kept.some((k) => k.name === banner.name))
  assert.ok(plan.drawn.some((d) => d.name === 'פתיחה' && d.unedited))

  const program = programFromProject(sample, {
    renders, deviceId: SIGN_ID, resolve, width: 192, height: 96,
  })
  assert.ok(program.drawn.includes('פתיחה'))
  assert.ok(!program.drawn.includes(banner.name))
  assert.ok(program.xml.includes(`<ListItem FileName="${converted}" FileKey="Photo" MD5="${md5(fakeGif)}"/>`))
  assert.ok(program.files.some((f) => f.md5 === md5(fakeGif) && f.ext === '.gif'))
  assert.ok(program.files.some((f) => f.md5 === md5(stillFile(TINY_PNG)) && f.ext === '.png'))

  // Without the converted copy on disk, the image scene falls back to the browser render.
  const withoutCopy = programFromProject({ scenes: [banner] }, {
    renders, deviceId: SIGN_ID, resolve: () => null, width: 192, height: 96,
  })
  assert.deepEqual(withoutCopy.drawn, [banner.name])
})

test('a re-imported SignApp Photo scene without ConvertImage is drawn, never sent raw', () => {
  const exported = buildBoo({
    name: 'Test',
    width: 192,
    height: 96,
    devices: [{ id: SIGN_ID, name: 'BoxPlayer' }],
    scenes: [{
      id: 'IMG1',
      name: 'Photo',
      enabled: true,
      useOriginal: false,
      content: { kind: 'image', file: 'media:raw.gif', fit: 'contain', bg: '#000000' },
      schedule: {
        seconds: 7,
        dates: { on: false, from: '', to: '' },
        week: { on: false, days: Array(7).fill(true) },
        hours: { on: false, from: '00:00', to: '23:59' },
      },
    }],
  }, { renderPath: () => null, mediaPath: () => 'C:/temp/raw.gif' })
  const reimported = parseBoo(exported.xml).project
  const resolve = (p) => (p === 'C:/temp/raw.gif' ? Buffer.from('raw-gif') : null)
  const plan = planProject(reimported, { resolve })
  assert.equal(plan.kept.length, 0)
  assert.equal(plan.drawn.length, 1)
  assert.equal(plan.drawn[0].isGif, true)
  const program = programFromProject(reimported, {
    deviceId: SIGN_ID, resolve, width: 192, height: 96, renders: { [reimported.scenes[0].id]: TINY_PNG_URL },
  })
  assert.deepEqual(program.drawn, ['Photo'])
  assert.ok(!program.xml.includes('C:/temp/raw.gif'))
})

// --- validation and security guards ------------------------------------------

test('cleanName, schedule guards, parseAnswer and ownPagesOnly reject bad input', () => {
  assert.equal(cleanName('..'), '')
  assert.equal(cleanName('.'), '')
  assert.equal(cleanName('  ..  '), '')
  assert.equal(cleanName('CON'), '')
  assert.equal(cleanName('SignApp.boo.boo'), 'SignApp')

  const badSchedule = sceneAttributes({
    name: 'Test',
    schedule: {
      seconds: 7,
      dates: { on: true, from: '', to: '' },
      week: { on: false, days: Array(7).fill(true) },
      hours: { on: true, from: '', to: '23:59' },
    },
  })
  assert.equal(badSchedule.SpecifiedDate, '0')
  assert.equal(badSchedule.DateLimit, undefined)
  assert.equal(badSchedule.UseSpacifiled, '0')
  assert.equal(badSchedule.TimeLimit, undefined)

  const swappedDates = sceneAttributes({
    name: 'Swapped',
    schedule: {
      seconds: 7,
      dates: { on: true, from: '2026-10-15', to: '2026-10-09' },
      week: { on: false, days: Array(7).fill(true) },
      hours: { on: false, from: '00:00', to: '23:59' },
    },
  })
  assert.equal(swappedDates.DateLimit, '2026-10-09~2026-10-15')

  assert.throws(() => parseAnswer('<sdk></sdk>'), /bad_reply/)
  assert.throws(() => parseAnswer('not xml'), /bad_reply/)

  let status = 0
  let passed = false
  ownPagesOnly(
    { headers: {} },
    { status: (s) => { status = s; return { type: () => ({ send: () => {} }) } } },
    () => { passed = true },
  )
  assert.equal(passed, false)
  assert.equal(status, 403)
})

// --- fake sign end-to-end ----------------------------------------------------

test('fake sign: discovery, info, clock, settings read and two sends with nothing wrong', async () => {
  const fake = new FakeSign({ id: SIGN_ID, port: 0, udpPort: 0, host: '127.0.0.1' })
  await fake.start()
  try {
    const found = await discover({ targets: ['127.0.0.1'], signPort: fake.udpPort, localPort: 0, timeout: 1500 })
    assert.deepEqual(found.signs.map((s) => s.id), [SIGN_ID])

    const opts = { port: fake.port }
    const info = await readInfo('127.0.0.1', opts)
    assert.equal(info.screen.width, 192)
    assert.equal(info.screen.height, 96)

    const clock = await setClock('127.0.0.1', { ...opts, now: () => new Date(2026, 8, 27, 10, 0, 0) })
    assert.equal(clock.after.time.slice(0, 16), '2026-09-27 10:00')

    const settingsXml = await readSettings('127.0.0.1', opts)
    const backup = DEFAULT_SETTINGS_XML.replace('Value="3.9.97.0"', 'Value="5.3.31.0"')
    assert.deepEqual(compareSettings(settingsXml, backup).map((d) => d.key), ['Version'])

    const progA = buildProgram({
      width: 192, height: 96, deviceId: SIGN_ID, resolve: () => null,
      scenes: [{ attrs: { __NAME__: 'A' }, still: TINY_PNG }],
    })
    const progB = buildProgram({
      width: 192, height: 96, deviceId: SIGN_ID, resolve: () => null,
      scenes: [
        { attrs: { __NAME__: 'A' }, still: TINY_PNG },
        { attrs: { __NAME__: 'B' }, still: Buffer.concat([TINY_PNG, Buffer.from('extra')]) },
      ],
    })
    for (const p of [progA, progB]) {
      const link = await open('127.0.0.1', opts)
      try {
        await sendProgram(link, p)
      } finally {
        link.close()
      }
      assert.equal(md5(Buffer.from(fake.program, 'utf8')), p.boo.md5)
    }
    assert.deepEqual(fake.problems, [])
    assert.deepEqual(fake.forbidden, [])
  } finally {
    await fake.stop()
  }
})

// --- safety ------------------------------------------------------------------

test('settings and firmware writes cannot be built or sent', () => {
  for (const type of FORBIDDEN) assert.throws(() => frame(type))
  const dir = path.join(HERE, '..', 'server')
  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? (e.name === 'assets' ? [] : files(path.join(d, e.name))) : [path.join(d, e.name)]))
  for (const f of files(dir).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(f, 'utf8')
    assert.ok(!src.includes('Value="SetSetting"'), `${f} builds a SetSetting request`)
  }
  assert.ok(XML.GET_ALL.includes('GetScreenInfo'))
  assert.ok(!XML.GET_ALL.includes('Set'))
})
