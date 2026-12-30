// Drawing a scene at the sign's real resolution.
//
// The same drawing serves the preview and the publish: a text scene is sent to
// HDPlayer as exactly the PNG this produces, so what the preview shows is what
// the sign shows. (Image and HDPlayer scenes are drawn here only as a guide -
// HDPlayer converts those itself.)

import type { ImageContent, Line, NativeContent, Scene, TextContent } from './types'

const LINE_HEIGHT = 1.12
const EDGE = 2
const VALUE_GAP = 6

const images = new Map<string, Promise<HTMLImageElement | null>>()

export function mediaUrl(file: string) {
  return file.startsWith('media:')
    ? `/api/media/${encodeURIComponent(file.slice(6))}`
    : `/api/file?path=${encodeURIComponent(file)}`
}

export function loadImage(file: string) {
  let found = images.get(file)
  if (!found) {
    found = new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => {
        images.delete(file) // try again next time; the file may appear
        resolve(null)
      }
      img.src = mediaUrl(file)
    })
    images.set(file, found)
  }
  return found
}

export const fontOf = (line: Pick<Line, 'bold' | 'size'>, family: string, scale = 1) =>
  `${line.bold ? 700 : 400} ${Math.max(4, Math.round(line.size * scale))}px "${family}", Heebo, Arial, sans-serif`

function placeholder(ctx: CanvasRenderingContext2D, w: number, h: number, text: string) {
  ctx.fillStyle = '#6b7280'
  ctx.font = `700 ${Math.round(h / 6)}px Heebo, Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.direction = 'rtl'
  ctx.fillText(text, w / 2, h / 2, w - EDGE * 2)
}

async function drawText(ctx: CanvasRenderingContext2D, c: TextContent, w: number, h: number) {
  ctx.fillStyle = c.bg
  ctx.fillRect(0, 0, w, h)
  const lines = c.lines.filter((l) => l.text.trim() || l.value.trim())
  if (!lines.length) return

  // A font that has not arrived yet would be measured and drawn as a fallback.
  if (document.fonts?.load) {
    await Promise.all(lines.map((l) => document.fonts.load(fontOf(l, c.font), l.text + l.value).catch(() => [])))
  }

  const heightAt = (scale: number) =>
    lines.reduce((sum, l) => sum + Math.round(l.size * scale) * LINE_HEIGHT, 0) + c.gap * (lines.length - 1)
  const widthFits = (scale: number) => lines.every((l) => {
    ctx.font = fontOf(l, c.font, scale)
    const value = l.value.trim() ? ctx.measureText(l.value.trim()).width + VALUE_GAP : 0
    return ctx.measureText(l.text.trim()).width + value <= w - EDGE * 2
  })

  let scale = 1
  if (c.autoFit) {
    for (let i = 0; i < 40 && (heightAt(scale) > h || !widthFits(scale)); i++) scale *= 0.95
  }

  const total = heightAt(scale)
  let y = c.valign === 'top' ? 0 : c.valign === 'bottom' ? h - total : (h - total) / 2
  ctx.textBaseline = 'middle'
  for (const l of lines) {
    const lh = Math.round(l.size * scale) * LINE_HEIGHT
    const mid = Math.round(y + lh / 2)
    const text = l.text.trim()
    const value = l.value.trim()
    ctx.font = fontOf(l, c.font, scale)
    if (value) {
      ctx.direction = 'ltr'
      ctx.textAlign = 'left'
      ctx.fillStyle = l.valueColor
      ctx.fillText(value, EDGE, mid)
      ctx.direction = 'rtl'
      ctx.textAlign = 'right'
      ctx.fillStyle = l.color
      ctx.fillText(text, w - EDGE, mid)
    } else {
      ctx.direction = 'rtl'
      ctx.textAlign = l.align
      ctx.fillStyle = l.color
      ctx.fillText(text, l.align === 'right' ? w - EDGE : l.align === 'left' ? EDGE : w / 2, mid)
    }
    y += lh + c.gap
  }
}

function missingImage(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const s = Math.max(4, Math.round(Math.min(w, h) * 0.12))
  const cx = w / 2
  const cy = h / 2
  ctx.strokeStyle = '#6b7280'
  ctx.lineWidth = Math.max(2, Math.round(s / 4))
  ctx.beginPath()
  ctx.moveTo(cx - s, cy - s)
  ctx.lineTo(cx + s, cy + s)
  ctx.moveTo(cx + s, cy - s)
  ctx.lineTo(cx - s, cy + s)
  ctx.stroke()
}

async function drawImage(ctx: CanvasRenderingContext2D, c: ImageContent, w: number, h: number) {
  ctx.fillStyle = c.bg || '#000000'
  ctx.fillRect(0, 0, w, h)
  const img = c.file ? await loadImage(c.file) : null
  if (!img) return c.file ? missingImage(ctx, w, h) : placeholder(ctx, w, h, '+')
  ctx.imageSmoothingQuality = 'high'
  if (c.fit === 'contain') {
    const s = Math.min(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * s
    const dh = img.naturalHeight * s
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
  } else {
    ctx.drawImage(img, 0, 0, w, h)
  }
}

function drawNative(ctx: CanvasRenderingContext2D, c: NativeContent, w: number, h: number, now: Date) {
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, w, h)
  if (!/clock/i.test(c.label)) return placeholder(ctx, w, h, c.label.replace(/^HD_|_Plugin$/g, ''))
  // Only an approximation of HDPlayer's clock - it keeps its own design.
  const pad = (n: number) => String(n).padStart(2, '0')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.direction = 'ltr'
  ctx.fillStyle = '#ffff00'
  ctx.font = `700 ${Math.round(h * 0.36)}px Heebo, Arial, sans-serif`
  ctx.fillText(`${pad(now.getHours())}:${pad(now.getMinutes())}`, w / 2, h * 0.34)
  ctx.fillStyle = '#80ff00'
  ctx.font = `400 ${Math.round(h * 0.24)}px Heebo, Arial, sans-serif`
  ctx.fillText(`${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`, w / 2, h * 0.74)
}

export async function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, w: number, h: number, now = new Date()) {
  ctx.save()
  ctx.clearRect(0, 0, w, h)
  const c = scene.content
  if (c.kind === 'text') await drawText(ctx, c, w, h)
  else if (c.kind === 'image') await drawImage(ctx, c, w, h)
  else drawNative(ctx, c, w, h, now)
  ctx.restore()
}

/** The PNG HDPlayer receives for a text scene. */
export async function renderPng(scene: Scene, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  await drawScene(canvas.getContext('2d')!, scene, w, h)
  return canvas.toDataURL('image/png')
}
