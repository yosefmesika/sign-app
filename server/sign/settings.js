// Reading the sign's hardware settings and comparing them with a backup.
//
// There is deliberately no function here, or anywhere in SignApp, that
// writes settings (SetSetting / BoxHwConfig) or firmware. The .ssx backup
// is restored through HDPlayer only. See PROTOCOL.md, "Hardware settings".
//
// The read, as HDPlayer's "Read" button does it:
//   PC 0021             -> sign 0022 00000000
//   PC 0027 000500      -> sign 0028 060000000000
//   PC 0027 000700 XML  -> sign 0028 080000000000   (XML says GetSetting)
//   sign 0027 000700 XML (the settings) -> PC 0028 704a00000000

import { open, SignError } from './link.js'
import { T, hex } from './protocol.js'

const GET_SETTING = '<?xml version="1.0" encoding="utf-8"?><BoxHwConfig><Version Value="5.3.31.0"/>'
  + '<NetCard Value="1"/><Action Value="GetSetting"/></BoxHwConfig>'

export async function readSettings(host, options) {
  const link = await open(host, options)
  try {
    link.send(T.HW_OPEN)
    await link.expect(T.HW_OPEN_OK, '00000000')
    link.send(T.HW_XML, hex('000500'))
    await link.expect(T.HW_XML_OK, '060000000000')
    link.send(T.HW_XML, Buffer.concat([hex('000700'), Buffer.from(GET_SETTING, 'utf8')]))
    await link.expect(T.HW_XML_OK, '080000000000')
    const m = await link.next(T.HW_XML, 30000)
    // HDPlayer answers with these exact bytes; what 704a means is not known.
    link.send(T.HW_XML_OK, hex('704a00000000'))
    const xml = m.body.subarray(3).toString('utf8')
    if (!xml.includes('<BoxHwConfig>')) throw new SignError('bad_reply', 'settings answer is not BoxHwConfig')
    return xml
  } finally {
    link.close()
  }
}

const values = (xml) => new Map([...xml.matchAll(/<([A-Za-z0-9_]+) Value="([^"]*)"\/>/g)].map((m) => [m[1], m[2]]))

/**
 * Differences between the settings read from the sign and a .ssx backup.
 * "Action" is only the request echoed back, so it is left out.
 */
export function compareSettings(signXml, backupXml) {
  const a = values(signXml)
  const b = values(backupXml)
  const skip = new Set(['Action'])
  const out = []
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    if (skip.has(key)) continue
    if (a.get(key) !== b.get(key)) out.push({ key, sign: a.get(key) ?? null, backup: b.get(key) ?? null })
  }
  return out
}
