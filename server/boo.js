// HDPlayer's project file (.boo), in and out.
//
// A .boo is XML: a controller node, one scene node per program, and inside
// each scene a frame (an area of the screen) holding a content item. The
// attribute names are HDPlayer's own, spelling included - "PlayeTime",
// "UseSpacifiled" - and must be written back exactly so.
//
// Import keeps every scene's original frame XML. Export writes that original
// back untouched unless the content was edited here; then the frame becomes a
// full-screen photo item showing the picture the browser rendered. A scene
// nobody touched therefore leaves this app exactly as HDPlayer made it.

import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { randomUUID } from 'node:crypto'
import { readText } from './rvf.js'

export class BooError extends Error {
  constructor(message, detail) {
    super(message)
    this.detail = detail
  }
}

export const uid = () => randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// What HDPlayer 7.4 wrote for this controller; used when a project was not
// imported from a .boo and so has nothing of its own.
const CONTROLLER_DEFAULTS = {
  AppVersion: '7.4.40.0', DeviceModel: 'C10', Rotation: '0', SvnVersion: '8850', ZoomModulus: '0',
}

export const SCENE_DEFAULTS = {
  Alpha: '255', BgColor: '-16777216', BgMode: 'BgImage', FrameEffect: '0', FrameEnable: '0',
  FrameSpeed: '6', FrameType: '1', MotleyIndex: '0', PlayIndex: '0', PlayMode: 'FixedTime',
  PlayTimes: '1', PlayeTime: '7', PurityColor: '255', PurityIndex: '0',
  SpaceStartTime: '00:00:00', SpaceStopTime: '23:59:59', TricolorIndex: '23',
  UseSpacifiled: '0', Volume: '100',
}

// --- reading ---------------------------------------------------------------

const elements = (node, name) => {
  const out = []
  for (let c = node.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && (!name || c.nodeName === name)) out.push(c)
  }
  return out
}

const attributes = (node) => {
  const map = {}
  for (const a of elements(node, 'Attribute')) map[a.getAttribute('Name')] = a.textContent ?? ''
  return map
}

const listNamed = (node, name) =>
  elements(node, 'List').find((l) => l.getAttribute('Name') === name)

const seconds = (v, fallback = 7) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n > 0 ? Math.min(n, 3600) : fallback
}

function scheduleFrom(a) {
  const [dateFrom = '', dateTo = ''] = (a.DateLimit || '').split('~')
  return {
    seconds: seconds(a.PlayeTime),
    dates: { on: a.SpecifiedDate === '1', from: dateFrom, to: dateTo || dateFrom },
    week: { on: a.SpecifiedWeek === '1', days: DAYS.map((d) => a[d] === '1') },
    hours: {
      on: a.UseSpacifiled === '1',
      from: (a.SpaceStartTime || '00:00').slice(0, 5),
      to: (a.SpaceStopTime || '23:59').slice(0, 5),
    },
  }
}

function contentFrom(frames, warnings, name) {
  if (frames.length !== 1) {
    if (frames.length > 1) warnings.push({ code: 'multi_area', name })
    return null
  }
  const items = elements(frames[0], 'Node')
  if (items.length !== 1) return null
  const item = items[0]
  const a = attributes(item)
  if (item.getAttribute('Type') === 'HD_Photo_Plugin') {
    const files = listNamed(item, '__FileList__')
    const file = files && elements(files, 'ListItem')[0]?.getAttribute('FileName')
    return file ? { kind: 'image', file, fit: a.KeepRatio === '1' ? 'contain' : 'stretch', bg: '#000000' } : null
  }
  if (a.Html) {
    try {
      const lines = readText(a.Html).map((l) => ({ id: uid(), ...l }))
      if (lines.length) {
        return { kind: 'text', font: 'Heebo', bg: '#000000', valign: 'middle', autoFit: true, gap: 1, lines }
      }
      warnings.push({ code: 'text_empty', name })
    } catch {
      warnings.push({ code: 'text_unreadable', name })
    }
  }
  return null
}

function nativeLabel(frames, scene) {
  const item = frames[0] && elements(frames[0], 'Node')[0]
  return (item || frames[0] || scene).getAttribute('Type') || 'unknown'
}

export function parseBoo(xml) {
  let doc
  try {
    doc = new DOMParser({
      onError: (level, message) => {
        if (level !== 'warning') throw new BooError('bad_xml', String(message))
      },
    }).parseFromString(xml, 'text/xml')
  } catch (error) {
    throw error instanceof BooError ? error : new BooError('bad_xml', String(error?.message || error))
  }

  const root = doc.documentElement
  if (!root || root.nodeName !== 'Node' || root.getAttribute('Type') !== 'HD_Controller_Plugin') {
    throw new BooError('not_a_boo')
  }
  const controllerAttrs = attributes(root)
  const communication = listNamed(root, 'communication')
  const devices = communication
    ? elements(communication, 'ListItem').map((i) => ({ id: i.getAttribute('id') || '', name: i.getAttribute('name') || '' }))
    : []

  const serializer = new XMLSerializer()
  // xmldom closes an empty element as <x/>. HDPlayer does that for a List
  // but writes an empty Attribute open and closed.
  const xmlOf = (n) => serializer.serializeToString(n).replace(/<Attribute( Name="[^"]*")\/>/g, '<Attribute$1></Attribute>')
  const warnings = []
  const report = { scenes: 0, text: 0, image: 0, native: 0, warnings }

  const scenes = elements(root, 'Node').map((node, index) => {
    const a = attributes(node)
    const name = a.__NAME__ || `#${index + 1}`
    const frames = elements(node, 'Node')
    const ordinary = node.getAttribute('Type') === 'HD_OrdinaryScene_Plugin'
    const content = (ordinary && contentFrom(frames, warnings, name))
      || { kind: 'native', label: nativeLabel(frames, node) }
    report.scenes++
    report[content.kind]++
    return {
      id: uid(),
      name,
      enabled: true,
      content,
      schedule: scheduleFrom(a),
      useOriginal: true,
      original: frames.map(xmlOf).join('\r\n'),
      // A scene type this app does not know at all goes back out whole.
      ...(ordinary ? {} : { rawScene: xmlOf(node) }),
      sceneAttrs: a,
    }
  })

  const project = {
    name: controllerAttrs.__NAME__ || 'Sign',
    width: Number(controllerAttrs.Width) || 192,
    height: Number(controllerAttrs.Height) || 96,
    devices,
    controllerAttrs,
    scenes,
  }
  return { project, report }
}

// --- writing ---------------------------------------------------------------

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const pad = (depth) => '    '.repeat(depth)

// HDPlayer writes attributes in QString order, which is plain UTF-16 order.
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export const attributeLines = (map, depth) => Object.keys(map).sort(byName)
  .map((k) => `${pad(depth)}<Attribute Name="${esc(k)}">${esc(map[k])}</Attribute>`)

const HM = /^\d{2}:\d{2}$/

export function sceneAttributes(scene) {
  // An imported scene keeps exactly the attributes HDPlayer gave it.
  const a = scene.sceneAttrs ? { ...scene.sceneAttrs } : { ...SCENE_DEFAULTS }
  const s = scene.schedule
  a.__NAME__ = scene.name.trim() || 'Scene'
  a.PlayMode = 'FixedTime'
  a.PlayeTime = String(seconds(s.seconds))
  if (s.dates.on || 'SpecifiedDate' in a) {
    const from = s.dates.from || s.dates.to
    const to = s.dates.to || s.dates.from
    const validDates = s.dates.on && Boolean(from)
    a.SpecifiedDate = validDates ? '1' : '0'
    if (validDates) a.DateLimit = from <= to ? `${from}~${to}` : `${to}~${from}`
  }
  if (s.week.on || 'SpecifiedWeek' in a) {
    a.SpecifiedWeek = s.week.on ? '1' : '0'
    DAYS.forEach((d, i) => { a[d] = s.week.days[i] ? '1' : '0' })
  }
  const validHours = s.hours.on && HM.test(s.hours.from) && HM.test(s.hours.to)
  if (validHours || 'UseSpacifiled' in a) a.UseSpacifiled = validHours ? '1' : '0'
  if (validHours) {
    // HDPlayer keeps the seconds from when the range was set (13:38:27), so
    // an unchanged range goes back out with them.
    if (a.SpaceStartTime?.slice(0, 5) !== s.hours.from) a.SpaceStartTime = `${s.hours.from}:00`
    if (a.SpaceStopTime?.slice(0, 5) !== s.hours.to) a.SpaceStopTime = `${s.hours.to}:00`
    a.TimeLimit = `${s.hours.from}~${s.hours.to}`
  }
  return a
}

function photoFrame(width, height, name, file, keepRatio, secs) {
  return [
    `${pad(2)}<Node Level="3" Type="HD_Frame_Plugin">`,
    ...attributeLines({
      Alpha: '255', ChildType: 'HD_Photo_Plugin', FrameSpeed: '4', FrameType: '0', Height: height,
      Index: '0', LockArea: '0', MotleyIndex: '0', PurityColor: '255', PurityIndex: '0',
      TricolorIndex: '0', Width: width, X: '0', Y: '0', __NAME__: 'Photo1',
    }, 3),
    `${pad(3)}<Node Level="4" Type="HD_Photo_Plugin">`,
    ...attributeLines({
      ClearEffect: '0', ClearTime: '4', ConvertImage: '', DispEffect: '0', DispTime: '4',
      HoldTime: String(seconds(secs) * 10), KeepRatio: keepRatio ? '1' : '0', __NAME__: name || 'Photo',
    }, 4),
    `${pad(4)}<List Name="__FileList__" Index="0">`,
    `${pad(5)}<ListItem FileName="${esc(file)}" FileKey="Photo"/>`,
    `${pad(4)}</List>`,
    `${pad(3)}</Node>`,
    `${pad(2)}</Node>`,
  ]
}

/**
 * @param renderPath sceneId -> absolute path of the PNG rendered for it
 * @param mediaPath  a content `file` -> the absolute path HDPlayer should read
 */
export function buildBoo(project, { renderPath, mediaPath }) {
  const width = String(project.width)
  const height = String(project.height)
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<Node Level="1" Type="HD_Controller_Plugin">']
  lines.push(...attributeLines({
    ...CONTROLLER_DEFAULTS,
    ...(project.controllerAttrs || {}),
    Width: width,
    Height: height,
    __NAME__: project.name || 'Sign',
  }, 1))

  const devices = (project.devices || []).filter((d) => d.id)
  if (devices.length) {
    lines.push(`${pad(1)}<List Name="communication" Index="0">`)
    for (const d of devices) lines.push(`${pad(2)}<ListItem id="${esc(d.id)}" name="${esc(d.name || 'BoxPlayer')}"/>`)
    lines.push(`${pad(1)}</List>`)
  } else {
    lines.push(`${pad(1)}<List Name="communication" Index="-1"/>`)
  }

  let written = 0
  let skipped = 0
  for (const scene of project.scenes) {
    if (!scene.enabled) {
      skipped++
      continue
    }
    written++
    if (scene.rawScene) {
      lines.push(pad(1) + scene.rawScene.replace(/\r?\n/g, '\r\n'))
      continue
    }
    const c = scene.content
    let body
    if (c.kind === 'native' || (scene.useOriginal && scene.original)) {
      if (!scene.original) throw new BooError('missing_original', scene.name)
      body = [pad(2) + scene.original.replace(/\r?\n/g, '\r\n')]
    } else if (c.kind === 'text') {
      const file = renderPath(scene.id)
      if (!file) throw new BooError('missing_render', scene.name)
      body = photoFrame(width, height, scene.name, file, false, scene.schedule.seconds)
    } else {
      if (!c.file) throw new BooError('missing_image', scene.name)
      body = photoFrame(width, height, scene.name, mediaPath(c.file), c.fit === 'contain', scene.schedule.seconds)
    }
    lines.push(
      `${pad(1)}<Node Level="2" Type="HD_OrdinaryScene_Plugin">`,
      ...attributeLines(sceneAttributes(scene), 2),
      `${pad(2)}<List Name="__FileList__" Index="-1"/>`,
      ...body,
      `${pad(1)}</Node>`,
    )
  }
  lines.push('</Node>', '')
  return { xml: lines.join('\r\n'), written, skipped }
}
