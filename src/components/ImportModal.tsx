import { useEffect, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, FileUp, FolderOpen, Loader2 } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useT } from '@/i18n'
import { api } from '@/lib/api'
import type { HdplayerInfo, ImportReport, Project } from '@/lib/types'
import { Modal } from './Modal'
import { Badge, Button } from './ui'
import { toast } from './Toast'
import { localeFor } from '@/i18n'

export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, te, lang } = useT()
  const replace = useProject((s) => s.replace)
  const input = useRef<HTMLInputElement>(null)
  const [info, setInfo] = useState<HdplayerInfo | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ project: Project; report: ImportReport } | null>(null)

  useEffect(() => {
    if (!open) return
    setResult(null)
    setError(null)
    api.hdplayer().then(setInfo).catch(() => setInfo(null))
  }, [open])

  const run = async (label: string, body: { file?: string; xml?: string }) => {
    setBusy(label)
    setError(null)
    try {
      const r = await api.importBoo(body)
      if (!r.ok || !r.project || !r.report) setError(te(r.error, r.detail))
      else setResult({ project: r.project, report: r.report })
    } catch (e) {
      setError(te((e as Error).message))
    } finally {
      setBusy(null)
    }
  }

  const apply = async () => {
    if (!result) return
    try {
      await replace(result.project)
      toast.success(t('import.done', { n: result.report.scenes }))
      onClose()
    } catch (e) {
      toast.error(te((e as Error).message))
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t('import.title')} className="max-w-xl">
      <div className="max-h-[75vh] overflow-y-auto p-5">
        {result ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {t('import.summary', {
                scenes: t('state.scenes', { n: result.report.scenes }),
                text: result.report.text,
                image: result.report.image,
                native: result.report.native,
              })}
            </p>
            {result.report.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <div className="mb-1 flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" />
                  {t('import.warnings')}
                </div>
                <ul className="list-disc space-y-0.5 ps-5">
                  {result.report.warnings.map((w, i) => (
                    <li key={i}>{t(`import.warn.${w.code}`, { name: w.name })}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{t('import.replace_note')}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={apply}>{t('import.apply')}</Button>
              <Button variant="outline" onClick={() => setResult(null)}>{t('import.back')}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <section>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                <FolderOpen className="h-4 w-4 text-brand-600" />
                {t('import.from_folder')}
              </h3>
              {info?.dir ? (
                <>
                  <p dir="ltr" className="mb-2 truncate text-left text-xs text-slate-500 dark:text-slate-400">{info.dir}\work</p>
                  {info.files.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t('import.no_files')}</p>}
                  <ul className="space-y-1.5">
                    {info.files.map((f) => (
                      <li key={f.name}>
                        <button
                          disabled={Boolean(busy)}
                          onClick={() => run(f.name, { file: f.name })}
                          className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-start transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <span dir="auto" className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
                          {f.last && (
                            <Badge className="bg-brand-50 px-2 py-0.5 text-brand-700 ring-brand-200 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/30">
                              {t('import.last')}
                            </Badge>
                          )}
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {new Date(f.mtime).toLocaleDateString(localeFor(lang))}
                          </span>
                          {busy === f.name && <Loader2 className="h-4 w-4 animate-spin" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">{info ? t('import.no_hdplayer') : t('common.loading')}</p>
              )}
            </section>

            <section className="border-t border-slate-100 pt-5 dark:border-slate-800">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                <FileUp className="h-4 w-4 text-brand-600" />
                {t('import.upload')}
              </h3>
              <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{t('import.upload_hint')}</p>
              <input
                ref={input}
                type="file"
                accept=".boo"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) await run(file.name, { xml: await file.text() })
                }}
              />
              <Button variant="outline" disabled={Boolean(busy)} onClick={() => input.current?.click()}>
                <FileUp className="h-4 w-4" />
                {t('import.choose')}
              </Button>
            </section>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
