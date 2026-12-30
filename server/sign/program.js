// The program as the sign receives it.
//
// This is not the .boo HDPlayer saves. When HDPlayer sends, it rewrites the
// project into what PROTOCOL.md calls the "factory" form:
//   - the controller attributes describe the sign's firmware (AppVersion
//     5.3.31.0, SvnVersion 5108), not HDPlayer's own version;
//   - every scene gets a fresh random __GUID__;
//   - every file it can find becomes "<factory>/<md5>.<ext>" with an MD5
//     attribute, and the file itself goes to the sign under that name.
//     A file it cannot find is left as it was, without MD5. A Photo item's
//     file keeps its own path (outputpath/Image/...) and only gains the MD5.
//
// Pictures made here (text scenes and still images, drawn by the browser at
// the sign's size) go out as a static Text3D item: one PNG repeated 90 times
// in a single file, ImageCounts 90, matching how HDPlayer sends a still Text3D.

import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { attributeLines, esc, pad } from '../boo.js'

// Standard HDPlayer factory path label. The controller stores files by MD5,
// so this path is only a label inside the program XML.
export const FACTORY = 'C:/Program Files/HDPlayer/factory//screen0//'

// Controller defaults for a Huidu C10. AppVersion is the controller firmware.
export const CONTROLLER = {
  AppVersion: '5.3.31.0', DeviceModel: 'C10', Rotation: '0', SvnVersion: '5108',
  TimeZone: '7200', X: '4', Y: '4', ZoomModulus: '0', __NAME__: 'Screen',
}

export const STILL_FRAMES = 90

export const md5 = (data) => createHash('md5').update(data).digest('hex')

export const newGuid = () => `{${randomUUID()}}`

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** The file a still picture becomes: its PNG, 90 times, back to back. */
export const stillFile = (png) => Buffer.concat(Array(STILL_FRAMES).fill(png))

function stillFrame(width, height, sum) {
  return [
    `${pad(2)}<Node Level="3" Type="HD_Frame_Plugin">`,
    ...attributeLines({
      Alpha: '255', ChildType: 'HD_Text3D_Plugin', FrameSpeed: '4', FrameType: '0', Height: height,
      LockArea: '0', MotleyIndex: '0', PurityColor: '255', PurityIndex: '0', TricolorIndex: '0',
      Width: width, X: '0', Y: '0', __NAME__: '3D text1',
    }, 3),
    `${pad(3)}<Node Level="4" Type="HD_Text3D_Plugin">`,
    // Every value as HDPlayer wrote it for a still Text3D. The paths under
    // images/ belong to effects that are all switched off here.
    ...attributeLines({
      AutoStretch: '0', BGAlpha: '10', BGEnable: '0', BGSpeed: '4', BorderCS: '0',
      BorderEnable: '0', BorderO: '0', BorderOValue: '0',
      BorderPath: 'C:/Program Files/HDPlayer/images/m/M1_0.bmp', BorderRR: '1', BorderRRValue: '0',
      BorderSpeed: '4', BorderStyle: '0', CWSpeed: '4', ColorfulEnable: '0',
      ColorfulWord: 'C:/Program Files/HDPlayer/images/Colorfulwords/001.gif', ContentAlign: '132',
      EditBgColor: '0', Effect3DDeep: '0',
      EffectBackground: 'C:/Program Files/HDPlayer/images/BackDef/003.gif',
      EffectColorOne: '13421772', EffectColorTwo: '3355443', EffectDownET: '520093696',
      EffectForeground: 'C:/Program Files/HDPlayer/images/Foreground/01.gif',
      EffectLeftET: '520093696', EffectMT: '16777216', EffectRightET: '520093696',
      EffectRotation: '0', EffectStaticET: '520093696', EffectStep: '0', EffectUpET: '520093696',
      EffectX: '0', EffectY: '0', EndToBegin: '0', FGEnable: '0', FontSize: '27',
      ForegroundAlpha: '10', ForegroundSpeed: '4', Html: '', ImageCounts: String(STILL_FRAMES),
      PageCount: '1', ReDrawImage: '0', ShadowEnable: '0', ShapedBorderEnable: '0',
      SingleLine: '0', SingleMode: '2', SinglePage: '0', StrokeColor: '65280', TransBgColor: '1',
      UseHollow: '0', UseStroke: '0', __NAME__: '3D text2',
    }, 4),
    `${pad(4)}<List Name="__FileList__" Index="-1">`,
    `${pad(5)}<ListItem FileName="${FACTORY}${sum}.png" FileKey="Text3D" MD5="${sum}"/>`,
    `${pad(4)}</List>`,
    `${pad(4)}<List Name="Text" Index="-1"/>`,
    `${pad(3)}</Node>`,
    `${pad(2)}</Node>`,
  ]
}

const FILE_REF = /<ListItem FileName="([^"]*)" FileKey="([^"]*)"(?: MD5="[^"]*")?\s*\/>/g

const CONVERTED_PHOTO = /(<Attribute Name="ConvertImage">([^<]+)<\/Attribute>(?:(?!<Node)[\s\S])*?<ListItem FileName=")[^"]*(" FileKey="Photo")/g

/**
 * A saved Photo item names the picture as it was added; HDPlayer sends the
 * copy it converted to the item's size (ConvertImage) in its place.
 */
export const withConvertedPhotos = (xml) => xml.replace(CONVERTED_PHOTO, '$1$2$3')

export const convertedPhotoPath = (xml) => {
  const m = /<Attribute Name="ConvertImage">([^<]+)<\/Attribute>/.exec(String(xml || ''))
  return m ? unesc(m[1]) : null
}

/**
 * @param {object} spec
 * @param {number} spec.width
 * @param {number} spec.height
 * @param {string} spec.deviceId   the sign's id, as discovery reports it
 * @param {Array} spec.scenes      each one of:
 *   { attrs, still: <png Buffer> }   a picture made here
 *   { attrs, frames: <xml string> }  HDPlayer's frame XML, kept as it is
 *   { raw: <xml string> }            a whole scene of a type this app does not know
 * @param {(p: string) => Buffer|null} spec.resolve  finds a file a frame refers to
 * @param {() => string} [spec.guid]
 */
export function buildProgram({ width, height, deviceId, deviceName = 'BoxPlayer', scenes, resolve, guid = newGuid }) {
  const files = new Map() // md5 -> { md5, ext, data }, in the order first used
  const missing = []
  const add = (data, ext) => {
    const sum = md5(data)
    if (!files.has(sum)) files.set(sum, { md5: sum, ext, data })
    return sum
  }

  const rewrite = (xml, sceneName) => withConvertedPhotos(xml).replace(/\r?\n/g, '\r\n').replace(FILE_REF, (whole, fileName, key) => {
    const file = unesc(fileName)
    const data = resolve(file)
    if (!data) {
      missing.push({ scene: sceneName, file })
      return whole
    }
    const ext = path.extname(file).toLowerCase()
    const sum = add(data, ext)
    const sentName = key === 'Photo' ? fileName : `${FACTORY}${sum}${esc(ext)}`
    return `<ListItem FileName="${sentName}" FileKey="${key}" MD5="${sum}"/>`
  })

  const w = String(width)
  const h = String(height)
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<Node Level="1" Type="HD_Controller_Plugin">']
  lines.push(...attributeLines({ ...CONTROLLER, Width: w, Height: h }, 1))
  lines.push(
    `${pad(1)}<List Name="communication" Index="0">`,
    `${pad(2)}<ListItem id="${esc(deviceId)}" name="${esc(deviceName)}"/>`,
    `${pad(1)}</List>`,
  )

  for (const s of scenes) {
    if (s.raw) {
      lines.push(pad(1) + rewrite(s.raw, s.attrs?.__NAME__ || ''))
      continue
    }
    const name = s.attrs.__NAME__ || ''
    let body
    if (s.still) {
      body = stillFrame(w, h, add(stillFile(s.still), '.png'))
    } else {
      body = [pad(2) + rewrite(s.frames, name)]
    }
    lines.push(
      `${pad(1)}<Node Level="2" Type="HD_OrdinaryScene_Plugin">`,
      ...attributeLines({ ...s.attrs, __GUID__: guid() }, 2),
      `${pad(2)}<List Name="__FileList__" Index="-1"/>`,
      ...body,
      `${pad(1)}</Node>`,
    )
  }
  lines.push('</Node>', '')

  const xml = lines.join('\r\n')
  const boo = Buffer.from(xml, 'utf8')
  const booMd5 = md5(boo)
  const list = [...files.values()]
  return {
    xml,
    boo: { md5: booMd5, ext: '.boo', data: boo },
    files: list,
    total: boo.length + list.reduce((n, f) => n + f.data.length, 0),
    sceneCount: scenes.length,
    missing,
  }
}
