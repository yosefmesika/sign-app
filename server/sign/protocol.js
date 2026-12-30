// The Huidu C10's network protocol, as HDPlayer uses it. PROTOCOL.md has
// the full frame and field reference.
//
// TCP messages are: u16 LE total length (header included), u16 LE type, body.
// UDP packets are: 4 header bytes, u16 LE command, then the controller id
// padded with NULs to 15 bytes.

export const TCP_PORT = 9527
export const UDP_PORT = 9527
// HDPlayer broadcasts from this port and the sign answers to it.
export const PC_UDP_PORT = 9526

// The biggest message HDPlayer sends is 9216 bytes, so a file chunk carries
// 9212 bytes of data. Chunks are split at exactly this size.
export const MAX_MESSAGE = 9216
export const CHUNK = MAX_MESSAGE - 4

export const T = {
  HELLO: 0x000b,
  HELLO_OK: 0x000c,

  // Program transfer, in the order they are used.
  BEGIN: 0x000d,
  BEGIN_OK: 0x000e,
  TOTAL: 0x000f,
  TOTAL_OK: 0x0010,
  LIST: 0x0011,
  LIST_PART: 0x0012,
  LIST_DONE: 0x0013,
  LIST_DONE_OK: 0x0014,
  DELETE: 0x0015,
  DELETE_OK: 0x0016,
  FILE: 0x0017,
  FILE_OK: 0x0018,
  DATA: 0x0019,
  DATA_OK: 0x001a,
  FILE_END: 0x001b,
  FILE_SAVED: 0x001c,
  FINISH: 0x001d,
  FINISH_OK: 0x001e,
  APPLY: 0x001f,
  APPLY_OK: 0x0020,

  // Hardware settings: only the read is implemented. See settings.js.
  HW_OPEN: 0x0021,
  HW_OPEN_OK: 0x0022,
  HW_XML: 0x0027,
  HW_XML_OK: 0x0028,

  HEARTBEAT: 0x005f,
  HEARTBEAT_OK: 0x0060,

  // HDPlayer's status connection. Not used here; the simulator answers it.
  MONITOR_A: 0x0068,
  MONITOR_A_OK: 0x0069,
  MONITOR_B: 0x006a,
  MONITOR_B_OK: 0x006b,

  // SDK: XML requests and answers.
  SDK_OPEN: 0x0300,
  SDK_OPEN_OK: 0x0301,
  XML_START: 0x0200,
  XML_START_OK: 0x0201,
  XML_BODY: 0x0202,
  XML_BODY_OK: 0x0203,
  XML_END: 0x0204,
  XML_END_OK: 0x0205,
}

// Types that must never leave this program. They write hardware settings or
// firmware and can leave a controller misconfigured. settings.js reads
// settings but has no write; this list refuses those types outright as a
// second guard.
export const FORBIDDEN = new Set([
  0x003d, // opens the parameter block writes seen after "Smart Setting"
  0x0041, // a 68-byte screen parameter block
])

export const NAMES = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]))

export const hex = (s) => Buffer.from(s.replace(/\s+/g, ''), 'hex')

export const ZERO4 = hex('00000000')
export const ZERO2 = hex('0000')

export function frame(type, body = Buffer.alloc(0)) {
  if (FORBIDDEN.has(type)) throw new Error(`refusing to build message type 0x${type.toString(16)}`)
  const len = 4 + body.length
  if (len > MAX_MESSAGE) throw new Error(`message of ${len} bytes is over the ${MAX_MESSAGE}-byte limit`)
  const out = Buffer.alloc(len)
  out.writeUInt16LE(len, 0)
  out.writeUInt16LE(type, 2)
  body.copy(out, 4)
  return out
}

/** Cuts a TCP byte stream into messages. Feed it data as it arrives. */
export class Framer {
  constructor() {
    this.buf = Buffer.alloc(0)
  }

  push(data) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, data]) : Buffer.from(data)
    const out = []
    while (this.buf.length >= 4) {
      const len = this.buf.readUInt16LE(0)
      if (len < 4) throw new Error(`bad message length ${len}`)
      if (this.buf.length < len) break
      const raw = this.buf.subarray(0, len)
      out.push({ type: raw.readUInt16LE(2), body: raw.subarray(4), raw })
      this.buf = this.buf.subarray(len)
    }
    return out
  }
}

export function u32(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n, 0)
  return b
}

export function u64(n) {
  const b = Buffer.alloc(8)
  b.writeBigUInt64LE(BigInt(n), 0)
  return b
}

// --- UDP ---------------------------------------------------------------------

export const UDP = {
  SEARCH: 0x0001,
  SEARCH_REPLY: 0x0002,
  STATUS: 0x0340,
  STATUS_ACK: 0x0341,
}

const HEAD_PLAIN = hex('00000001')
const HEAD_STATUS = hex('04000001')
const ID_BYTES = 15

function udpPacket(head, command, rest = Buffer.alloc(0)) {
  const cmd = Buffer.alloc(2)
  cmd.writeUInt16LE(command, 0)
  return Buffer.concat([head, cmd, rest])
}

function idField(id) {
  const b = Buffer.alloc(ID_BYTES)
  b.write(id, 0, ID_BYTES, 'latin1')
  return b
}

/** What HDPlayer broadcasts every two seconds: 00000001 0100. */
export const searchPacket = () => udpPacket(HEAD_PLAIN, UDP.SEARCH)

/** What the sign answers to a search. Used by the simulator. */
export const searchReply = (id) => udpPacket(HEAD_PLAIN, UDP.SEARCH_REPLY, idField(id))

/** The sign's status push (PlayStatus, ProgramIndex). Used by the simulator. */
export const statusPacket = (id, seq, xml) =>
  udpPacket(HEAD_STATUS, UDP.STATUS, Buffer.concat([idField(id), seq, Buffer.from(xml, 'utf8')]))

/** The PC's answer to a status push: the same id and the same 4 sequence bytes. */
export const statusAck = (id, seq) => udpPacket(HEAD_STATUS, UDP.STATUS_ACK, Buffer.concat([idField(id), seq]))

export function parseUdp(buf) {
  if (buf.length < 6) return null
  const command = buf.readUInt16LE(4)
  const id = buf.length >= 6 + ID_BYTES ? buf.toString('latin1', 6, 6 + ID_BYTES).replace(/\0+$/, '') : ''
  const out = { head: buf.subarray(0, 4), command, id }
  if ((command === UDP.STATUS || command === UDP.STATUS_ACK) && buf.length >= 25) {
    out.seq = Buffer.from(buf.subarray(21, 25))
  }
  if (command === UDP.STATUS && buf.length >= 25) {
    out.xml = buf.toString('utf8', 25)
    out.playing = /<PlayStatus value="(\d+)"/.exec(out.xml)?.[1] === '1'
    const index = /<ProgramIndex index="(-?\d+)"/.exec(out.xml)?.[1]
    out.programIndex = index === undefined ? null : Number(index)
  }
  return out
}

// --- SDK XML -----------------------------------------------------------------
// Matches HDPlayer's exact SDK XML layout: LF line ends, four-space indent,
// no newline at the end. The sign answers in the same layout plus a final LF.

const XML_HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<sdk guid="##GUID">\n'
const XML_TAIL = '</sdk>'

const sdk = (body) => `${XML_HEAD}${body}${XML_TAIL}`
const calls = (...methods) => methods.map((m) => `    <in method="${m}"/>\n`).join('')

export const XML = {
  GET_IF_VERSION: sdk('    <in method="GetIFVersion">\n        <version value="##value"/>\n    </in>\n'),
  TRY_LOCK: sdk(calls('TryLock')),
  GET_TIME: sdk(calls('GetTimeInfo', 'GetSensorInfo')),
  // HDPlayer's "read everything" request, sent when its device panel opens.
  // Every method in it is a Get.
  GET_ALL: sdk(calls(
    'GetDeviceName', 'GetFirewareVersion', 'GetKeyDefine', 'GetPlayStatus', 'GetBootLogo',
    'GetSensorInfo', 'GetGPSInfo', 'GetCurrentLuminance', 'GetCurrentTemperature',
    'GetCurrentHumity', 'GetSwitchTime', 'GetTimeInfo', 'GetLuminancePloy', 'GetScreenInfo',
    'GetLicense', 'GetEth0Info', 'GetWifiInfo', 'GetPppoeInfo',
  )),
  setTime: ({ timezone, summer, time }) => sdk(
    '    <in method="SetTimeInfo">\n'
    + `        <timezone value="${attr(timezone)}"/>\n`
    + `        <summer enable="${summer ? 'true' : 'false'}"/>\n`
    + '        <sync value="none"/>\n'
    + `        <time value="${attr(time)}"/>\n`
    + '    </in>\n',
  ),
}

function attr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

/** "YYYY-MM-DD HH:MM:SS" in this computer's local time, the form SetTimeInfo takes. */
export function localTime(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
