// The sign's XML interface ("SDK"): reading its clock, screen and version,
// and setting its clock. Nothing here writes settings; see PROTOCOL.md.
//
// After 0300/0301 every XML message goes as three steps, each answered:
//   0200 u32   -> 0201 0000
//   0202 2 bytes + XML -> 0203 0000
//   0204 2 bytes -> 0205 0000
// The PC's bytes are 00000000 / 0000 / 0000, the sign's 01000000 / 0100 / 0100.
// The sign's answer comes back the same way in the other direction.

import { DOMParser } from '@xmldom/xmldom'
import { SignError, open } from './link.js'
import { T, XML, ZERO2, hex, localTime } from './protocol.js'

export class Sdk {
  constructor(link) {
    this.link = link
  }

  static async open(host, options) {
    const link = await open(host, options)
    try {
      link.send(T.SDK_OPEN)
      await link.expect(T.SDK_OPEN_OK, '00000000')
      link.heartbeat()
      return new Sdk(link)
    } catch (e) {
      link.close()
      throw e
    }
  }

  /** Sends one XML request and returns the sign's XML answer. */
  async call(xml) {
    const l = this.link
    l.send(T.XML_START, hex('00000000'))
    await l.expect(T.XML_START_OK, '0000')
    l.send(T.XML_BODY, Buffer.concat([ZERO2, Buffer.from(xml, 'utf8')]))
    await l.expect(T.XML_BODY_OK, '0000')
    l.send(T.XML_END, ZERO2)
    await l.expect(T.XML_END_OK, '0000')

    // The answer. It has always come in one 0202, but a long one could be
    // split, so every 0202 up to the 0204 is kept.
    await l.next(T.XML_START, 30000)
    l.send(T.XML_START_OK, ZERO2)
    const parts = []
    for (;;) {
      const m = await l.next(undefined, 30000)
      if (m.type === T.XML_BODY) {
        parts.push(m.body.subarray(2))
        l.send(T.XML_BODY_OK, ZERO2)
      } else if (m.type === T.XML_END) {
        l.send(T.XML_END_OK, ZERO2)
        break
      } else {
        throw new SignError('unexpected', `0x${m.type.toString(16)} inside an XML answer`)
      }
    }
    return parseAnswer(Buffer.concat(parts).toString('utf8'))
  }

  close() {
    this.link.close()
  }
}

/** The answer as { method: {result, el} }, with a SignError for any failed method. */
export function parseAnswer(xml) {
  let doc
  try {
    doc = new DOMParser({
      onError: (level, message) => {
        if (level !== 'warning') throw new SignError('bad_reply', String(message))
      },
    }).parseFromString(xml, 'text/xml')
  } catch (e) {
    throw e instanceof SignError ? e : new SignError('bad_reply', e.message)
  }
  const out = {}
  const outs = doc.getElementsByTagName('out')
  if (!outs.length) throw new SignError('bad_reply', 'no <out> in SDK answer')
  for (let i = 0; i < outs.length; i++) {
    const el = outs[i]
    const method = el.getAttribute('method')
    const result = el.getAttribute('result')
    if (result !== '0') throw new SignError('method_failed', `${method} result=${result}`)
    out[method] = el
  }
  return { xml, methods: out }
}

const pick = (el, tag, attr = 'value') => el?.getElementsByTagName(tag)[0]?.getAttribute(attr) ?? null

function timeInfo(el) {
  if (!el) return null
  return {
    timezone: pick(el, 'timezone'),
    summer: pick(el, 'summer', 'enable') === 'true',
    sync: pick(el, 'sync'),
    time: pick(el, 'time'),
  }
}

/**
 * The start HDPlayer makes on every SDK connection: GetIFVersion, then
 * TryLock. TryLock claims the session so two programs do not talk to the
 * sign at once; it does not change anything the sign stores.
 */
async function start(sdk) {
  const v = await sdk.call(XML.GET_IF_VERSION)
  await sdk.call(XML.TRY_LOCK)
  return pick(v.methods.GetIFVersion, 'version')
}

/** Read only: version, clock, screen, network. */
export async function readInfo(host, options) {
  const sdk = await Sdk.open(host, options)
  try {
    const ifVersion = await start(sdk)
    const { methods: m } = await sdk.call(XML.GET_ALL)
    const screen = m.GetScreenInfo
    return {
      ifVersion,
      name: pick(m.GetDeviceName, 'name'),
      firmware: pick(m.GetFirewareVersion, 'app', 'version'),
      fpga: pick(m.GetFirewareVersion, 'fpga', 'version'),
      playing: pick(m.GetPlayStatus, 'status') === '1',
      clock: timeInfo(m.GetTimeInfo),
      screen: screen ? {
        width: Number(pick(screen, 'width')),
        height: Number(pick(screen, 'height')),
        rotation: Number(pick(screen, 'rotation')),
      } : null,
      ip: pick(m.GetEth0Info, 'ip', 'addr'),
    }
  } finally {
    sdk.close()
  }
}

/**
 * Sets the sign's clock to this computer's time, the way HDPlayer does:
 * read the clock, set it (keeping the sign's own time zone and summer time
 * setting), read it again to show the result.
 */
export async function setClock(host, { now = () => new Date(), ...options } = {}) {
  const sdk = await Sdk.open(host, options)
  try {
    await start(sdk)
    const before = timeInfo((await sdk.call(XML.GET_TIME)).methods.GetTimeInfo)
    if (!before?.timezone) throw new SignError('bad_reply', 'GetTimeInfo without a time zone')
    const sent = localTime(now())
    await sdk.call(XML.setTime({ timezone: before.timezone, summer: before.summer, time: sent }))
    const after = timeInfo((await sdk.call(XML.GET_TIME)).methods.GetTimeInfo)
    return { before, sent, after }
  } finally {
    sdk.close()
  }
}
