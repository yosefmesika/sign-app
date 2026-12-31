import { useEffect, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Copy, Loader2, Send } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { api } from '@/lib/api'
import { renderPng } from '@/lib/render'
import { isExpired } from '@/lib/schedule'
import type { HdplayerInfo, PublishResult, Scene } from '@/lib/types'
import { copyText } from '@/lib/utils'
import { Modal } from './Modal'
import { Button, Field, Input } from './ui'
import { toast } from './Toast'

/** A text scene goes out as a picture unless it still uses HDPlayer's own design. */
const needsRender = (s: Scene) => s.content.kind === 'text' && !(s.useOriginal && s.original)

export function PublishDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, te } = useT()
  const project = useProject((s) => s.project)
  const flush = useProject((s) => s.flush)
  const [fileName, setFileName] = useState('')
  const [info, setInfo] = useState<HdplayerInfo | null>(null)
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<PublishResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setResult(null)
    setError(null)
    api.settings()
      .then((r) => setFileName(r.settings.fileName || 'SignApp'))
      .catch(() => setFileName('SignApp'))
    api.hdplayer().then(setInfo).catch(() => setInfo(null))
  }, [open])

  if (!project) return null

  const enabled = project.scenes.filter((s) => s.enabled)
  const off = project.scenes.length - enabled.length
  const expired = enabled.filter((s) => isExpired(s.schedule)).length
  const problems = enabled.flatMap((s) => {
    const c = s.content
    if (needsRender(s) && c.kind === 'text' && !c.lines.some((l) => l.text.trim() || l.value.trim())) {
      return [t('publish.p_empty', { name: s.name })]
    }
    if (c.kind === 'image' && !c.file) return [t('publish.p_no_image', { name: s.name })]
    return []
  })

  const go = async () => {
    setWorking(true)
    setError(null)
    try {
      if (!(await flush())) return setError(te('not_saved'))
      const renders: Record<string, string> = {}
      for (const s of enabled) {
        if (needsRender(s)) renders[s.id] = await renderPng(s, project.width, project.height)
      }
      const r = await api.publish(project, useProject.getState().rev, fileName, renders)
      if (!r.ok) setError(te(r.error, r.detail))
      else setResult(r)
    } catch (e) {
      setError(te((e as Error).message))
    } finally {
      setWorking(false)
    }
  }

  const copyPath = async () => {
    if (result?.path && (await copyText(result.path))) toast.success(t('common.copied'))
  }

  const savedName = result?.fileName || fileName.replace(/(\.boo)+$/i, '')

  return (
    <Modal open={open} onClose={working ? undefined : onClose} title={result ? t('publish.done_title') : t('publish.title')} className="max-w-xl">
      <div className="max-h-[75vh] overflow-y-auto p-5">
        {result ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-2 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{t('publish.done', { n: result.scenes ?? 0 })}</span>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{t('publish.path')}</div>
              <div className="flex items-center gap-2">
                <code dir="ltr" className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 text-left text-xs dark:bg-slate-800">
                  {result.path}
                </code>
                <Button variant="outline" size="icon" onClick={copyPath} title={t('common.copy')} aria-label={t('common.copy')}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              {result.backup && (
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('publish.backup')} <span dir="ltr">{result.backup}</span>
                </p>
              )}
            </div>
            <ol className="list-decimal space-y-1.5 ps-5 leading-relaxed text-slate-700 dark:text-slate-200">
              <li>{t('publish.step1')}</li>
              <li>{t('publish.step2', { file: `${savedName}.boo` })}</li>
              <li>{t('publish.step3')}</li>
            </ol>
            {!result.inHdplayer && <p className="text-xs text-amber-700 dark:text-amber-400">{t('publish.not_in_hdplayer')}</p>}
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t('publish.why')}</p>
            <Button onClick={onClose}>{t('common.close')}</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Field label={t('publish.file')}>
              <div className="flex items-center gap-2" dir="ltr">
                <Input value={fileName} onChange={(e) => setFileName(e.target.value)} className="text-left" />
                <span className="text-sm text-slate-500 dark:text-slate-400">.boo</span>
              </div>
            </Field>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {info?.dir ? t('publish.dest', { dir: `${info.dir}\\work` }) : t('publish.dest_none')}
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {t('publish.count', { n: enabled.length })}
              {off > 0 && <span className="text-slate-500 dark:text-slate-400"> · {t('publish.count_off', { n: off })}</span>}
            </p>
            {(problems.length > 0 || expired > 0) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <div className="mb-1 flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" />
                  {t('import.warnings')}
                </div>
                <ul className="list-disc space-y-0.5 ps-5">
                  {problems.map((p, i) => <li key={`${i}-${p}`}>{p}</li>)}
                  {expired > 0 && <li>{t('publish.expired', { n: expired })}</li>}
                </ul>
              </div>
            )}
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={go} disabled={working || !fileName.trim() || enabled.length === 0}>
                {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {working ? t('publish.working') : t('publish.go')}
              </Button>
              <Button variant="outline" onClick={onClose} disabled={working}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
