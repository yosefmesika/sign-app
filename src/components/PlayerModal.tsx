import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { isActive } from '@/lib/schedule'
import { Modal } from './Modal'
import { Button } from './ui'
import { Switch } from './inputs'
import { SignPreview } from './SignPreview'

/** The loop the controller would play right now, scene by scene, at its real pace. */
export function PlayerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT()
  const project = useProject((s) => s.project)
  const [all, setAll] = useState(false)
  const [index, setIndex] = useState(0)
  const [elapsed, setElapsed] = useState(0)

  const scenes = useMemo(
    () => (project?.scenes ?? []).filter((s) => s.enabled && (all || isActive(s.schedule))),
    // Re-evaluated when opened, so "now" is the moment of opening.
    [project, all, open],
  )
  const scene = scenes.length ? scenes[index % scenes.length] : null

  useEffect(() => { setIndex(0) }, [all, open])
  useEffect(() => { setElapsed(0) }, [index, all, open])

  useEffect(() => {
    if (!open) return
    const timer = setInterval(() => setElapsed((e) => e + 1), 1000)
    return () => clearInterval(timer)
  }, [open])

  useEffect(() => {
    if (scene && elapsed >= scene.schedule.seconds) {
      setElapsed(0)
      setIndex((i) => (i + 1) % scenes.length)
    }
  }, [elapsed, scene, scenes.length])

  const step = (dir: number) => setIndex((i) => (i + dir + scenes.length) % Math.max(1, scenes.length))

  if (!project) return null
  return (
    <Modal open={open} onClose={onClose} title={t('player.title')} className="max-w-3xl">
      <div className="p-5">
        <div className="rounded-xl bg-neutral-950 p-3">
          <SignPreview scene={scene} width={project.width} height={project.height} />
        </div>
        {scene ? (
          <>
            <div className="mt-3 flex items-center justify-between gap-3">
              <Button variant="outline" size="icon" onClick={() => step(-1)} title={t('player.prev')} aria-label={t('player.prev')}>
                <ChevronRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
              </Button>
              <div className="min-w-0 text-center">
                <div className="truncate font-semibold text-slate-800 dark:text-slate-100">{scene.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t('player.of', { i: (index % scenes.length) + 1, n: scenes.length })}
                </div>
              </div>
              <Button variant="outline" size="icon" onClick={() => step(1)} title={t('player.next')} aria-label={t('player.next')}>
                <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
              </Button>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full bg-brand-500 transition-all duration-1000 ease-linear"
                style={{ width: `${Math.min(100, (elapsed / scene.schedule.seconds) * 100)}%` }}
              />
            </div>
          </>
        ) : (
          <p className="mt-4 text-center text-sm text-slate-500 dark:text-slate-400">{t('player.none')}</p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Switch checked={all} onChange={setAll} label={t('player.all')} />
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('player.note')}</p>
        </div>
      </div>
    </Modal>
  )
}
