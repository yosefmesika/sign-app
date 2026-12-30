// The fake sign's --record mode, which records what HDPlayer sends without
// touching real hardware.

import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { Sdk, setClock } from '../server/sign/sdk.js'
import { FakeSign } from '../server/sign/simulator.js'
import { buildProgram } from '../server/sign/program.js'
import { send } from '../server/sign/transfer.js'
import { XML } from '../server/sign/protocol.js'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
)

test('recording keeps every message and every file, and answers writes as done', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'record-'))
  const sign = await new FakeSign({ port: 0, udpPort: 0, host: '127.0.0.1', record: dir }).start()
  try {
    await setClock('127.0.0.1', { port: sign.port })
    const program = buildProgram({
      width: 192, height: 96, deviceId: sign.id, resolve: () => null,
      scenes: [{ attrs: { __NAME__: 'sample' }, still: TINY_PNG }],
    })
    await send('127.0.0.1', program, { port: sign.port })

    // A write HDPlayer might make, answered as done so it can be recorded.
    const sdk = await Sdk.open('127.0.0.1', { port: sign.port })
    const r = await sdk.call(XML.GET_ALL.replace('GetDeviceName', 'SetDeviceName'))
    sdk.close()
    assert.ok(r.methods.SetDeviceName)

    const files = readdirSync(path.join(dir, 'files'))
    assert.ok(files.includes(`${program.boo.md5}.boo`))
    assert.equal(files.length, 2)
    const logs = readdirSync(dir).filter((f) => f.startsWith('connection-'))
    assert.equal(logs.length, 3)
    const lines = logs.flatMap((f) => readFileSync(path.join(dir, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l)))
    assert.ok(lines.some((l) => l.dir === 'c2s' && l.type === '0019'))
    assert.ok(lines.some((l) => l.dir === 's2c' && l.type === '001c'))
    assert.ok(lines.some((l) => l.type === '0202' && Buffer.from(l.body, 'hex').includes('SetTimeInfo')))
  } finally {
    await sign.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})
