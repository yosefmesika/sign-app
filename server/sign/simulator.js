// A fake Huidu C10 controller for testing without hardware. It answers the way
// a real controller answers: UDP discovery, the SDK (clock, screen, version),
// hardware settings read, and program transfer (checking every file's MD5,
// delete indexes, and the declared total).
//
// It refuses anything that writes settings or firmware and records it, so tests
// can verify SignApp never sends one.
//
//   node server/sign/simulator.js            TCP and UDP on 9527, like the sign
//   node server/sign/simulator.js --port 9600
//   node server/sign/simulator.js --record recordings
//
// --record is for pointing HDPlayer at it instead of real hardware. HDPlayer
// sends the fake sign the same bytes it would send to a controller, while real
// hardware is never touched. Every message both ways goes to
// <dir>/connection-N.jsonl, and every uploaded file goes to <dir>/files. In
// this mode SDK Set methods are answered as done without storing anything.

import dgram from 'node:dgram'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Link } from './link.js'
import { md5 } from './program.js'
import {
  CHUNK, FORBIDDEN, T, UDP, ZERO2, ZERO4, frame, hex, localTime, parseUdp, searchReply, statusPacket,
} from './protocol.js'

// Standard read-only SDK responses reported by a 192x96 Huidu C10 controller.
export const DEFAULT_OUTS = {
  GetIFVersion: '    <out method="GetIFVersion" result="0">\n        <version value="1000000"/>\n    </out>\n',
  TryLock: '    <out method="TryLock" result="0"/>\n',
  GetDeviceName: '    <out method="GetDeviceName" result="0">\n        <name value="BoxPlayer"/>\n    </out>\n',
  GetFirewareVersion:
    '    <out method="GetFirewareVersion" result="0">\n'
    + '        <app version="5.3.31.0"/>\n'
    + '        <fpga version="6.23.2.0"/>\n'
    + '        <kernel version="1.0.0.1" info="empty!"/>\n'
    + '    </out>\n',
  GetKeyDefine: '    <out method="GetKeyDefine" result="0">\n        <key value="0"/>\n    </out>\n',
  GetPlayStatus: '    <out method="GetPlayStatus" result="0">\n        <status value="1"/>\n    </out>\n',
  GetBootLogo: '    <out method="GetBootLogo" result="0">\n        <logo exist="false"/>\n    </out>\n',
  GetSensorInfo:
    '    <out method="GetSensorInfo" result="0">\n'
    + '        <luminance><connect enable="0"/></luminance>\n'
    + '        <temperature><connect enable="0"/></temperature>\n'
    + '        <fpgaTemp><connect enable="0"/></fpgaTemp>\n'
    + '        <humity><connect enable="0"/></humity>\n'
    + '        <gps><connect enable="0"/></gps>\n'
    + '    </out>\n',
  GetGPSInfo:
    '    <out method="GetGPSInfo" result="0">\n'
    + '        <latitude value="0"/><north value="0"/><longitue value="0"/><east value="0"/>\n'
    + '        <counts value="0"/><speed value="0"/><direction value="0"/>\n'
    + '    </out>\n',
  GetCurrentLuminance: '    <out method="GetCurrentLuminance" result="0">\n        <percent value="100"/>\n    </out>\n',
  GetCurrentTemperature: '    <out method="GetCurrentTemperature" result="0">\n        <temperature value="0"/>\n    </out>\n',
  GetCurrentHumity: '    <out method="GetCurrentHumity" result="0">\n        <humity value="0"/>\n    </out>\n',
  GetSwitchTime:
    '    <out method="GetSwitchTime" result="0">\n'
    + '        <open enable="true"/><ploy enable="false"/>\n'
    + '    </out>\n',
  GetLuminancePloy:
    '    <out method="GetLuminancePloy" result="0">\n'
    + '        <mode value="default"/><default value="100"/>\n'
    + '    </out>\n',
  GetScreenInfo:
    '    <out method="GetScreenInfo" result="0">\n'
    + '        <mode value="1"/><sync value="0"/><size value="2"/><index value="0"/>\n'
    + '        <space value="3204448256"/><total value="3204448256"/>\n'
    + '        <rotation value="0"/><width value="192"/><height value="96"/>\n'
    + '    </out>\n',
  GetLicense:
    '    <out method="GetLicense" result="0">\n'
    + '        <time value="0"/><code value=""/><old value=""/><set value="0"/>\n'
    + '    </out>\n',
  GetEth0Info:
    '    <out method="GetEth0Info" result="0">\n'
    + '        <enable value="true"/><dhcp auto="1"/><ip addr="169.254.255.254"/>\n'
    + '        <netmask addr="255.255.0.0"/><gateway addr="169.254.0.1"/><dns addr="0.0.0.0"/>\n'
    + '    </out>\n',
  GetWifiInfo: '    <out method="GetWifiInfo" result="0">\n        <enable value="false"/><valid value="false"/>\n    </out>\n',
  GetPppoeInfo: '    <out method="GetPppoeInfo" result="0">\n        <enable value="false"/>\n    </out>\n',
}

export const DEFAULT_SETTINGS_XML =
  '<?xml version="1.0" encoding="utf-8"?><BoxHwConfig><Version Value="3.9.97.0"/>'
  + '<NetCard Value="1"/><Action Value="GetSetting"/><ModuleType Value="0"/><ScreenSwitch Value="1"/>'
  + '<CellWidth Value="16"/><CellHight Value="8"/><RgbCtrlWidth Value="192"/><RgbCtrlHeight Value="96"/>'
  + '<RefreshRate Value="120"/><Rotation Value="0"/></BoxHwConfig>'

export class FakeSign {
  constructor({ id = 'C10-00-00001', port = 9527, udpPort = port, host = '0.0.0.0', log, record } = {}) {
    this.id = id
    this.record = record || null
    this.connections = 0
    if (record) mkdirSync(path.join(record, 'files'), { recursive: true })
    this.port = port
    this.udpPort = udpPort
    this.host = host
    this.log = log || (() => {})
    this.outs = { ...DEFAULT_OUTS }
    this.settingsXml = DEFAULT_SETTINGS_XML
    // Starts with an obviously wrong clock so SetTimeInfo changes are visible.
    this.clockOffset = new Date('2021-01-01T10:00:00').getTime() - Date.now()
    this.timezone = '(UTC+02:00)Jerusalem'
    this.summer = true
    this.files = new Map() // md5 -> Buffer
    // Stands for the program that was on the controller before.
    this.files.set('0'.repeat(32), Buffer.from('previous program'))
    this.program = null
    this.events = []
    this.forbidden = []
    this.problems = []
    this.lastSearcher = null
    this.statusSeq = 0x150
  }

  event(kind, detail) {
    this.events.push({ kind, detail })
    this.log(kind, detail ?? '')
  }

  problem(text) {
    this.problems.push(text)
    this.log('PROBLEM', text)
  }

  clock() {
    return new Date(Date.now() + this.clockOffset)
  }

  async start() {
    this.server = net.createServer((socket) => this.serve(socket).catch((e) => {
      if (e.code !== 'connection_lost') this.problem(`connection: ${e.message}`)
      socket.destroy()
    }))
    await new Promise((resolve) => this.server.listen(this.port, this.host, resolve))
    this.port = this.server.address().port

    this.udp = dgram.createSocket('udp4')
    this.udp.on('message', (buf, rinfo) => {
      const m = parseUdp(buf)
      if (this.record) {
        appendFileSync(path.join(this.record, 'udp.jsonl'), JSON.stringify({
          t: Date.now(), from: `${rinfo.address}:${rinfo.port}`, data: buf.toString('hex'),
        }) + '\n')
      }
      if (m?.command === UDP.SEARCH) {
        this.lastSearcher = rinfo
        this.udp.send(searchReply(this.id), rinfo.port, rinfo.address)
      } else if (m?.command === UDP.STATUS_ACK) {
        this.event('status acknowledged', m.seq.toString('hex'))
      }
    })
    await new Promise((resolve) => this.udp.bind(this.udpPort, this.host, resolve))
    this.udpPort = this.udp.address().port
    return this
  }

  async stop() {
    this.stopped = true
    await new Promise((resolve) => this.server.close(resolve))
    this.udp.close()
  }

  pushStatus() {
    if (!this.lastSearcher || this.stopped) return
    const seq = Buffer.alloc(4)
    seq.writeUInt32LE(this.statusSeq += 4)
    const xml = '<?xml version="1.0" encoding="utf-8"?>\n<ext1>\n    <PlayStatus value="1"/>\n'
      + '    <ProgramIndex index="0"/>\n</ext1>\n'
    this.udp.send(statusPacket(this.id, seq, xml), this.lastSearcher.port, this.lastSearcher.address)
  }

  async serve(socket) {
    const link = new Link(socket, { timeout: 60000 })
    const logFile = this.record && path.join(this.record, `connection-${this.connections++}.jsonl`)
    const note = (dir, type, body) => {
      if (!logFile) return
      appendFileSync(logFile, JSON.stringify({
        t: Date.now(), dir, type: type.toString(16).padStart(4, '0'), body: Buffer.from(body).toString('hex'),
      }) + '\n')
    }
    const write = socket.write.bind(socket)
    socket.write = (data) => {
      if (logFile && Buffer.isBuffer(data) && data.length >= 4) note('s2c', data.readUInt16LE(2), data.subarray(4))
      return write(data)
    }
    // Heartbeats can arrive between any two messages; answer and skip them.
    const next = async () => {
      for (;;) {
        const m = await link.next(undefined, 120000)
        note('c2s', m.type, m.body)
        if (m.type === T.HEARTBEAT) {
          socket.write(frame(T.HEARTBEAT_OK))
          continue
        }
        if (FORBIDDEN.has(m.type)) {
          this.forbidden.push(m.type)
          this.problem(`forbidden message 0x${m.type.toString(16)}`)
          socket.destroy()
          throw Object.assign(new Error('forbidden'), { code: 'connection_lost' })
        }
        return m
      }
    }
    const want = async (type) => {
      const m = await next()
      if (m.type !== type) throw new Error(`wanted 0x${type.toString(16)}, got 0x${m.type.toString(16)}`)
      return m
    }
    const reply = (type, body) => socket.write(frame(type, body))

    const hello = await want(T.HELLO)
    reply(T.HELLO_OK, hex('03000001'))
    this.event('connected', hello.body.toString('hex'))

    const transfer = { list: null, listSent: false, current: null, received: [] }
    for (;;) {
      let m
      try {
        m = await next()
      } catch (e) {
        if (e.code === 'connection_lost' || e.code === 'no_answer') return
        throw e
      }
      switch (m.type) {
        case T.MONITOR_A: reply(T.MONITOR_A_OK, ZERO4); break
        case T.MONITOR_B: reply(T.MONITOR_B_OK, Buffer.alloc(21)); break

        case T.SDK_OPEN: reply(T.SDK_OPEN_OK, ZERO4); break
        case T.XML_START: {
          reply(T.XML_START_OK, ZERO2)
          const parts = []
          for (;;) {
            const m2 = await next()
            if (m2.type === T.XML_BODY) {
              parts.push(m2.body.subarray(2))
              reply(T.XML_BODY_OK, ZERO2)
            } else if (m2.type === T.XML_END) {
              reply(T.XML_END_OK, ZERO2)
              break
            } else {
              throw new Error(`wanted XML_BODY or XML_END, got 0x${m2.type.toString(16)}`)
            }
          }
          const answer = Buffer.from(this.answer(Buffer.concat(parts).toString('utf8')), 'utf8')
          reply(T.XML_START, hex('01000000'))
          await want(T.XML_START_OK)
          reply(T.XML_BODY, Buffer.concat([hex('0100'), answer]))
          await want(T.XML_BODY_OK)
          reply(T.XML_END, hex('0100'))
          await want(T.XML_END_OK)
          break
        }

        case T.HW_OPEN: reply(T.HW_OPEN_OK, ZERO4); break
        case T.HW_XML: {
          const text = m.body.subarray(3).toString('utf8')
          if (m.body.equals(hex('000500'))) {
            reply(T.HW_XML_OK, hex('060000000000'))
          } else if (text.includes('<Action Value="GetSetting"/>')) {
            reply(T.HW_XML_OK, hex('080000000000'))
            reply(T.HW_XML, Buffer.concat([hex('000700'), Buffer.from(this.settingsXml, 'utf8')]))
            await want(T.HW_XML_OK)
            this.event('settings read')
          } else {
            this.forbidden.push(T.HW_XML)
            this.problem(`settings message that is not a read: ${text.slice(0, 120)}`)
            socket.destroy()
            return
          }
          break
        }

        case T.BEGIN: reply(T.BEGIN_OK, ZERO4); break
        case T.TOTAL:
          transfer.total = Number(m.body.readBigUInt64LE(0))
          reply(T.TOTAL_OK, hex('01000000'))
          break
        case T.LIST: {
          if (!transfer.list) transfer.list = [...this.files.keys()].sort()
          if (transfer.listSent) {
            reply(T.LIST_PART, hex('00'))
          } else {
            // Split between names so no answer is longer than a chunk.
            const per = Math.floor(CHUNK / 33)
            const part = transfer.list.slice(transfer.offset ?? 0, (transfer.offset ?? 0) + per)
            transfer.offset = (transfer.offset ?? 0) + per
            if (transfer.offset >= transfer.list.length) transfer.listSent = true
            reply(T.LIST_PART, Buffer.from(part.map((n) => `${n}\0`).join(''), 'latin1'))
          }
          break
        }
        case T.LIST_DONE: reply(T.LIST_DONE_OK, Buffer.alloc(9)); break
        case T.DELETE: {
          const gone = []
          for (let i = 0; i + 4 <= m.body.length; i += 4) {
            const index = m.body.readUInt32LE(i)
            const name = transfer.list?.[index]
            if (!name) this.problem(`delete index ${index} is outside the list`)
            else gone.push(name)
          }
          for (const n of gone) this.files.delete(n)
          this.event('deleted', gone.length)
          reply(T.DELETE_OK, ZERO4)
          break
        }
        case T.FILE: {
          const name = m.body.toString('latin1').replace(/\0+$/, '')
          transfer.current = { name, parts: [] }
          reply(T.FILE_OK, ZERO4)
          break
        }
        case T.DATA:
          if (m.body.length > CHUNK) this.problem(`chunk of ${m.body.length} bytes`)
          transfer.current?.parts.push(Buffer.from(m.body))
          reply(T.DATA_OK, ZERO4)
          break
        case T.FILE_END: {
          const { name, parts } = transfer.current
          const data = Buffer.concat(parts)
          const sum = name.split('.')[0]
          if (md5(data) !== sum) {
            this.problem(`${name}: the data's MD5 is ${md5(data)}`)
            reply(T.FILE_SAVED, hex('01000000'))
          } else {
            this.files.set(sum, data)
            transfer.received.push(name)
            if (this.record) writeFileSync(path.join(this.record, 'files', name), data)
            this.event('file', `${name} ${data.length}`)
            reply(T.FILE_SAVED, ZERO4)
          }
          break
        }
        case T.FINISH: reply(T.FINISH_OK); break
        case T.APPLY:
          this.apply(transfer)
          reply(T.APPLY_OK)
          setTimeout(() => this.pushStatus(), 50)
          break

        default:
          this.problem(`unknown message 0x${m.type.toString(16)} ${m.body.toString('hex').slice(0, 40)}`)
          // When recording, stay on the line: what HDPlayer does next, even
          // without an answer, is worth having.
          if (this.record) break
          socket.destroy()
          return
      }
    }
  }

  apply(transfer) {
    const boo = transfer.received.filter((n) => n.endsWith('.boo')).pop()
    if (!boo) return this.problem('the send ended without a program file')
    const xml = this.files.get(boo.split('.')[0]).toString('utf8')
    const refs = [...new Set([...xml.matchAll(/MD5="([0-9a-f]{32})"/g)].map((r) => r[1]))]
    const lacking = refs.filter((r) => !this.files.has(r))
    if (lacking.length) this.problem(`the program uses files the sign does not have: ${lacking.join(', ')}`)
    const total = Buffer.byteLength(xml) + refs.reduce((n, r) => n + (this.files.get(r)?.length ?? 0), 0)
    if (total !== transfer.total) this.problem(`total was ${transfer.total}, the files add up to ${total}`)
    const extra = [...this.files.keys()].filter((k) => k !== boo.split('.')[0] && !refs.includes(k))
    if (extra.length) this.problem(`files left over that the program does not use: ${extra.length}`)
    this.program = xml
    this.event('program', `${boo} with ${[...xml.matchAll(/HD_OrdinaryScene_Plugin/g)].length} scenes`)
  }

  answer(request) {
    const methods = [...request.matchAll(/<in method="(\w+)"/g)].map((m) => m[1])
    const blocks = methods.map((method) => {
      if (method === 'SetTimeInfo') {
        const time = /<time value="([^"]*)"/.exec(request)?.[1]
        const sync = /<sync value="([^"]*)"/.exec(request)?.[1]
        if (sync === 'none' && time) {
          this.clockOffset = new Date(time.replace(' ', 'T')).getTime() - Date.now()
          this.timezone = /<timezone value="([^"]*)"/.exec(request)?.[1] ?? this.timezone
          this.summer = /<summer enable="true"/.test(request)
          this.event('clock set', time)
        }
        return '    <out method="SetTimeInfo" result="0"/>\n'
      }
      if (method === 'GetTimeInfo') {
        return '    <out method="GetTimeInfo" result="0">\n'
          + `        <timezone value="${this.timezone}"/>\n`
          + `        <summer enable="${this.summer}"/>\n`
          + '        <sync value="none"/>\n'
          + `        <time value="${localTime(this.clock())}"/>\n`
          + '    </out>\n'
      }
      if (/^(Set|Update|Reboot|Format|Clear|Delete)/.test(method)) {
        if (this.record) {
          this.event('recorded write', method)
          return `    <out method="${method}" result="0"/>\n`
        }
        this.problem(`SDK method ${method} is not one SignApp should send`)
        return `    <out method="${method}" result="1"/>\n`
      }
      return this.outs[method] || `    <out method="${method}" result="1"/>\n`
    })
    this.event('sdk', methods.join(' '))
    return `<?xml version="1.0" encoding="utf-8"?>\n<sdk guid="##GUID">\n${blocks.join('')}</sdk>\n`
  }
}

// Run on its own: a sign on this computer to point SignApp at.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port')
  const port = i > 0 ? Number(process.argv[i + 1]) : 9527
  const r = process.argv.indexOf('--record')
  const record = r > 0 ? path.resolve(process.argv[r + 1] || 'recordings') : null
  const sign = new FakeSign({ port, record, log: (...a) => console.log(new Date().toLocaleTimeString(), ...a) })
  await sign.start()
  console.log(`Fake sign ${sign.id}: TCP ${sign.port}, UDP ${sign.udpPort}. Ctrl+C to stop.`)
  if (record) console.log(`Recording to ${record}`)
}
