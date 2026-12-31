import { useEffect, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Loader2, Search, Send } from 'lucide-react'
import { useProject } from '@/store/useProject'
import { useSign } from '@/store/useSign'
import { ltr, useT } from '@/i18n'
import { api } from '@/lib/api'
import { loadImage, renderPng } from '@/lib/render'
import { hasRules, isExpired } from '@/lib/schedule'
import type { Scene, SignClock, SignInfo, SignJob, SignPlan } from '@/lib/types'
import { Modal } from './Modal'
import { Button } from './ui'

export type SignMode = 'check' | 'clock' | 'send'

const pad = (n: number) => String(n).padStart(2, '0')

/** "2026-09-27 16:17:07" as the sign writes it, shown as 27/09/2026 16:17. */
function showTime(s?: string | null) {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(s || '')
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : s || '?'
}

const nowText = () => {
  const d = new Date()
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const kb = (n: number) => ltr(`${Math.max(1, Math.round(n / 1024))} KB`)

const sizeText = (s?: { width: number; height: number } | null) => (s ? ltr(`${s.width}×${s.height}`) : '?')

/** Scenes the browser can draw for the sign. */
const drawable = (s: Scene) => s.content.kind === 'text' || s.content.kind === 'image'

function Notice({ tone, children }: { tone: 'warn' | 'error' | 'ok'; children: React.ReactNode }) {
  const styles = {
    warn: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
    error: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200',
  }
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'warn' ? AlertTriangle : AlertCircle
  return (
    <div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${styles[tone]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
    </div>
  )
}

export function SignDialog({ mode, onClose }: { mode: SignMode | null; onClose: () => void }) {
  const { t, te } = useT()
  const project = useProject((s) => s.project)
  const flush = useProject((s) => s.flush)
  const markSent = useProject((s) => s.markSent)
  const setState = useSign((s) => s.setState)
  const setBusy = useSign((s) => s.setBusy)
  const refresh = useSign((s) => s.refresh)

  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<SignInfo | null>(null)
  const [clock, setClock] = useState<{ before?: SignClock; after?: SignClock } | null>(null)
  const [job, setJob] = useState<SignJob | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [plan, setPlan] = useState<SignPlan | null>(null)
  const [unreadable, setUnreadable] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    if (!mode) return
    setError(null)
    setInfo(null)
    setClock(null)
    setJob(null)
    setPlan(null)
    setUnreadable([])
    setPreparing(mode === 'send')
  }, [mode])

  // Ask the server which scenes need browser drawings (ignoring imported
  // pictures whose HDPlayer converted copy is already on disk), and check that
  // those pictures open before enabling the send button.
  useEffect(() => {
    if (mode !== 'send' || !project) return
    let live = true
    setPreparing(true)
    void (async () => {
      try {
        const res = await api.signPlan(project)
        if (!live) return
        if (!res.ok || !res.plan) {
          setError(te(res.error, res.detail))
          return
        }
        setPlan(res.plan)
        const drawnIds = new Set(res.plan.drawn.map((d) => d.id))
        const images = project.scenes.filter((s) => s.enabled && s.content.kind === 'image' && drawnIds.has(s.id))
        const bad = await Promise.all(images.map(async (s) => {
          const c = s.content
          const ok = c.kind === 'image' && c.file ? await loadImage(c.file) : null
          return ok ? null : { id: s.id, name: s.name }
        }))
        if (live) setUnreadable(bad.filter((x): x is { id: string; name: string } => Boolean(x)))
      } catch (e) {
        if (live) setError(te((e as Error).message))
      } finally {
        if (live) setPreparing(false)
      }
    })()
    return () => { live = false }
    // Re-check only when opening send mode or when the project changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, project])

  if (!project || !mode) return null

  const enabled = project.scenes.filter((s) => s.enabled)
  const withRules = enabled.filter((s) => hasRules(s.schedule))
  const gifs = plan ? plan.drawn.filter((d) => d.isGif) : []
  const uneditedDrawn = plan ? plan.drawn.filter((d) => d.unedited) : []
  const expired = enabled.filter((s) => isExpired(s.schedule)).length

  const run = async (what: string, fn: () => Promise<void>) => {
    setWorking(true)
    setBusy(what)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(te((e as Error).message))
    } finally {
      setWorking(false)
      setBusy(null)
    }
  }

  const check = () => run('check', async () => {
    const r = await api.signCheck()
    if (!r.ok) return setError(te(r.error, r.detail))
    setInfo(r.info ?? null)
    setState(r.sign)
  })

  const setTime = () => run('clock', async () => {
    const r = await api.signClock()
    if (!r.ok) return setError(te(r.error, r.detail))
    setClock({ before: r.before, after: r.after })
    setState(r.sign)
  })

  const send = async () => {
    let sentJob = false
    await run('send', async () => {
      setJob(null)
      if (!(await flush())) return setError(te('not_saved'))
      setDrawing(true)
      const renders: Record<string, string> = {}
      const drawnIds = plan ? new Set(plan.drawn.map((d) => d.id)) : null
      try {
        for (const s of enabled) {
          if (drawable(s) && (!drawnIds || drawnIds.has(s.id))) {
            renders[s.id] = await renderPng(s, project.width, project.height)
          }
        }
      } finally {
        setDrawing(false)
      }
      const r = await api.signSend(project, useProject.getState().rev, renders)
      if (!r.ok || !r.job) return setError(te(r.error, r.detail))
      sentJob = true
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 400))
        const j = await api.signJob(r.job)
        if (!j.ok || !j.job) return setError(te(j.error, j.detail))
        setJob(j.job)
        if (j.job.done) {
          if (j.job.error) setError(te(j.job.error.error, j.job.error.detail))
          else markSent()
          break
        }
      }
    })
    // Run after `busy` is cleared in `run()` so `refresh()` does not skip it.
    if (sentJob) void refresh()
  }

  const sizeWrong = info?.screen && (info.screen.width !== project.width || info.screen.height !== project.height)

  const progress = () => {
    if (drawing) return t('sign.p_drawing')
    if (!job || job.step === 'finding' || job.step === 'connecting') return t('sign.p_connecting')
    if (job.step === 'files') return t('sign.p_files', { sent: kb(job.sent), size: kb(job.size) })
    return t('sign.p_finishing')
  }

  const title = t(`sign.title_${mode}`)
  return (
    <Modal open={Boolean(mode)} onClose={working ? undefined : onClose} title={title} className="max-w-xl">
      <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-sm">
        {mode === 'check' && (
          <>
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">{t('sign.check_intro')}</p>
            {info && (
              <Notice tone="ok">
                <div className="font-semibold">{t('sign.check_ok')}</div>
                <div>{t('sign.i_size', { size: sizeText(info.screen) })}</div>
                <div>{t('sign.i_firmware', { v: info.firmware ?? '?' })}</div>
                <div>{t('sign.i_time', { sign: showTime(info.clock?.time), pc: nowText() })}</div>
                {info.id && <div dir="ltr" className="text-end text-xs">{info.id} · {info.address}</div>}
              </Notice>
            )}
            {sizeWrong && (
              <Notice tone="warn">
                {t('sign.size_wrong', { size: sizeText(info?.screen), project: sizeText(project) })}
              </Notice>
            )}
            {info && <p className="text-slate-500 dark:text-slate-400">{t('sign.check_next')}</p>}
          </>
        )}

        {mode === 'clock' && (
          <>
            <p className="leading-relaxed text-slate-600 dark:text-slate-300">{t('sign.clock_intro', { time: nowText() })}</p>
            {clock && (
              <Notice tone="ok">
                <div className="font-semibold">{t('sign.clock_ok')}</div>
                <div>{t('sign.clock_before', { time: showTime(clock.before?.time) })}</div>
                <div>{t('sign.clock_after', { time: showTime(clock.after?.time) })}</div>
              </Notice>
            )}
          </>
        )}

        {mode === 'send' && (
          <>
            {!job?.result && (
              <p className="text-slate-700 dark:text-slate-200">
                {t('sign.send_count', { n: enabled.length })}
              </p>
            )}
            {preparing && !working && (
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('sign.preparing')}
              </div>
            )}
            {!preparing && !working && !job?.result && (
              unreadable.length > 0 || withRules.length > 0 || gifs.length > 0 || uneditedDrawn.length > 0 || expired > 0
            ) && (
              <Notice tone="warn">
                {unreadable.map((s) => <div key={`u${s.id}`}>{t('sign.w_unreadable', { name: s.name })}</div>)}
                {gifs.map((s) => <div key={`g${s.id}`}>{t('sign.w_gif', { name: s.name })}</div>)}
                {uneditedDrawn.length > 0 && <div>{t('sign.w_drawn', { n: uneditedDrawn.length })}</div>}
                {withRules.length > 0 && <div>{t('sign.w_rules', { n: withRules.length })}</div>}
                {expired > 0 && <div>{t('publish.expired', { n: expired })}</div>}
              </Notice>
            )}
            {working && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {progress()}
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full bg-brand-600 transition-all"
                    style={{ width: `${job && job.size ? Math.round((job.sent / job.size) * 100) : 0}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('sign.p_keep')}</p>
              </div>
            )}
            {job?.done && job.result && (
              <Notice tone="ok">
                <div className="font-semibold">{t('sign.sent', { n: job.result.scenes })}</div>
                <div>{t('sign.sent_files', { n: job.result.uploaded, size: kb(job.result.bytes) })}</div>
              </Notice>
            )}
            {job?.done && job.result && job.result.missing.length > 0 && (
              <Notice tone="warn">
                <div>{t('sign.missing')}</div>
                <ul dir="ltr" className="list-disc ps-5 text-start text-xs">
                  {job.result.missing.map((m, i) => <li key={`${m.scene}:${m.file}:${i}`} className="break-all">{m.scene}: {m.file}</li>)}
                </ul>
              </Notice>
            )}
          </>
        )}

        {error && <Notice tone="error">{error}</Notice>}

        <div className="flex flex-wrap gap-2">
          {mode === 'check' && !info && (
            <Button onClick={check} disabled={working}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {working ? t('sign.checking') : t('sign.check_go')}
            </Button>
          )}
          {mode === 'clock' && !clock && (
            <Button onClick={setTime} disabled={working}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
              {working ? t('sign.clocking') : t('sign.clock_go')}
            </Button>
          )}
          {mode === 'send' && !job?.result && (
            <Button onClick={send} disabled={working || preparing || !plan || enabled.length === 0 || unreadable.length > 0}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {working ? t('sign.sending') : t('sign.send_go')}
            </Button>
          )}
          <Button variant="outline" onClick={onClose} disabled={working}>
            {info || clock || job?.result ? t('common.close') : t('common.cancel')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
