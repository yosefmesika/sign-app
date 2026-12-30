// SignApp's project turned into what buildProgram() takes.
//
// Text and picture scenes arrive drawn by the browser at the sign's size and
// go out as still pictures. Scenes this app does not edit (a clock, say) keep
// HDPlayer's own XML. An imported text or picture scene that was not edited
// keeps its XML too, unless its files cannot be found on this computer; then the
// browser's drawing of it is sent instead, so the sign never gets a scene
// with nothing to show.

import { sceneAttributes } from '../boo.js'
import { SignError } from './link.js'
import { buildProgram, convertedPhotoPath, withConvertedPhotos } from './program.js'

const FILE_NAMES = /<ListItem FileName="([^"]*)" FileKey=/g

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

const pngOf = (dataUrl) => {
  const m = /^data:image\/png;base64,(.+)$/s.exec(String(dataUrl || ''))
  return m ? Buffer.from(m[1], 'base64') : null
}

/**
 * Whether an imported scene can go straight to the sign in HDPlayer's XML.
 * A Photo item only qualifies when HDPlayer already converted it (ConvertImage
 * is filled in and the file is on disk); otherwise a raw re-imported photo
 * would go out unconverted. A Text3D item saved with an empty file list has no
 * picture yet because HDPlayer draws it only when sending.
 */
export function canKeepOriginal(scene, resolve) {
  const kind = scene.content?.kind
  if (!((kind === 'text' || kind === 'image') && scene.useOriginal && scene.original)) return false
  if (kind === 'image' && !convertedPhotoPath(scene.original)) return false
  const files = [...withConvertedPhotos(scene.original).matchAll(FILE_NAMES)].map((m) => unesc(m[1]))
  return files.length > 0 && files.every((f) => Boolean(resolve(f)))
}

/** Which enabled scenes will be drawn by the browser vs sent in HDPlayer's XML. */
export function planProject(project, { resolve }) {
  const drawn = []
  const kept = []
  for (const scene of project.scenes) {
    if (!scene.enabled) continue
    const kind = scene.content?.kind
    if (scene.rawScene || kind === 'native' || canKeepOriginal(scene, resolve)) {
      kept.push({ id: scene.id, name: scene.name, kind: kind || 'native' })
    } else {
      drawn.push({
        id: scene.id,
        name: scene.name,
        kind: kind || 'text',
        unedited: Boolean(scene.useOriginal && scene.original),
        isGif: kind === 'image' && /\.gif$/i.test(scene.content?.file || ''),
      })
    }
  }
  return { drawn, kept }
}

/**
 * @param project   the project as the UI keeps it
 * @param renders   scene id -> PNG data URL, drawn at width x height
 * @param deviceId  the sign's id
 * @param resolve   from makeResolver()
 */
export function programFromProject(project, { renders = {}, deviceId, resolve, width, height }) {
  const scenes = []
  const drawn = []
  for (const scene of project.scenes) {
    if (!scene.enabled) continue
    if (scene.rawScene) {
      scenes.push({ raw: scene.rawScene, attrs: { __NAME__: scene.name } })
      continue
    }
    const attrs = sceneAttributes(scene)
    const kind = scene.content?.kind
    if (kind === 'native') {
      if (!scene.original) throw new SignError('missing_original', scene.name)
      scenes.push({ attrs, frames: scene.original })
      continue
    }
    if (canKeepOriginal(scene, resolve)) {
      scenes.push({ attrs, frames: scene.original })
      continue
    }
    const png = pngOf(renders[scene.id])
    if (!png) throw new SignError('missing_render', scene.name)
    scenes.push({ attrs, still: png })
    drawn.push(scene.name)
  }
  if (!scenes.length) throw new SignError('nothing_to_send')
  const program = buildProgram({ width, height, deviceId, scenes, resolve })
  return { ...program, drawn }
}
