import { useEffect, useRef, useState } from 'react'
import type { Scene } from '@/lib/types'
import { drawScene } from '@/lib/render'
import { cn } from '@/lib/utils'

/** Blow the sign-sized picture up, either as flat pixels or as round LEDs. */
function paint(out: HTMLCanvasElement, src: HTMLCanvasElement, scale: number, dots: boolean) {
  const w = src.width
  const h = src.height
  out.width = w * scale
  out.height = h * scale
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#050505'
  ctx.fillRect(0, 0, out.width, out.height)
  if (!dots || scale < 3) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(src, 0, 0, out.width, out.height)
    return
  }
  const data = src.getContext('2d')!.getImageData(0, 0, w, h).data
  const r = scale * 0.42
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const dark = data[i] + data[i + 1] + data[i + 2] < 30
      ctx.fillStyle = dark ? '#161616' : `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`
      ctx.beginPath()
      ctx.arc(x * scale + scale / 2, y * scale + scale / 2, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

export function SignPreview({
  scene,
  width,
  height,
  dots = true,
  maxScale = 6,
  className,
}: {
  scene: Scene | null
  width: number
  height: number
  dots?: boolean
  maxScale?: number
  className?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [scale, setScale] = useState(3)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      setScale(Math.max(1, Math.min(maxScale, Math.floor(el.clientWidth / width))))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [width, maxScale])

  // HDPlayer items (the clock) change by themselves.
  const live = scene?.content.kind === 'native'
  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [live])

  const key = scene ? JSON.stringify(scene.content) : ''
  useEffect(() => {
    let cancelled = false
    const src = document.createElement('canvas')
    src.width = width
    src.height = height
    const ctx = src.getContext('2d', { willReadFrequently: true })!
    void (async () => {
      if (scene) await drawScene(ctx, scene, width, height)
      else {
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, width, height)
      }
      if (!cancelled && canvas.current) paint(canvas.current, src, scale, dots)
    })()
    return () => {
      cancelled = true
    }
    // `key` stands for the scene's content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, height, scale, dots, tick])

  return (
    <div ref={wrap} className={cn('w-full', className)}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={scene?.name}
        className="mx-auto block max-w-full rounded-md bg-black"
        style={{ width: width * scale, aspectRatio: `${width} / ${height}` }}
      />
    </div>
  )
}

/** A small flat picture for the scene list. */
export function Thumb({ scene, width, height }: { scene: Scene; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = JSON.stringify(scene.content)
  useEffect(() => {
    let cancelled = false
    const off = document.createElement('canvas')
    off.width = width
    off.height = height
    void drawScene(off.getContext('2d')!, scene, width, height).then(() => {
      const c = ref.current
      if (cancelled || !c) return
      c.width = width
      c.height = height
      c.getContext('2d')!.drawImage(off, 0, 0)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, height])
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pixelated block shrink-0 rounded-md bg-black"
      style={{ width: 96, aspectRatio: `${width} / ${height}` }}
    />
  )
}
